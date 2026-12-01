/* Shared configuration validation for the offline demo and the local rules service. */
(function (root, create) {
  if (typeof module === 'object' && module.exports) module.exports = create(require('./rule-engine.js'), require('./metric-bindings.js'), require('./fixed-metrics.js'));
  else root.PerfRuleModel = create(root.PerfRuleEngine, root.PerfMetricBindings, root.PerfFixedPool);
})(globalThis, function (engine, bindings, fixedPool) {
  'use strict';
  const types = ['number', 'date', 'text', 'enum', 'boolean'];
  const month = /^\d{4}-(0[1-9]|1[0-2])$/;
  const builtins = [
    ['periodEnd', '考核月末日期', 'date', '考核期'],
    ['job', '当期岗位', 'text', '人员'],
    ['business', '所属业务线', 'text', '人员'],
    ['region', '所属区域', 'text', '区域'],
    ['store', '所属门店', 'text', '门店'],
    ['storeOpeningDate', '门店正式开业日期', 'date', '门店'],
    ['employeeStartDate', '员工入职日期', 'date', '人员'],
  ].map(([key, label, type, grain], i) => ({
    key,
    label,
    type,
    grain,
    source: i < 5 ? '绩效平台当期名册' : '演示业务数据回传',
    availability: i < 5 ? '是' : '待接入',
    system: i < 5,
    demo: i >= 5,
  }));
  function state() {
    return { revision: 0, fields: [], versions: [], facts: [] };
  }
  function fail(message) {
    throw new Error(message);
  }
  const string = (v) => typeof v === 'string' && v.trim();
  function fields(s, catalog) {
    const items = new Map();
    for (const f of [...builtins, ...(bindings?.sourceFields || []), ...catalog, ...s.fields]) items.set(f.key, f);
    for (const f of fixedPool?.businessFields || []) if (!items.has(f.key)) items.set(f.key, f);
    return [...items.values()];
  }
  function subject(f, p) {
    const grain = String(f.grain || '');
    if (/考核期|平台|全局/.test(grain)) return '全部';
    if (/团队|小组/.test(grain)) return p.teamId || p.team || '';
    if (/区域|大区/.test(grain)) return p.org || '';
    if (/门店|1\+N|店级/.test(grain)) return p.store || '';
    if (/人员|个人|员工|岗位/.test(grain)) return p.id || '';
    return '';
  }
  function matches(v, period, p) {
    return (
      (!v.effectiveFrom || v.effectiveFrom <= period) &&
      (!v.effectiveTo || v.effectiveTo >= period) &&
      (!p ||
        ((!v.biz || v.biz === '通用' || v.biz === p.biz) &&
          (!v.scope || v.scope === '通用' || v.scope === p.scope) &&
          (!v.jobs?.length || v.jobs.includes(p.job))))
    );
  }
  function active(s, period, p) {
    // A revision replaces its predecessor from its effective month, including scope reductions and expiry.
    const latest = new Map();
    for (const v of s.versions)
      if (
        v.status === 'published' &&
        v.effectiveFrom <= period &&
        (!latest.has(v.id) || v.version > latest.get(v.id).version)
      )
        latest.set(v.id, v);
    return [...latest.values()].filter((v) => matches(v, period, p));
  }
  const overlap = (a, b) => !a || a === '通用' || !b || b === '通用' || a === b;
  function intersects(a, b) {
    return (
      overlap(a.biz, b.biz) &&
      overlap(a.scope, b.scope) &&
      (!a.jobs?.length || !b.jobs?.length || a.jobs.some((j) => b.jobs.includes(j)))
    );
  }
  function saveRule(s, incoming, publish, allFields) {
    const now = new Date().toISOString(),
      id = incoming.id;
    if (!string(id)) fail('缺少规则标识，请重新打开编辑器');
    if (publish && !string(incoming.name)) fail('请填写规则名称');
    if (
      publish &&
      (!month.test(incoming.effectiveFrom) ||
        (incoming.effectiveTo &&
          (!month.test(incoming.effectiveTo) || incoming.effectiveTo < incoming.effectiveFrom)))
    )
      fail('请核对生效和截止月份');
    const versions = s.versions.filter((v) => v.id === id);
    const draft = versions.find((v) => v.status === 'draft');
    const published = versions.filter((v) => v.status === 'published').sort((a, b) => b.version - a.version);
    const prior = published[0],
      version = draft?.version || (prior?.version || 0) + 1;
    const metricId = incoming.metricId || '';
    if (versions.some((v) => v.metricId !== metricId)) fail('已有规则的所属指标不能改变');
    if (s.versions.some((v) => metricId && v.metricId === metricId && v.id !== id))
      fail('该指标已有规则，请修订现有版本');
    const record = {
      ...incoming,
      id,
      name: String(incoming.name || '').trim(),
      metricId,
      version,
      status: publish ? 'published' : 'draft',
      updatedAt: now,
    };
    if (publish) {
      if (incoming.protection) {
        if (metricId) fail('全局保护规则与岗位方案保护指标请分别配置。');
        record.rule = engine.protectionRule(incoming.protection, allFields, incoming.rule?.order);
      }
      const why = engine.validate(record.rule);
      if (why) fail(why);
      if (record.rule.scope !== (metricId ? 'metric' : 'total')) fail('规则作用层级与指标不一致');
      if (metricId && record.rule.branches.some((b) => b.action.type === 'amount'))
        fail('金额须单列，不能用作加权绩效系数');
      if (metricId) {
        const index = record.rule.branches.findIndex((branch) => branch.action.type !== 'set');
        if (index !== -1)
          fail(
            '第 ' +
              (index + 1) +
              ' 项需要已有绩效系数才能调整。请在“执行结果”选择“使用此结果作为本指标系数”，再选择业务字段、计算式或固定值。',
          );
      }
      for (const f of record.rule.fields || []) {
        const registered = allFields.find((x) => x.key === f.key);
        if (!registered || registered.type !== f.type) fail('请核对规则中的字段与目录：' + f.label);
      }
      if (prior && record.effectiveFrom < prior.effectiveFrom) fail('新版本不能早于上一已发布版本的生效月');
      if (!metricId) {
        // Scope/order can change as other versions take effect. Check the starts of all relevant intervals.
        const dates = new Set([
          record.effectiveFrom,
          ...s.versions
            .filter(
              (v) =>
                v.status === 'published' &&
                v.effectiveFrom >= record.effectiveFrom &&
                (!record.effectiveTo || v.effectiveFrom <= record.effectiveTo),
            )
            .map((v) => v.effectiveFrom),
        ]);
        for (const d of dates)
          if (
            active(s, d).some(
              (v) =>
                v.id !== id && !v.metricId && v.rule.order === record.rule.order && intersects(v, record),
            )
          )
            fail('当前范围内有另一条全局规则使用相同执行顺序，请调整顺序');
      }
      record.publishedAt = now;
    }
    if (draft) s.versions.splice(s.versions.indexOf(draft), 1, record);
    else s.versions.push(record);
    return record;
  }
  function saveField(s, f, allFields) {
    if (
      !string(f.key) ||
      f.key !== f.key.trim() ||
      ['__proto__', 'constructor', 'prototype'].includes(f.key) ||
      !string(f.label) ||
      !types.includes(f.type) ||
      !string(f.grain)
    )
      fail('请填写有效的字段编码、名称、类型和粒度');
    if (
      f.type === 'enum' &&
      (!Array.isArray(f.options) ||
        !f.options.length ||
        f.options.some((option) => !string(option) || option !== option.trim()) ||
        new Set(f.options).size !== f.options.length)
    )
      fail('请填写互不重复的有效可选值');
    if (f.bindingKey) {
      const visited = new Set([f.key]);
      let key = f.bindingKey;
      while (key) {
        if (visited.has(key)) fail('字段不能循环引用');
        visited.add(key);
        const ref = allFields.find((v) => v.key === key);
        if (!ref || ref.type !== f.type || ref.grain !== f.grain)
          fail('关联字段必须存在且类型和取值粒度相同');
        key = ref.bindingKey;
      }
    }
    const old = allFields.find((x) => x.key === f.key);
    if (old?.system) fail('当期名册字段由系统提供');
    const bound =
      s.versions.some((v) => v.status === 'published' && v.rule.fields.some((x) => x.key === f.key)) ||
      s.facts.some((x) => x.fieldKey === f.key) ||
      allFields.some((field) => field.bindingKey === f.key);
    if (
      old &&
      bound &&
      ['type', 'source', 'grain', 'options', 'bindingKey'].some(
        (k) => JSON.stringify(old[k] ?? null) !== JSON.stringify(f[k] ?? null),
      )
    )
      fail('此字段已有已发布口径或业务值，请新建字段以保留原口径');
    const next = { ...f, label: f.label.trim(), key: f.key.trim(), updatedAt: new Date().toISOString() };
    const existing = s.fields.find((x) => x.key === next.key);
    if (existing) Object.assign(existing, next);
    else s.fields.push(next);
    return next;
  }
  function typed(f, v) {
    if (v == null || (typeof v === 'string' && !v.trim())) fail('请输入业务值');
    if (f.type === 'number') {
      if (!['number', 'string'].includes(typeof v) || !Number.isFinite(Number(v))) fail('请输入有效数字');
      return Number(v);
    }
    if (f.type === 'boolean') {
      if (![true, false, 'true', 'false', '是', '否'].includes(v)) fail('请选择是或否');
      return [true, 'true', '是'].includes(v);
    }
    if (f.type === 'date') {
      if (
        !/^\d{4}-\d\d-\d\d$/.test(v) ||
        !Number.isFinite(Date.parse(v)) ||
        new Date(v).toISOString().slice(0, 10) !== v
      )
        fail('请输入有效日期');
    }
    if (f.type === 'enum' && !f.options.includes(v)) fail('请输入目录中的可选值');
    return String(v);
  }
  function saveFact(s, x, allFields) {
    const f = allFields.find((v) => v.key === x.fieldKey);
    if (!f || f.system || f.bindingKey || !month.test(x.period) || !string(x.subject))
      fail('字段、业务对象或考核月份无效');
    let fact = s.facts.find(
      (v) => v.fieldKey === x.fieldKey && v.period === x.period && v.subject === x.subject,
    );
    if (x.phase === 'initial') {
      if (fact) fail('已有业务值，更正须经 VHOME');
      fact = {
        fieldKey: f.key,
        period: x.period,
        subject: x.subject,
        value: typed(f, x.value),
        sourceRef: x.sourceRef || '',
        changes: [],
      };
      s.facts.push(fact);
    } else {
      if (!fact) fail('尚无首次业务值');
      const pending = fact.changes.find((v) => ['待审批', '待回传'].includes(v.status));
      if (x.phase === 'request') {
        if (pending || !string(x.ref)) fail('请填写 VHOME 单号，并先办结已有更正');
        if (s.facts.some((v) => v.changes.some((z) => z.ref === x.ref))) fail('VHOME 单号已存在');
        fact.changes.push({
          ref: x.ref,
          old: fact.value,
          value: typed(f, x.value),
          status: '待审批',
          requestedAt: new Date().toISOString(),
        });
      } else {
        if (!pending || pending.ref !== x.ref) fail('没有匹配的待办单');
        if (['reject', 'approve'].includes(x.phase) && pending.status === '待审批') {
          pending.status = x.phase === 'approve' ? '待回传' : '已驳回';
          pending.receiptRef = x.sourceRef || '';
          pending.reviewedAt = new Date().toISOString();
        } else if (
          x.phase === 'return' &&
          pending.status === '待回传' &&
          typed(f, x.value) === pending.value
        ) {
          fact.value = pending.value;
          pending.status = '已回传';
          pending.returnRef = x.sourceRef || '';
          pending.returnedAt = new Date().toISOString();
          fact.sourceRef = pending.returnRef;
        } else fail('回传值或办理状态与申请不一致');
      }
    }
    fact.updatedAt = new Date().toISOString();
    return fact;
  }
  function apply(s, kind, item, catalog = []) {
    const all = fields(s, catalog);
    let out;
    if (kind === 'fields') out = saveField(s, item, all);
    else if (kind === 'rules') out = saveRule(s, item.record, Boolean(item.publish), all);
    else if (kind === 'facts') out = saveFact(s, item, all);
    else fail('未知保存类型');
    s.revision++;
    return out;
  }
  function values(s, period, p, catalog = []) {
    const [year, monthNo] = period.split('-').map(Number);
    const out = Object.assign(Object.create(null), bindings?.demoValues(period, p), {
      periodEnd: new Date(Date.UTC(year, monthNo, 0)).toISOString().slice(0, 10),
      job: p.job,
      business: p.biz,
      region: p.org,
      store: p.store || null,
    });
    const byKey = new Map(fields(s, catalog).map((f) => [f.key, f]));
    for (const fact of s.facts) {
      const field = byKey.get(fact.fieldKey);
      if (field && fact.period === period && fact.subject === subject(field, p)) out[field.key] = fact.value;
    }
    for (const f of byKey.values())
      if (f.bindingKey) {
        let ref = f;
        const visited = new Set();
        while (ref?.bindingKey && !visited.has(ref.key)) {
          visited.add(ref.key);
          ref = byKey.get(ref.bindingKey);
        }
        if (ref && Object.hasOwn(out, ref.key)) out[f.key] = out[ref.key];
      }
    return out;
  }
  return { state, fields, subject, active, matches, apply, values };
});
