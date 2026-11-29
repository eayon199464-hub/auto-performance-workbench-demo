/* Field-driven performance rules. Forms create a typed expression tree; business users never edit code. */
(() => {
  'use strict';
  const api = (window.PerfRuleEditor = {}),
    pages = (window.PerfAdminPages ||= {});
  const h = (v) =>
    String(v ?? '').replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
  const copy = (x) => (x == null ? x : JSON.parse(JSON.stringify(x))),
    uniq = (x) => [...new Set(x.filter(Boolean))];
  const store = () => window.PerfRuleStore,
    list = () => store()?.versions() || [],
    dict = () => store()?.fields() || [];
  const can = (c) => c.role === '后台HRBP' && (!c.isOpen || c.isOpen('config'));
  const types = { number: '数值', text: '文本', enum: '选项', boolean: '是 / 否', date: '日期' };
  const opNames = {
    eq: '等于',
    ne: '不等于',
    gt: '大于 / 晚于',
    gte: '大于等于 / 不早于',
    lt: '小于 / 早于',
    lte: '小于等于 / 不晚于',
    in: '在以下选项中',
    notIn: '不在以下选项中',
  };
  const funcs = {
    add: '相加',
    sub: '相减',
    mul: '相乘',
    div: '相除',
    months: '相隔完整月数',
    calendarMonths: '跨自然月数',
    days: '相隔天数',
  };
  const actions = {
    set: '直接使用此结果作为绩效系数',
    multiply: '当前系数乘以',
    add: '增加系数',
    subtract: '扣减系数',
    floor: '系数保底至',
    cap: '系数封顶至',
    amount: '单列金额（元）',
  };
  const opts = (choices, sel) =>
    Object.entries(choices)
      .map(
        ([v, n]) =>
          '<option value="' + h(v) + '"' + (String(sel) === v ? ' selected' : '') + '>' + h(n) + '</option>',
      )
      .join('');
  const arr = (x) => Object.fromEntries(x.map((k) => [k, k])),
    sel = (choices, v, attr = '') => '<select ' + attr + '>' + opts(choices, v) + '</select>';
  const label = (n, el) => '<label class="re-label"><span>' + h(n) + '</span>' + el + '</label>';
  const btn = (act, title, index = '', cls = 'pa-btn', off = false) =>
    '<button type="button" class="' +
    cls +
    '" data-re-click="' +
    act +
    '" data-re-i="' +
    h(index) +
    '" ' +
    (off ? 'disabled' : '') +
    '>' +
    h(title) +
    '</button>';
  const table = (head, rows) =>
    '<div class="pa-scroll"><table class="pa-table"><thead><tr>' +
    head.map((n) => '<th scope="col">' + h(n) + '</th>').join('') +
    '</tr></thead><tbody>' +
    (rows.length
      ? rows.map((row) => '<tr>' + row.map((col) => '<td>' + col + '</td>').join('') + '</tr>').join('')
      : '<tr><td class="re-empty" colspan="' + head.length + '">暂无记录</td></tr>') +
    '</tbody></table></div>';
  const section = (title, body, toolbar = '') =>
    '<section class="pa-card"><div class="pa-toolbar"><h2 class="pa-title">' +
    h(title) +
    '</h2><div class="pa-actions">' +
    toolbar +
    '</div></div>' +
    body +
    '</section>';
  const get = (o, p) => p.split('.').reduce((x, k) => x?.[k], o),
    put = (o, p, v) => {
      const a = p.split('.'),
        last = a.pop(),
        parent = a.reduce((x, k) => x[k], o);
      parent[last] = v;
    };
  const bind = (p) => 'data-re-bind="' + h(p) + '"',
    inp = (p, v, t = 'text', extra = '') =>
      '<input ' + bind(p) + ' type="' + t + '" value="' + h(v) + '" ' + extra + '>';
  const branch = () => ({
    id: 'b-' + (globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2)),
    label: '',
    when: { all: [] },
    action: { type: 'set', value: { value: 1 } },
  });
  const cond = () => ({ left: { field: '' }, op: 'eq', right: { value: '' } });
  const blank = (metricId) => ({
    version: 1,
    scope: metricId ? 'metric' : 'total',
    order: 10,
    fields: [],
    branches: [
      metricId
        ? { ...branch(), label: '直接计算', when: null, action: { type: 'set', value: { field: '' } } }
        : { ...branch(), when: { all: [cond()] } },
    ],
    onNoMatch: 'skip',
  });
  const fmerge = (rule) => {
    const rows = new Map(dict().map((f) => [f.key, f]));
    for (const f of rule.fields || []) if (f.key) rows.set(f.key, { ...rows.get(f.key), ...f });
    return [...rows.values()];
  };
  const typeOf = (expr, fs) =>
    expr?.field
      ? fs.find((f) => f.key === expr.field)?.type || 'number'
      : expr?.op
        ? 'number'
        : typeof expr?.value === 'boolean'
          ? 'boolean'
          : !Array.isArray(expr?.value) &&
              typeof expr?.value === 'string' &&
              /^\d{4}-\d\d-\d\d$/.test(expr.value)
            ? 'date'
            : typeof expr?.value === 'string'
              ? 'text'
              : 'number';
  const literalTypes = new WeakMap();
  function display(x, fs) {
    if (x?.reusedFrom) {
      const { reusedFrom, ...inner } = x;
      return '［' + reusedFrom.name + ' V' + reusedFrom.version + '］' + display(inner, fs);
    }
    if (x?.op === 'pending') return x.reason || '未命中，待确认';
    if (x?.field) return fs.find((f) => f.key === x.field)?.label || x.field;
    if (x?.op) {
      const args = (x.args || []).map((v) => display(v, fs));
      if (x.op === 'if')
        return '若（' + readableWhen(x.when, fs) + '），取 ' + args[0] + '，否则取 ' + args[1];
      if (['months', 'days', 'monthIndex', 'calendarMonths'].includes(x.op))
        return (funcs[x.op] || x.op) + '（' + args.join(' 至 ') + '）';
      if (['min', 'max', 'abs'].includes(x.op)) return funcs[x.op] + '（' + args.join('、') + '）';
      return (
        '（' + args.join(' ' + ({ add: '＋', sub: '－', mul: '×', div: '÷' }[x.op] || x.op) + ' ') + '）'
      );
    }
    return Array.isArray(x?.value)
      ? x.value.join('、')
      : x?.value === false
        ? '否'
        : x?.value === true
          ? '是'
          : String(x?.value ?? '未设置');
  }
  function readableWhen(x, fs) {
    if (!x) return '其余情况';
    if (x.all || x.any) return (x.all || x.any).map((t) => readableWhen(t, fs)).join(x.all ? ' 且 ' : ' 或 ');
    return display(x.left, fs) + ' ' + (opNames[x.op] || x.op) + ' ' + display(x.right, fs);
  }
  const range = (r) => (r.effectiveFrom || '未设置') + ' 至 ' + (r.effectiveTo || '长期');
  function describe(r, c) {
    const x = r.rule || blank(r.metricId),
      fs = x.fields || [];
    return (
      '<dl class="re-details">' +
      [
        ['作用对象', r.metricId ? '指标 · ' + (r.metric?.name || metricName(c, r.metricId)) : '最终绩效系数'],
        ['业务范围', [r.biz || '通用', r.scope || '通用', r.jobs?.join('、') || '全部岗位'].join(' / ')],
        ['生效月份', range(r)],
        ['执行顺序', x.order],
        ['未命中处理', x.onNoMatch === 'pending' ? '待业务确认' : '跳过本规则'],
      ]
        .map(([a, b]) => '<div><dt>' + h(a) + '</dt><dd>' + h(b) + '</dd></div>')
        .join('') +
      '</dl>' +
      table(
        ['顺序', '分支', '命中条件', '执行结果'],
        (x.branches || []).map((b, i) => [
          i + 1,
          h(b.label || '分支 ' + (i + 1)),
          h(readableWhen(b.when, fs)),
          h((actions[b.action?.type] || '') + ' ' + display(b.action?.value, fs)),
        ]),
      )
    );
  }
  Object.assign(funcs, {
    monthIndex: '月份序号（当月为 1）',
    min: '取最小值',
    max: '取最大值',
    abs: '取绝对值',
    if: '按条件取值',
  });
  function constant(type) {
    return type === 'number' ? 0 : type === 'boolean' ? false : type === 'list' ? [] : '';
  }
  const operandType = (op, i) =>
    ['months', 'calendarMonths', 'days', 'monthIndex'].includes(op) ? 'date' : 'number';
  const defaultArgs = (op) =>
    Array.from({ length: op === 'abs' ? 1 : 2 }, () => ({ value: constant(operandType(op)) }));
  const arityMore = (op) => ['add', 'mul', 'min', 'max'].includes(op);
  let reusePicker = { path: '', options: [] };
  function exprUI(p, x, fs, { expected = '', field = null, set = false, free = false } = {}) {
    x ||= { value: '' };
    const usesField = Object.hasOwn(x, 'field'),
      actual = usesField ? 'field' : x.op ? 'formula' : 'value';
    const typ = expected || literalTypes.get(x) || typeOf(x, fs),
      choices = set
        ? { value: '多个固定值' }
        : {
            field: '读取业务字段',
            value: '固定值',
            ...(free || ['number', 'date', ''].includes(expected) ? { formula: '计算式' } : {}),
          };
    const mayReuse = !set && (expected === 'number' || free) && window.PerfRuleReuse;
    if (mayReuse) choices.reuse = '复用已发布指标公式';
    if (!(actual in choices)) choices[actual] = actual === 'field' ? '读取业务字段' : '计算式';
    let control = '';
    if (actual === 'field') {
      const fs1 = fs.filter(
        (f) =>
          free ||
          !expected ||
          f.type === expected ||
          (expected === 'text' && f.type === 'enum') ||
          f.key === x.field,
      );
      control = sel(
        {
          '': '请选择字段',
          ...Object.fromEntries(fs1.map((f) => [f.key, f.label + ' · ' + (types[f.type] || '')])),
        },
        x.field,
        'data-re-field="' + p + '"',
      );
    } else if (actual === 'formula' && x.op === 'pending') {
      control = '<small class="pa-note">' + h(x.reason) + '</small>';
    } else if (actual === 'formula') {
      const op = x.op,
        fsUI = sel(funcs, op, 'data-re-func="' + p + '"');
      const args = (x.args || [])
        .map(
          (a, i) =>
            '<div class="re-arg"><span>' +
            (op === 'if'
              ? i
                ? '否则'
                : '满足时'
              : ['days', 'months', 'calendarMonths', 'monthIndex'].includes(op)
                ? i
                  ? '结束日'
                  : '起始日'
                : op === 'div'
                  ? i
                    ? '分母'
                    : '分子'
                  : '第 ' + (i + 1) + ' 项') +
            '</span>' +
            exprUI(p + '.args.' + i, a, fs, { expected: operandType(op, i) }) +
            (arityMore(op) && x.args.length > 2 ? btn('remove-arg', '移除', p + '|' + i, 'pa-link') : '') +
            '</div>',
        )
        .join('');
      control =
        '<div class="re-calc">' +
        fsUI +
        (op === 'if' ? conditionUI(p + '.when', x.when, fs) : '') +
        args +
        (arityMore(op) ? btn('add-arg', '＋ 添加计算项', p, 'pa-link') : '') +
        '</div>';
    } else if (set) {
      const vv = Array.isArray(x.value) ? x.value : [];
      if (field?.options?.length) {
        const items = field.options
          .map(
            (s) =>
              '<option ' + (vv.includes(s) ? 'selected' : '') + ' value="' + h(s) + '">' + h(s) + '</option>',
          )
          .join('');
        control =
          '<select multiple aria-label="可选值" data-re-list="' +
          p +
          '" data-re-type="' +
          h(typ) +
          '">' +
          items +
          '</select>';
      } else
        control =
          '<input data-re-list="' +
          p +
          '" data-re-type="' +
          h(typ) +
          '" aria-label="候选值" placeholder="多个值用顿号分隔" value="' +
          h(vv.join('、')) +
          '">';
    } else if (typ === 'boolean')
      control = sel(
        { true: '是', false: '否' },
        String(x.value),
        'data-re-val="' + p + '" data-re-type="boolean"',
      );
    else if (typ === 'enum' && field?.options?.length)
      control = sel(
        { '': '请选择选项', ...arr(field.options) },
        x.value,
        'data-re-val="' + p + '" data-re-type="text"',
      );
    else {
      const type = typ === 'date' ? 'date' : typ === 'number' ? 'number' : 'text';
      control =
        '<input type="' +
        type +
        '" ' +
        (type === 'number' ? 'step="any"' : '') +
        ' aria-label="固定值" data-re-val="' +
        p +
        '" data-re-type="' +
        h(typ) +
        '" value="' +
        h(x.value) +
        '">';
    }
    if (actual === 'value' && free && !expected && !set)
      control =
        sel(
          { number: '数值', text: '文本', date: '日期', boolean: '是 / 否' },
          typ,
          'aria-label="常量类型" data-re-literal="' + p + '"',
        ) + control;
    const choosing = mayReuse && reusePicker.path === p;
    if (choosing) {
      control = sel(
        {
          '': '请选择来源指标及版本',
          ...Object.fromEntries(
            reusePicker.options.map((v, i) => [
              String(i),
              v.name + ' · V' + v.version + ' · ' + v.effectiveFrom,
            ]),
          ),
        },
        '',
        'aria-label="来源指标及版本" data-re-reuse="' + p + '"',
      );
      if (!reusePicker.options.length)
        control += '<small class="pa-note">当前范围暂无已发布且独立产出数值的其他指标。</small>';
    }
    const ref = x.reusedFrom;
    const note = ref
      ? '<small class="pa-note">公式来源：' + h(ref.name) + ' · V' + h(ref.version) + '（可独立编辑）</small>'
      : '';
    return (
      '<div class="re-expr">' +
      note +
      sel(
        choices,
        choosing ? 'reuse' : actual,
        'aria-label="取值方式" data-re-kind="' + p + '" data-re-type="' + h(typ) + '"',
      ) +
      control +
      '</div>'
    );
  }
  function conditionUI(p, g, fs) {
    if (g?.all || g?.any) {
      const k = g.all ? 'all' : 'any',
        rows = g[k];
      return (
        '<div class="re-group"><div class="re-row">' +
        sel(
          { all: '满足全部条件', any: '满足任一条件' },
          k,
          'aria-label="条件组合" data-re-mode="' + p + '"',
        ) +
        btn('add-cond', '＋ 条件', p, 'pa-link') +
        btn('add-group', '＋ 条件组', p, 'pa-link') +
        '</div>' +
        rows
          .map(
            (v, i) =>
              '<div class="re-cond-wrap">' +
              conditionUI(p + '.' + k + '.' + i, v, fs) +
              btn('remove-cond', '移除条件', p + '|' + i, 'pa-link') +
              '</div>',
          )
          .join('') +
        (!rows.length ? '<p class="pa-note">请添加条件，或将此分支设为“其余情况”。</p>' : '') +
        '</div>'
      );
    }
    g ||= cond();
    const type = literalTypes.get(g.left) || typeOf(g.left, fs),
      f = fs.find((v) => v.key === g.left?.field),
      ops = ['number', 'date'].includes(type)
        ? opNames
        : Object.fromEntries(
            Object.entries(opNames).filter(([key]) => ['eq', 'ne', 'in', 'notIn', g.op].includes(key)),
          );
    return (
      '<div class="re-condition">' +
      exprUI(p + '.left', g.left, fs, { free: true }) +
      sel(ops, g.op, 'aria-label="比较方式" data-re-op="' + p + '"') +
      exprUI(p + '.right', g.right, fs, { expected: type, field: f, set: ['in', 'notIn'].includes(g.op) }) +
      '</div>'
    );
  }
  function fieldsUsed(rule) {
    const keys = new Set();
    function scan(obj) {
      if (!obj || typeof obj !== 'object') return;
      if (obj.field) keys.add(obj.field);
      Object.values(obj).forEach(scan);
    }
    scan(rule.branches);
    return keys;
  }
  function validateUI(r, fs, draft) {
    if (draft) return '';
    if (!r.name?.trim()) return '请填写规则名称。';
    if (!/^\d{4}-\d{2}$/.test(r.effectiveFrom || '')) return '请选择生效起始月。';
    if (r.effectiveTo && r.effectiveTo < r.effectiveFrom) return '终止月不能早于起始月。';
    const x = r.rule;
    if (!Number.isInteger(x.order) || x.order < 0) return '执行顺序须为非负整数。';
    for (let i = 0; i < x.branches.length; i++) {
      const b = x.branches[i];
      if (!b.when && i !== x.branches.length - 1) return '“其余情况”必须放在最后一个分支。';
    }
    for (const k of fieldsUsed(x))
      if (!fs.some((f) => f.key === k)) return '业务字段已移除，请重新选择取值字段。';
    if (!window.PerfRuleEngine?.validate) return '规则校验暂不可用，请刷新后重试。';
    for (const [i, b] of x.branches.entries()) {
      const issue = window.PerfRuleEngine.validate({ ...x, branches: [b] });
      if (issue) return '第 ' + (i + 1) + ' 项「' + (b.label || '计分方式') + '」' + issue;
    }
    return window.PerfRuleEngine.validate(x) || '';
  }
  function findVersions(id) {
    return list()
      .filter((v) => v.id === id)
      .sort((a, b) => b.version - a.version);
  }
  function metricName(c, id) {
    return c.db.metrics?.find((m) => m.id === id)?.name || id;
  }
  function optionsFor(c, field, previous) {
    const xs = (c.people || []).map((p) => p[field]);
    return uniq(['通用', ...xs, previous]);
  }
  function jobsForBusiness(c, biz, previous = []) {
    if (window.PerfMetricBindings) return window.PerfMetricBindings.jobs(c, biz, previous);
    return uniq((c.people || []).filter((p) => !biz || biz === '通用' || p.biz === biz).map((p) => p.job));
  }
  function editor(c, arg = {}) {
    if (typeof arg === 'string') arg = { metricId: arg };
    if (!can(c)) {
      c.toast('当前角色或配置时间不允许编辑规则。');
      return;
    }
    const id =
        arg.ruleId ||
        (!arg.record && arg.metricId ? list().find((v) => v.metricId === arg.metricId)?.id : ''),
      history = id ? findVersions(id) : [],
      loaded =
        arg.record ||
        history.find((v) => (arg.version ? v.version === arg.version : v.status === 'draft')) ||
        history[0];
    const metricId = arg.metricId ?? loaded?.metricId ?? '';
    const metric = c.db.metrics?.find((m) => m.id === metricId) || loaded?.metric;
    const r = {
      name: arg.name || '',
      biz: metric?.biz || '通用',
      scope: metric?.scope || '通用',
      jobs: [...(metric?.jobs || [])],
      effectiveFrom: arg.month || c.month,
      effectiveTo: '',
      ...copy(loaded || {}),
      metricId,
    };
    if (loaded?.status === 'published') {
      r.effectiveFrom = [r.effectiveFrom, arg.month || c.month].filter(Boolean).sort().at(-1);
      if (r.effectiveTo && r.effectiveTo < r.effectiveFrom) r.effectiveTo = '';
    }
    const targetKey = metric?.targetMode === 'fixed' ? '' : metric?.targetKey;
    const canUseBoundRatio =
      metric?.algorithm === '达成率' &&
      metric?.actualKey &&
      (targetKey || (metric.targetMode === 'fixed' && +metric.target > 0));
    r.rule = copy(
      arg.template ||
        r.rule ||
        (canUseBoundRatio &&
          window.PerfMetricBindings?.ratio(
            metric.actualKey,
            targetKey,
            metric.targetMode === 'fixed' ? metric.target : undefined,
          )) ||
        blank(metricId),
    );
    r.rule.scope = metricId ? 'metric' : 'total';
    r.rule.fields ||= [];
    r.rule.branches ||= [];
    const fs = fmerge(r.rule);
    if (!r.rule.branches.length) r.rule.branches.push(branch());
    const knownName =
      c.db.metrics?.find((m) => m.id === metricId)?.name || loaded?.metric?.name || arg.name || metricId;
    if (!r.name && metricId) r.name = knownName + '计分规则';
    let panel,
      saving = false;
    reusePicker = { path: '', options: [] };
    const draw = () => {
      if (reusePicker.path && window.PerfRuleReuse)
        reusePicker.options = window.PerfRuleReuse.choices(list(), r);
      const jobs = jobsForBusiness(c, r.biz, r.jobs),
        fields = fieldsUsed(r.rule);
      const branches = r.rule.branches
        .map((b, i) => {
          const p = 'rule.branches.' + i;
          return (
            '<section class="re-branch"><div class="re-branch-head"><b>分支 ' +
            (i + 1) +
            '</b>' +
            btn('up', '上移', i, 'pa-link', i === 0) +
            btn('down', '下移', i, 'pa-link', i === r.rule.branches.length - 1) +
            btn('del-branch', '删除', i, 'pa-link', r.rule.branches.length === 1) +
            '</div><div class="re-grid">' +
            label(
              '名称（选填）',
              inp(p + '.label', b.label, 'text', 'placeholder="例如：新店开业首月" maxlength="100"'),
            ) +
            label(
              '匹配方式',
              sel(
                {
                  condition: '符合条件时',
                  fallback: r.rule.branches.length === 1 ? '直接计算（无需条件）' : '其余情况（最后执行）',
                },
                b.when ? 'condition' : 'fallback',
                'data-re-match="' + p + '"',
              ),
            ) +
            '</div>' +
            (b.when ? conditionUI(p + '.when', b.when, fs) : '') +
            '<div class="re-action">' +
            (metricId && b.action.type === 'set'
              ? '<strong>本指标的绩效系数取自</strong>'
              : label(
                  '执行结果',
                  sel(
                    metricId
                      ? { [b.action.type]: actions[b.action.type], set: '使用此结果作为本指标系数' }
                      : actions,
                    b.action.type,
                    bind(p + '.action.type'),
                  ),
                )) +
            exprUI(p + '.action.value', b.action.value, fs, { expected: 'number' }) +
            '</div></section>'
          );
        })
        .join('');
      panel.innerHTML =
        '<div class="re-form"><h3>基本信息</h3><div class="re-grid">' +
        label('规则名称', inp('name', r.name, 'text', 'maxlength="120"')) +
        label('作用对象', '<b>' + h(metricId ? '指标 · ' + knownName : '全局 · 最终绩效系数') + '</b>') +
        label('业务线', sel(arr(optionsFor(c, 'biz', r.biz)), r.biz, bind('biz'))) +
        label('组织层级', sel(arr(optionsFor(c, 'scope', r.scope)), r.scope, bind('scope'))) +
        label(
          '适用岗位',
          '<details class="re-jobs"><summary>' +
            h(r.jobs?.join('、') || '全部岗位') +
            '</summary>' +
            jobs
              .map(
                (j) =>
                  '<label><input type="checkbox" data-re-job value="' +
                  h(j) +
                  '" ' +
                  (r.jobs?.includes(j) ? 'checked' : '') +
                  '>' +
                  h(j) +
                  '</label>',
              )
              .join('') +
            '</details>',
        ) +
        label('执行顺序（小值优先）', inp('rule.order', r.rule.order, 'number', 'min="0" step="1"')) +
        label('生效起始月', inp('effectiveFrom', r.effectiveFrom, 'month')) +
        label('生效终止月（可留空）', inp('effectiveTo', r.effectiveTo, 'month')) +
        '</div><h3>计分规则</h3><p class="pa-note">' +
        (metricId
          ? '选择“读取业务字段”，系统会取该考核对象当月的值。选择“计算式”可用实际销量 ÷ 已下发的销量目标计算系数，选择“固定值”则直接使用填写的系数。'
          : '系统按顺序判断条件，采用首个符合条件的结果。“直接使用此结果作为绩效系数”会替换原系数，“系数保底至”会保留较高值。') +
        '</p>' +
        branches +
        btn('add-branch', '＋ 添加分支') +
        (r.rule.branches.some((b) => b.when === null)
          ? ''
          : '<div class="re-grid">' +
            label(
              '所有条件都未满足时',
              sel(
                { skip: '跳过，保持当前结果', pending: '待业务确认，不出结果' },
                r.rule.onNoMatch,
                bind('rule.onNoMatch'),
              ),
            ) +
            '</div>') +
        (fields.size
          ? '<div class="re-used"><b>计分时读取</b> ' +
            h([...fields].map((k) => fs.find((f) => f.key === k)?.label || k).join('、')) +
            '</div>'
          : '') +
        '<p class="pa-note">草稿可随时保存。发布后，生效月份内的方案可使用此版本。</p><p role="alert" class="pa-error"></p><footer class="pa-actions">' +
        btn('cancel', '取消') +
        btn('draft', '保存草稿') +
        btn('publish', '发布版本', '', 'pa-primary') +
        '</footer></div>';
    };
    const update = (el, redraw = false) => {
      const ds = el.dataset;
      const alert = panel.querySelector('[role="alert"]');
      if (alert) alert.textContent = '';
      if (ds.reBind) {
        put(r, ds.reBind, el.type === 'number' ? (el.value === '' ? '' : Number(el.value)) : el.value);
        if (ds.reBind === 'biz' && redraw) {
          const jobs = jobsForBusiness(c, r.biz);
          r.jobs = (r.jobs || []).filter((j) => jobs.includes(j));
          draw();
        } else if (ds.reBind.endsWith('.action.type') && redraw) draw();
      } else if (ds.reVal)
        get(r, ds.reVal).value =
          ds.reType === 'boolean'
            ? el.value === 'true'
            : ds.reType === 'number' && el.value !== ''
              ? Number(el.value)
              : el.value;
      else if (ds.reList) {
        const vs = el.multiple
          ? [...el.selectedOptions].map((o) => o.value)
          : el.value
              .split(/[,，、;；]/)
              .map((v) => v.trim())
              .filter(Boolean);
        get(r, ds.reList).value = vs.map((v) =>
          ds.reType === 'number' && !isNaN(v)
            ? Number(v)
            : ds.reType === 'boolean'
              ? ['是', 'true'].includes(v)
              : v,
        );
      } else if ('reJob' in ds) {
        r.jobs = Array.from(panel.querySelectorAll('[data-re-job]:checked'), (n) => n.value);
        el.closest('details').querySelector('summary').textContent = r.jobs.join('、') || '全部岗位';
      } else if (!redraw) return;
      else if (ds.reMatch) get(r, ds.reMatch).when = el.value === 'fallback' ? null : { all: [cond()] };
      else if (ds.reMode) {
        const g = get(r, ds.reMode);
        put(r, ds.reMode, { [el.value]: g.all || g.any || [] });
      } else if (ds.reOp) {
        const g = get(r, ds.reOp),
          wasSet = ['in', 'notIn'].includes(g.op),
          isSet = ['in', 'notIn'].includes(el.value);
        g.op = el.value;
        if (wasSet !== isSet) g.right = { value: isSet ? [] : constant(typeOf(g.left, fs)) };
      } else if (ds.reFunc) {
        const path = ds.reFunc,
          op = el.value;
        put(r, path, { op, args: defaultArgs(op), ...(op === 'if' ? { when: { all: [cond()] } } : {}) });
      } else if (ds.reLiteral) {
        const x = { value: constant(el.value) };
        literalTypes.set(x, el.value);
        put(r, ds.reLiteral, x);
        if (ds.reLiteral.endsWith('.left')) {
          const g = get(r, ds.reLiteral.slice(0, -5));
          g.op = 'eq';
          g.right = { value: constant(el.value) };
        }
      } else if (ds.reReuse) {
        if (el.value === '') return;
        const v = reusePicker.options[Number(el.value)];
        if (
          !v ||
          !window.PerfRuleReuse.choices(list(), r).some((src) => src.id === v.id && src.version === v.version)
        ) {
          draw();
          return;
        }
        const snap = window.PerfRuleReuse.snapshot(v);
        for (const f of snap.fields) if (!fs.some((item) => item.key === f.key)) fs.push(f);
        put(r, ds.reReuse, snap.expression);
        reusePicker.path = '';
      } else if (ds.reKind && el.value === 'reuse') {
        reusePicker.path = ds.reKind;
        draw();
        return;
      } else if (ds.reKind) {
        reusePicker.path = '';
        const x =
          el.value === 'field'
            ? { field: '' }
            : el.value === 'formula'
              ? { op: 'add', args: defaultArgs('add') }
              : { value: constant(ds.reType) };
        if (el.value === 'value') literalTypes.set(x, ds.reType);
        put(r, ds.reKind, x);
      } else if (ds.reField) {
        get(r, ds.reField).field = el.value;
        if (ds.reField.endsWith('.left')) {
          const parent = get(r, ds.reField.slice(0, -5)),
            type = fs.find((f) => f.key === el.value)?.type;
          if (!['number', 'date'].includes(type) && !['eq', 'ne', 'in', 'notIn'].includes(parent.op))
            parent.op = 'eq';
          if (!parent.right?.field && !parent.right?.op)
            parent.right = { value: ['in', 'notIn'].includes(parent.op) ? [] : constant(type) };
        }
      } else return;
      if (redraw && !ds.reBind && !ds.reVal && !ds.reList && !('reJob' in ds)) draw();
    };
    c.modal(metricId ? '指标计分规则' : '全局规则配置', '<div class="re-root"></div>', (d) => {
      panel = d.querySelector('.re-root');
      draw();
      panel.oninput = (ev) => update(ev.target);
      panel.onchange = (ev) => update(ev.target, true);
      panel.onclick = async (ev) => {
        const b = ev.target.closest('[data-re-click]');
        if (!b || saving) return;
        const act = b.dataset.reClick,
          idx = b.dataset.reI,
          i = Number(idx),
          bs = r.rule.branches;
        if (act === 'cancel') {
          c.close();
          return;
        }
        if (act === 'add-branch') {
          const st = branch();
          st.when.all.push(cond());
          const fi = bs.findIndex((b) => !b.when);
          bs.splice(fi < 0 ? bs.length : fi, 0, st);
        } else if (act === 'del-branch') bs.splice(i, 1);
        else if (act === 'up' && i > 0) [bs[i - 1], bs[i]] = [bs[i], bs[i - 1]];
        else if (act === 'down' && i < bs.length - 1) [bs[i + 1], bs[i]] = [bs[i], bs[i + 1]];
        else if (act === 'add-cond' || act === 'add-group') {
          const g = get(r, idx);
          (g.all || g.any).push(act === 'add-cond' ? cond() : { all: [cond()] });
        } else if (act === 'remove-cond' || act === 'remove-arg') {
          const [path, n] = idx.split('|'),
            g = get(r, path);
          (g.all || g.any || g.args).splice(+n, 1);
        } else if (act === 'add-arg') get(r, idx).args.push({ value: 0 });
        else if (act === 'draft' || act === 'publish') {
          const err = panel.querySelector('[role=alert]');
          try {
            const keys = fieldsUsed(r.rule);
            r.rule.fields = fs.filter((f) => keys.has(f.key)).map(copy);
            if (!can(c)) throw Error('当前角色或配置时间不允许保存。');
            const reason = validateUI(r, fs, act === 'draft');
            if (reason) throw Error(reason);
            saving = true;
            b.disabled = true;
            const record = copy(r);
            if (act === 'publish')
              record.rule.branches.forEach((branch, i) => {
                if (!branch.label?.trim()) branch.label = branch.when ? '条件 ' + (i + 1) : '直接计算';
              });
            const saved = await store().saveRule(record, act === 'publish');
            c.close();
            c.refresh();
            c.toast(act === 'publish' ? '规则版本已发布' : '规则草稿已保存');
            return saved;
          } catch (ex) {
            err.textContent = ex.message || '保存失败，请重试。';
            err.scrollIntoView({ block: 'nearest' });
          } finally {
            saving = false;
            b.disabled = false;
          }
          return;
        } else return;
        draw();
      };
    });
  }
  const ui = {
    tab: 'rules',
    q: '',
    fieldq: '',
    fieldtype: '',
    fieldavailability: '',
    rulepage: 1,
    fieldpage: 1,
    status: '',
  };
  function fieldDetail(c, f) {
    c.modal(
      '字段详情 · ' + f.label,
      '<dl class="re-details">' +
        [
          ['字段标识', f.key],
          ['名称', f.label],
          ['值类型', types[f.type] || f.type],
          ['来源', f.source || '待确认'],
          ['取值粒度', f.grain || '待确认'],
          ['是否有数', f.availability || '未填写'],
          [
            '复用已有字段取值',
            f.bindingKey ? dict().find((y) => y.key === f.bindingKey)?.label || f.bindingKey : '独立字段',
          ],
          ['可选值', f.options?.join('、') || '—'],
        ]
          .map(([k, v]) => '<div><dt>' + h(k) + '</dt><dd>' + h(v) + '</dd></div>')
          .join('') +
        '</dl>',
    );
  }
  function fieldEdit(c, existing) {
    if (!can(c) || existing?.system) {
      c.toast(existing?.system ? '此字段由系统维护。' : '当前不可维护字段。');
      return;
    }
    const x = copy(existing) || {
        key: '',
        label: '',
        type: 'number',
        source: '',
        grain: '',
        availability: '待确认',
        options: [],
      },
      used =
        x.key &&
        (list().some((r) => r.status === 'published' && fieldsUsed(r.rule).has(x.key)) ||
          store()
            .facts?.()
            .some((v) => v.fieldKey === x.key));
    let busy = false;
    c.modal(
      existing ? '编辑业务字段' : '新增业务字段',
      '<form class="re-form"><div class="re-grid">' +
        label(
          '字段名称',
          '<input name="label" maxlength="100" required value="' + h(x.label) + '" autofocus>',
        ) +
        label(
          '数据源字段标识',
          '<input name="key" value="' +
            h(x.key) +
            '" maxlength="100" placeholder="留空可自动生成" ' +
            (existing ? 'readonly' : '') +
            '>',
        ) +
        label('字段类型', sel(types, x.type, 'name="type" ' + (used ? 'disabled' : ''))) +
        label(
          '是否有数',
          sel(
            arr(uniq([x.availability, '是', '否', '待确认', '未填写'])),
            x.availability,
            'name="availability"',
          ),
        ) +
        label(
          '来源系统 / 数据表',
          '<input name="source" value="' +
            h(x.source) +
            '" placeholder="例如：DMS 销量明细" ' +
            (used ? 'readonly' : '') +
            '>',
        ) +
        label(
          '取值粒度',
          '<input name="grain" required list="re-field-grains" value="' +
            h(x.grain) +
            '" placeholder="例如：门店 × 月" ' +
            (used ? 'readonly' : '') +
            '><datalist id="re-field-grains">' +
            ['人员', '门店', '团队', '区域', '考核期', '人员 × 月', '门店 × 月', '区域 × 月']
              .map((v) => '<option value="' + v + '"></option>')
              .join('') +
            '</datalist>',
        ) +
        label(
          '复用已有字段取值（选填）',
          '<select name="bindingKey" ' + (used ? 'disabled' : '') + '></select>',
        ) +
        '</div><label class="re-label" data-re-options><span>可选值（每行一个）</span><textarea rows="4" name="options" ' +
        (used ? 'readonly' : '') +
        '>' +
        h((x.options || []).join('\n')) +
        '</textarea></label>' +
        (used
          ? '<p class="pa-note">该字段已有业务值或已发布版本。若取值口径发生变化，请新增字段，再发布新规则。</p>'
          : '') +
        '<p role="alert" class="pa-error"></p><footer class="pa-actions"><button type="button" data-re-cancel>取消</button><button class="pa-primary">保存字段</button></footer></form>',
      (d) => {
        const f = d.querySelector('form'),
          el = f.elements,
          alias = el.bindingKey;
        const aliasOptions = (selected) => {
          const matches = dict().filter(
            (v) => v.key !== x.key && v.type === el.type.value && v.grain?.trim() === el.grain.value.trim(),
          );
          alias.innerHTML = opts(
            {
              '': '独立取值（不复用）',
              ...Object.fromEntries(matches.map((v) => [v.key, v.label + ' · ' + (v.source || '待确认')])),
            },
            selected || '',
          );
          el.source.required = !alias.value;
        };
        const sync = () => {
          d.querySelector('[data-re-options]').hidden = el.type.value !== 'enum';
          aliasOptions(alias.value);
        };
        sync();
        aliasOptions(x.bindingKey);
        el.type.onchange = sync;
        el.grain.oninput = sync;
        alias.onchange = () => {
          const linked = dict().find((v) => v.key === alias.value);
          el.source.required = !linked;
          if (linked && !el.source.value.trim()) el.source.value = linked.source || '';
          if (linked?.type === 'enum' && !el.options.value.trim())
            el.options.value = (linked.options || []).join('\n');
        };
        d.querySelector('[data-re-cancel]').onclick = c.close;
        f.onsubmit = async (ev) => {
          ev.preventDefault();
          if (busy) return;
          const err = d.querySelector('[role=alert]'),
            ok = f.querySelector('.pa-primary');
          try {
            if (!can(c)) throw Error('当前不可维护字段。');
            const key =
                el.key.value.trim() ||
                'field_' + (globalThis.crypto?.randomUUID?.() || String(Date.now())).replaceAll('-', ''),
              options = el.options.value
                .split(/[\n、，,]/)
                .map((v) => v.trim())
                .filter(Boolean),
              name = el.label.value.trim();
            const linked = dict().find((v) => v.key === alias.value),
              source = el.source.value.trim() || linked?.source || '';
            if (!name || (!source && !linked) || !el.grain.value.trim())
              throw Error('请填写字段名称、来源和取值粒度。');
            if (!existing && dict().some((y) => y.key === key)) throw Error('该字段标识已存在。');
            if (
              !existing &&
              dict().some((y) => y.label === name && y.source === source && y.grain === el.grain.value.trim())
            )
              throw Error('相同来源及粒度的同名字段已存在。');
            if (el.type.value === 'enum' && (!options.length || uniq(options).length !== options.length))
              throw Error('可选值不能为空或重复。');
            const v = {
              ...x,
              key,
              label: name,
              type: el.type.value,
              source,
              grain: el.grain.value.trim(),
              availability: el.availability.value,
              bindingKey: alias.value,
              ...(el.type.value === 'enum' ? { options } : {}),
            };
            if (el.type.value !== 'enum') delete v.options;
            busy = true;
            ok.disabled = true;
            await store().saveField(v);
            c.close();
            c.refresh();
            c.toast('业务字段已保存');
          } catch (ex) {
            err.textContent = ex.message || '字段保存失败。';
          } finally {
            busy = false;
            ok.disabled = false;
          }
        };
      },
    );
  }
  function showVersion(c, r) {
    c.modal(
      '规则明细 · ' + (r.name || '未命名草稿'),
      describe(r, c) +
        (r.rule.fields?.length
          ? '<h3>计算使用的业务字段</h3>' +
            table(
              ['字段', '类型', '来源', '粒度'],
              r.rule.fields.map((f) => [
                h(f.label),
                h(types[f.type]),
                h(f.source || '待确认'),
                h(f.grain || '待确认'),
              ]),
            )
          : '') +
        '<p class="pa-note">版本 V' +
        h(r.version) +
        ' · ' +
        (r.status === 'published' ? '已发布' : '草稿') +
        ' · ' +
        h(r.updatedAt || '') +
        '</p>',
    );
  }
  function history(c, id) {
    const rows = findVersions(id);
    c.modal(
      '规则历史 · ' + (rows[0]?.name || '未命名草稿'),
      table(
        ['版本', '状态', '生效月份', '更新时间', '操作'],
        rows.map((v, i) => [
          'V' + h(v.version),
          v.status === 'published' ? '已发布' : '草稿',
          h(range(v)),
          h(v.updatedAt || '—'),
          btn('view', '查看', i, 'pa-link'),
        ]),
      ),
      (d) => {
        d.querySelectorAll('[data-re-click="view"]').forEach(
          (el) => (el.onclick = () => showVersion(c, rows[+el.dataset.reI])),
        );
      },
    );
  }
  function fieldRows(rows, edit) {
    return table(
      ['字段名称', '类型', '来源', '取值粒度', '是否有数', '操作'],
      rows.map((f) => [
        h(f.label),
        h(types[f.type] || f.type),
        h(f.source || '待确认'),
        h(f.grain || '待确认'),
        h(f.availability || '未填写'),
        btn('field-view', '详情', f.key, 'pa-link') +
          (edit && !f.system ? btn('field-edit', '编辑', f.key, 'pa-link') : ''),
      ]),
    );
  }
  function fieldPanel(c) {
    const all = dict();
    const fl = all.filter(
      (f) =>
        (!ui.fieldq ||
          [f.key, f.label, f.source, f.grain].some((v) =>
            String(v || '')
              .toLowerCase()
              .includes(ui.fieldq.toLowerCase()),
          )) &&
        (!ui.fieldtype || ui.fieldtype === f.type) &&
        (!ui.fieldavailability || ui.fieldavailability === (f.availability || '未填写')),
    );
    const { rows, footer } = paginate(fl, 'fieldpage');
    return (
      section(
        '字段筛选',
        '<form class="pa-filters" data-re-ff>' +
          label(
            '关键词',
            '<input name="q" value="' + h(ui.fieldq) + '" placeholder="字段名称、来源或粒度">',
          ) +
          label('类型', sel({ '': '全部', ...types }, ui.fieldtype, 'name="fieldtype"')) +
          label(
            '是否有数',
            sel(
              { '': '全部', ...arr(uniq(all.map((f) => f.availability || '未填写'))) },
              ui.fieldavailability,
              'name="availability"',
            ),
          ) +
          '<div class="pa-actions">' +
          btn('field-reset', '重置') +
          '<button class="pa-primary">查询</button></div></form>',
      ) +
      section(
        '业务字段',
        '<p class="pa-note">“是否有数”沿用资料中的标注；本期是否收到业务值，请到过程跟踪核对。</p>' +
          fieldRows(rows, can(c)) +
          footer,
        can(c) ? btn('field-add', '＋ 新增字段', '', 'pa-primary') : '',
      )
    );
  }
  function paginate(all, k) {
    const max = Math.max(1, Math.ceil(all.length / 12));
    ui[k] = Math.min(max, Math.max(1, ui[k]));
    return {
      rows: all.slice((ui[k] - 1) * 12, ui[k] * 12),
      footer:
        '<div class="pa-actions re-page"><small>共 ' +
        all.length +
        ' 条 · 每页 12 条</small>' +
        btn(k + '-prev', '上一页', '', 'pa-btn', ui[k] === 1) +
        '<span>' +
        ui[k] +
        ' / ' +
        max +
        '</span>' +
        btn(k + '-next', '下一页', '', 'pa-btn', ui[k] === max) +
        '</div>',
    };
  }
  function libraryPanel(c) {
    const records = list(),
      newest = new Map();
    for (const r of records) {
      if (!newest.has(r.id) || newest.get(r.id).version <= r.version) newest.set(r.id, r);
    }
    const filtered = [...newest.values()]
      .filter(
        (r) =>
          (!ui.q || [r.name, metricName(c, r.metricId)].some((v) => String(v || '').includes(ui.q))) &&
          (!ui.status || r.status === ui.status),
      )
      .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''), 'zh-CN'));
    const { rows, footer } = paginate(filtered, 'rulepage');
    return (
      section(
        '规则筛选',
        '<form class="pa-filters" data-re-rf>' +
          label('规则或指标', '<input name="q" value="' + h(ui.q) + '" placeholder="输入规则或指标名称">') +
          label(
            '最新版本状态',
            sel({ '': '全部', draft: '草稿', published: '已发布' }, ui.status, 'name="status"'),
          ) +
          '<div class="pa-actions">' +
          btn('rule-reset', '重置') +
          '<button class="pa-primary">查询</button></div></form>',
      ) +
      section(
        '规则版本（所有月份）',
        table(
          ['规则名称', '作用对象', '组织范围', '生效月份', '执行顺序', '最新版本', '状态', '操作'],
          rows.map((r) => [
            h(r.name || '未命名草稿'),
            h(r.metricId ? metricName(c, r.metricId) : '全局 · 最终绩效系数'),
            h([r.biz, r.scope, r.jobs?.join('、') || '全部岗位'].filter(Boolean).join(' / ')),
            h(range(r)),
            h(r.rule.order),
            'V' + h(r.version),
            r.status === 'published' ? '已发布' : '草稿',
            btn('version-view', '查看', r.id, 'pa-link') +
              btn('history', '历史', r.id, 'pa-link') +
              (can(c) ? btn('edit', r.status === 'published' ? '修订' : '编辑', r.id, 'pa-link') : ''),
          ]),
        ) + footer,
        can(c) ? btn('monthly', '按月保护') + btn('add', '＋ 新建规则', '', 'pa-primary') : '',
      )
    );
  }
  function monthlyProtection(c) {
    const dates = dict().filter((f) => f.type === 'date');
    const choices = Object.fromEntries(dates.map((f) => [f.key, f.label + ' · ' + f.grain]));
    c.modal(
      '按月保护',
      `<form class="re-form"><div class="re-grid">
      ${label('起算日期字段', sel({ '': '请选择日期字段', ...choices }, '', 'name="anchor" required'))}
      ${label('适用业务线', sel(arr(optionsFor(c, 'biz')), '销售', 'name="biz"'))}
      ${label('生效起始月', '<input required name="effective" type="month" value="' + h(c.month) + '">')}
      ${label('计算方式', sel({ floor: '低于保护系数时补足', set: '直接使用当月系数' }, 'floor', 'name="action"'))}
      </div><h3>每月系数</h3><p class="pa-note">起算日期所在的自然月为第 1 月。以下系数可修改，保护期结束后沿用原绩效。</p>
      <div class="re-grid" data-months></div>
      <div class="pa-actions"><button class="pa-btn" type="button" data-plus>增加一个月</button><button class="pa-btn" type="button" data-minus>移除最后一个月</button></div>
      <footer class="pa-actions"><button type="button" data-cancel>取消</button><button class="pa-primary">下一步：编辑规则</button></footer></form>`,
      (d) => {
        const form = d.querySelector('form');
        const months = form.querySelector('[data-months]');
        const minus = form.querySelector('[data-minus]');
        function addMonth(value = '') {
          const n = months.children.length + 1;
          months.insertAdjacentHTML(
            'beforeend',
            label(
              '第 ' + n + ' 月系数',
              '<input required type="number" step="any" name="coefficient" value="' + value + '">',
            ),
          );
          minus.disabled = n === 1;
        }
        addMonth('1.0');
        addMonth('0.85');
        form.querySelector('[data-plus]').onclick = () => {
          addMonth();
          months.lastElementChild.querySelector('input').focus();
        };
        minus.onclick = () => {
          months.lastElementChild.remove();
          minus.disabled = months.children.length === 1;
        };
        form.querySelector('[data-cancel]').onclick = c.close;
        form.onsubmit = (event) => {
          event.preventDefault();
          const data = new FormData(form);
          const anchor = dates.find((f) => f.key === data.get('anchor'));
          if (!anchor) return;
          const rule = blank('');
          rule.branches = data.getAll('coefficient').map((v, i) => ({
            ...branch(),
            label: '第 ' + (i + 1) + ' 月',
            when: {
              all: [
                {
                  left: { op: 'calendarMonths', args: [{ field: anchor.key }, { field: 'periodEnd' }] },
                  op: 'eq',
                  right: { value: i },
                },
              ],
            },
            action: { type: data.get('action'), value: { value: Number(v) } },
          }));
          editor(c, {
            record: {
              name: anchor.label + '分月保护',
              biz: data.get('biz'),
              effectiveFrom: data.get('effective'),
            },
            template: rule,
          });
        };
      },
    );
  }
  function start(c) {
    const ms = c.db.metrics || [];
    c.modal(
      '新建规则',
      '<form class="re-form"><div class="re-grid">' +
        label(
          '规则作用对象',
          sel({ total: '全局 · 最终绩效系数', metric: '单项指标' }, 'total', 'name="scope"'),
        ) +
        label(
          '关联指标',
          sel(
            {
              '': '请选择指标',
              ...Object.fromEntries(ms.map((m) => [m.id, m.name + ' · ' + (m.biz || '通用')])),
            },
            '',
            'name="metricId"',
          ),
        ) +
        '</div><footer class="pa-actions"><button type="button" data-cancel>取消</button><button class="pa-primary">下一步</button></footer></form>',
      (d) => {
        const f = d.querySelector('form'),
          s = f.elements.scope,
          m = f.elements.metricId,
          sync = () => {
            m.closest('label').hidden = s.value === 'total';
            m.required = s.value === 'metric';
          };
        s.onchange = sync;
        sync();
        d.querySelector('[data-cancel]').onclick = c.close;
        f.onsubmit = (ev) => {
          ev.preventDefault();
          editor(c, { metricId: s.value === 'metric' ? m.value : '' });
        };
      },
    );
  }
  function handle(c, act, key) {
    const f = dict().find((x) => x.key === key);
    if (act === 'field-view' && f) return fieldDetail(c, f);
    if (act === 'field-edit' && f) return fieldEdit(c, f);
    if (act === 'field-add') return fieldEdit(c);
    if (act === 'tab') ui.tab = key;
    else if (act === 'field-reset')
      Object.assign(ui, { fieldq: '', fieldtype: '', fieldavailability: '', fieldpage: 1 });
    else if (act === 'rule-reset') Object.assign(ui, { q: '', status: '', rulepage: 1 });
    else if (/^(fieldpage|rulepage)-(prev|next)$/.test(act)) {
      const [k, dir] = act.split('-');
      ui[k] += dir === 'prev' ? -1 : 1;
    } else if (act === 'history') return history(c, key);
    else if (act === 'version-view') return showVersion(c, findVersions(key)[0]);
    else if (act === 'edit') return editor(c, { ruleId: key });
    else if (act === 'monthly' && can(c)) return monthlyProtection(c);
    else if (act === 'add') return start(c);
    else return;
    c.refresh();
  }
  function rulePage(c) {
    const tabs =
      '<nav class="re-tabs" aria-label="规则管理分类">' +
      [
        ['rules', '规则配置'],
        ['fields', '业务字段'],
      ]
        .map(
          ([k, n]) =>
            '<button type="button" data-re-click="tab" data-re-i="' +
            k +
            '" aria-current="' +
            (ui.tab === k ? 'page' : 'false') +
            '">' +
            n +
            '</button>',
        )
        .join('') +
      '</nav>';
    c.on('[data-re-click]', 'click', (_, b) => handle(c, b.dataset.reClick, b.dataset.reI));
    c.on('[data-re-ff]', 'submit', (ev, f) => {
      ev.preventDefault();
      ui.fieldq = f.elements.q.value.trim();
      ui.fieldtype = f.elements.fieldtype.value;
      ui.fieldavailability = f.elements.availability.value;
      ui.fieldpage = 1;
      c.refresh();
    });
    c.on('[data-re-rf]', 'submit', (ev, f) => {
      ev.preventDefault();
      ui.q = f.elements.q.value.trim();
      ui.status = f.elements.status.value;
      ui.rulepage = 1;
      c.refresh();
    });
    return tabs + (ui.tab === 'fields' ? fieldPanel(c) : libraryPanel(c));
  }
  Object.assign(api, {
    open: editor,
    page: rulePage,
    history,
    fields(c) {
      ui.tab = 'fields';
      if (c.go) c.go('rules');
      else c.refresh();
    },
  });
  pages.rules = rulePage;
})();
