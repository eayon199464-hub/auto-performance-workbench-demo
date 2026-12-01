/* Fictional examples for the public demo. Amounts are in yuan, separate from performance scores. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PerfCommissionPool = factory();
})(globalThis, function () {
  'use strict';

  const examples = [
    {
      id: 'commission-store-team',
      name: '店长团队销售提成',
      jobs: ['全功能销售总监', '空间店长', '展厅店长'],
      definition: '演示口径。按考核月汇总归属本店的有效交付记录，每台按模拟单价计提。',
      formula: '当月本店有效交付量 × 37 元/台（演示单价）',
    },
    {
      id: 'commission-sales-team',
      name: '销售主管团队提成',
      jobs: ['销售主管'],
      definition: '演示口径。汇总当月归属本组成员的有效交付记录，主管个人已计提的交付记录从小组合计中扣除。',
      formula: '（当月小组有效交付量 − 其中主管已计个人提成的交付量）× 29 元/台（演示单价）',
    },
    {
      id: 'commission-personal-sales',
      name: '个人销售提成',
      jobs: ['销售主管', '产品专家'],
      definition: '演示口径。按考核月汇总归属本人的有效交付记录，同一交付记录按订单归属计提一次。',
      formula: '当月归属本人的有效交付量 × 113 元/台（演示单价）',
    },
    {
      id: 'commission-invited-test-drives',
      name: '电销邀约试驾提成',
      effectiveFrom: '2026-10',
      effectiveTo: '2026-11',
      jobs: ['电销专员'],
      definition: '演示口径。按当月完成试驾且邀约归属本人的线索计提。按线索去重，一条线索重复试驾计一次。',
      formula: '当月本人邀约且完成试驾的线索数 × 17 元/条（演示单价）',
    },
  ];

  function list() {
    return examples.map(item => ({
      effectiveFrom: '2026-11',
      effectiveTo: '2026-12',
      ...item,
      jobs: [...item.jobs],
      category: '提成',
      biz: '销售',
      scope: '一线（1+N）',
      status: '可选用',
      version: 1,
      unit: '元',
    }));
  }

  function forPlan(month, assignment) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || !assignment) return [];
    return list().filter(m => m.effectiveFrom <= month && month <= m.effectiveTo &&
      m.biz === assignment.biz && m.scope === assignment.scope && m.jobs.includes(assignment.job));
  }

  return {list, forPlan};
});
