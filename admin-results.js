/* Performance results are calculated from an issued plan and period-specific input records. */
(() => {
  'use strict';
  const pages = (window.PerfAdminPages ||= {}),
    base = '基础绩效',
    behavior = '行为评价',
    penalty = '扣罚项',
    floor = '保护机制';
  const e = (v) =>
    String(v ?? '').replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
  const finite = (v) => v !== null && v !== undefined && String(v).trim() !== '' && Number.isFinite(+v),
    fmt = (v) => (finite(v) ? String(Number((+v).toFixed(4))) : '—'),
    now = () => new Date().toLocaleString('zh-CN', { hour12: false });
  const assignPending = '办理人待核对';
  const front = p => p.scope === '一线（1+N）' && !!p.store;
  const storePenalty = (p,m) => front(p) && m.category === penalty;
  const normalizeOwner = role => role === '1+N总经理' || role === '1+N店长（总经理）' ? '1+N店长' : role;
  function taskOwner(p, m) {
    if (m.category === floor) return '后台HRBP';
    const district = window.PerfAdmin?.isDistrictSubject?.(p);
    if (!front(p) && !district && !(p.scope === '区域中台' && m.category === penalty && !['区域总','区域负责人'].includes(p.job))) return null;
    if (m.category === penalty) return front(p) ? '1+N店长' : '后台业务老师';
    if (m.category === behavior) {
      if (!front(p)) return '区域总';
      if (!window.PerfPlans.isComprehensive(m)) return '后台业务老师';
      return window.PerfPlans.isStoreLead?.(p) ? '区域总' : '1+N店长';
    }
    return null;
  }
  const talkFor = (x,m) => {
    const t = x.r.penaltyTalks?.[m.id];
    return t?.confirmed === true && t.employeeId === x.p.id && normalizeOwner(t.by) === '1+N店长' &&
      /^\d{4}-\d{2}-\d{2}$/.test(t.date) && t.summary?.trim() ? t : null;
  };
  function completed(x,m,historical = locked(x)) {
    const t = x.r.manual[m.id];
    if (historical || !t || ![behavior,penalty].includes(m.category)) return t;
    if (normalizeOwner(t.by) !== taskOwner(x.p,m) || (t.apply && storePenalty(x.p,m) && !talkFor(x,m))) return null;
    return t;
  }
  const taskStatus = x => {
    if (completed(x,x.m)) return '已确认';
    const owner = taskOwner(x.p,x.m);
    if (!owner) return assignPending;
    if (storePenalty(x.p,x.m)) return talkFor(x,x.m) ? '已谈话，待店长确认扣罚' : '待核对是否扣罚';
    return '待' + owner + (x.m.category === behavior ? '评分' : '确认');
  };
  const btn = (a, id, t, off = false) =>
      `<button type="button" class="pa-link" data-pr-${a}="${e(id)}" ${off ? 'disabled' : ''}>${e(t)}</button>`,
    tag = (t) => `<span class="pa-tag">${e(t)}</span>`,
    note = (t) => `<p class="pa-note">${e(t)}</p>`;
  const card = (title, body, action = '') =>
      `<section class="pa-card"><div class="pa-toolbar"><h2 class="pa-title">${e(title)}</h2><div class="pa-actions">${action}</div></div>${body}</section>`,
    table = (hs, rows, empty = '当前筛选下暂无记录') =>
      `<div class="pa-scroll"><table class="pa-table"><thead><tr>${hs.map((x) => `<th scope="col">${e(x)}</th>`).join('')}</tr></thead><tbody>${rows.length ? rows.map((row) => `<tr>${row.map((x) => `<td>${x}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${hs.length}" class="pa-note">${e(empty)}</td></tr>`}</tbody></table></div>`;
  const field = (t, ctrl) => `<label>${e(t)}${ctrl}</label>`,
    select = (n, vs) =>
      `<select name="${n}">${vs.map((v) => `<option value="${e(v)}">${e(v)}</option>`).join('')}</select>`,
    memo = (n) => `<textarea name="${n}" rows="3" maxlength="1500" required></textarea>`;
  const scoped = (c) => c.visiblePeople.filter((p) =>
      !['小区', '1线员工'].includes(c.role) || p.id === window.PFIdentity?.employeeId()),
    records = (c) => {
      let archived = false;
      const result = scoped(c).map((p) => {
        const pl = window.PerfPlans.forPerson(c.db, c.month, p.id, c);
        if (!pl) return { p };
        const key = JSON.stringify([c.month, pl.id, pl.version || 1, p.id]);
        let store = (c.db.resultCases ||= {});
        let r = store[key];
        if (!r) {
          r = store[key] = { state: '待月结', manual: {}, values: {}, changes: [], appeals: [], log: [] };
          if (pl.demo && pl.releasedAt === '演示初始下发') {
            for (const m of pl.metrics)
              if (m.category === base && m.demo && !m.actualKey && !usesRule(m)) {
                const n = Number(p.id.slice(1));
                if (n % 13 !== 0)
                  r.values[m.id] =
                    n % 19 === 0
                      ? 0
                      : Math.round((+m.target || 50) * (n === 11 ? 1.22 : 0.94 + (n % 8) * 0.05));
              }
            if ((['E011','E004','E121','E122'].includes(p.id)) && (front(p) || window.PerfAdmin?.isDistrictSubject?.(p))) {
              for (const m of pl.metrics) {
                if (m.category === behavior)
                  r.manual[m.id] = {
                    score: +m.manualScore.max,
                    why: '示例：协作与服务记录完整',
                    at: '演示初始确认',
                    by: taskOwner(p, m),
                  };
                if (m.category === penalty || (m.category === floor && !m.protection))
                  r.manual[m.id] = {
                    apply: false,
                    why: '示例：本期无触发记录',
                    at: '演示初始确认',
                    by: taskOwner(p, m),
                  };
              }
              const hasSourceBindings = pl.metrics.some(m => m.fixedMetric || m.actualKey || usesRule(m));
              const initial = compute({ p, pl, r }, !hasSourceBindings);
              if (initial.value != null) {
                const published = p.id === 'E011' || p.id === 'E004';
                r.state = published ? '已发布' : '已核对';
                if (published) r.published = '演示初始发布';
                r.calculationSnapshot = copy(initial);
                r.log.push({at: published ? r.published : '演示初始核对', role: '后台HRBP', text: published ? '本期示例核对并发布' : '本期示例已核对'});
              }
            }
          }
        }
        const x = { key, p, pl, r, db: c.db, period: c.month };
        if (locked(x) && !r.calculationSnapshot) r.calculationSnapshot = copy(compute(x, true));
        // Older published fixed-formula snapshots kept the inputs only in each metric's calculation.
        const snapshot = r.calculationSnapshot;
        // A missing monthly receipt may arrive after the coefficient has been reviewed.
        if (snapshot && snapshot.systemCash == null && r.state === '已核对' && !r.cashFreeze)
          snapshot.systemCash = acceptedRows(c.month, p);
        if (snapshot?.ds) for (const item of snapshot.ds) {
          if (!item.fixedReading || snapshot.rules?.some(rule => rule.evidenceOnly && rule.subject === item.m.name)) continue;
          const inputs = fixedInputRule(item.m, item.fixedReading);
          if (inputs) (snapshot.rules ||= []).push(inputs);
        }
        if (autoArchiveRegional(c, x)) archived = true;
        return x;
      });
      if (archived) c.save();
      return result;
    };
  const byId = (c, id) => records(c).find((x) => x.p.id === id && x.pl),
    locked = (x) => x.r.state !== '待月结',
    pending = (x) =>
      x.r.changes.some((z) => ['待VHOME回执', '待大数据回传'].includes(z.state)) ||
      x.r.appeals.some(a => appealOpen(a) && appealOwner(x, a)) ||
      window.PerfRuleFactsUI?.pending(x);
  function money(m) {
    return (
      m.category === penalty && /金额|元/.test([m.adjustUnit, m.penaltyUnit, m.unit, m.adjustType].join(' '))
    );
  }
  const copy = (v) => JSON.parse(JSON.stringify(v));
  const usesRule = (m) => m.category === base && !!(m.customRule || m.ruleRecord);
  function ratioInputs(rule) {
    if (rule.branches.length !== 1) return null;
    const { action } = rule.branches[0];
    if (action.type !== 'set' || action.value?.op !== 'div') return null;
    const [actual, target] = action.value.args;
    if (!actual?.field || (!target?.field && !finite(target?.value))) return null;
    return { actual: actual.field, target: target.field, fixed: target.value };
  }
  function calc(x) {
    const data=(x.r && locked(x) && x.r.calculationSnapshot) || compute(x, !!x.r && locked(x));
    return cashTotals(x,data);
  }
  function fixedInputRule(m, reading) {
    if (![base, floor].includes(m.category)) return null;
    const fields = reading.inputs.filter(f => f.key !== 'periodEnd').map(f => ({ field:f, value:f.value }));
    return fields.length ? {subject:m.name, evidenceOnly:true, fields} : null;
  }
  function workbookReading(m, x) {
    const result = {status:'待取数', reason:'待大数据提供指标底数或同口径的计分结果'};
    const training = window.PerfFixedPool.get('fixed-sales-training');
    const parts = {
      'sheet20261202/销售/产品专家/线上考试': ['线上考试', [0]],
      'sheet20261202/销售/产品专家/视频检核': ['视频检核', [1,2]],
    };
    const part = parts[m.id];
    if (!part) {
      if (m.inputs?.includes('门店综合经营分')) result.reason = '经营分取自 FineBI，正态分布档位和比例待确认。';
      return result;
    }
    const official = window.PerfNationalMetrics.forJob('销售', '一线（1+N）', '产品专家').find(metric => metric.id === m.id);
    if (m.formula !== official?.formula) return {status:'待核对',reason:'本版本公式尚无对应的计分口径。'};
    const evidence = window.PerfFixedPool.calculate(training, {month:x.period || x.pl.month, person:x.p, values:x.r.fixedInputs});
    const inputs = part[1].map(i => evidence.inputs[i]);
    if (inputs.some(f => !finite(f.value))) return {...result, reason:'缺少取值：' + inputs.filter(f=>!finite(f.value)).map(f=>f.label).join('、')};
    if (inputs.some(f => !Number.isSafeInteger(+f.value) || +f.value < 0))
      return {status:'待核对',reason:'培训次数须为非负整数。'};
    const [first, second] = inputs.map(f=>Number(f.value));
    if (part[0] === '视频检核' && second > first) return {status:'待核对',reason:'不合格次数超过视频抽检次数。'};
    const rule = training.rule;
    const coefficient = part[0] === '线上考试' ? Math.max(0,rule.examBase-rule.examDeduction*first) :
      Math.max(0,rule.videoBase-rule.videoDeduction*second);
    return {status:'已计算', actual:coefficient, coefficient, inputs};
  }
  function compute(x, historical = false) {
    if (!x.pl) return { value: null, reason: '未下发方案', ds: [] };
    let total = 0,
      weight = 0,
      minimum = null,
      fixedCoefficient = null,
      amount = 0,
      reason = '';
    const store = window.PerfRuleStore,
      period = x.period || x.pl.month,
      rules = [];
    if (!historical && store && ((store.ready && !store.ready()) || store.error?.()))
      reason = '规则服务尚未就绪，本期结果待核对';
    const values = x.replayInputs || (historical
      ? {}
      : (window.PerfMetricBindings?.values(period, x.p) ?? store?.values(period, x.p) ?? {}));
    const ruleMonth = x.ruleMonth || period;
    const fields = store?.fields?.() || [];
    const evaluate = (rec, state, subject) => {
      const out = window.PerfRuleEngine?.evaluate(rec.rule, values, state) || {
        status: 'error',
        reason: '规则引擎不可用',
      };
      rules.push({
        name: rec.name || subject,
        subject,
        version: rec.version,
        order: rec.rule.order,
        status: out.status,
        reason: out.reason,
        branch: out.status === 'applied' ? out.trace?.find((t) => t.matched)?.label || out.branchId : '',
        trace: out.trace || [],
        fields: (rec.rule.fields || []).map((f) => ({ field: f, value: values[f.key] ?? null })),
        before: state,
        after: { coefficient: out.coefficient, amount: out.amount },
      });
      return out;
    };
    const ds = x.pl.metrics.filter(m => m.category !== penalty).map((m) => {
      const v = x.r.values[m.id],
        t = completed(x,m,historical);
      let score = null,
        part = null,
        msg = '',
        input = null,
        target = null,
        targetKind = '',
        fixedReading = null;
      if (m.fixedMetric) {
        fixedReading = window.PerfFixedPool.calculate(m, {
          month: period, person: x.p, manual: t, values: historical ? {} : x.r.fixedInputs,
        });
        const inputs = !historical && fixedInputRule(m, fixedReading);
        if (inputs) rules.push(inputs);
        input = fixedReading.actual;
        target = fixedReading.target;
      }
      try {
        if (!t && [behavior, penalty].includes(m.category) && !taskOwner(x.p,m)) throw Error(assignPending);
        if (m.category === base || m.category === behavior) {
          if (!finite(m.weight) || +m.weight <= 0) throw Error('权重异常');
          weight += +m.weight;
          if (m.workbookMetric) {
            const entry = workbookReading(m,x);
            if (entry.status !== '已计算') throw Error(entry.reason);
            input = entry.actual; score = entry.coefficient;
            rules.push({subject:m.name, evidenceOnly:true, fields:entry.inputs.map(f=>({field:f,value:f.value}))});
          } else if (m.fixedMetric) {
            if (fixedReading.status !== '已计算') throw Error(fixedReading.reason || fixedReading.status);
            score = fixedReading.coefficient;
          } else if (usesRule(m)) {
            const rec = m.ruleRecord || (!historical && store?.metricVersion(m.id, ruleMonth, x.p));
            if (!rec?.rule || historical)
              throw Error(historical ? '历史自定义结果缺少计算快照' : '无已发布的适用指标规则');
            const out = evaluate(rec, { coefficient: null, amount: 0 }, m.name);
            const ratio = ratioInputs(rec.rule);
            if (ratio) {
              input = values[ratio.actual] ?? null;
              target = ratio.target ? (values[ratio.target] ?? null) : ratio.fixed;
              targetKind = ratio.target ? 'field' : 'fixed';
              if (!finite(input) || !finite(target)) {
                const missing = [
                  [ratio.actual, input],
                  [ratio.target, target],
                ]
                  .filter(([key, value]) => key && !finite(value))
                  .map(([key]) => rec.rule.fields.find((f) => f.key === key)?.label || key);
                if (missing.length && out.status === 'missing')
                  throw Error('等待大数据回传：' + missing.join('、'));
              }
              if (target !== null && Number(target) === 0) throw Error('目标值为 0，无法计算达成率');
            }
            if (out.status !== 'applied' || !finite(out.coefficient))
              throw Error(out.reason || '指标规则未产生系数');
            score = out.coefficient;

          } else if (m.category === base) {
            input = m.actualKey ? (values[m.actualKey] ?? null) : v;
            const bindings = [m.actualKey];
            if (m.algorithm === '达成率') {
              targetKind = m.targetMode === 'field' ? 'field' : 'fixed';
              target = targetKind === 'field' ? (values[m.targetKey] ?? null) : m.target;
              if (targetKind === 'field') bindings.push(m.targetKey);
            }
            const usedFields = bindings.filter(Boolean).map((key) => ({
              field: fields.find((f) => f.key === key) || { key, label: key, type: 'number' },
              value: values[key] ?? null,
            }));
            if (usedFields.length) rules.push({ subject: m.name, evidenceOnly: true, fields: usedFields });
            const missing = usedFields.filter((f) => f.value === null);
            if (missing.length)
              throw Error('等待大数据回传：' + missing.map((f) => f.field.label).join('、'));
            if (!finite(input)) throw Error('等待大数据回传实际值');
            if (m.algorithm === '达成率' && !(+target > 0))
              throw Error(target !== null && +target === 0 ? '目标值为 0，无法计算达成率' : '目标值无效');
            if (!['达成率', '分段累进', '全量阶梯', '区间取值'].includes(m.algorithm))
              throw Error('计分口径待配置');
            score = window.PFCalc.scoreFromActual({ ...m, target }, +input) / 100;
          } else {
            input = t?.score;
            if (!t || !finite(t.score)) throw Error('待确认评价');
            if (!finite(m.manualScore?.max) || +m.manualScore.max <= 0) throw Error('评分范围待配置');
            score = +t.score / +m.manualScore.max;
          }
          part = (score * +m.weight) / 100;
          if (!Number.isFinite(part)) throw Error('计分口径异常');
          total += part;
          msg = '已计算';
        } else if (m.category === floor && !m.protection) {
          if (!t) throw Error('待确认是否适用');
          input = t.apply ? '适用' : '不适用';
          if (t.apply) {
            if (!finite(m.adjustValue) || +m.adjustValue < 0) throw Error('调整口径待配置');
            minimum = Math.max(minimum ?? -Infinity, +m.adjustValue);
            msg = '保底 ' + fmt(m.adjustValue);
          } else msg = '已确认不适用';
        } else if (m.category !== floor) throw Error('类别待配置');
      } catch (err) {
        msg = err.message;
        reason ||= msg;
      }
      return { m, input, target, targetKind, score, part, msg, t, ...(fixedReading ? { fixedReading } : {}) };
    });
    if (Math.abs(weight - 100) > 0.000001) reason ||= '总权重非 100%';
    const beforeProtection = { coefficient: reason ? null : total, amount };
    for (const item of ds.filter((entry) => entry.m.category === floor && entry.m.protection)) {
      const { m } = item;
      try {
        if (historical) throw Error('历史保护结果缺少计算快照');
        let out;
        if (item.fixedReading) {
          out = item.fixedReading.evaluation;
          if (!out) throw Error(item.fixedReading.reason || '保护取值待核实');
        } else {
          const rule = window.PerfRuleEngine.protectionRule(m.protection, fields);
          out = evaluate({ name: m.name, version: m.version || 1, rule }, beforeProtection, m.name);
        }
        if (out.status === 'skipped') {
          item.input = '未命中';
          item.msg = '本考核月不在保护期';
          continue;
        }
        if (out.status === 'missing') throw Error('待补数据：' + out.reason);
        if (out.status !== 'applied') throw Error(out.reason || '保护取值待核实');
        const hit = out.trace.find((step) => step.matched);
        item.input = hit.label;
        if (hit.action === 'set') {
          if (fixedCoefficient != null && fixedCoefficient !== hit.operand)
            throw Error('同月命中的固定保护系数不一致，待核对');
          fixedCoefficient = hit.operand;
          item.msg = '固定为 ' + fmt(hit.operand);
        } else {
          minimum = Math.max(minimum ?? -Infinity, hit.operand);
          item.msg = '最低保到 ' + fmt(hit.operand);
        }
      } catch (err) {
        item.msg = err.message;
        reason ||= m.name + '：' + item.msg;
      }
    }
    if (fixedCoefficient != null && minimum != null && fixedCoefficient < minimum)
      reason ||= '同月命中的固定系数低于保底系数，待核对';
    let coefficient = reason ? null : total;
    const globals = historical
      ? []
      : (store?.globalVersions(ruleMonth, x.p) || [])
          .filter(rec=>!rec.rule.branches?.every(b=>['amount','subtract'].includes(b.action?.type)))
          .sort((a,b)=>a.rule.order-b.rule.order);
    if (new Set(globals.map((rec) => rec.rule.order)).size !== globals.length)
      reason ||= '适用全局规则的执行顺序重复';
    for (const rec of globals) {
      if (reason) {
        rules.push({
          name: rec.name,
          subject: '总绩效',
          version: rec.version,
          order: rec.rule.order,
          status: 'blocked',
          reason: '前置计算未完成：' + reason,
          fields: (rec.rule.fields || []).map((f) => ({ field: f, value: values[f.key] ?? null })),
        });
        continue;
      }
      const out = evaluate(rec, { coefficient, amount }, '总绩效');
      if (!['applied', 'skipped'].includes(out.status)) {
        reason = out.reason || '全局规则未完成';
        continue;
      }
      const hit = out.trace?.find((t) => t.matched),
        audit = rules[rules.length - 1];
      if (hit && ['amount','subtract'].includes(hit.action)) {
        audit.after = audit.before;
        audit.status = 'skipped';
        audit.reason = '扣罚只使用大数据回传金额';
        continue;
      }
      coefficient = out.coefficient;
    }
    if (!reason) coefficient = Math.max(fixedCoefficient ?? coefficient, minimum ?? -Infinity);
    return {
      rules,
      systemCash: acceptedRows(period,x.p),
      value: reason ? null : coefficient,
      reason,
      total,
      minimum,
      fixedCoefficient,
      amount,
      ds,
    };
  }
  const active = (c, stage) => c.isOpen(stage),
    save = (c, x, msg) => {
      x.r.log.unshift({ at: now(), role: c.role, text: msg });
      c.save();
      c.close();
      c.refresh();
    },
    canFix = (c) => ['后台HRBP', '后台业务老师', '区域总', '1+N店长'].includes(c.role),
    canTask = (c, x, m) => c.visiblePeople.some(p => p.id === x.p.id) && c.role === taskOwner(x.p,m);
  function taskAction(c,x,m) {
    if (m.category === penalty || !canTask(c,x,m) || locked(x)) return '';
    const t = completed(x,m);
    if (storePenalty(x.p,m) && !talkFor(x,m)) return t ? '修改确认' : '确认不适用';
    if (m.category === behavior) return t ? '修改评分' : '填写评分';
    return t ? '修改确认' : '确认是否适用';
  }
  function talkSummary(t) {
    return '谈话日期 ' + t.date + '，店长与员工已在线下确认。谈话结论：' + t.summary;
  }
  function manualEvidence(x,m) {
    const confirmation = completed(x,m), talk = talkFor(x,m);
    return [confirmation?.why, confirmation?.by, talk && talkSummary(talk)].filter(Boolean).join(' · ');
  }
  function form(c, title, body, submit, fn, setup) {
    c.modal(
      title,
      `<form><div class="pa-form-grid">${body}</div><p role="alert" class="pa-error"></p><footer class="pa-actions"><button type="button" data-cancel>取消</button><button class="pa-primary" type="submit">${e(submit)}</button></footer></form>`,
      (d) => {
        d.querySelector('[data-cancel]').onclick = c.close;
        const form = d.querySelector('form');
        setup?.(d);
        let submitting = false;
        form.onsubmit = async (ev) => {
          ev.preventDefault();
          if (submitting) return;
          const button = form.querySelector('[type=submit]');
          const message = form.querySelector(':scope > [role=alert]');
          const data = Object.fromEntries(new FormData(form));
          message.textContent = '';
          submitting = button.disabled = true;
          form.inert = true;
          try {
            const error = await fn(data, d);
            if (error) message.textContent = error;
          } catch (error) {
            message.textContent = error.message || '保存失败，请重试。';
          } finally {
            submitting = button.disabled = false;
            form.inert = false;
          }
        };
      },
    );
  }
  const lookup = (c, id, i) => {
    const x = byId(c, id);
    return (
      x && {
        x,
        m:
          typeof i === 'string' && i.startsWith('rule-confirm:')
            ? calc(x).rules?.find((r) => r.task?.id === i)?.task
            : x.pl.metrics[i],
      }
    );
  };
  function manual(c, id, i, registerTalk = false) {
    const q = lookup(c, id, i);
    if (!q?.m) return;
    const { x, m } = q;
    const permitted = () => Boolean(taskAction(c,x,m)) && active(c, 'evaluation');
    if (!permitted()) return;
    if (registerTalk) {
      if (!storePenalty(x.p,m) || talkFor(x,m)) return;
      const today = new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Shanghai'}).format(new Date());
      form(c, '登记绩效谈话 · ' + x.p.name,
        note(m.name + '。请在与员工谈话并取得双方确认后登记。') +
        field('谈话日期', '<input name="date" type="date" max="' + today + '" required>') +
        field('双方确认的扣罚事项与谈话结论', memo('summary')) +
        '<label><input type="checkbox" name="confirmed" required> 店长与员工本人已就上述事项完成谈话并确认</label>',
        '保存谈话记录', f => {
          if (!permitted()) return '当前无法登记谈话';
          if (!f.confirmed || !f.summary?.trim() || !f.date || f.date > today) return '请核对谈话日期、结论和双方确认情况';
          (x.r.penaltyTalks ||= {})[m.id] = {date:f.date, summary:f.summary.trim(), employeeId:x.p.id, confirmed:true, by:c.role, at:now()};
          // A newly recorded deduction must be reviewed even if an earlier check found no incident.
          delete x.r.manual[m.id];
          save(c,x,'登记'+m.name+'绩效谈话，双方已确认。可继续确认扣罚。');
        });
      return;
    }
    const talk = talkFor(x,m), needsTalk = storePenalty(x.p,m);
    const scored = m.category === behavior,
      t = completed(x,m),
      v = m.manualScore || {};
    form(
      c,
      `${m.name} · ${x.p.name}`,
      (needsTalk ? note(talk ? talkSummary(talk) : '如拟扣罚，请先由店长登记双方已确认的谈话结果。本期没有扣罚事项可直接确认不适用。') : '') +
      note(
        scored
          ? `${v.criteria || '评分标准待配置'}（${fmt(v.min)} 至 ${fmt(v.max)} 分）`
          : `${m.condition || '触发条件待配置'}；${m.category === floor ? '保底系数' : money(m) ? '扣罚金额（元）' : '扣减系数'}：${fmt(m.adjustValue)}`,
      ) +
        (scored
          ? field(
              '评价分值',
              `<input name="score" type="number" step="any" min="${e(v.min)}" max="${e(v.max)}" value="${e(t?.score ?? '')}" required>`,
            )
          : field(
              '条件是否触发',
              `<select name="apply" required><option value="">请选择</option><option value="否" ${t?.apply === false ? 'selected' : ''}>否，不适用</option><option value="是" ${needsTalk && !talk ? 'disabled' : ''} ${t?.apply ? 'selected' : ''}>是，按方案执行</option></select>`,
            )) +
        field(
          scored && x.pl.allocation?.version === 2 ? '评述及评分依据' : '确认依据',
          `<textarea name="why" rows="3" maxlength="1500" required>${e(t?.why || '')}</textarea>`,
        ),
      '确认并保存',
      (f) => {
        if (!permitted()) return '当前无法办理';
        if (!f.why.trim()) return '请填写确认依据';
        if (
          scored &&
          (!finite(f.score) || !finite(v.min) || !finite(v.max) || +f.score < +v.min || +f.score > +v.max)
        )
          return '评分超出本期方案范围';
        if (!scored && !['是','否'].includes(f.apply)) return '请选择是否适用';
        if (needsTalk && f.apply === '是' && !talkFor(x,m)) return '须先完成绩效谈话并登记双方确认结果';
        x.r.manual[m.id] = {
          score: scored ? +f.score : null,
          apply: !scored && f.apply === '是',
          why: f.why.trim(),
          by: c.role,
          at: now(),
        };
        save(c, x, '确认' + m.name + '：' + (scored ? f.score + ' 分' : f.apply) + '；' + f.why.trim());
      },
    );
  }
  function staffing(c) {
    const p = scoped(c).find((v) => v.id === 'E032' && v.biz === '交付');
    if (!p || c.month !== '2026-11') return null;
    const db = (c.db.staffingInputs ||= {});
    const r = (db[c.month] ||= {
      state: '待月结',
      values: { 'b-staff': 3 },
      changes: [],
      appeals: [],
      log: [],
    });
    return { p, r, m: { id: 'b-staff', name: 'B 岗人员数', category: base } };
  }
  function staffingPanel(c, ids) {
    const x = staffing(c);
    if (!x || !ids.includes(x.p.id)) return '';
    c.on('[data-pr-staff-req]', 'click', () => request(c, 'E032', -1));
    c.on('[data-pr-staff-back]', 'click', (_, el) => receipt(c, 'E032', +el.dataset.prStaffBack, true));
    const waiting = x.r.changes.some((z) => ['待VHOME回执', '待大数据回传'].includes(z.state));
    return card(
      '交付服务总监 · 管理人数',
      table(
        ['人员', '岗位', '业务输入', '人数', '操作'],
        [
          [
            e(x.p.name),
            e(x.p.job),
            'B 岗人员数',
            fmt(x.r.values['b-staff']),
            canFix(c) ? btn('staff-req', '', '登记 VHOME 更正', waiting || !active(c, 'correction')) : '—',
          ],
        ],
      ) +
        note('演示原始业务值为 3 人，单独跟踪，不直接计入绩效系数。') +
        (x.r.changes.length
          ? table(
              ['VHOME 单号', '原值 → 申请值', '状态', '回执 / 批次', '操作'],
              x.r.changes.map((z, i) => [
                e(z.ref),
                fmt(z.old) + ' → ' + fmt(z.value),
                e(z.state),
                e([z.receipt, z.batch].filter(Boolean).join(' / ') || '—'),
                c.role === '后台HRBP' && ['待VHOME回执', '待大数据回传'].includes(z.state)
                  ? btn('staff-back', i, z.state === '待VHOME回执' ? '模拟 VHOME 回执' : '模拟大数据回传')
                  : '—',
              ]),
            )
          : ''),
    );
  }
  function request(c, id, i) {
    const input = i === -1 && id === 'E032' ? staffing(c) : null;
    const q = input ? { x: input, m: input.m } : lookup(c, id, i);
    if (!q?.m) return;
    const { x, m } = q;
    const permitted = () =>
      canFix(c) &&
      m.category === base &&
      !m.fixedMetric &&
      !m.actualKey &&
      !usesRule(m) &&
      x.r.state !== '已归档' &&
      active(c, 'correction') &&
      !x.r.changes.some((z) => z.metric === m.id && ['待VHOME回执', '待大数据回传'].includes(z.state));
    if (!permitted()) return;
    form(
      c,
      '登记 VHOME 更正申请',
      note('本地演示。申请不会发送至 VHOME。业务值在收到通过回执和大数据更正值后更新。') +
        note(`${x.p.name} · ${m.name} · 当前业务值 ${fmt(x.r.values[m.id])}`) +
        field('VHOME 流程单号', '<input name="ref" required maxlength="100">') +
        field('申请更正值', '<input name="value" type="number" step="any" required>') +
        field('更正原因', memo('why')),
      '登记申请',
      (f) => {
        if (!permitted()) return '当前无法申请';
        if (!f.ref.trim() || !f.why.trim() || !finite(f.value)) return '请填写完整申请信息';
        if (input && (!Number.isSafeInteger(+f.value) || +f.value < 0)) return '管理人数须为非负整数';
        if (x.r.changes.some((z) => z.ref === f.ref.trim())) return '本期已有该流程单号';
        if (finite(x.r.values[m.id]) && +x.r.values[m.id] === +f.value) return '更正值与当前业务值相同';
        x.r.changes.unshift({
          metric: m.id,
          ref: f.ref.trim(),
          old: x.r.values[m.id] ?? null,
          value: +f.value,
          why: f.why.trim(),
          state: '待VHOME回执',
          at: now(),
        });
        save(c, x, '登记 VHOME 更正申请 ' + f.ref.trim());
      },
    );
  }
  function receipt(c, id, i, staff = false) {
    const x = staff ? staffing(c) : byId(c, id),
      z = x?.r.changes[i];
    if (!z || c.role !== '后台HRBP' || x.r.state === '已归档') return;
    const initial = z.state === '待VHOME回执';
    if (!initial && z.state !== '待大数据回传') return;
    form(
      c,
      initial ? '模拟接收 VHOME 回执' : '模拟接收大数据更正值',
      note('仅演示外部回传，不代表真实系统已审批或同步。') +
        note(z.ref + ' · 申请值 ' + fmt(z.value)) +
        (initial
          ? field(
              '外部审批结果',
              '<select required name="result"><option value="">请选择回执结果</option><option>通过</option><option>驳回</option></select>',
            )
          : field('模拟回传值', `<output>${fmt(z.value)}</output>`)) +
        field(
          initial ? '外部审批回执编号' : '大数据回传批次号',
          '<input required name="trace" maxlength="100">',
        ),
      '登记回传',
      (f) => {
        if (!f.trace.trim()) return '请填写回传凭证';
        if (initial) {
          if (!['通过', '驳回'].includes(f.result) || z.state !== '待VHOME回执') return '请核对审批结果';
          z.receipt = f.trace.trim();
          z.state = f.result === '通过' ? '待大数据回传' : 'VHOME已驳回';
        } else {
          if (z.state !== '待大数据回传' || !z.receipt || !finite(z.value))
            return '回传值须与已批准的更正值一致';
          x.r.values[z.metric] = z.value;
          z.batch = f.trace.trim();
          z.state = '已同步';
          z.returnedAt = new Date().toISOString();
          x.r.state = '待月结';
          delete x.r.calculationSnapshot; delete x.r.cashFreeze; delete x.r.cashItems;
          delete x.r.confirmed;
          delete x.r.published;
          delete x.r.distribution;
        }
        save(c, x, z.ref + ' · ' + z.state + ' · ' + f.trace.trim());
      },
    );
  }
  const filterState = new Map();
  function filtered(c, page, input, extra = []) {
    const key = [page, c.role, c.month].join('|'),
      fields = [
        ['biz', '业务线', (x) => x.p.biz],
        ['org', '区域', (x) => x.p.org],
        c.role === '区域总' ? ['district', '小区', x => x.p.district] : ['scope', '组织层级', (x) => x.p.scope],
        ...extra,
      ],
      current = filterState.get(key) || {};
    c.on('[data-pr-search]', 'submit', (ev, el) => {
      ev.preventDefault();
      filterState.set(key, Object.fromEntries(new FormData(el)));
      c.refresh();
    });
    c.on('[data-pr-reset]', 'click', () => {
      filterState.delete(key);
      c.refresh();
    });
    const box = card(
      '筛选',
      `<form data-pr-search class="pa-filters">${fields.map(([k, title, get]) => field(title, `<select name="${k}"><option value="">全部</option>${[...new Set(input.map(get).filter(Boolean))].map((v) => `<option value="${e(v)}" ${current[k] === v ? 'selected' : ''}>${e(v)}</option>`).join('')}</select>`)).join('')}<div class="pa-actions"><button type="button" data-pr-reset>重置</button><button class="pa-primary">查询</button></div></form>`,
    );
    const matches = x => fields.every(([k, , get]) => !current[k] || current[k] === get(x));
    return {box, matches, data:input.filter(matches)};
  }
  const orgOf = p => p.scope === '区域中台' ? p.org : window.PerfAdmin.storeTitle(p);
  const cohortKey = (month,p) => JSON.stringify(p.scope === '区域中台' ? [month,p.scope,p.org] :
    [month,p.scope,p.org,window.PerfAdmin.storeTitle(p)]);
  const exampleBands = [{label:'示例一档',ratio:20},{label:'示例二档',ratio:80}];
  function quota(ratio,count) {
    // Divide the exact decimal percentage before dropping the fractional headcount.
    const [fraction, exp='0']=Number(ratio).toString().split('e');
    const [whole, decimal='']=fraction.split('.');
    const scale=decimal.length - Number(exp) + 2;
    const numerator=BigInt(whole+decimal)*BigInt(count);
    return Number(scale>=0 ? numerator / (10n**BigInt(scale)) : numerator * (10n**BigInt(-scale)));
  }
  function distributionPolicy(c,p) {
    const policy=c.db.distributionPolicies?.[cohortKey(c.month,p)];
    if (policy || p.scope==='区域中台') return policy;
    // Older keys are safe only if they contain the same region and qualified store.
    const title=window.PerfAdmin.storeTitle(p);
    if (title && title===p.store) return c.db.distributionPolicies?.[JSON.stringify([c.month,p.scope,title])];
  }
  function validBands(policy) {
    const bands=policy?.bands;
    return Boolean(policy?.version) && Array.isArray(bands) && bands.length>0 &&
      bands.every(b=>typeof b.label==='string' && b.label.trim() && finite(b.ratio) && +b.ratio>=0 && +b.ratio<=100) &&
      new Set(bands.map(b=>b.label)).size===bands.length &&
      Math.abs(bands.reduce((sum,b)=>sum+(+b.ratio),0)-100)<1e-7;
  }
  function quotaIssue(bands,rows,assignments) {
    if (rows.some(x => !bands.some(b => b.label===assignments[x.key]))) return '请为每位人员选择档位。';
    for (const b of bands) {
      const actual=rows.filter(x=>assignments[x.key]===b.label).length, permitted=quota(b.ratio,rows.length);
      if (actual>permitted) return b.label+'已选 '+actual+' 人，可用名额为 '+permitted+' 人。';
    }
    return '';
  }
  function calibrationSignature(rows) {
    return JSON.stringify(rows.map(x=>[x.key,calc(x).value]).sort((a,b)=>a[0].localeCompare(b[0])));
  }
  function usesDistribution(row) {
    return Boolean(row.pl) && window.PerfPlans.normalDistributionEnabled(row.pl);
  }
  function calibrationMembers(c,person,rows) {
    const key=cohortKey(c.month,person);
    return rows.filter(row=>usesDistribution(row) && cohortKey(c.month,row.p)===key);
  }
  function calibrationState(c,x,cohort) {
    if (['已发布','已归档'].includes(x.r.state)) return x.r.distribution?.label || '历史已发布';
    if (x.r.state==='待月结') return '待核对初算结果';
    const policy=distributionPolicy(c,x.p);
    if (!validBands(policy)) return '待提供组织分布规则';
    if (!x.r.distribution || x.r.distribution.version!==policy.version) return '待组织校准';
    const members=cohort || calibrationMembers(c,x.p,records(c));
    return x.r.distribution.members===calibrationSignature(members) && x.r.distribution.bands===JSON.stringify(policy.bands) && x.r.distribution.initial===calc(x).value ? '已校准' : '待组织校准';
  }
  function publishCalibrationIssue(c,x) {
    if(calc(x).amount==null)return '自动扣罚待回传，请核对当月大数据批次。';
    if(laterCash&& cashOwner(x) && x.r.cashFreeze?.key!==x.key) return '请先由'+cashOwner(x)+'在本月扣罚中模拟绩效冻结。';
    if (!usesDistribution(x)) return '';
    const state=calibrationState(c,x);
    return state==='已校准' ? '' : state+'，请在组织结果页办理。';
  }
  function calibrationDialog(c,g,raw) {
    const first=g.xs[0], org=orgOf(first.p);
    const all=calibrationMembers(c,first.p,raw);
    if (!all.length) return;
    // Only the HQ result handler has the complete group roster. Local readers retain their existing scope.
    const manage=c.role==='后台HRBP';
    const visibleCount=all.length, title=first.p.scope==='区域中台'?'大区':'1+N 门店';
    c.modal('组织结果校准 · '+org,
      note(c.month+' · '+title+' · 岗位方案已开启正态分布的人员共 '+visibleCount+' 人') +
      '<div data-calibration></div>', dialog=>{
      const box=dialog.querySelector('[data-calibration]');
      const policy=distributionPolicy(c,first.p);
      let sample=false, sampleSize=5, assignments={};
      function draw() {
        const bands=sample ? exampleBands : validBands(policy) ? policy.bands : [];
        const people=sample ? Array.from({length:sampleSize},(_,i)=>({key:'s'+i,name:'示例员工 '+(i+1),value:[1.2,1.1,1,1,0.9,0.9][i]}))
          : all.map(x=>({key:x.key,name:x.p.name,value:calc(x).value,record:x}));
        const remaining=bands.length?people.length-bands.reduce((n,b)=>n+quota(b.ratio,people.length),0):0;
        const incomplete=!sample && all.some(x=>x.r.state==='待月结' || !finite(calc(x).value) || pending(x));
        const hasLegacy=!sample && all.some(x=>['已发布','已归档'].includes(x.r.state) && !x.r.distribution);
        const signed=!sample && all.every(x=>['已发布','已归档'].includes(x.r.state) || calibrationState(c,x,all)==='已校准');
        const canAssign=!remaining && (sample || manage && bands.length>0 && !incomplete && !hasLegacy);
        const notice=sample ? (remaining ? '6 人按 20% / 80% 向下取整后，两档名额为 1 人和 4 人。剩余 1 人如何分配档位，待业务确认。' : '请在 5 名示例员工中分配 1 个一档、4 个二档名额后校验。') :
          !bands.length ? '本组织的正式档位及比例待业务提供。' :
          remaining ? '向下取整后余 '+remaining+' 个名额，待确认余数归属。' :
          hasLegacy ? '已有正式结果缺少当时的档位，请先核对历史分布。' :
          incomplete ? '请先核对参与校准人员的初算结果，并办结在途更正。' : '';
        box.innerHTML='<div class="pa-actions"><button type="button" data-sample>'+ (sample?'返回本组织':'试用校准示例')+'</button></div>'+
          (sample ? field('示例人数','<select data-sample-size><option value="5"'+(sampleSize===5?' selected':'')+'>5 人</option><option value="6"'+(sampleSize===6?' selected':'')+'>6 人（有余数）</option></select>') : '')+
          (notice?note(notice):'')+
          (bands.length ? table(['档位','分布比例','名额（向下取整）','已分配'],bands.map(b=>[
            e(b.label),fmt(b.ratio)+'%',quota(b.ratio,people.length),people.filter(p=>assignments[p.key]===b.label).length])):'')+
          table(['员工','岗位','初算系数','办理状态','校准档位'],people.map((p,i)=>{
            const frozen=p.record && (p.record.r.cashFreeze || ['已发布','已归档'].includes(p.record.r.state));
            const selected=assignments[p.key] || '';
            return [e(p.name),sample?'示例岗位':e(p.record.pl.job),fmt(p.value),sample?'演练':e(p.record.r.state),canAssign && !frozen
              ? '<select data-grade="'+i+'" aria-label="'+e(p.name)+'的校准档位"><option value="">请选择</option>'+
                bands.map(b=>'<option value="'+e(b.label)+'"'+(b.label===selected?' selected':'')+'>'+e(b.label)+'</option>').join('')+'</select>'
              : e(selected || '—')];
          }))+
          (canAssign?'<div class="pa-actions"><button type="button" class="pa-primary" data-confirm>'+ (sample?'校验示例分布':(signed?'保存本次校准':'确认组织校准'))+'</button></div>':'')+
          '<p role="status" class="pa-note" data-message></p>';
        box.querySelector('[data-sample]').onclick=()=>{sample=!sample;loadAssignments();draw();};
        const sizePicker=box.querySelector('[data-sample-size]');
        if(sizePicker) sizePicker.onchange=()=>{sampleSize=Number(sizePicker.value);loadAssignments();draw();};
        box.querySelectorAll('[data-grade]').forEach(select=>select.onchange=()=>{
          const idx=Number(select.dataset.grade);assignments[people[idx].key]=select.value;draw();
          box.querySelector('[data-grade="'+idx+'"]')?.focus();
        });
        const confirm=box.querySelector('[data-confirm]');
        if(confirm) confirm.onclick=()=>{
          const message=box.querySelector('[data-message]'), issue=quotaIssue(bands,people,assignments);
          if(issue) {message.textContent=issue;return;}
          if(sample){message.textContent='校验通过。示例分布未写入本月绩效结果。';return;}
          if(!manage || !validBands(distributionPolicy(c,first.p)))return;
          const at=now(), members=calibrationSignature(all);
          for(const x of all) if (x.r.state==='已核对' && !x.r.cashFreeze) {
            x.r.distribution={label:assignments[x.key],version:policy.version,bands:JSON.stringify(policy.bands),members,initial:calc(x).value,at,by:c.role};
            x.r.log.unshift({at,role:c.role,text:'组织校准 · '+org+' · '+assignments[x.key]});
          }
          c.save();c.refresh();c.toast('已保存本组织的人员档位。');
        };
      }
      function loadAssignments(){
        assignments=sample?{}:Object.fromEntries(all.map(x=>[x.key,x.r.distribution?.label || '']));
      }
      loadAssignments();draw();
    });
  }
  const stages = {
    settlement: ['待月结', '已核对', '月结核对'],
    publish: ['已核对', '已发布', '发布结果'],
    archive: ['已发布', '已归档', '归档结果'],
  };
  function archiveWait(c, x) {
    if (c.hasEnded('appeal', c.month)) return '';
    const end = c.db.periods?.[c.month]?.appeal?.end;
    return end
      ? '申诉期尚未结束，截止时间为 ' + end.replace('T', ' ') + '。'
      : '请先在考核时间配置中设置本月员工申诉的截止时间。';
  }
  function autoArchiveRegional(c, x) {
    if (x.p.scope !== '区域中台' || x.r.state !== '已发布' || !c.hasEnded('appeal', c.month) ||
        pending(x) || calc(x).value == null) return false;
    const start = c.db.periods?.[c.month]?.archive?.start;
    if (start && Date.now() < new Date(start + '+08:00').getTime()) return false;
    x.r.state = '已归档';
    x.r.archivedAt = now();
    x.r.log.unshift({at:x.r.archivedAt, role:'系统', text:'申诉期结束，所有事项已办结，自动归档。'});
    return true;
  }
  function stageAction(c, x, k) {
    const [from, to, label] = stages[k];
    const eligible = () =>
      c.role === '后台HRBP' &&
      !(k === 'archive' && x.p.scope === '区域中台') &&
      active(c, k) &&
      x.r.state === from &&
      !pending(x) &&
      calc(x).value != null &&
      (k !== 'publish' || !publishCalibrationIssue(c,x)) &&
      (k !== 'archive' || !archiveWait(c, x));
    if (!eligible()) return;
    form(
      c,
      label,
      note(`${x.p.name} · ${x.pl.title} · 最终绩效系数 ${fmt(calc(x).value)}。`) +
        (k === 'archive' ? note('归档后锁定本期明细。') : ''),
      label,
      () => {
        if (!eligible()) return '当前状态不允许此操作';
        if (k === 'settlement') x.r.calculationSnapshot = copy(compute(x));
        x.r.state = to;
        if (k === 'publish') x.r.published = now();
        save(c, x, label);
      },
    );
  }
  const appealAttachments = a => a.attachments ?? a.attachment;
  const ownAppeal = (c, x) =>
    ['小区', '1线员工'].includes(c.role) && x.p.id === window.PFIdentity?.employeeId();
  const appealOpen = a => ['待处理', '待审核', '待明确审批人', '已通过待调整'].includes(a.state);
  function allResultItems(x) {
    const items = new Map(x.pl.metrics.map(m => [m.id, m]));
    for (const rule of calc(x).rules || []) if (rule.task) items.set(rule.task.id, rule.task);
    return [...items.values()];
  }
  const appealItems = x => allResultItems(x).filter(m => m.category === base && !window.PerfPlans.isComprehensive(m));
  function appealMetric(x, a) {
    const items = allResultItems(x);
    if (a.metricId) return items.find(m => m.id === a.metricId);
    const matching = items.filter(m => m.name === a.item);
    return matching.length === 1 ? matching[0] : null;
  }
  function appealOwner(x, a) {
    const metric = appealMetric(x, a);
    if (!metric) return null;
    if (metric.category !== base || window.PerfPlans.isComprehensive(metric)) return null;
    return '后台业务老师';
  }
  const appealRoute = (x, a) => appealOwner(x, a) ? '后台业务部门' : '历史记录';
  const appealState = (x, a) => !appealOwner(x, a) && appealOpen(a) ? '历史记录（已停止受理）' : a.state === '待处理' ? '待审核' : a.state;
  const canReviewAppeal = (c, x, a) => c.role === appealOwner(x, a) && c.visiblePeople.some(p => p.id === x.p.id);
  const canReadAppealEvidence = (c, x, a) => !!x &&
    (ownAppeal(c, x) || canReviewAppeal(c, x, a));
  const evidenceSlot = '<div class="pa-appeal-evidence" data-pr-evidence></div>';
  function showEvidence(container, a) {
    window.PerfAppealEvidence.view(container, appealAttachments(a));
  }
  function appeal(c, x) {
    const mine = r =>
      ownAppeal(c, x) &&
      r.state === '已发布' &&
      active(c, 'appeal') && appealItems(x).length > 0;
    if (!mine(x.r)) return;
    let evidence;
    form(
      c,
      '提交本人绩效申诉',
      field(
        '涉及项目',
        `<select name="item">${appealItems(x).map(m => `<option value="${e(m.id)}">${e(m.name)}</option>`).join('')}</select>`,
      ) +
        '<p class="pa-note" data-appeal-route></p>' + field('异议及依据', memo('why')) + evidenceSlot +
        note('业务值异议由经办人登记 VHOME 更正；确认回传前原业务值保持不变。'),
      '提交申诉',
      async (f, dialog) => {
        if (!mine(x.r) || !f.why.trim()) return '请核对状态及申诉依据';
        const metric = appealItems(x).find(m => m.id === f.item);
        if (!metric) return '请选择本月方案中的绩效项目。';
        const attachments = await evidence.save();
        try {
          if (!dialog.isConnected) throw Error('已关闭申诉表单。');
          await c.commitAppeal(x.key, latest => {
            if (!dialog.isConnected || !mine(latest)) throw Error('当前状态已变化或已有待处理的申诉，请核对后重试。');
            const at = now();
            if (latest.appeals.some(a => appealOpen(a) && appealMetric(x, a)?.id === metric.id))
              throw Error('该指标已有办理中的申诉，请查看处理进度。');
            const a = { openedAt: new Date().toISOString(), metricId: metric.id, item: metric.name, why: f.why.trim(), attachments, at };
            a.state = appealOwner(x, a) ? '待审核' : '待明确审批人';
            latest.appeals.unshift(a);
            latest.log.unshift({ at, role: c.role, text: '员工提交申诉：' + metric.name + ' · ' + appealRoute(x, a) });
          });
        } catch (error) {
          await evidence.rollback();
          throw error;
        }
        evidence.accept();
        if (dialog.isConnected) {
          c.close();
          c.refresh();
        }
      },
      dialog => {
        evidence = window.PerfAppealEvidence.edit(dialog.querySelector('[data-pr-evidence]'));
        dialog.querySelector('[data-appeal-route]').textContent = '可对业务数据指标提出异议，由后台业务部门审核并处理。';
      },
    );
  }
  function answer(c, x, i) {
    const a = x.r.appeals[i];
    const available = () => a && appealState(x, a) === '待审核' && canReviewAppeal(c, x, a) && active(c, 'appealReview');
    if (!available()) return;
    form(c, '审核绩效申诉', note(x.p.name + ' · ' + a.item + ' · ' + a.why) + evidenceSlot +
      field('审核结论', '<select name="decision" required><option value="">请选择</option><option>通过</option><option>驳回</option></select>') +
      field('审核意见', memo('why')), '提交审核结论', f => {
        if (!available() || !['通过', '驳回'].includes(f.decision) || !f.why.trim()) return '请核对审核结论和意见。';
        a.state = f.decision === '通过' ? '已通过待调整' : '已驳回';
        a.reviewedAt = new Date().toISOString();
        a.by = c.role;
        a.done = now();
        a.reply = f.why.trim();
        save(c, x, a.item + '申诉审核' + f.decision + '：' + a.reply);
      }, dialog => showEvidence(dialog.querySelector('[data-pr-evidence]'), a));
  }
  function correctionReceipts(x, m) {
    const options = m.fixedMetric || m.actualKey || usesRule(m) ? [] :
      x.r.changes.filter(change => change.metric === m.id && change.state === '已同步');
    const store = window.PerfRuleStore || window.PerfFixedFacts;
    const rule = m.ruleRecord || store?.metricVersion?.(m.id, x.period, x.p);
    const fields = new Set([m.actualKey, m.targetKey, m.protection?.anchor, ...(m.inputs || []).map(v => v.key),
      ...(rule?.rule?.fields || []).map(v => v.key)].filter(Boolean));
    const dictionary = new Map((store?.fields() || []).map(f => [f.key, f]));
    for (const key of fields) {
      let source = dictionary.get(key);
      const seen = new Set();
      while (source?.bindingKey && !seen.has(source.key)) {
        seen.add(source.key);
        source = dictionary.get(source.bindingKey);
      }
      if (!source || source.bindingKey) continue;
      const fact = store.facts().find(v => v.period === x.period && v.subject === store.subject(source, x.p) && v.fieldKey === source.key);
      for (const z of fact?.changes || []) if (z.status === '已回传') options.push({ ref: z.ref, batch: z.returnRef, returnedAt: z.returnedAt });
    }
    return options.filter(z => z.ref && z.batch && !x.r.appeals.some(a => a.sourceRef === z.ref && appealMetric(x, a)?.id === m.id));
  }
  function adjustAppeal(c, x, i) {
    const a = x.r.appeals[i], m = a && appealMetric(x, a);
    const available = () => m && a.state === '已通过待调整' && canReviewAppeal(c, x, a) && x.r.state !== '已归档';
    if (!available()) return;
    const prev = x.r.manual[m.id];
    const scored = m.category === behavior;
    const conditional = m.category === penalty || (m.category === floor && !m.protection);
    const source = !scored && !conditional;
    const receipts = () => correctionReceipts(x, m).filter(z => !a.openedAt || (z.returnedAt && z.returnedAt >= a.openedAt));
    const options = source ? receipts() : [];
    const canApply = m.category !== penalty || x.p.scope !== '一线（1+N）' || (prev?.apply && normalizeOwner(prev.by) === '1+N店长' && talkFor(x, m));
    const control = scored ? field('调整后评价分', `<input name="score" type="number" step="any" min="${e(m.manualScore?.min)}" max="${e(m.manualScore?.max)}" required>`) :
      conditional ? field('调整后是否适用', `<select name="apply" required><option value="">请选择</option><option value="no">不适用</option>${canApply ? '<option value="yes">适用</option>' : ''}</select>`) :
      field('已回传的更正记录', `<select name="ref" required><option value="">请选择</option>${options.map(z => `<option value="${e(z.ref)}">${e(z.ref)} · ${e(z.batch)}</option>`).join('')}</select>`);
    form(c, '办理申诉调整', note(x.p.name + ' · ' + a.item + ' · 审核意见：' + a.reply) +
      (source ? note('请在「绩效过程跟踪」登记 VHOME 更正。大数据回传后，选择对应的单号和批次重新计算。') : '') +
      control + field('调整依据', memo('why')), '保存调整并重新核算', f => {
        if (!available() || !f.why.trim()) return '请核对申诉状态并填写调整依据。';
        if (source) {
          const receipt = receipts().find(z => z.ref === f.ref);
          if (!receipt) return '请先核对本项业务值的大数据更正回传。';
          a.sourceRef = receipt.ref;
          a.batch = receipt.batch;
        } else {
          if (scored && (!finite(f.score) || !finite(m.manualScore?.min) || !finite(m.manualScore?.max) || +f.score < +m.manualScore.min || +f.score > +m.manualScore.max)) return '调整分值超出本项评价范围。';
          if (conditional && (!['no','yes'].includes(f.apply) || (f.apply === 'yes' && !canApply))) return '请核对本项确认记录。';
          a.before = scored ? prev?.score : prev?.apply;
          a.after = scored ? +f.score : f.apply === 'yes';
          if (a.before === a.after) return '调整值与原值相同。';
          x.r.manual[m.id] = { ...prev, ...(scored ? { score: a.after } : { apply: a.after }), adjustedBy: c.role, adjustedAt: now(), adjustment: f.why.trim() };
        }
        a.state = '已调整';
        a.adjustment = f.why.trim();
        a.adjustedBy = c.role;
        a.adjustedAt = now();
        x.r.state = '待月结';
        delete x.r.calculationSnapshot; delete x.r.cashFreeze; delete x.r.cashItems;
        delete x.r.published;
        delete x.r.confirmed;
        delete x.r.distribution;
        save(c, x, a.item + '申诉调整完成，待 HRBP 核对并重新发布：' + a.adjustment);
      });
  }
  const timeline = (x) =>
    x.r.log.length
      ? table(
          ['操作时间', '办理角色', '操作记录'],
          x.r.log.map((z) => [e(z.at), e(z.role), e(z.text)]),
        )
      : note('暂无办理记录');
  function planAllocationText(plan) {
    const a = plan.allocation;
    return a?.version === 2 ? note('固定绩效 ' + fmt(a.fixedShare) + '% · 弹性和综合评分 ' + fmt(a.flexShare) + '%') : '';
  }
  function metricWeight(plan, m) {
    if (![base, behavior].includes(m.category) || !finite(m.weight)) return '—';
    const effective = fmt(m.weight) + '%';
    if (plan.allocation?.version !== 2 || !finite(m.groupWeight)) return effective;
    const group = m.allocationGroup === 'flex' ? '弹性和综合评分' : '固定绩效';
    return effective + '<small class="pa-plan-category">' + group + ' · 组内 ' + fmt(m.groupWeight) + '%</small>';
  }
  function metricTable(c, x, mode, withFix = false) {
    const showValues = mode !== 'tracking';
    return table(
      [
        '考核项目',
        '分类',
        '占总绩效',
        '计分口径',
        ...(showValues ? ['实际值 / 确认', '目标值'] : []),
        '指标系数',
        '加权系数',
        '状态',
        '确认依据',
        ...(withFix ? ['操作'] : []),
      ],
      calc(x).ds.map(({ m, input, target, targetKind, score, part, msg, fixedReading }, i) => [
        e(m.name),
        e(m.category),
        metricWeight(x.pl, m),
        e(
          m.workbookMetric ? m.formula : m.fixedMetric ? m.formula + '。' + m.scoring : m.category === base
            ? targetKind
              ? '达成率 · ' + (targetKind === 'fixed' ? '固定目标' : '大数据目标')
              : usesRule(m)
                ? '自定义指标规则'
                : m.algorithm === '达成率'
                  ? '达成率 · 目标 ' + fmt(m.target)
                  : m.algorithm + ' · ' + (m.bands || '')
            : m.category === behavior
              ? `人工评分 · 满分 ${fmt(m.manualScore?.max)}`
              : m.protection
                ? (m.protection.kind === 'store' ? '新店保护' : '新员工保护') + ' · ' + m.protection.months + ' 个自然月'
                : m.condition,
        ),
        ...(showValues ? [
          e(
            fixedReading ? fixedReading.actualText : m.category === base && usesRule(m) && !targetKind
              ? m.ruleRecord?.rule.fields.length
                ? '见取值明细'
                : '—'
              : (input ?? (m.category === base ? '待回传' : '—')),
          ),
          e(fixedReading ? fixedReading.targetText : targetKind ? (target ?? '待回传') : !usesRule(m) && m.algorithm === '达成率' ? fmt(m.target) : '—'),
        ] : []),
        fmt(score),
        fmt(part),
        e(msg),
        fixedReading
          ? '<details><summary>查看取值依据</summary>' +
            table(['输入字段', '来源', '取值'], fixedReading.inputs.map(f => [
              e(f.label), e(f.source), e(f.value == null ? '待回传' : f.value + (f.unit === '日期' ? '' : ' ' + f.unit)),
            ])) + note([fixedReading.substitution, fixedReading.reason, manualEvidence(x,m)].filter(Boolean).join(' · ')) + '</details>'
          : e(m.protection ? '按起算日期自动判断' : manualEvidence(x,m) || '—'),
        ...(withFix
          ? [
              m.category === base &&
              !m.fixedMetric &&
              !m.actualKey &&
              !usesRule(m) &&
              canFix(c) &&
              finite(input) &&
              x.r.state !== '已归档'
                ? btn(
                    'req',
                    i,
                    '登记 VHOME 更正',
                    !active(c, 'correction') ||
                      x.r.changes.some(
                        (z) => z.metric === m.id && ['待VHOME回执', '待大数据回传'].includes(z.state),
                      ),
                  )
                : '—',
            ]
          : []),
      ]),
    );
  }
  function ruleDetail(c, x, a, mode) {
    if (!a.rules?.length) return '';
    const executed = a.rules.filter((r) => !r.evidenceOnly);
    const labels = {
      pendingApproval: '待确认扣罚',
      declined: '已确认不适用',
      applied: '已应用',
      skipped: '未命中，已跳过',
      unmatched: '未命中，待核对',
      blocked: '待前置结果',
      missing: '缺少字段',
      invalid: '规则无效',
      error: '计算异常',
    };
    return (
      (executed.length
        ? '<h3>规则执行明细</h3>' +
          table(
            ['作用对象', '规则 / 版本', '顺序', '结果', '命中分支 / 依据', '执行前 → 后（系数）'],
            executed.map((r) => [
              e(r.subject),
              e(`${r.name} · V${r.version}`),
              e(r.order),
              e(labels[r.status] || r.status),
              e(
                [
                  r.branch,
                  r.reason,
                  ...(r.trace || [])
                    .filter((t) => typeof t.matched === 'boolean')
                    .map((t) => `${t.label}：${t.matched ? '满足' : '不满足'}`),
                ]
                  .filter(Boolean)
                  .join('；'),
              ),
              e(fmt(r.before?.coefficient) + ' → ' + fmt(r.after?.coefficient)),
            ]),
          )
        : '') + (window.PerfRuleFactsUI?.panel(c, x, mode, a.rules) || '')
    );
  }
  function detail(c, id, mode) {
    const x = byId(c, id);
    if (!x) return;
    const a = calc(x),
      s = x.r.state,
      own = c.role === '1线员工' || c.role === '小区',
      show = !own || ['已发布', '已归档'].includes(s),
      manage = mode === 'results' && c.role === '后台HRBP';
    const evidenceVisible = x.r.appeals.some(a => canReadAppealEvidence(c, x, a));
    let content = note(`${c.month} · ${x.p.org} · ${x.p.job} · ${x.pl.title}`) + planAllocationText(x.pl);
    if (show) {
      content +=
        `<div class="pa-stats"><div class="pa-stat"><strong>${fmt(a.value)}</strong><span>最终绩效系数</span></div><div class="pa-stat"><strong>${a.amount==null?"待回传":fmt(a.amount)}</strong><span>单列扣罚金额（元）</span></div></div>` +
        note(
          a.reason ||
            `保护前加权系数 ${fmt(a.total)}${a.fixedCoefficient != null ? '，保护固定系数 ' + fmt(a.fixedCoefficient) : ''}${a.minimum != null ? '，保护下限 ' + fmt(a.minimum) : ''}。`,
        ) +
        (x.r.distribution && ['已发布','已归档','已核对'].includes(x.r.state) ? note('校准档位：'+x.r.distribution.label+' · '+x.r.distribution.at) : '') +
        formulaLine(x)+cashLines(x)+metricTable(c, x, mode, mode === 'tracking') +
        ruleDetail(c, x, a, mode);
    } else {
      content += note('本期结果尚未发布。');
      if (c.role === '小区' && mode === 'tracking') content += metricTable(c, x, mode);
    }
    if (show && x.r.changes.length) {
      content +=
        '<h3>业务值更正记录</h3>' +
        table(
          ['流程单号', '业务项', '原值 → 申请值', '状态', '回执 / 批次', '操作'],
          x.r.changes.map((z, i) => [
            e(z.ref),
            e(
              x.pl.metrics.find((m) => m.id === z.metric)?.name ||
                (z.metric === 'b-staff' ? 'B 岗人员数' : z.metric),
            ),
            fmt(z.old) + ' → ' + fmt(z.value),
            e(z.state),
            e([z.receipt, z.batch].filter(Boolean).join(' / ') || '—'),
            mode === 'tracking' && c.role === '后台HRBP' && ['待VHOME回执', '待大数据回传'].includes(z.state)
              ? btn('receipt', i, z.state === '待VHOME回执' ? '模拟 VHOME 回执' : '模拟大数据回传')
              : '—',
          ]),
        );
    }
    if (x.r.appeals.length)
      content +=
        '<h3>申诉与反馈</h3>' +
        table(
          ['绩效项目', '申诉依据', ...(evidenceVisible ? ['证明凭证'] : []), '办理部门', '状态', '审核意见与调整记录', '操作'],
          x.r.appeals.map((z, i) => [
            e(z.item),
            e(z.why),
            ...(evidenceVisible ? [canReadAppealEvidence(c, x, z) ? `<div data-pr-appeal-files="${i}"></div>` : '—'] : []),
            e(appealRoute(x, z)), tag(appealState(x, z)), e(appealFeedback(z)),
            canReviewAppeal(c, x, z) && appealState(x, z) === '待审核' ? btn('answer', i, '审核申诉', !active(c, 'appealReview')) :
              canReviewAppeal(c, x, z) && z.state === '已通过待调整' ? btn('adjust', i, '办理调整') : '—',
          ]),
        );
    if (own && s === '已发布' && appealItems(x).length) content += btn('own-appeal', '', '提交申诉', !active(c, 'appeal'));
    if (show && !own) content += '<h3>操作记录</h3>' + timeline(x);
    if (manage && s !== '已归档') {
      const k = Object.keys(stages).find((k) => stages[k][0] === s);
      if (k) {
        const waiting = k === 'archive' ? archiveWait(c, x) : k === 'publish' ? publishCalibrationIssue(c,x) : '';
        content +=
          note(
            pending(x)
              ? '尚有未结束的申诉或业务值更正。'
              : waiting || '办理时间：' + c.windowText(k),
          ) +
          (k === 'archive' && x.p.scope === '区域中台'
            ? note('本期由系统自动归档。')
            : btn(
            'step',
            k,
            stages[k][2],
            !active(c, k) || a.value == null || pending(x) || Boolean(waiting),
          ));
      }
    }
    c.modal('绩效明细 · ' + x.p.name, content, (d) => {
      const bind = (act, fn) =>
        d
          .querySelectorAll('[data-pr-' + act + ']')
          .forEach((el) => (el.onclick = () => fn(el.getAttribute('data-pr-' + act))));
      window.PerfRuleFactsUI?.bind(c, d, x, mode, a.rules || [], () => detail(c, id, mode));
      d.querySelectorAll('[data-pr-appeal-files]').forEach(el =>
        showEvidence(el, x.r.appeals[Number(el.dataset.prAppealFiles)]));
      bind('req', (i) => request(c, id, +i));
      bind('receipt', (i) => receipt(c, id, +i));
      bind('step', (k) => stageAction(c, x, k));
      bind('answer', (i) => answer(c, x, +i));
      bind('adjust', (i) => adjustAppeal(c, x, +i));
      bind('own-appeal', () => appeal(c, x));
    });
  }
  function bindDetails(c, mode) {
    c.on('[data-pr-detail]', 'click', (_, el) => detail(c, el.dataset.prDetail, mode));
  }
  function exports(c, name, cols, rows) {
    c.on('[data-pr-export]', 'click', () => c.csv(c.month + '-' + name, cols, rows));
    return btn('export', '', '导出当前列表');
  }
  function tracking(c) {
    const raw = records(c).map(x => {
      const result = calc(x);
      return {...x, result, status: x.pl ? result.reason || '已取数' : '未下发方案'};
    }),
      f = filtered(c, 'tracking', raw, [
        ['job','岗位',x=>x.p.job],
        ...(['后台HRBP','后台业务老师'].includes(c.role) ? [['store','门店',x=>x.p.store && window.PerfAdmin.storeTitle(x.p)]] : []),
        ['status', '办理状态', (x) => x.status],
      ]);
    const personal = ['小区','1线员工'].includes(c.role);
    const groupTitle = c.role === '区域总' ? '所属小区' : '区域 / 门店';
    const group = x => c.role === '区域总' ? x.p.district : orgOf(x.p);
    const complete = f.data.filter(x => finite(x.result.value));
    const distribution = new Map();
    for (const x of complete) {
      const coefficient = fmt(x.result.value);
      distribution.set(coefficient, (distribution.get(coefficient) || 0)+1);
    }
    const mean = complete.length ? complete.reduce((sum,x)=>sum + x.result.value,0)/complete.length : null;
    const summary = personal ? '' : card('考核进度',
      '<div class="pa-stats">' +
        '<div class="pa-stat"><strong>' + f.data.length + '</strong><span>当前范围人数</span></div>' +
        '<div class="pa-stat"><strong>' + complete.length + '</strong><span>已计算人数</span></div>' +
        '<div class="pa-stat"><strong>' + fmt(mean) + '</strong><span>已计算人员平均绩效系数</span></div></div>' +
      '<details><summary>查看系数分布</summary>' +
        table(['已算出的绩效系数','人数','占已计算人数'],[...distribution].sort((a,b)=>+a[0]- +b[0])
          .map(([value,count])=>[value,count,(100*count/complete.length).toFixed(1)+'%']),'当前筛选下尚无已算出的绩效系数') +
      '</details>');
    if (!personal) c.on('[data-pr-wide]', 'click', async (_,el) => {
      if (el.disabled) return;
      el.disabled=true;
      try { await window.PerfMonthlyExports.processFile(c,f.data); }
      catch { c.toast('宽表导出失败，请重试。'); }
      finally { el.disabled=false; }
    });
    bindDetails(c, 'tracking');
    const hs = ['员工', '业务线', groupTitle, '岗位', '已计分 / 基础项', ...(personal ? [] : ['当前绩效系数']), '当前状态'],
      rows = f.data.map((x) => {
        const a = x.result;
        return [
          x.p.name,
          x.p.biz,
          group(x),
          x.p.job,
          x.pl
            ? a.ds.filter((d) => d.m.category === base && finite(d.score)).length +
              ' / ' +
              a.ds.filter((d) => d.m.category === base).length
            : '—',
          ...(personal ? [] : [fmt(a.value)]), x.status,
        ];
      });
    return (
      f.box + summary +
      card(
        '绩效过程跟踪',
        note('业务值按每日 00:00 更新。当前展示演示数据，业务值更正通过 VHOME 办理。') +
          table(
            [...hs, '操作'],
            rows.map((row, i) => [
              ...row.map(e),
              f.data[i].pl ? btn('detail', f.data[i].p.id, '查看明细') : '—',
            ]),
          ),
        personal ? '' : btn('wide','','导出绩效过程宽表',!rows.length),
      ) +
      staffingPanel(
        c,
        f.data.map((x) => x.p.id),
      )
    );
  }
  function evaluationContext(c) {
    if (c.role !== '区域总' || !c.planStoreLeads?.length) return c;
    const assigned = c.planStoreLeads.filter(person => {
      const plan = window.PerfPlans.forPerson(c.db,c.month,person.id,c);
      return plan && plan.handoffUnit === person.org && plan.releasedBy === c.role &&
        plan.metrics.some(m => window.PerfPlans.isComprehensive(m));
    });
    return assigned.length ? {...c,visiblePeople:[...c.visiblePeople,...assigned]} : c;
  }
  function tasks(c) {
    c = evaluationContext(c);
    let rows = records(c)
      .filter((x) => x.pl)
      .flatMap((x) =>
        x.pl.metrics
          .map((m, i) => ({ ...x, m, i }))
          .filter(
            (y) =>
              [behavior, floor].includes(y.m.category) && !y.m.protection &&
              (c.role === '后台HRBP' || canTask(c, x, y.m)),
          ),
      );
    for (const x of records(c).filter((z) => z.pl))
      for (const r of calc(x).rules || [])
        if (r.task && (c.role === '后台HRBP' || canTask(c, x, r.task)))
          rows.push({ ...x, m: r.task, i: r.task.id });
    const f = filtered(c, 'tasks', rows, [
      ['cat', '项目分类', (x) => x.m.category],
      ['state', '办理状态', taskStatus],
    ]);
    c.on('[data-pr-talk]', 'click', (_, el) => {
      const [id, i] = JSON.parse(el.dataset.prTalk);
      manual(c, id, i, true);
    });
    c.on('[data-pr-handle]', 'click', (_, el) => {
      const [id, i] = JSON.parse(el.dataset.prHandle);
      manual(c, id, i);
    });
    const hs = ['考核对象', c.role === '区域总' ? '所属小区' : '组织', '项目', '占总绩效', '确认人', '确认结果', '状态'],
      data = f.data.map((x) => {
        const t = completed(x,x.m);
        return [
          x.p.name,
          c.role === '区域总' ? x.p.district : orgOf(x.p),
          x.m.name,
          x.m.category === behavior ? fmt(x.m.weight) + '%' : '不计权重',
          taskOwner(x.p,x.m) === '1+N店长' ? '1+N店长（总经理）' : taskOwner(x.p,x.m) || assignPending,
          !t ? '—' : x.m.category === behavior ? fmt(t.score) + ' 分' : t.apply ? '适用' : '不适用',
          taskStatus(x),
        ];
      });
    return (
      f.box +
      card(
        '综合评价',
        note(({
          '区域总':'评定所辖小区人员的综合评价，以及由本大区负责的 1+N 店长本人综合评价。',
          '1+N店长':'店长为本店员工评分。自动扣罚金额请在「绩效结果管理」查看。',
          '后台业务老师':'自动扣罚和员工申诉请在「绩效结果管理」查看。',
        }[c.role] || '门店综合评价由店长评分，区域中台综合评价由所属大区评分。自动扣罚由大数据判定。') + ' 办理时间：' + c.windowText('evaluation')) +
          table(
            [...hs, '操作'],
            data.map((row, i) => {
              const x = f.data[i];
              return [
                ...row.map(e),
                taskAction(c,x,x.m)
                  ? btn(
                      'handle',
                      JSON.stringify([x.p.id, x.i]),
                      taskAction(c,x,x.m),
                      !active(c, 'evaluation'),
                    ) + (storePenalty(x.p,x.m) && !talkFor(x,x.m)
                      ? btn('talk', JSON.stringify([x.p.id, x.i]), '登记绩效谈话', !active(c, 'evaluation')) : '')
                  : '—',
              ];
            }),
          ),
        exports(c, '综合评价', hs, data),
      )
    );
  }
  function appealsInbox(c, list) {
    if (c.role !== '后台业务老师') return '';
    const rows = list.flatMap(x => x.r.appeals.map((a, i) => ({ x, a, i })))
      .filter(({ x, a }) => canReviewAppeal(c, x, a) && appealOpen(a));
    c.on('[data-pr-inbox]', 'click', (_, el) => {
      const { x, a, i } = rows[Number(el.dataset.prInbox)];
      if (a.state === '已通过待调整') adjustAppeal(c, x, i);
      else answer(c, x, i);
    });
    return card('待办申诉', table(['员工', '组织', '考核项目', '状态', '操作'], rows.map(({ x, a }, n) => [
      e(x.p.name), e(x.p.store || x.p.district || x.p.org), e(a.item), tag(appealState(x, a)),
      btn('inbox', n, a.state === '已通过待调整' ? '办理调整' : '审核申诉', a.state !== '已通过待调整' && !active(c, 'appealReview')),
    ]), '本月暂无待审核或待调整的申诉'));
  }
  function appealFeedback(a) {
    const display = v => v == null ? '未记录' : typeof v === 'boolean' ? (v ? '适用' : '不适用') : v + ' 分';
    const change = Object.hasOwn(a, 'after') ? display(a.before) + ' → ' + display(a.after) : '';
    return [a.reply, change, a.adjustment, a.sourceRef, a.batch].filter(Boolean).join(' · ') || '—';
  }
  // Offline preview. Each response represents a complete, already adjudicated monthly return.
  const laterCash = window.previewManualCash;
  const yuan=cents=>cents==null?'待回传':'¥'+(cents/100).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
  const cashOwner=x=>front(x.p)?'1+N店长':x.p.scope==='区域中台'?'后台业务老师':'';
  const sumCents=lines=>lines.reduce((sum,l)=>sum+l.cents,0);
  function acceptedRows(month,person){
    const feed=window.PerfMetricBindings?.deductionReturn?.(month,person);
    if(!feed) return null;
    if(feed.state!=='已回传'||feed.month!==month||feed.employee!==person.id||!feed.batch||!Array.isArray(feed.rows))return null;
    const unique=new Map();
    for(const v of feed.rows){
      if(!v || typeof v.ref!=='string' || !v.ref.trim() || typeof v.hit!=='boolean')return null;
      if(unique.has(v.ref)&&JSON.stringify(unique.get(v.ref))!==JSON.stringify(v))return null;
      if(v.hit&&(!Number.isSafeInteger(v.cents)||v.cents<0||!v.item))return null;
      if(!v.hit && v.cents!=null && v.cents!==0)return null;
      unique.set(v.ref,v);
    }
    return [...unique.values()].filter(v=>v.hit&&v.cents>0).map(v=>({...v,batch:feed.batch}));
  }
  function cashTotals(x,base){
    const rows=base.systemCash;
    if (!Array.isArray(rows)) return {...base,autoYuan:null,manualYuan:0,amount:null};
    const automatic=sumCents(rows);
    const manual=laterCash && x.r?.cashFreeze && x.r.cashFreeze.key===x.key && locked(x) ? sumCents(x.r.cashItems||[]) : 0;
    return {...base,autoYuan:automatic/100,manualYuan:manual/100,amount:(automatic+manual)/100};
  }
  const cashTotal=x=>Math.round(calc(x).amount*100);
  function freezeReady(c,x){
    return c.role===cashOwner(x) && x.r.state==='已核对' && !pending(x) && finite(calc(x).value) &&
      calc(x).amount!=null && (!usesDistribution(x)||calibrationState(c,x)==='已校准');
  }
  function cashEnabled(c,x){
    return laterCash && x.r.cashFreeze?.key===x.key && freezeReady(c,x) &&
      c.role===cashOwner(x) && c.visiblePeople.some(p=>p.id===x.p.id);
  }
  function cashLines(x,editable=false){
    const a=calc(x);
    const auto=(a.systemCash||[]).map(l=>[e(l.item),yuan(l.cents),'大数据',e(l.reason)+'<br><small>批次 '+e(l.batch)+' · '+e(l.ref)+'</small>',...(editable?['只读']:[])]);
    const manual=(laterCash&&x.r.cashFreeze?x.r.cashItems||[]:[]).map((v,i)=>[
      e(v.item),yuan(v.cents),'人工 · '+e(v.author),e(v.reason)+(v.talk?'<br><small>'+e(v.talk)+' · 已谈话并经双方确认</small>':''),
      ...(editable?['<button class="pa-link" type="button" data-editcash="'+i+'">编辑</button> <button class="pa-link" type="button" data-rmcash="'+i+'">移除</button>']:[])]);
    if(a.amount==null)return note('扣罚数据待大数据回传。');
    return auto.length||manual.length?table(['扣罚条目','扣罚金额','来源','判定依据',...(editable?['操作']:[])],[...auto,...manual]):'';
  }
  function formulaLine(x){
    const a=calc(x),ds=a.ds||[];
    const main=ds.filter(d=>d.m.category===base),score=ds.find(d=>d.m.category===behavior);
    if(!score || !finite(score.input)||!finite(score.part)||!main.length||main.some(d=>!finite(d.part)))return '';
    const pct=main.reduce((sum,d)=>sum+Number(d.m.weight),0);
    const coeff=main.reduce((sum,d)=>sum+d.part,0)*100/pct;
    if(!(pct>0)||pct+Number(score.m.weight)!==100||Number(score.m.manualScore?.max)!==100)return '';
    return '<div class="cashcalc"><span>基础绩效 '+fmt(coeff)+' × '+fmt(pct)+'%</span><span>＋</span><span>综合评价 '+fmt(score.input)+' 分 ÷ 100 × '+fmt(score.m.weight)+'%</span><b>＝ '+fmt(a.total)+'（保护前加权系数）</b></div>';
  }
  function editCash(c,x,index=-1) {
    if(!cashEnabled(c,x))return;
    const old=x.r.cashItems||[], current=old[index], store=front(x.p);
    const types=['服务规范违规','客户投诉','其他'];
    if(['产品专家','销售主管'].includes(x.p.job))types.unshift('关键指标造假');
    if(['展厅店长','空间店长','全功能销售总监'].includes(x.p.job))types.unshift('关键指标造假（店长连带）');
    const date=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date());
    const coefficient=fmt(calc(x).value);
    const prior=cashTotal(x)-(current?.cents||0);
    const parseCents=v=>{const n=Number(v);return /^\d+(?:\.\d{1,2})?$/.test(v)&&n>0&&Number.isSafeInteger(Math.round(n*100)+prior)?Math.round(n*100):0};
    form(c,current?'编辑人工扣罚':'新增人工扣罚',
      '<div class="cashwide cashperson"><strong>'+e(x.p.name)+'（'+e(x.p.id)+'）</strong>　'+e(x.p.job)+'　·　'+c.month+'</div>'+
      field('扣罚条目','<select autofocus name="item" required><option value="">请选择扣罚条目</option>'+types.map(t=>'<option '+(t===current?.item?'selected':'')+'>'+e(t)+'</option>').join('')+'</select>')+
      field('扣罚金额（元）','<input name="amount" type="text" inputmode="decimal" placeholder="填写本次金额" required value="'+(current?(current.cents/100).toFixed(2):'')+'">')+
      '<div class="cashwide">'+field('扣罚依据','<textarea name="reason" rows="2" maxlength="500" required placeholder="填写具体事项及认定依据">'+e(current?.reason||'')+'</textarea>')+'</div>'+
      (store?field('绩效谈话日期','<input type="date" name="talk" max="'+date+'" required value="'+e(current?.talk||'')+'">')+
      '<label class="cashtalk"><input type="checkbox" name="confirmed" required> 店长与员工已谈话，并确认本次扣罚事项和金额</label>':'')+
      '<div class="cashwide cashsummary"><span>本月扣罚合计 <strong data-cashtotal>'+yuan(prior+(current?.cents||0))+'</strong></span><span>冻结系数 <strong>'+coefficient+'</strong></span></div>'+
      '<small class="cashwide">合计包含大数据自动扣罚及本月人工扣罚。请勿重复登记。</small>',
      '确认保存',(f,d)=>{
        if(!cashEnabled(c,x))return '当前结果已变更，请重新核对。';
        const cents=parseCents(f.amount.trim());
        if(!types.includes(f.item)||!f.reason.trim())return '请选择扣罚条目并填写依据。';
        if(!cents)return '扣罚金额须大于 0，最多保留两位小数。';
        if(store&&(!f.confirmed||!f.talk||f.talk>date))return '请登记已完成的绩效谈话并确认。';
        const item={item:f.item,reason:f.reason.trim(),cents,talk:store?f.talk:'',author:c.role,at:now()};
        const next=old.slice();next.splice(current?index:next.length,current?1:0,item);
        x.r.cashItems=next;
        save(c,x,(current?'修改':'新增')+'扣罚 · '+item.item+' '+yuan(item.cents)+'，本月合计 '+yuan(cashTotal(x)));
      },d=>{
        d.classList.add('cash-modal');
        const input=d.querySelector('[name=amount]');
        input.oninput=()=>{const v=input.value.trim(),n=parseCents(v);d.querySelector('[data-cashtotal]').textContent=v&&!n?'请核对金额':yuan(prior+n)};
      });
  }
  const cashState=x=>laterCash&&x.r.state==='已核对'?(x.r.cashFreeze?'已冻结':'未冻结'):x.r.state;
  function cashPanel(c,rows){
    if(!['1+N店长','后台业务老师','后台HRBP'].includes(c.role))return '';
    const list=rows.filter(x=>cashOwner(x)&&(c.role===cashOwner(x)||c.role==='后台HRBP')&&x.r.state!=='待月结');
    c.on('[data-pr-cashmode]','click',()=>{
      const target=new URL(location.href);
      if(laterCash)target.searchParams.delete('manual');
      else target.searchParams.set('manual','preview');
      location.href=target.href;
    });
    c.on('[data-pr-cashfreeze]','click',(_,el)=>{
      const x=list[+el.dataset.prCashfreeze];
      if(!laterCash||!x||!freezeReady(c,x)||x.r.cashFreeze)return;
      form(c,'模拟绩效冻结',note(e(x.p.name)+' · '+c.month+'　绩效系数 '+fmt(calc(x).value))+
         note('本地演示冻结后的办理状态。人工扣罚按金额单列，不能改动已冻结的绩效系数。'),'模拟冻结',()=>{
           if(!freezeReady(c,x)||x.r.cashFreeze)return '本期结果已变化，请重新核对。';
           x.r.cashFreeze={key:x.key,coefficient:calc(x).value,at:now()};
           save(c,x,'模拟绩效冻结 · 系数 '+fmt(x.r.cashFreeze.coefficient));
         });
    });
    c.on('[data-pr-cash]', 'click',(_,el)=>{
      const x=list[+el.dataset.prCash];if(x)editCash(c,x);
    });
    c.on('[data-pr-cashlist]', 'click',(_,el)=>{
      const x=list[+el.dataset.prCashlist]; if(!x)return;
      const a=calc(x);
      c.modal(x.p.name+' · '+c.month+' 扣罚明细',formulaLine(x)+
        (cashLines(x,cashEnabled(c,x))||note('本月无扣罚。'))+
        note('本月扣罚合计 '+yuan(a.amount==null?null:cashTotal(x))+'　·　绩效系数 '+fmt(a.value))+
        note('自动扣罚由大数据判定并回传，示例金额仅供演示。'),d=>{
        for(const b of d.querySelectorAll('[data-editcash]'))b.onclick=()=>editCash(c,x,+b.dataset.editcash);
        for(const b of d.querySelectorAll('[data-rmcash]'))b.onclick=()=>{
          if(!cashEnabled(c,x))return;
          const i=+b.dataset.rmcash,l=x.r.cashItems[i];
          form(c,'移除人工扣罚',note(e(x.p.name)+' · '+e(l.item)+' '+yuan(l.cents)+'，移除后本月合计 '+yuan(cashTotal(x)-l.cents)),'确认移除',()=>{
            if(!cashEnabled(c,x))return '当前结果已变更，请重新核对。';
            x.r.cashItems.splice(i,1);save(c,x,'移除人工扣罚 · '+l.item+' '+yuan(l.cents));
          })
        }
      });
    });
    const lines=list.map((x,i)=>{
      const a=calc(x),automated=a.autoYuan==null?null:Math.round(a.autoYuan*100);
      const acts=[btn('cashlist',i,'查看明细')];
      if(laterCash && freezeReady(c,x)&&!x.r.cashFreeze)acts.push(btn('cashfreeze',i,'模拟冻结'));
      if(cashEnabled(c,x))acts.push(btn('cash',i,'＋ 人工扣罚'));
      const state=a.amount==null?'待回传':cashState(x);
      return [e(x.p.name),e(x.p.job),'<b>'+fmt(a.value)+'</b>',yuan(automated),
        ...(laterCash?[yuan(Math.round(a.manualYuan*100)),'<b>'+yuan(automated===null?null:cashTotal(x))+'</b>']:[]),e(state),acts.join('　')];
    });
    const tip=laterCash?'先模拟绩效冻结，再由店长或后台业务老师登记人工扣罚。自动扣罚仍由大数据判定。':'大数据按业务规则判定并回传扣罚金额，绩效系数保持不变。';
    return card(laterCash?'本月扣罚 · 后续版预览':'本月扣罚 · 自动判定',
      note(tip)+(list.length===1?formulaLine(list[0]):'')+
      table(['员工','岗位','绩效系数','自动扣罚',...(laterCash?['人工扣罚','扣罚合计']:[]),'状态','操作'],lines,'暂无已核对的绩效结果'),
      btn('cashmode',0,laterCash?'返回本期预览':'预览后续版 · 人工扣罚'));
  }

  function results(c) {
    const personal = c.role === '小区';
    const districtView = c.role === '区域总';
    const currentRows = context => records(context)
        .filter((x) => x.pl && (!personal || ['已发布', '已归档'].includes(x.r.state)))
        .map((x) => ({ ...x, status: x.r.state }));
    const raw = currentRows(c),
      f = filtered(c, 'results', raw, [['state', '结果状态', (x) => x.status]]),
      groups = new Map();
    for (const x of f.data) {
      const org = districtView ? x.p.district : orgOf(x.p);
      if (!org) continue;
      const key = districtView ? JSON.stringify([x.p.org,x.p.district]) : cohortKey(c.month,x.p);
      if (!groups.has(key)) groups.set(key, { scope: x.p.scope, title: org, xs: [] });
      groups.get(key).xs.push(x);
    }
    const gs = [...groups.values()];
    if (c.role === '后台HRBP') c.on('[data-pr-calibrate]', 'click', (_,el) => {
      const group=gs[Number(el.dataset.prCalibrate)];
      if (group) calibrationDialog(c,group,raw);
    });
    c.on('[data-pr-org]', 'click', (_, el) => {
      const g = gs[+el.dataset.prOrg];
      if (!g) return;
      c.modal(
        '人员结果 · ' + g.title,
        table(
          ['姓名', '岗位', '绩效系数', '扣罚金额（元）', '办理状态','校准档位', '操作'],
          g.xs.map((x) => {
            const a = calc(x);
            return [
              e(x.p.name),
              e(x.p.job),
              fmt(a.value),
              a.amount==null?"待回传":fmt(a.amount),
              e(cashState(x)), e(x.r.distribution?.label || (usesDistribution(x) ? '—' : '该岗位已关闭正态分布')),
              btn('person', x.p.id, '查看明细'),
            ];
          }),
        ),
        (d) =>
          d
            .querySelectorAll('[data-pr-person]')
            .forEach((el) => (el.onclick = () => detail(c, el.dataset.prPerson, 'results'))),
      );
    });
    const hs = [
        '结果层级',
        districtView ? '所属小区' : '区域 / 门店',
        '考核人数',
        '待月结',
        '已核对',
        '已发布',
        '已归档',
        '已核对人员系数区间',
        '已核对扣罚合计（元）',
      ],
      rows = gs.map((g) => {
        const done = g.xs
          .filter((x) => x.r.state !== '待月结')
          .map(calc)
          .filter((v) => v.value != null);
        return [
          districtView ? '小区' : g.scope === '区域中台' ? '区域' : '门店',
          g.title,
          g.xs.length,
          ...['待月结', '已核对', '已发布', '已归档'].map(
            (st) => g.xs.filter((x) => x.r.state === st).length,
          ),
          done.length
            ? fmt(Math.min(...done.map((v) => v.value))) + ' ～ ' + fmt(Math.max(...done.map((v) => v.value)))
            : '—',
          done.some(d=>d.amount==null)?'待回传':done.length ? fmt(done.reduce((v, d) => v + d.amount, 0)) : '—',
        ];
      });
    const download = window.PerfMonthlyExports;
    const personColumns = download.resultHeaders(districtView);
    const out = download.resultRows(c.month,districtView,f.data,calc);
    c.on('[data-pr-months]','click',()=>download.openMonths(c,currentRows,f.matches,calc));
    const exportButton = btn('months','','按月导出 Excel');
    if (personal) {
      bindDetails(c, 'results');
      return f.box + card(
        '本人绩效结果',
        table(
          [...personColumns, '操作'],
          out.map((row, i) => [...row.map(e), btn('detail', f.data[i].p.id, '查看绩效明细')]),
          '暂无符合条件的已发布绩效结果',
        ),
        exportButton,
      );
    }
    return (
      f.box + cashPanel(c,f.data) + appealsInbox(c, f.data) +
      card(
        districtView ? '所辖小区绩效结果' : '区域及门店绩效结果',
        note('系数区间和扣罚合计仅统计已核对、已发布或已归档人员。') +
          table(
            [...hs, '操作'],
            rows.map((row, i) => [...row.map(e), btn('org', i, '查看人员结果')+(c.role==='后台HRBP' && gs[i].xs.some(usesDistribution) ? ' '+btn('calibrate',i,'组织校准') : '')]),
          ),
        exportButton,
      )
    );
  }
  function mine(c) {
    if (!['小区', '1线员工'].includes(c.role)) return card('我的绩效', note('请切换至受评人身份。'));
    const personId = window.PFIdentity?.employeeId();
    const person = c.visiblePeople.find(p => p.id === personId);
    if (c.planNoticeId) {
      const linkedVersion = window.PerfPlans.versionsForPerson(c.db, c.month, personId).find(p => p.id === c.planNoticeId);
      const body = person && linkedVersion && window.PerfPlans.personalPlanBody(c, linkedVersion.id);
      return card(body ? linkedVersion.title + ' · V' + (linkedVersion.version || 1) : '岗位方案通知',
        (body || note('这份方案未向本人下发或链接已失效。')) + '<a href="#performance/mine">返回我的绩效</a>');
    }
    if (!person) return card('我的绩效', note('当前账号未匹配到本月考核人员。'));
    const versions = window.PerfPlans.versionsForPerson(c.db, c.month, personId);
    const x = byId(c, personId);
    const notifications = card(
      '岗位方案通知',
      table(['方案', '版本', '下发时间', '方案状态', '操作'], versions.map(plan => [
        e(plan.title), e('V' + (plan.version || 1)), e(plan.releasedAt || '—'),
        plan.status === '已下发' ? '当前生效' : '历史版本',
        `<a href="#performance/mine?plan=${e(encodeURIComponent(plan.id))}">查看本版方案</a>`,
      ]), '本月暂无岗位方案通知'),
    );
    if (!x) return card('我的岗位方案', note('本月暂无已下发的岗位方案。')) + notifications;
    const { pl, r } = x;
    const show = ['已发布', '已归档'].includes(r.state);
    const plan = card(
      '我的岗位方案',
      note(`${person.name} · ${person.job} · ${person.store || person.org}`) +
        `<h3>${e(pl.title)} · V${e(pl.version || 1)}</h3>` +
        planAllocationText(pl) + table(
          ['考核项目', '类别', '占总绩效'],
          pl.metrics.map(m => [e(m.name), e(m.category), metricWeight(pl, m)]),
        ) + window.PerfPlans.commissionBody(pl),
    ) + notifications;
    c.on('[data-pr-appeal]', 'click', () => appeal(c, x));
    c.on('[data-pr-appeal-history]', 'click', (_, el) => {
      const current = byId(c, personId);
      if (!current || !ownAppeal(c, current)) return;
      const a = current.r.appeals[Number(el.dataset.prAppealHistory)];
      if (!a) return;
      c.modal('申诉记录 · ' + a.item, note(a.at + ' · ' + appealState(current, a) + ' · ' + appealRoute(current, a)) +
        '<h3>异议及依据</h3>' + note(a.why) + evidenceSlot +
        '<h3>处理反馈</h3>' + note(appealFeedback(a)),
        dialog => showEvidence(dialog.querySelector('[data-pr-evidence]'), a));
    });
    bindDetails(c, 'mine');
    return plan +
      card(
        '我的绩效结果',
        show
          ? `<div class="pa-stats"><div class="pa-stat"><strong>${fmt(calc(x).value)}</strong><span>最终绩效系数</span></div><div class="pa-stat"><strong>${calc(x).amount==null?"待回传":fmt(calc(x).amount)}</strong><span>扣罚金额（元）</span></div></div>` +
              note(r.state === '已发布' ? '有异议可在申诉期内提交，无异议无需操作。' : '本期结果已归档，可查看绩效明细。') +
              `<div class="pa-actions">${btn('detail', x.p.id, '查看绩效明细')}${r.state === '已发布' && appealItems(x).length ? btn('appeal', '', '提交申诉', !active(c, 'appeal')) : ''}</div>`
          : note('本期绩效结果尚未发布。'),
      ) +
      (r.appeals.length
        ? card(
            '我的申诉记录',
            table(
              ['申诉项目', '办理部门', '状态', '处理反馈', '操作'],
              r.appeals.map((z, i) => [e(z.item), e(appealRoute(x, z)), tag(appealState(x, z)), e(appealFeedback(z)),
                btn('appeal-history', i, '查看申诉记录')]),
            ),
          )
        : '');
  }
  function priorMonth(value, offset) {
    const [year, month] = value.split('-').map(Number);
    return new Date(Date.UTC(year, month-1-offset, 1)).toISOString().slice(0,7);
  }
  function samePosition(person, plan) {
    const jobs = window.PerfNationalMetrics;
    return person.scope === plan.scope &&
      jobs.canonicalJob(person.job) === jobs.canonicalJob(plan.job) &&
      jobs.canonicalBiz(person.biz,person.scope,person.job) === jobs.canonicalBiz(plan.biz,plan.scope,plan.job);
  }
  function historyForTrial(c, month, person, draft) {
    const versions = window.PerfPlans.versionsForPerson(c.db, month, person.id);
    let latest;
    for (const plan of versions) {
      if (!samePosition(person, plan)) continue;
      const owner = plan.people.find(p => p.id === person.id);
      const assignment = {...person,...owner};
      if (!window.PerfPlans.matchesPlanAudience(draft, assignment)) continue;
      if (c.role === '区域总' && (assignment.org !== person.org || assignment.district !== person.district) ||
          c.role === '1+N店长' && window.PerfAdmin.storeTitle(assignment) !== window.PerfAdmin.storeTitle(person)) continue;
      const key = JSON.stringify([month,plan.id,plan.version || 1,person.id]);
      const record = c.db.resultCases?.[key];
      if (!record) continue;
      latest ||= {plan,record};
      if (['已发布','已归档'].includes(record.state) && finite(record.calculationSnapshot?.value)) {
        return {plan,record,previous:Number(record.calculationSnapshot.value),source:plan.title+' · V'+(plan.version || 1)};
      }
    }
    if (!versions.length) return window.PerfFixedPool?.archivedTrialExample?.(month,person) || {};
    return latest || {};
  }
  function replayForPerson(c, draft, month, person) {
    const {plan:oldPlan,record,previous,source} = historyForTrial(c,month,person,draft);
    const frozen = record?.calculationSnapshot;
    const recorded = {...record?.fixedInputs};
    for (const rule of frozen?.rules || []) for (const item of rule.fields || []) {
      if (item.field?.key) recorded[item.field.key] = item.value;
    }
    for (const entry of frozen?.ds || []) for (const field of entry.fixedReading?.inputs || []) {
      recorded[field.key] = field.value;
    }
    const replayInputs = {...(window.PerfMetricBindings?.values(month,person) ?? window.PerfRuleStore?.values(month,person)), ...recorded};
    const compatible = new Set((oldPlan?.metrics || []).filter(old => draft.metrics.some(m =>
      m.id === old.id && m.version === old.version && m.category === old.category && m.formula === old.formula &&
      m.actualKey === old.actualKey && m.ruleRecord?.version === old.ruleRecord?.version)).map(m=>m.id));
    const compatibleValues = obj => Object.fromEntries(Object.entries(obj || {}).filter(([key])=>compatible.has(key)));
    const values = compatibleValues(record?.values);
    for (const d of frozen?.ds || []) if (d.m && compatible.has(d.m.id) && d.m.category === base && finite(d.input)) values[d.m.id] = d.input;
    let fixedInputs;
    if (Object.keys(recorded).length) {
      fixedInputs = {};
      const requested = draft.metrics.filter(m=>m.fixedMetric);
      if (draft.metrics.some(m=>m.workbookMetric)) requested.push(window.PerfFixedPool.get('fixed-sales-training'));
      for (const m of requested) {
        const reading=window.PerfFixedPool.calculate(m,{month,person});
        for (const field of reading.inputs) fixedInputs[field.key]=field.value;
      }
      Object.assign(fixedInputs,recorded);
    }
    const manual=compatibleValues(record?.manual);
    for (const audit of frozen?.rules || []) {
      const task=audit.task?.id;
      if (task?.startsWith('rule-confirm:') && record?.manual?.[task]) manual[task]=record.manual[task];
    }
    const r = {state:'待月结',manual,values,fixedInputs,penaltyTalks:record?.penaltyTalks,appeals:[],changes:[],log:[]};
    const calculated=compute({p:person,pl:draft,r,period:month,ruleMonth:draft.month,replayInputs});
    return {month,p:person,calculated,previous:previous ?? null,source};
  }
  function trialRows(c,plan,months) {
    const recipients=new Set(window.PerfPlans.visibleRecipients(c,plan).map(p=>p.id));
    return months.flatMap(month=>{
      const matched=new Set(), rows=[];
      for (const person of c.historyPeople(month,plan)) {
        if (matched.has(person.id) || !recipients.has(person.id) || !samePosition(person,plan) ||
            !window.PerfPlans.matchesPlanAudience(plan,person)) continue;
        matched.add(person.id);
        rows.push(replayForPerson(c,plan,month,person));
      }
      if (matched.size < recipients.size) rows.push({month,note:(recipients.size-matched.size)+' 位接收人员在该月没有匹配的任职记录'});
      return rows;
    });
  }
  const trialDelta = row => finite(row?.calculated?.value) && finite(row.previous)
    ? Number((Number(fmt(row.calculated.value))-Number(fmt(row.previous))).toFixed(4)) : null;
  function trialSummary(rows) {
    let pairs=0, higher=0, lower=0, same=0, missing=0, noBaseline=0, before=0, after=0;
    for (const row of rows) {
      if (!row.p) continue;
      if (!finite(row.calculated?.value)) {missing++;continue;}
      const delta=trialDelta(row);
      if (delta === null) {noBaseline++;continue;}
      pairs++;before+=Number(row.previous);after+=Number(row.calculated.value);
      if (delta > 0) higher++;
      else if (delta < 0) lower++;
      else same++;
    }
    return {pairs,higher,lower,same,missing,noBaseline,total:pairs+missing+noBaseline,
      meanBefore:pairs ? before/pairs : null,meanAfter:pairs ? after/pairs : null,meanChange:pairs ? (after-before)/pairs : null};
  }
  const signedTrial = n => !finite(n) ? '—' : (Number(fmt(n))>0 ? '+' : '')+fmt(n);
  function trialReport(rows,months) {
    const summary=trialSummary(rows);
    const perMonth=months.map(month=>{
      const r=trialSummary(rows.filter(row=>row.month===month));
      return [e(month),r.pairs,fmt(r.meanBefore),fmt(r.meanAfter),signedTrial(r.meanChange),r.higher+' / '+r.same+' / '+r.lower];
    });
    const distribution=months.flatMap(month=>{
      const counts=new Map();
      for (const row of rows) if (row.month===month && trialDelta(row)!==null) {
        const add=(value,i)=>{const key=fmt(value), entry=counts.get(key)||[0,0];entry[i]++;counts.set(key,entry);};
        add(row.previous,0);add(row.calculated.value,1);
      }
      return [...counts].sort((a,b)=>+a[0]- +b[0]).map(([value,[old,current]])=>[e(month),value,old,current]);
    });
    const stats = (value, label) => '<div class="pa-stat"><strong>'+e(value)+'</strong><span>'+e(label)+'</span></div>';
    return '<h3>试算结果对比</h3><div class="pa-stats">'+stats(summary.pairs,'可比人次')+
      stats(summary.missing,'缺少数据，未算出')+stats(summary.noBaseline,'已算出，无历史正式结果')+'</div>'+
      note(summary.pairs ? '在可比人员中，上升 '+summary.higher+' 人次，持平 '+summary.same+' 人次，下降 '+summary.lower+' 人次。同一员工每月计一次。' :
        '所选月份暂无可比结果。请查看人员明细中的原因，或更换历史月份。')+
      table(['月份','可比人次','原平均系数','试算平均系数','平均变化','上升 / 持平 / 下降'],perMonth)+
      (distribution.length ? '<details><summary>查看新旧系数分布</summary>'+table(['历史月份','绩效系数','原方案人数','新方案人数'],distribution)+'</details>' : '')+
      '<h3>人员明细</h3><div data-trial-rows></div>';
  }
  function trialDetails(root,rows,plan) {
    const size=20, last=Math.max(1,Math.ceil(rows.length/size));
    const render=page=>{
      const cells=rows.slice((page-1)*size,page*size).map(row=>{
        if (!row.p) return [e(row.month),'—','—','—','—',e(row.note)];
        const a=row.calculated, delta=trialDelta(row);
        const reason=!finite(a.value) ? a.reason || '未算出' : !finite(row.previous) ? '无历史正式结果' : '查看指标';
        const detail='<details><summary>'+e(reason)+'</summary>'+table(['指标','占总绩效','试算系数','计分依据'],
          a.ds.map(d=>{
            const basis=d.fixedReading?.substitution || d.m.formula;
            return [e(d.m.name),metricWeight(plan,d.m),fmt(d.score),e(d.msg)+(basis ? '<small class="pa-plan-category">'+e(basis)+'</small>' : '')];
          }))+'</details>';
        return [e(row.month),e(row.p.name),fmt(row.previous)+(row.source ? '<small class="pa-plan-category">'+e(row.source)+'</small>' : ''),
          fmt(a.value),signedTrial(delta),detail];
      });
      root.innerHTML=table(['历史月份','员工','原正式系数','新方案系数','变化','依据'],cells)+
        (last>1?'<div class="pa-actions"><button type="button" data-prev '+(page===1?'disabled':'')+'>上一页</button><span>'+page+' / '+last+'</span><button type="button" data-next '+(page===last?'disabled':'')+'>下一页</button></div>':'');
      if (last>1) {root.querySelector('[data-prev]').onclick=()=>render(page-1);root.querySelector('[data-next]').onclick=()=>render(page+1);}
    };
    render(1);
  }
  function openTrial(c,plan,{onBack,backLabel = '返回下发预览'} = {}) {
    if (!plan || !['后台HRBP','后台业务老师','区域总','1+N店长'].includes(c.role)) return;
    const people = window.PerfPlans.visibleRecipients(c,plan);
    if (!people.length) { c.toast('当前权限范围内没有可试算的方案人员。'); return; }
    const example = [1,2,3].map(n => priorMonth(plan.month,n));
    c.modal('历史试算 · '+plan.title,
      note('用本次方案的指标和权重重算历史月份，与同一员工、同一月份已发布或归档的绩效系数对比。') +
      '<form data-trial-form><fieldset><legend>历史月份</legend><div class="pa-actions" data-trial-months></div></fieldset>'+
      '<div class="pa-actions"><input type="month" aria-label="其他历史月份" data-trial-other max="'+e(example[0])+'">'+
      '<button type="button" data-trial-add>添加月份</button><button class="pa-primary" type="submit">开始试算</button></div>'+
      '<p class="pa-note" role="status"></p></form><div data-trial-report></div>'+
      (onBack ? '<footer class="pa-actions"><button type="button" data-trial-back>'+e(backLabel)+'</button></footer>' : ''),
      dialog => {
        if (onBack) {
          dialog.querySelector('[data-trial-back]').onclick=onBack;
          dialog.querySelector('.pa-close').addEventListener('click',onBack);
          dialog.addEventListener('keydown',event=>{
            if (event.key === 'Escape') {event.preventDefault();event.stopPropagation();onBack();}
          });
        }
        const container = dialog.querySelector('[data-trial-months]'), picker = dialog.querySelector('[data-trial-other]'),
          status = dialog.querySelector('[role=status]'), report = dialog.querySelector('[data-trial-report]');
        const valid = month => /^\d{4}-(0[1-9]|1[0-2])$/.test(month) && month < plan.month;
        const add = (month,checked) => {
          const found = [...container.querySelectorAll('input')].find(el => el.value === month);
          if (found) { found.checked=checked; return; }
          const box=document.createElement('input'), label=document.createElement('label');
          box.type='checkbox'; box.value=month; box.checked=checked; label.append(box,' '+month); container.append(label);
        };
        example.forEach((month,i)=>add(month,i===0));
        function reset() {report.replaceChildren(); status.textContent='';}
        container.onchange = reset;
        dialog.querySelector('[data-trial-add]').onclick=() => {
          if (!valid(picker.value)) {status.textContent='请选择方案考核月之前的月份。';return;}
          add(picker.value,true);picker.value='';reset();
        };
        dialog.querySelector('form').onsubmit=ev => {
          ev.preventDefault();
          const months=[...container.querySelectorAll(':checked')].map(el=>el.value).filter(valid).sort();
          if (!months.length) {reset();status.textContent='请至少选择一个历史月。';return;}
          const rows = trialRows(c,plan,months);
          status.textContent='已完成 '+months.length+' 个月的试算，结果仅供下发前核对。';
          report.innerHTML=trialReport(rows,months);
          trialDetails(report.querySelector('[data-trial-rows]'),rows,plan);
        };
      });
  }
  window.PerfPlanTrial = {open:openTrial,rows:trialRows,summary:trialSummary};
  Object.assign(pages, { tracking, tasks, results, mine });
  window.PerfResultsAdmin = {
    calculate: calc,
    counts: (c) => {
      const xs = records(c).filter((x) => x.pl);
      const taskScope = evaluationContext(c);
      const taskRows = taskScope === c ? xs : records(taskScope).filter(x => x.pl);
      return {
        pendingTasks: taskRows.filter(x => !locked(x)).reduce(
          (n, x) =>
            n +
            [...x.pl.metrics, ...(calc(x).rules || []).map((z) => z.task).filter(Boolean)].filter(
              (m) => taskAction(taskScope,x,m) && !completed(x,m),
            ).length,
          0,
        ),
        released: xs.filter((x) => ['已发布', '已归档'].includes(x.r.state)).length,
      };
    },
  };
})();
