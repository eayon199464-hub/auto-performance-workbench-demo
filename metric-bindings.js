/* Field bindings used by both the performance page and the local calculation service. */
(function (root, create) {
  const api = create(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PerfMetricBindings = api;
})(globalThis, function (root) {
  'use strict';
  const examplePeriod = '2026-11';
  const examplePerson = { id: 'E011', job: '产品专家', biz: '销售', scope: '一线（1+N）' };
  const openingDates = { '华东大区 · 示范一店': '2026-10-28', '华中大区 · 示范一店': '2026-11-03' };
  const startDates = { E001: '2026-11-15', E011: '2026-11-16' };
  const salesKeys = ['demoSalesActual', 'demoSalesTarget'];
  const sourceFields = [
    ['销售', ...salesKeys, '当月实际销量', '当月销量目标', '台'],
    ['交付', 'demoDeliveryActual', 'demoDeliveryTarget', '当月实际交付量', '当月交付目标', '台'],
    ['售后', 'demoServiceActual', 'demoServiceTarget', '当月已完成工单数', '当月工单目标', '单'],
    ['市场', 'demoMarketActual', 'demoMarketTarget', '当月活动有效线索数', '当月活动线索目标', '条'],
    ['新媒体', 'demoMediaActual', 'demoMediaTarget', '当月内容有效线索数', '当月内容线索目标', '条'],
    ['销售', 'demoDealsActual', 'demoDealsTarget', '当月有效成交单数', '当月成交单数目标', '单'],
    ['通用', 'demoVisitsActual', 'demoVisitsTarget', '当月有效回访次数', '当月有效回访目标', '次'],
    ['通用', 'demoOnTimeActual', 'demoOnTimeTarget', '当月按时完成件数', '当月按时完成目标', '件'],
  ].flatMap(([biz, actual, target, actualLabel, targetLabel, unit]) =>
    [
      [actual, actualLabel, '大数据 · 业务实绩'],
      [target, targetLabel, '大数据 · 目标管理'],
    ].map(([key, label, source]) => ({
      key,
      label,
      type: 'number',
      unit,
      grain: '人员',
      source,
      biz,
      demo: true,
      availability: ['销售', '市场', '通用'].includes(biz) ? '有示例回传' : '待接入',
    })),
  );
  function demoValues(period, person) {
    if (!person) return {};
    const values = {};
    if (period === examplePeriod && person.id === examplePerson.id && person.biz === '销售')
      Object.assign(values, {
        demoSalesActual: 120, demoSalesTarget: 100, demoDealsActual: 61, demoDealsTarget: 50,
        demoVisitsActual: 19, demoVisitsTarget: 20, demoOnTimeActual: 18, demoOnTimeTarget: 20,
      });
    if (period === examplePeriod && person.id === 'E004' && person.biz === '市场')
      Object.assign(values, { demoMarketActual: 42, demoMarketTarget: 50 });
    if (period === examplePeriod && person.id === 'E121' && person.biz === '交付')
      Object.assign(values, { demoDeliveryActual: 60, demoDeliveryTarget: 60 });
    if (period === examplePeriod && person.id === 'E122' && person.biz === '市场')
      Object.assign(values, { demoMarketActual: 48, demoMarketTarget: 50 });
    // Synthetic master-data examples. An actual period/subject receipt wins in rule-model.values.
    if (Object.hasOwn(openingDates, person.store)) values.storeOpeningDate = openingDates[person.store];
    if (Object.hasOwn(startDates, person.id)) values.employeeStartDate = startDates[person.id];
    return values;
  }
  function jobs(c, biz, extra = []) {
    const byJob = new Map();
    function add(job, line) {
      if (!job || !line || line === '通用') return;
      if (!byJob.has(job)) byJob.set(job, new Set());
      byJob.get(job).add(line);
    }
    for (const p of c.people || []) add(p.job, p.biz);
    for (const p of root.PFFrontline || []) add(p.job, p.biz);
    for (const entry of root.SalesRuleCatalog?.entries || [])
      for (const job of entry.jobs) add(job, entry.biz);
    // Older saved indicators can refer to jobs that have since left the roster.
    const known = new Set(byJob.keys());
    for (const m of c.db?.metrics || [])
      for (const job of m.jobs || []) {
        if (!known.has(job)) add(job, m.biz || m.business);
      }
    const all = !biz || biz === '通用';
    const options = [...byJob].filter(([, lines]) => all || lines.has(biz)).map(([job]) => job);
    return [...new Set(all ? [...options, ...extra] : options)];
  }
  const store = () => root.PerfRuleStore;
  function numberFields(c, biz) {
    const sales = new Set((root.SalesRuleCatalog?.fields || []).map((f) => f.key));
    return (store()?.fields() || sourceFields).filter((f) => {
      const line = f.biz || (sales.has(f.key) ? '销售' : '通用');
      return f.type === 'number' && (!biz || biz === '通用' || line === '通用' || line === biz);
    });
  }
  function values(period, person) {
    return (store() || root.PerfFixedFacts)?.values(period, person) || demoValues(period, person);
  }
  function preview(c, key, person) {
    const field = (store()?.fields() || sourceFields).find((f) => f.key === key);
    const roster = (c.visiblePeople || c.people || []).filter(
      (p) => !field?.biz || field.biz === '通用' || p.biz === field.biz,
    );
    const readings = () => roster.find((p) => values(c.month, p)[key] != null);
    const p = person || (field && readings()) || roster[0];
    const value = field && p ? values(c.month, p)[key] : null;
    const subject = field && p ? store()?.subject(field, p) || p.id : '';
    return {
      value: value ?? null,
      subject,
      period: c.month,
      source: field?.source || '',
      demo: Boolean(field?.demo),
    };
  }
  function ratio(actualKey, targetKey, fixedTarget) {
    const keys = [...new Set([actualKey, targetKey].filter(Boolean))];
    const fields = store()?.fields() || sourceFields;
    return {
      version: 1,
      scope: 'metric',
      order: 10,
      fields: keys.map((key) => fields.find((f) => f.key === key)).filter(Boolean),
      branches: [
        {
          id: 'attainment',
          label: '按当期达成率计分',
          when: null,
          action: {
            type: 'set',
            value: {
              op: 'div',
              args: [{ field: actualKey }, targetKey ? { field: targetKey } : { value: Number(fixedTarget) }],
            },
          },
        },
      ],
      onNoMatch: 'pending',
    };
  }
  function exampleMetric() {
    return {
      name: '销量目标达成',
      category: '基础绩效',
      biz: '销售',
      scope: '一线（1+N）',
      jobs: ['产品专家'],
      definition: '按产品专家当月实际销量与已下发的个人月度销量目标计算达成率。',
      algorithm: '达成率',
      actualKey: salesKeys[0],
      source: sourceFields[0].label,
      targetKey: salesKeys[1],
      targetMode: 'field',
      standardBinding: true,
    };
  }
  function example(c, useExample) {
    const metric = exampleMetric();
    const inputs = values(examplePeriod, examplePerson);
    const result = root.PerfRuleEngine.evaluate(ratio(...salesKeys), inputs);
    const number = (key) => (inputs[key] == null ? '尚未回传' : c.esc(inputs[key]) + ' 台');
    const coefficient = result.status === 'applied' ? result.coefficient.toFixed(2) : c.esc(result.reason);
    const rows = sourceFields
      .slice(0, 2)
      .map(
        (f) =>
          '<tr><th scope="row">' +
          c.esc(f.label) +
          '</th><td>' +
          c.esc(f.source) +
          '</td><td>' +
          number(f.key) +
          '</td></tr>',
      )
      .join('');
    c.modal(
      '销量目标达成 · 已配置示例',
      '<h3>销售 · 产品专家</h3><p>' +
        c.esc(metric.definition) +
        '</p>' +
        '<p class="pa-note">示例回传记录 · 2026 年 11 月 · 产品专家 E011</p>' +
        '<table class="pa-table"><thead><tr><th>计分字段</th><th>取值来源</th><th>当月回传值</th></tr></thead><tbody>' +
        rows +
        '</tbody></table>' +
        '<h3>指标系数</h3><p>当月实际销量 ÷ 当月销量目标</p><p><strong>' +
        number(salesKeys[0]) +
        ' ÷ ' +
        number(salesKeys[1]) +
        ' = ' +
        coefficient +
        '</strong></p>' +
        '<p class="pa-note">目标管理中已下发的目标随业务值同步。岗位方案按此指标系数和分配的权重计分。</p>' +
        '<footer class="pa-actions"><button type="button" data-close-example>关闭</button>' +
        (typeof useExample === 'function' && c.role === '后台HRBP' && c.isOpen('config')
          ? '<button type="button" class="pa-primary" data-use-example>使用此示例新建指标</button>'
          : '') +
        '</footer>',
      (d) => {
        d.querySelector('[data-close-example]').onclick = c.close;
        const use = d.querySelector('[data-use-example]');
        if (use) use.onclick = useExample;
      },
    );
  }
  // Demonstration of upstream decisions. No monetary policy is calculated by the browser.
  function deductionReturn(month,person){
    if(!person?.id||!/^\d{4}-\d{2}$/.test(month))return;
    const cases={
      E121:{biz:'交付',job:'交付体验专家',rows:[{ref:'D-001',item:'服务规范违规',reason:'当月 1 笔服务规范违规已核实（演示）',hit:true,cents:20000}]},
      E122:{biz:'市场',job:'市场区域运营岗',rows:[{ref:'M-002',item:'业务报送超期',reason:'本月报送超期 1 次（演示）',hit:true,cents:10000}]},
      E004:{biz:'市场',rows:[{ref:'M-004',item:'业务报送超期',reason:'按期完成',hit:false,cents:0}]},
      E011:{biz:'销售',rows:[]},
    };
    const sample=month===examplePeriod?cases[person.id]:null;
    // Demo only. Non-sample employees have an explicit completed empty return.
    const applies=sample&&sample.biz===person.biz&&(!sample.job||sample.job===person.job);
    return {month,employee:person.id,batch:'DEMO-'+month.replace('-',''),state:'已回传',rows:applies?sample.rows:[]};
  }
  return { deductionReturn, sourceFields, demoValues, jobs, numberFields, preview, values, ratio, exampleMetric, example };
});
