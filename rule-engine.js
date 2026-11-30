/* Declarative performance rules. Dates are ISO calendar dates; coefficients are
 * ratios (1.25 = 125%); amounts are separate positive deductions in yuan.
 * No storage, system clock or implicit score cap is used. */
(() => {
  'use strict';

  const types = ['number', 'text', 'enum', 'boolean', 'date'];
  const actions = ['set', 'multiply', 'add', 'subtract', 'floor', 'cap', 'amount'];
  const comparisons = ['eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'in', 'notIn'];
  const dateOps = ['months', 'calendarMonths', 'monthIndex', 'days', 'protectionOffset15'];
  const arithmetic = ['add', 'sub', 'mul', 'div', 'min', 'max', 'abs'];
  const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
  const own = (obj, key) => obj != null && Object.prototype.hasOwnProperty.call(obj, key);
  const text = (value) => typeof value === 'string' && value.trim() !== '';
  const blank = (value) => value == null || (typeof value === 'string' && !value.trim());
  const safeKey = (key) => text(key) && !['__proto__', 'constructor', 'prototype'].includes(key);
  const unique = (items) => [...new Set(items)];

  class RuleError extends Error {
    constructor(status, message, missing = []) {
      super(message);
      this.status = status;
      this.missing = missing;
    }
  }
  function fail(status, reason, missing) {
    throw new RuleError(status, reason, missing);
  }
  function check(ok, message) {
    if (!ok) fail('invalid', message);
  }
  function finite(value) {
    if (!Number.isFinite(value)) fail('error', '计算结果不是有限数值。');
    return value;
  }

  // Strict round trip excludes rollover dates such as 2025-02-29. UTC removes DST.
  function isoDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const d = new Date(value + 'T00:00:00.000Z');
    return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value ? d : null;
  }

  function validateProtection(config, fields) {
    if (!config || !['store', 'employee'].includes(config.kind)) return '请选择新店保护或新员工保护。';
    if (config.anchor === 'periodEnd' || !fields?.some((f) => f.key === config.anchor && f.type === 'date'))
      return '请选择已登记的起算日期字段。';
    if (!['current', 'cutoff15'].includes(config.start)) return '请选择保护起始月规则。';
    if (!Number.isSafeInteger(config.months) || config.months < 1) return '保护月数须为正整数。';
    if (!['floor', 'set'].includes(config.action)) return '请选择保底或固定系数。';
    if (!Array.isArray(config.coefficients) || config.coefficients.length !== config.months)
      return '请为每个保护月填写系数。';
    for (const value of config.coefficients)
      if (!Number.isFinite(value) || value < 0) return '各月保护系数须为非负数。';
    return '';
  }

  // Both protection indicators use zero-based offsets from their chosen starting month.
  // Existing rules retain the original date operators and behaviour.
  function protectionRule(config, fields, order = 10) {
    const invalid = validateProtection(config, fields);
    if (invalid) throw Error(invalid);
    const anchor = fields.find((f) => f.key === config.anchor);
    const offset = {
      op: config.start === 'cutoff15' ? 'protectionOffset15' : 'calendarMonths',
      args: [{ field: anchor.key }, { field: 'periodEnd' }],
    };
    return {
      version: 1,
      scope: 'total',
      order,
      onNoMatch: 'skip',
      fields: [
        { key: anchor.key, label: anchor.label, type: 'date' },
        { key: 'periodEnd', label: '考核月末日期', type: 'date' },
      ],
      branches: config.coefficients.map((value, i) => ({
        id: 'protection-month-' + (i + 1),
        label: '保护期第 ' + (i + 1) + ' 月',
        when: { left: offset, op: 'eq', right: { value: i } },
        action: { type: config.action, value: { value } },
      })),
    };
  }

  function depthCheck(depth) {
    check(depth < 64, '条件或公式嵌套过深。');
  }
  function fieldMap(fields) {
    check(Array.isArray(fields), '请配置规则的取值字段。');
    const map = new Map();
    for (const f of fields) {
      check(object(f) && safeKey(f.key) && types.includes(f.type), '字段名或字段类型无效。');
      check(!map.has(f.key), '规则字段重复：' + f.key);
      check(f.source == null || f.source === '' || safeKey(f.source), '取值来源无效：' + f.key);
      if (f.type === 'enum')
        check(
          Array.isArray(f.options) &&
            f.options.length &&
            f.options.every(text) &&
            f.options.length === unique(f.options).length,
          '枚举选项为空或重复：' + f.key,
        );
      map.set(f.key, f);
    }
    return map;
  }

  function literalType(v) {
    if (Number.isFinite(v)) return 'number';
    if (typeof v === 'string') return 'text';
    if (typeof v === 'boolean') return 'boolean';
    return null;
  }
  const resultType = (t) => (t === 'enum' ? 'text' : t);
  const isDateOperand = (expr, type) => type === 'date' || (text(expr.value) && !!isoDate(expr.value));

  function expressionType(expr, fields, depth = 0) {
    depthCheck(depth);
    check(object(expr), '请填写有效的取值、常量或公式。');
    check(
      ['field', 'value', 'op'].filter((k) => own(expr, k)).length === 1,
      '表达式必须且只能选择一种取值方式。',
    );
    if (own(expr, 'field')) {
      check(text(expr.field), '请选择要读取的业务字段。');
      check(fields.has(expr.field), '未定义字段：' + expr.field);
      return fields.get(expr.field).type;
    }
    if (own(expr, 'value')) {
      const t = literalType(expr.value);
      check(t, '常量只支持有限数值、文本、日期和布尔值。');
      return t;
    }
    const { op, args } = expr;
    if (op === 'pending') {
      check(Array.isArray(args) && !args.length && text(expr.reason), '未出值表达式须说明原因。');
      return 'number';
    }
    check(
      Array.isArray(args) && (arithmetic.includes(op) || dateOps.includes(op) || op === 'if'),
      '未知或不完整的公式：' + op,
    );
    const multi = ['add', 'mul', 'min', 'max'].includes(op);
    check(multi ? args.length >= 2 : args.length === (op === 'abs' ? 1 : 2), '公式参数个数有误：' + op);
    const ts = args.map((a) => expressionType(a, fields, depth + 1));
    if (op === 'if') {
      conditionType(expr.when, fields, depth + 1);
      check(resultType(ts[0]) === resultType(ts[1]), '条件公式的两个结果必须使用相同类型。');
      return ts[0];
    }
    if (dateOps.includes(op))
      check(
        ts.every((t, i) => isDateOperand(args[i], t)),
        '日期公式需要起始日和截止日。',
      );
    else
      check(
        ts.every((t) => t === 'number'),
        '算术公式只能使用数值字段或数值常量。',
      );
    return 'number';
  }

  function conditionType(cond, fields, depth = 0) {
    depthCheck(depth);
    check(object(cond), '请填写有效的判断条件。');
    const forms = ['all', 'any', 'op'].filter((k) => own(cond, k));
    check(forms.length === 1, '一个条件只能选择一种组合或比较方式。');
    if (forms[0] !== 'op') {
      const children = cond[forms[0]];
      check(Array.isArray(children) && children.length > 0, '条件组不可为空。');
      children.forEach((c) => conditionType(c, fields, depth + 1));
      return;
    }
    const { left, op, right } = cond;
    check(comparisons.includes(op), '未知比较方式：' + op);
    const a = expressionType(left, fields, depth + 1);
    const enumField = fields.get(left.field);
    function comparable(r) {
      const b = expressionType(r, fields, depth + 1);
      if (a === 'date' || b === 'date')
        check(isDateOperand(left, a) && isDateOperand(r, b), '日期请使用 YYYY-MM-DD。');
      else check(resultType(a) === resultType(b), '比较两侧的值类型不同。');
      if (enumField?.type === 'enum' && own(r, 'value'))
        check(enumField.options.includes(r.value), '不在枚举选项中：' + r.value);
      return b;
    }
    if (op === 'in' || op === 'notIn') {
      check(
        object(right) &&
          Object.keys(right).length === 1 &&
          Array.isArray(right.value) &&
          right.value.length > 0,
        '集合比较须提供非空的候选值列表。',
      );
      right.value.forEach((v) => comparable({ value: v }));
    } else {
      const b = comparable(right);
      if (!['eq', 'ne'].includes(op))
        check(a === 'number' || a === 'date' || b === 'date', '大小比较仅支持数值和日期。');
    }
  }

  function validate(rule) {
    try {
      check(object(rule) && rule.version === 1, '规则版本无效。');
      check(['metric', 'total'].includes(rule.scope), '请选择规则的计算范围。');
      check(Number.isSafeInteger(rule.order) && rule.order >= 0, '顺序须为非负整数。');
      check(['skip', 'pending'].includes(rule.onNoMatch), '请选择未命中时的处理方式。');
      const fields = fieldMap(rule.fields),
        ids = new Set();
      check(Array.isArray(rule.branches) && rule.branches.length, '请至少配置一个条件分支。');
      for (const [i, b] of rule.branches.entries()) {
        check(object(b) && text(b.id) && !ids.has(b.id), '分支标识缺失或重复。');
        ids.add(b.id);
        if (b.when === null) check(i === rule.branches.length - 1, '其他情况（兜底）必须放在最后一个分支。');
        else conditionType(b.when, fields);
        check(object(b.action) && actions.includes(b.action.type), '请选择有效的执行动作。');
        check(
          expressionType(b.action.value, fields) === 'number',
          '请选择数值字段、填写固定数值或补全计算式。',
        );
        if (b.action.type === 'amount' && own(b.action.value, 'value'))
          check(b.action.value.value >= 0, '扣罚金额不能为负数。');
      }
      return '';
    } catch (err) {
      return err.message;
    }
  }

  function fieldValue(f, values) {
    // A supplied canonical field, even if blank, must not be silently replaced
    // with an old value from another source.
    const key = own(values, f.key) ? f.key : f.source;
    const raw = key && own(values, key) ? values[key] : null;
    const label = f.label || f.key;
    if (blank(raw)) fail('missing', '缺少业务值：' + label, [f.key]);
    if (f.type === 'number') {
      if (Number.isFinite(raw)) return raw;
      if (
        typeof raw === 'string' &&
        /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(raw.trim()) &&
        Number.isFinite(Number(raw))
      )
        return Number(raw);
    } else if (f.type === 'date' && isoDate(raw)) return raw;
    else if (f.type === 'text' && typeof raw === 'string') return raw;
    else if (f.type === 'enum' && f.options.includes(raw)) return raw;
    else if (f.type === 'boolean') {
      if ([true, 'true', 1, '1', '是'].includes(raw)) return true;
      if ([false, 'false', 0, '0', '否'].includes(raw)) return false;
    }
    fail('error', '业务值不符合字段类型或枚举选项：' + label);
  }

  function dateDiff(op, start, end) {
    const s = isoDate(start),
      t = isoDate(end);
    if (!s || !t) fail('error', '日期无效，请使用 YYYY-MM-DD。');
    const diff = (t.getUTCFullYear() - s.getUTCFullYear()) * 12 + t.getUTCMonth() - s.getUTCMonth();
    if (op === 'protectionOffset15') return diff - (s.getUTCDate() > 15 ? 1 : 0);
    if (op === 'days') return (t - s) / 86400000;
    if (op === 'calendarMonths') return diff;
    if (op === 'monthIndex') {
      if (t < s) fail('error', '考核参考日早于起算日。');
      return diff + 1;
    }
    // Completed whole months; the same ordinal day is the anniversary.
    const dayDiff = t.getUTCDate() - s.getUTCDate();
    return diff > 0 && dayDiff < 0 ? diff - 1 : diff < 0 && dayDiff > 0 ? diff + 1 : diff;
  }

  function exprValue(expr, fields, values) {
    if (own(expr, 'value')) return expr.value;
    if (expr.op === 'pending') fail('unmatched', expr.reason);
    if (own(expr, 'field')) return fieldValue(fields.get(expr.field), values);
    if (expr.op === 'if')
      return exprValue(expr.args[conditionValue(expr.when, fields, values) ? 0 : 1], fields, values);
    const ns = expr.args.map((a) => exprValue(a, fields, values)),
      [a, b] = ns;
    if (dateOps.includes(expr.op)) return dateDiff(expr.op, a, b);
    switch (expr.op) {
      case 'add':
        return finite(ns.reduce((x, y) => x + y));
      case 'sub':
        return finite(a - b);
      case 'mul':
        return finite(ns.reduce((x, y) => x * y));
      case 'div':
        if (b === 0) fail('error', '公式分母为 0。');
        return finite(a / b);
      case 'min':
        return ns.reduce((x, y) => Math.min(x, y));
      case 'max':
        return ns.reduce((x, y) => Math.max(x, y));
      case 'abs':
        return Math.abs(a);
    }
  }

  function conditionValue(cond, fields, values) {
    if (cond === null) return true;
    if (cond.all || cond.any) {
      // false AND unknown is false; true OR unknown is true. Otherwise an
      // unresolved condition blocks this branch and any lower-priority branch.
      const all = !!cond.all,
        unknown = [];
      for (const child of cond.all || cond.any) {
        try {
          const value = conditionValue(child, fields, values);
          if (all ? !value : value) return !all;
        } catch (err) {
          if (!(err instanceof RuleError)) throw err;
          unknown.push(err);
        }
      }
      if (unknown.length) {
        const error = unknown.find((e) => e.status !== 'missing');
        if (error) throw error;
        fail(
          'missing',
          unique(unknown.map((e) => e.message)).join('；'),
          unique(unknown.flatMap((e) => e.missing)),
        );
      }
      return all;
    }
    const a = exprValue(cond.left, fields, values),
      b = exprValue(cond.right, fields, values);
    switch (cond.op) {
      case 'in':
        return b.includes(a);
      case 'notIn':
        return !b.includes(a);
      case 'eq':
        return a === b;
      case 'ne':
        return a !== b;
      case 'gt':
        return a > b;
      case 'gte':
        return a >= b;
      case 'lt':
        return a < b;
      case 'lte':
        return a <= b;
    }
  }

  function initialState(input) {
    const coefficient = input?.coefficient ?? null,
      amount = input?.amount ?? 0;
    if (coefficient !== null && !Number.isFinite(coefficient)) fail('error', '输入系数不是有限数值。');
    if (!Number.isFinite(amount) || amount < 0) fail('error', '输入金额必须为非负有限数值。');
    return { coefficient, amount };
  }
  function apply(type, n, state) {
    let { coefficient: c, amount: m } = state;
    if (type === 'amount') {
      if (n < 0) fail('error', '扣罚金额不能为负数。');
      m = finite(m + n);
    } else if (type === 'set') c = n;
    else {
      if (c === null) fail('missing', '缺少执行动作前的绩效系数。', ['$coefficient']);
      switch (type) {
        case 'multiply':
          c *= n;
          break;
        case 'add':
          c += n;
          break;
        case 'subtract':
          c -= n;
          break;
        case 'floor':
          c = Math.max(c, n);
          break;
        case 'cap':
          c = Math.min(c, n);
          break;
      }
      finite(c);
    }
    return { coefficient: c, amount: m };
  }

  const failure = (err, trace = [], branchId = null) => ({
    status: err.status || 'error',
    reason: err.message,
    missing: err.missing || [],
    branchId,
    coefficient: null,
    amount: null,
    trace,
  });
  function evaluate(rule, values = {}, input = {}) {
    const trace = [];
    let branchId = null;
    try {
      const invalid = validate(rule);
      if (invalid) fail('invalid', invalid);
      const fields = fieldMap(rule.fields),
        before = initialState(input);
      for (const branch of rule.branches) {
        branchId = branch.id;
        const step = {
          ruleId: rule.id ?? null,
          order: rule.order,
          branchId,
          label: branch.label || branch.id,
        };
        trace.push(step);
        step.matched = conditionValue(branch.when, fields, values);
        if (!step.matched) continue;
        const n = exprValue(branch.action.value, fields, values),
          after = apply(branch.action.type, n, before);
        Object.assign(step, { action: branch.action.type, operand: n, before, after });
        return { status: 'applied', reason: '', missing: [], branchId, ...after, trace };
      }
      if (rule.onNoMatch === 'skip')
        return {
          status: 'skipped',
          reason: '未命中，按配置跳过。',
          missing: [],
          branchId: null,
          ...before,
          trace,
        };
      return failure(new RuleError('unmatched', '未命中任何分支，待核对。'), trace);
    } catch (err) {
      if (trace.length)
        Object.assign(trace[trace.length - 1], { status: err.status || 'error', reason: err.message });
      return failure(err, trace, branchId);
    }
  }

  /* Run one scope for one subject. Sort a copy and reject ties, not implicit
   * array order. For an invalid/blocked sequence do not publish a partial total. */
  function run(rules, values = {}, input = {}) {
    const trace = [];
    try {
      check(Array.isArray(rules), '规则清单格式无效。');
      const orders = new Set();
      for (const rule of rules) {
        const invalid = validate(rule);
        if (invalid) fail('invalid', invalid);
        check(rule.scope === rules[0].scope, '指标与总绩效规则须分别执行。');
        check(!orders.has(rule.order), '同一计算范围内顺序重复：' + rule.order);
        orders.add(rule.order);
      }
      let state = initialState(input),
        changed = false,
        branchId = null;
      for (const rule of [...rules].sort((a, b) => a.order - b.order)) {
        const out = evaluate(rule, values, state);
        trace.push(...out.trace);
        if (!['applied', 'skipped'].includes(out.status)) return { ...out, trace };
        if (out.status === 'applied') {
          changed = true;
          branchId = out.branchId;
        }
        state = { coefficient: out.coefficient, amount: out.amount };
      }
      return {
        status: changed ? 'applied' : 'skipped',
        reason: changed ? '' : '无适用规则。',
        missing: [],
        branchId,
        ...state,
        trace,
      };
    } catch (err) {
      return failure(err, trace);
    }
  }

  const api = { validate, evaluate, run, validateProtection, protectionRule };
  if (typeof window !== 'undefined') window.PerfRuleEngine = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
