/* Compile an independently published indicator into a numeric expression. All
 * conditions, fields and values are copied: subsequent source revisions do
 * not alter the receiving formula or replay whole-plan adjustments. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./rule-engine.js'));
  else root.PerfRuleReuse = factory(root.PerfRuleEngine);
})(globalThis, function (engine) {
  'use strict';
  const clone = (value) => JSON.parse(JSON.stringify(value));
  function numericSource(record) {
    return Boolean(
      record?.status === 'published' &&
        record.metricId &&
        record.rule?.scope === 'metric' &&
        !engine.validate(record.rule) &&
        record.rule.branches.every((b) => b.action.type === 'set'),
    );
  }
  const covers = (a, b) => !a || !b || a === '通用' || b === '通用' || a === b;
  function choices(versions, target) {
    // A later published revision can expire or narrow the rule scope. It must
    // not bring an older superseded version back into effect.
    const latest = new Map();
    for (const v of versions) {
      if (
        v.status !== 'published' ||
        !v.metricId ||
        v.metricId === target.metricId ||
        v.effectiveFrom > target.effectiveFrom
      )
        continue;
      if (!latest.has(v.id) || v.version > latest.get(v.id).version) latest.set(v.id, v);
    }
    return [...latest.values()].filter(
      (v) =>
        numericSource(v) &&
        (!v.effectiveTo || v.effectiveTo >= target.effectiveFrom) &&
        covers(v.biz, target.biz) &&
        covers(v.scope, target.scope) &&
        (!v.jobs?.length || !target.jobs?.length || v.jobs.some((j) => target.jobs.includes(j))),
    );
  }
  function snapshot(v) {
    if (!numericSource(v)) throw Error('只能复用已发布、直接计算数值的指标规则。');
    let expr = {
      op: 'pending',
      args: [],
      reason: '来源指标“' + v.name + '”V' + v.version + '未命中分支，没有可复用的数值。',
    };
    for (const b of [...v.rule.branches].reverse()) {
      const value = clone(b.action.value);
      expr = b.when === null ? value : { op: 'if', when: clone(b.when), args: [value, expr] };
    }
    expr.reusedFrom = { id: v.id, metricId: v.metricId, name: v.name, version: v.version };
    return { expression: expr, fields: clone(v.rule.fields) };
  }
  return { choices, snapshot };
});
