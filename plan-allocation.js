/* Group weights belong to their own component. Existing scoring consumes overall weight. */
(() => {
  'use strict';
  const weighted = m => ['基础绩效','行为评价'].includes(m.category);
  const review = m => m.category === '行为评价' &&
    (['fixed-manual-evaluation','demo-behavior'].includes(m.id) || /综合(?:行为)?评价|店长自主评价/.test(m.name || ''));
  const number = value => value != null && String(value).trim() !== '' && Number.isFinite(Number(value));
  const round = value => Math.round(value * 1e8) / 1e8;
  const near = (x,y) => Math.abs(x-y) < 0.000001;
  const overall = (groupWeight, share) => number(groupWeight) && number(share) ? round(+groupWeight * +share / 100) : '';
  function from(plan) {
    if (plan.allocation?.version === 2) return {...plan.allocation};
    const rows = plan.metrics || [];
    const isRegional = plan.scope === '区域中台';
    const legacyLocal = isRegional ? (plan.regionElectives ?? (plan.workflowOwner === '区域总')) : plan.storeElectives;
    const manual = rows.filter(review).reduce((total,m)=>total + Number(m.weight || 0),0);
    const share = legacyLocal ? (isRegional ? 50 : 20) : manual;
    const fixed = new Set(plan.headOfficeItems || []);
    const hasFlexMetric = rows.some(m=>weighted(m) && !review(m) && fixed.size && !fixed.has(m.id));
    const mode = share === 0 ? 'none' : !isRegional || manual && !hasFlexMetric ? 'review' : manual ? 'mixed' : 'metrics';
    return {version:2,fixedShare:100-share,flexShare:share,mode};
  }
  function assign(metrics,plan,allocation) {
    const fixed = new Set(plan.headOfficeItems || []);
    return metrics.map(metric => {
      if (!weighted(metric)) return metric;
      const group = metric.allocationGroup || (review(metric) || fixed.size && !fixed.has(metric.id) ? 'flex' : 'fixed');
      const share = group === 'flex' ? allocation.flexShare : allocation.fixedShare;
      const weight = metric.groupWeight ?? (number(metric.weight) && share > 0 ? round(metric.weight * 100 / share) : '');
      return {...metric,allocationGroup:group, groupWeight:weight, weight:overall(weight,share)};
    });
  }
  function validate(plan,stage='issue') {
    const a = plan.allocation;
    if (!a || ![a.fixedShare,a.flexShare].every(value=>number(value) && value>=0 && value<=100) ||
        !near(Number(a.fixedShare)+Number(a.flexShare),100)) return '固定绩效与「弹性和综合评分」的占比之和须为 100%。';
    const regional = plan.scope === '区域中台';
    const modes = regional ? ['metrics','review','mixed'] : ['review'];
    if (a.flexShare > 0 && !modes.includes(a.mode)) return '请选择适用于该组织的弹性和综合评分方式。';
    const rows = (plan.metrics || []).filter(weighted);
    if (rows.some(m=>!['fixed','flex'].includes(m.allocationGroup))) return '请为计分指标选择所属部分。';
    if (new Set(rows.map(m=>m.id)).size !== rows.length) return '同一指标只能纳入一次。';
    for (const group of ['fixed','flex']) {
      const share = Number(group === 'fixed' ? a.fixedShare : a.flexShare);
      const items = rows.filter(m=>m.allocationGroup === group);
      const name = group === 'fixed' ? '固定绩效' : '弹性和综合评分';
      if (share === 0 && items.length) return name + '占比为 0%，请移除该部分的计分项。';
      if (!share || stage === 'handoff' && group === 'flex') continue;
      if (items.some(m=>!number(m.groupWeight) || +m.groupWeight<=0 || +m.groupWeight>100) ||
          !near(items.reduce((total,m)=>total + Number(m.groupWeight || 0),0),100))
        return name + '的组内权重合计须为 100%，每个选用项的组内权重须大于 0%。';
      if (items.some(m=>!number(m.weight) || !near(+m.weight,overall(m.groupWeight,share)))) return name + '的实际占比与组内权重不一致。';
      const reviews = items.filter(review).length;
      if (group === 'fixed' && reviews) return '综合评分应列入弹性和综合评分。';
      if (group === 'flex' && (reviews>1 || a.mode === 'review' && (reviews!==1 || items.length!==1) ||
          a.mode === 'metrics' && reviews || a.mode === 'mixed' && (reviews!==1 || items.length<2)))
        return '请按选定的评分方式配置弹性指标或综合评分。';
    }
    return '';
  }
  const model = {weighted,review,overall,from,assign,validate};
  if (typeof window !== 'undefined') window.PerfPlanAllocation = model;
  if (typeof module !== 'undefined' && module.exports) module.exports = model;
})();
