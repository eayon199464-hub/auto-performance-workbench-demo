/* Rule facts are shared at the source field's grain. Published results retain their own evidence. */
(() => {
  'use strict';
  const api = () => window.PerfRuleStore || window.PerfFixedFacts,
    h = (v) =>
      String(v ?? '').replace(
        /[&<>"']/g,
        (k) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[k],
      );
  const view = (v) => (v == null || v === '' ? '待回传' : v === true ? '是' : v === false ? '否' : String(v));
  function source(field, dict) {
    let f = { ...dict.get(field.key), ...field };
    const seen = new Set();
    while (f.bindingKey && !seen.has(f.key)) {
      seen.add(f.key);
      const ref = dict.get(f.bindingKey);
      if (!ref) return { ...f, system: true };
      f = ref;
    }
    return f;
  }
  function rows(c, x, rules) {
    const s = api();
    if (!s) return [];
    const dict = new Map(s.fields().map((f) => [f.key, f])),
      out = new Map();
    for (const rule of rules)
      for (const item of rule.fields || []) {
        const f = source(item.field, dict);
        if (out.has(item.field.key)) continue;
        const subject = s.subject(f, x.p),
          fact = s.facts().find((v) => v.period === c.month && v.subject === subject && v.fieldKey === f.key),
          change = fact?.changes.find((z) => ['待审批', '待回传'].includes(z.status));
        out.set(item.field.key, {
          f,
          alias: f.key !== item.field.key ? item.field.label : null,
          subject,
          fact,
          change,
          value: item.value,
        });
      }
    return [...out.values()];
  }
  function actions(c, x, mode, row) {
    const { f, subject, fact, change } = row;
    if (mode !== 'tracking' || x.r.state === '已归档' || f.system || !subject || ['1线员工', '小区'].includes(c.role))
      return [];
    const hr = c.role === '后台HRBP';
    if (change)
      return !hr
        ? []
        : change.status === '待审批'
          ? [
              ['approve', '登记模拟通过回执'],
              ['reject', '登记模拟驳回回执'],
            ]
          : [['return', '模拟大数据回传']];
    if (fact && ['后台HRBP','后台业务老师','区域总','1+N店长'].includes(c.role)) return [['request', '登记 VHOME 更正', !c.isOpen('correction')]];
    if (!fact && hr && row.value != null) return [['initial', '模拟登记现有回传', !c.isOpen('data')]];
    return [];
  }
  function panel(c, x, mode, rules) {
    const list = rows(c, x, rules);
    if (!list.length) return '';
    return (
      '<h3>取值明细</h3><div class="pa-scroll"><table class="pa-table"><thead><tr>' +
      ['业务字段', '数据来源', '取值对象', '当期字段值', '取数或更正记录', '操作']
        .map((t) => '<th scope="col">' + t + '</th>')
        .join('') +
      '</tr></thead><tbody>' +
      list
        .map(
          (r, i) =>
            '<tr>' +
            [
              h(r.alias ? r.alias + '（取自：' + r.f.label + '）' : r.f.label || r.f.key),
              h(r.f.source || '来源待确认'),
              h([r.f.grain || '待确认', r.subject || '未关联对象'].join(' · ')),
              h(view(r.value)),
              h(
                r.f.system
                  ? '考核期上下文'
                  : (r.fact?.changes || [])
                      .slice(-3)
                      .map((v) =>
                        [v.ref, v.status, view(v.old) + ' → ' + view(v.value), v.receiptRef, v.returnRef]
                          .filter(Boolean)
                          .join(' · '),
                      )
                      .join('；') ||
                      r.fact?.sourceRef ||
                      (r.f.demo && r.value != null ? '演示回传' : '—'),
              ),
              actions(c, x, mode, r)
                .map(
                  ([phase, title, disabled]) =>
                    `<button class="pa-link" type="button" data-rule-input="${i}" data-phase="${phase}" ${disabled ? 'disabled' : ''}>${title}</button>`,
                )
                .join(' ') || '—',
            ]
              .map((v) => '<td>' + v + '</td>')
              .join('') +
            '</tr>',
        )
        .join('') +
      '</tbody></table></div>'
    );
  }
  function control(f) {
    const sel = (opts) =>
      '<select name="value" required><option value="">请选择</option>' +
      opts.map(([v, l]) => `<option value="${h(v)}">${h(l)}</option>`).join('') +
      '</select>';
    if (f.type === 'boolean')
      return sel([
        ['true', '是'],
        ['false', '否'],
      ]);
    if (f.type === 'enum') return sel(f.options.map((v) => [v, v]));
    return `<input required name="value" type="${f.type === 'date' ? 'date' : f.type === 'number' ? 'number' : 'text'}" ${f.type === 'number' ? 'step="any"' : ''}>`;
  }
  function reopen(c, r) {
    for (const [key, rec] of Object.entries(c.db.resultCases || {})) {
      let k;
      try {
        k = JSON.parse(key);
      } catch {
        continue;
      }
      if (k[0] !== c.month || !['已核对', '已发布'].includes(rec.state)) continue;
      const p = c.people.find((x) => x.id === k[3]);
      if (
        !p ||
        api().subject(r.f, p) !== r.subject ||
        !rec.calculationSnapshot?.rules?.some((rule) =>
          rule.fields?.some(
            (v) =>
              source(
                v.field,
                new Map(
                  api()
                    .fields()
                    .map((f) => [f.key, f]),
                ),
              ).key === r.f.key,
          ),
        )
      )
        continue;
      rec.state = '待月结';
      delete rec.calculationSnapshot; delete rec.cashFreeze; delete rec.cashItems;
      delete rec.confirmed;
      delete rec.published;
      rec.log.unshift({
        role: c.role,
        at: new Date().toLocaleString('zh-CN'),
        text: `${r.f.label}经 VHOME 更正并收到大数据回传，重新核对。`,
      });
    }
  }
  function bind(c, d, x, mode, rules, back) {
    const list = rows(c, x, rules);
    for (const b of d.querySelectorAll('[data-rule-input]'))
      b.onclick = () => {
        const r = list[+b.dataset.ruleInput],
          phase = b.dataset.phase,
          match = () =>
            actions(c, x, mode, rows(c, x, rules).find((y) => y.f.key === r.f.key) || r).find(
              (a) => a[0] === phase && !a[2],
            );
        if (!match()) return;
        const lockedRef = r.change?.ref || '';
        c.modal(
          match()[1],
          `<form><p class="pa-note">${h(r.f.label)} · ${h(r.subject)} · ${h(c.month)}。${phase === 'request' ? '收到 VHOME 通过回执和一致的大数据回传后才更新。' : '此操作仅记录演示数据。'}</p><div class="pa-form-grid">${phase === 'request' ? `<label>申请更正值${control(r.f)}</label>` : phase === 'return' ? `<label>模拟回传值<output>${h(view(r.change.value))}</output></label>` : ''}<label>${phase === 'initial' ? '原值回传批次' : 'VHOME 单号'}<input required name="ref" maxlength="100" ${lockedRef ? 'readonly' : ''} value="${h(lockedRef)}"></label>${['approve', 'reject', 'return'].includes(phase) ? `<label>${phase === 'return' ? '回传批次' : 'VHOME 回执编号'}<input required maxlength="100" name="receipt"></label>` : ''}</div><p role="alert"></p><footer class="pa-actions"><button type="button" data-back>取消</button><button type="submit" class="pa-primary">确认登记</button></footer></form>`,
          (dlg) => {
            dlg.querySelector('[data-back]').onclick = back;
            dlg.querySelector('form').onsubmit = async (ev) => {
              ev.preventDefault();
              const btn = dlg.querySelector('[type=submit]'),
                data = Object.fromEntries(new FormData(ev.currentTarget));
              btn.disabled = true;
              try {
                if (!match()) throw Error('办理状态已变化，请重新打开明细');
                if (!data.ref?.trim() || ('receipt' in data && !data.receipt.trim()))
                  throw Error('请填写有效的来源批次或流程凭据');
                await api().saveFact({
                  period: c.month,
                  fieldKey: r.f.key,
                  subject: r.subject,
                  phase,
                  ref: data.ref.trim(),
                  value: phase === 'return' ? r.change.value : phase === 'initial' ? r.value : data.value,
                  sourceRef: data.receipt?.trim() || data.ref.trim(),
                });
                if (phase === 'return') reopen(c, r);
                x.r.log.unshift({
                  at: new Date().toLocaleString('zh-CN'),
                  role: c.role,
                  text: `${r.f.label} · ${b.textContent} · ${data.ref}${data.receipt ? ' · ' + data.receipt : ''}`,
                });
                c.save();
                c.close();
                c.refresh();
              } catch (err) {
                dlg.querySelector('[role=alert]').textContent = err.message;
                btn.disabled = false;
              }
            };
          },
        );
      };
  }
  function pending(x) {
    if (!api() || !x.period || !x.pl) return false;
    const rules =
      x.r.calculationSnapshot?.rules ||
      [
        ...x.pl.metrics
          .filter((m) => m.customRule || m.ruleRecord)
          .map((m) => m.ruleRecord || api().metricVersion?.(m.id, x.period, x.p)),
        ...(api().globalVersions?.(x.period, x.p) || []),
      ]
        .filter(Boolean)
        .map((v) => ({ fields: v.rule.fields.map((field) => ({ field })) }))
        .concat(
          x.pl.metrics
            .filter((m) => !m.customRule && !m.ruleRecord && m.actualKey)
            .map((m) => ({
              fields: [m.actualKey, m.targetMode === 'field' && m.targetKey]
                .filter(Boolean)
                .map((key) => ({ field: { key } })),
            })),
          x.pl.metrics.filter(m => m.fixedMetric).map(m => ({ fields: (m.inputs || []).map(field => ({ field })) })),
          x.pl.metrics
            .filter((m) => m.category === '保护机制' && m.protection)
            .map((m) => ({ fields: [{ field: { key: m.protection.anchor } }] })),
        );
    const facts = api().facts();
    return rules.some((v) =>
      v.fields?.some(({ field }) => {
        const f = source(
          field,
          new Map(
            api()
              .fields()
              .map((f) => [f.key, f]),
          ),
        );
        return facts.some(
          (a) =>
            a.period === x.period &&
            a.fieldKey === f.key &&
            a.subject === api().subject(f, x.p) &&
            a.changes.some((z) => ['待审批', '待回传'].includes(z.status)),
        );
      }),
    );
  }
  window.PerfRuleFactsUI = { panel, bind, pending };
})();
