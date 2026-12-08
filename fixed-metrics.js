/* The fixed catalogue stores one versioned definition per indicator. Only assignment weights vary. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(root, require('./rule-engine.js'), require('./metric-bindings.js'));
  else root.PerfFixedPool = factory(root, root.PerfRuleEngine);
})(globalThis, function (root, ruleEngine, bindings) {
  'use strict';
  const frontline = '一线（1+N）', regional = '区域中台', common = '通用', base = '基础绩效';
  const exampleMonth = '2026-11';
  const number = n => Number(n.toFixed(4)).toString();
  const field = (key, label, unit, source, type = 'number') => ({ key, label, unit, source, type });
  const scope = (biz, layer, jobs) => ({ biz, scope: layer, jobs });
  const dms = '大数据 · DMS 订单及开票明细', targets = '大数据 · 已下发月度目标';
  const dateOfStore = field('storeOpeningDate', '门店正式开业日期', '日期', '大数据 · 门店档案', 'date');
  const dateOfHire = field('employeeStartDate', '员工入职日期', '日期', '大数据 · 员工档案', 'date');
  const endDate = field('periodEnd', '考核月末日期', '日期', '绩效平台 · 考核月份', 'date');
  const manualField = field('manualScore', '本月已确认评价分', '分', '绩效平台 · 评价办理记录');
  const trainingRules = { kind: 'training', examBase: 0.6, examDeduction: 0.15, videoBase: 0.4, videoDeduction: 0.2 };
  const ratios = (benchmark = 1, cap = null, subset = false) => ({ kind: 'ratio', benchmark, cap, subset });
  const definitions = [
    {
      id: 'fixed-delivery-five-day', name: '5日交付达成率',
      ...scope('交付', frontline, ['全功能交付总监', '集中交付中心A岗交付总监', '交付服务专家', '交付预约专家']),
      definition: '按考核月内开票的订单统计，从大定至开票按对应时限判断。通常为5天，上海12天，调剂车8天，上海调剂车15天。大数据按考核对象归属汇总订单，平台读取同一范围的两项计数。',
      inputs: [field('deliveryTimelyInvoices', '对应时限内开票订单数', '单', dms), field('deliveryMonthlyInvoices', '当月开票订单总数', '单', dms)],
      rule: ratios(0.65, 1.2, true), sample: [15, 20],
    }, {
      id: 'fixed-store-sales', name: '门店月销量达成系数', ...scope('销售', frontline, ['全功能总经理']),
      definition: '统计同一1+N门店当月的开票销量，与销售中心当月下发的滚动目标比较。',
      inputs: [field('sales_S04', '1+N门店当月实际销量', '台', dms), field('sales_S05', '1+N门店月度滚动目标', '台', targets)],
      rule: ratios(1, 2), sample: [94, 100],
    }, {
      id: 'fixed-sales-training', name: '培训基础系数', ...scope('销售', frontline, ['产品专家']),
      definition: '线上考试和视频检核按月合成基础系数。缺考计入未通过次数。视频抽检次数已回传为0时按该项满值计。正式回传字段待接入。',
      inputs: [field('sales_C01', '线上考试未通过或未参考次数', '次', '大数据 · 培训考试'), field('sales_C02', '视频抽检次数', '次', '大数据 · 视频检核'), field('sales_C03', '视频检核不合格次数', '次', '大数据 · 视频检核')],
      rule: trainingRules, sample: [1, 1, 0],
    }, {
      id: 'fixed-person-deliveries', name: '当月个人交付量', ...scope('交付', frontline, ['交付体验专家']),
      definition: '按当月归属本人的交付明细计量，以个人月度标准折算绩效。',
      inputs: [field('personDeliveredUnits', '本人当月交付量', '台', '大数据 · DMS 交付明细')],
      rule: { kind: 'volume', standard: 60, cap: 1.2 }, sample: [54],
    }, {
      id: 'fixed-region-delivery', name: '区域交付目标达成率', ...scope('交付', regional, ['区域交付总监']),
      definition: '以考核月所属大区的实际开票量和同一大区的交付目标计算达成情况。',
      inputs: [field('regionInvoicedUnits', '大区当月开票量', '台', dms), field('regionDeliveryTarget', '大区当月交付目标', '台', targets)],
      rule: ratios(), sample: [90, 100],
    },
    ...[
      ['market-leads', '市场', '活动有效线索达成率', '当月活动有效线索数', '当月活动线索目标', '条', 'demoMarketActual', 'demoMarketTarget'],
      ['service-orders', '售后', '服务工单完成率', '当月已完成工单数', '当月工单目标', '单', 'demoServiceActual', 'demoServiceTarget'],
      ['media-leads', '新媒体', '内容有效线索达成率', '当月内容有效线索数', '当月内容线索目标', '条', 'demoMediaActual', 'demoMediaTarget'],
    ].map(([id, biz, name, actual, target, unit, key, targetKey]) => ({
      id: 'fixed-' + id, name, ...scope(biz, common, []),
      definition: '原型演示口径。按考核对象、月份读取实绩及已经下发的同口径目标。正式适用岗位和数据接口须由业务确认。',
      inputs: [field(key, actual, unit, '大数据 · 业务实绩'), field(targetKey, target, unit, targets)],
      rule: ratios(), sample: [42, 50],
    })),
    {
      id: 'fixed-market-delivery-rate', name: '区域交付完成率', ...scope('市场', regional, ['市场区域运营岗','区域市场总监','城市市场经理']),
      definition: '演示取区域推荐指标「交付完成率」。按考核月汇总区域交付量，与当月区域交付目标比较，指标权重在岗位方案中分配。交付业务来源和目标版本待联调。',
      inputs: [field('regionMarketDelivered','区域月度交付量','台','大数据 · 区域月度交付'),field('regionMarketDeliveryTarget','区域月度交付目标','台',targets)],
      rule: ratios(), sample:[86,100],
    }, {
      id: 'fixed-manual-evaluation', name: '综合行为评价', category: '行为评价', ...scope(common, common, []),
      definition: '按原型演示评分标准，评价办理人根据服务、协作及异常处理记录填写分值和依据，平台读取确认后的分数。',
      inputs: [manualField], manualScore: { min: 0, max: 100, base: null, criteria: '结合服务记录、协作记录及异常处理情况逐项说明评分依据。' },
      rule: { kind: 'manual' }, sample: [86],
    },
    {
      id: 'fixed-demo-penalty', name: '示例 · 服务规范扣罚', category: '扣罚项', ...scope(common, common, []),
      definition: '演示按已确认的服务规范违规事项扣减绩效系数。', condition: '当期存在核实后的服务规范违规事项',
      inputs: [field('penaltyApplied','本期扣罚确认结论','是否','绩效平台 · 扣罚办理记录')], adjustValue: 0.05,
      rule: { kind: 'penalty' }, sample: [true],
    },
    ...[
      ['store', '新店保护', dateOfStore, 'current', [1, 0.85], '2026-10-28'],
      ['employee', '新员工保护', dateOfHire, 'cutoff15', [1, 1], '2026-10-16'],
    ].map(([kind, name, date, start, coefficients, sampleDate]) => ({
      id: 'fixed-' + kind + '-protection', name, category: '保护机制', ...scope('销售', frontline, []),
      definition: '沿用原型的销售保护示例，逐对象读取起算日期，按自然月判断是否命中。适用时对当期绩效系数保底。',
      inputs: [date, endDate], rule: { kind: 'protection' },
      protection: { kind, anchor: date.key, start, months: coefficients.length, action: 'floor', coefficients },
      sample: [sampleDate, '2026-11-30'],
    })),
    {
      id: 'fixed-region-five-day', name: '大定五天交付率（区域）', ...scope('交付', regional, ['区域交付总监']),
      definition: '现有区域资料同时出现按时开票占比及大定至开票的平均周期。需确认各区域适用的算法、统计范围及折分规则。',
      inputs: [], rule: { kind: 'unresolved' }, sample: [],
    },
  ];

  function describe(m) {
    const r = m.rule, labels = m.inputs.map(f => f.label);
    switch (r.kind) {
      case 'ratio': return [labels.join(' ÷ ') + ' × 100%',
        '得分＝达成率' + (r.benchmark !== 1 ? ' ÷ ' + number(r.benchmark * 100) + '%' : '') + ' × 100' + (r.cap === null ? '。' : '，最高 ' + number(r.cap * 100) + ' 分。'), '%'];
      case 'volume': return [labels[0], '得分＝交付量 ÷ ' + r.standard + ' 台 × 100，最高 ' + number(r.cap * 100) + ' 分。', '台'];
      case 'training': return ['考试系数＋视频系数',
        '考试系数＝max(0, ' + r.examBase + '－' + r.examDeduction + '×未通过或未参考次数)。视频系数＝max(0, ' + r.videoBase + '－' + r.videoDeduction + '×不合格次数)。两项相加后按百分制展示。', '系数'];
      case 'penalty': return ['适用时扣减 '+m.adjustValue+'，不适用时扣减 0', '按已确认的扣罚结论执行。', '系数'];
      case 'manual': return [labels[0], '读取确认分（' + m.manualScore.min + '～' + m.manualScore.max + '分），按满分折算单项系数。', '分'];
      case 'protection': {
        const p = m.protection;
        return [labels[0] + (p.start === 'cutoff15' ? '在1～15日时当月起算，16日起次月起算' : '所在月起算') + '，保护 ' + p.months + ' 个自然月',
          p.coefficients.map((n, i) => '第' + (i + 1) + '个月最低 ' + n.toFixed(2)).join('，') + '。保护期外按原绩效。', '系数'];
      }
      default: return ['待业务核对', '计分口径待确认，暂不可下发。', '—'];
    }
  }
  function freeze(value) {
    if (value && typeof value === 'object') {
      Object.values(value).forEach(freeze);
      Object.freeze(value);
    }
    return value;
  }
  const examples = new Map();
  const metrics = freeze(definitions.map(({ sample, ...def }) => {
    const [formula, scoring, unit] = describe(def);
    examples.set(def.id, sample);
    return { category: base, fixedMetric: true, version: 1, ...def, formula, scoring, unit,
      algorithm: def.rule.kind === 'manual' ? '人工评分' : def.rule.kind === 'protection' ? '按月保护' : '固定口径',
      source: [...new Set(def.inputs.map(f => f.source))].join('、') || '取数范围待核实',
      status: def.rule.kind === 'unresolved' ? '待核对' : '可选用' };
  }));
  const businessFields = freeze(metrics.filter(m => m.category === base).flatMap(m => {
    const grain = m.id === 'fixed-store-sales' ? '门店' : m.scope === regional ? '区域' : '人员';
    return m.inputs.map(f => ({...f, type: f.type || 'number', biz: m.biz, grain, availability: '待接入'}));
  }));
  const get = id => metrics.find(m => m.id === id);
  const resolve = m => typeof m === 'string' ? get(m) : m;
  function snapshot(m) { return JSON.parse(JSON.stringify(resolve(m))); }

  // The prototype reads monthly, scoped aggregates; no production DMS or HR connection is implied.
  const samplePeople = {
    E101: { deliveryTimelyInvoices: 13, deliveryMonthlyInvoices: 20 },
    E011: { sales_C01: 0, sales_C02: 1, sales_C03: 0 },
    E004: { demoMarketActual: 42, demoMarketTarget: 50 },
    E121: { personDeliveredUnits: 54 },
  };
  // Older demo receipts support replaying a new plan against raw facts from that month.
  const priorReceipts = {
    '2026-09': { E006: {sales_C01:1, sales_C02:2, sales_C03:1}, E101: {deliveryTimelyInvoices:12, deliveryMonthlyInvoices:18} },
    '2026-10': { E006: {sales_C01:0, sales_C02:0, sales_C03:0}, E101: {deliveryTimelyInvoices:14, deliveryMonthlyInvoices:20} },
  };
  // Frozen demo results for the delivery example. The historical plan used a 70% standard.
  // September: (12/18)/70%; October: (14/20)/70%. These are independent of the editable draft.
  const archivedDeliveryExample = { '2026-09':0.9524, '2026-10':1 };
  function archivedTrialExample(month, person) {
    if (person.id !== 'E101' || person.name !== '示例交付专家' || person.job !== '交付服务专家' ||
        person.biz !== '交付' || person.scope !== '一线（1+N）' || person.org !== '华东大区' ||
        !['示范一店', '华东大区 · 示范一店'].includes(person.store) || !Object.hasOwn(archivedDeliveryExample,month)) return null;
    return {previous:archivedDeliveryExample[month],source:'演示归档 · 5日交付达成率，历史标准 70%'};
  }
  function monthEnd(month) {
    const [year, n] = month.split('-').map(Number);
    return new Date(Date.UTC(year, n, 0)).toISOString().slice(0, 10);
  }
  function periodValues(month, person) {
    const actual = (bindings || root.PerfMetricBindings)?.values(month, person) || {};
    return { ...(month === exampleMonth ? samplePeople[person.id] : priorReceipts[month]?.[person.id]), ...actual, periodEnd: monthEnd(month) };
  }
  const validNumber = v => (typeof v === 'number' || (typeof v === 'string' && !!v.trim())) && Number.isFinite(Number(v));
  function inputsFor(m, values, manual) {
    return m.inputs.map(f => ({ ...f, value: (f.key === 'manualScore' ? manual?.score : f.key === 'penaltyApplied' ? manual?.apply : values[f.key]) ?? null }));
  }
  function protectionResult(m, values) {
    const engine = ruleEngine || root.PerfRuleEngine;
    const compiled = engine.protectionRule(m.protection, m.inputs);
    const result = engine.evaluate(compiled, values, { coefficient: 0, amount: 0 });
    return { ...result, branch: result.trace?.find(row => row.matched) };
  }
  function evaluate(m, values, manual) {
    const r = m.rule, inputs = inputsFor(m, values, manual);
    const out = { inputs, actual: null, target: null, coefficient: null, score: null, actualText: '—', targetText: '—', scoreText: '—', substitution: '', reason: '', status: '待取数' };
    const skip = (status, reason) => ({ ...out, status, reason });
    if (r.kind === 'penalty') {
      if (typeof manual?.apply !== 'boolean') return skip('待确认扣罚','等待扣罚确认结论。');
      return {...out,status:'已计算',actual:manual.apply,actualText:manual.apply ? '适用' : '不适用',substitution:manual.apply ? '扣减系数 '+m.adjustValue : '不扣减'};
    }
    if (r.kind === 'unresolved') return skip('待核对', m.definition);
    const missing = inputs.filter(f => f.value === null || f.value === undefined || (typeof f.value === 'string' && !f.value.trim()));
    if (missing.length) return skip(r.kind === 'manual' ? '待人工评价' : '待取数', r.kind === 'manual' ? '等待评价办理人确认分值。' : '缺少取值：' + missing.map(f => f.label).join('、'));
    if (r.kind === 'protection') {
      const result = protectionResult(m, values);
      if (result.status === 'skipped') return { ...skip('未命中', '该考核月位于保护期外，沿用原绩效。'), evaluation: result };
      if (result.status !== 'applied') return skip('待核对', result.reason || '起算日期无效');
      const hit = result.branch;
      return { ...out, evaluation: result, status: '命中保护', actualText: hit.label, targetText: '最低系数 ' + hit.operand.toFixed(2),
        substitution: inputs[0].value + ' · ' + hit.label + ' · 原绩效系数低于 ' + hit.operand.toFixed(2) + ' 时补足至该值。', floor: hit.operand };
    }
    if (inputs.some(f => !validNumber(f.value) || Number(f.value) < 0))
      return skip('待核对', '回传数值无效，请核对来源记录。');
    const ns = inputs.map(f => Number(f.value)), [a,b,c] = ns;
    if (inputs.some((f,i) => ['单','台','条','次'].includes(f.unit) && !Number.isSafeInteger(ns[i])))
      return skip('待核对', '计数须为非负整数。');
    let ratio, expression;
    switch (r.kind) {
      case 'ratio': {
        if (b === 0) return skip('待核对', inputs[1].label + '为0，无法计算比率。');
        if (r.subset && a > b) return skip('待核对', '按时开票订单数超过当月开票订单总数。');
        const actual = a / b;
        ratio = actual / r.benchmark;
        out.actual = actual * 100; out.actualText = number(out.actual) + '%';
        out.target = r.benchmark * 100; out.targetText = number(out.target) + '%';
        expression = a + ' ÷ ' + b + ' ＝ ' + out.actualText + '，' + out.actualText + ' ÷ ' + out.targetText + ' × 100 ＝ ' + number(ratio * 100) + ' 分';
        break;
      }
      case 'volume':
        ratio = a / r.standard; out.actual = a; out.actualText = a + ' 台'; out.target = r.standard; out.targetText = r.standard + ' 台';
        expression = a + ' ÷ ' + r.standard + ' × 100 ＝ ' + number(ratio * 100) + ' 分'; break;
      case 'training': {
        if (c > b) return skip('待核对', '视频不合格次数超过抽检次数。');
        const exam = Math.max(0, r.examBase - r.examDeduction * a), video = Math.max(0, r.videoBase - r.videoDeduction * c);
        ratio = exam + video; out.actual = ratio; out.actualText = number(ratio);
        expression = '考试 ' + number(exam) + ' ＋ 视频 ' + number(video) + ' ＝ ' + number(ratio); break;
      }
      case 'manual':
        if (a < m.manualScore.min || a > m.manualScore.max) return skip('待核对', '确认分值超出该指标评分范围。');
        ratio = a / m.manualScore.max; out.actual = a; out.actualText = a + ' 分'; out.target = m.manualScore.max; out.targetText = m.manualScore.max + ' 分';
        expression = a + ' ÷ ' + m.manualScore.max + ' ＝ ' + number(ratio); break;
      default: return skip('待核对', '未识别的固定口径版本。');
    }
    const capped = r.cap != null && ratio > r.cap;
    out.coefficient = capped ? r.cap : ratio; out.score = out.coefficient * 100;
    out.scoreText = number(out.score) + ' 分'; out.substitution = expression + (capped ? '，封顶后 ' + out.scoreText : '');
    out.status = '已计算'; return out;
  }
  function calculate(metric, { month, person, values, manual } = {}) {
    const m = resolve(metric);
    if (!m) throw Error('未知固定指标');
    if (!person || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month || ''))
      return { ...evaluate(m, {}, null), status: '待核对', reason: '缺少有效的考核月份或考核对象。' };
    if ((m.biz !== common && m.biz !== person.biz) || (m.scope !== common && m.scope !== person.scope) || (m.jobs.length && !m.jobs.includes(person.job)))
      return { ...evaluate(m, {}, null), status: '不适用', reason: '当前岗位或业务线不在指标适用范围。' };
    const readings = values === undefined ? periodValues(month, person) : { ...values, periodEnd: monthEnd(month) };
    return evaluate(m, readings, manual);
  }
  function example(metric) {
    const m = resolve(metric), sample = examples.get(m.id) || [];
    const values = Object.fromEntries(m.inputs.map((f,i) => [f.key, sample[i]]));
    return { ...evaluate(m, values, { score: values.manualScore, apply: values.penaltyApplied }), exampleLabel: '匿名口径示例', period: exampleMonth };
  }
  return { metrics, businessFields, archivedTrialExample, list: () => metrics, get, snapshot, example, calculate };
});
