/* Performance configuration contract. Released metric entries are immutable snapshots. */
(() => {
  'use strict';
  const api = (window.PerfPlans = {});
  const fixedMode = () => window.PerfMetricMode?.fixed === true;
  const fixedMetrics = () => window.PerfFixedPool.list();
  // Older plan versions predate this setting and used the organization calibration workflow.
  api.normalDistributionEnabled = plan => Boolean(plan) && plan.normalDistributionEnabled !== false;
  const distributionLabel = plan => api.normalDistributionEnabled(plan) ? '开启' : '关闭';
  const commissions = window.PerfCommissionPool?.list() || [];
  const commissionIds = new Set(commissions.map(m => m.id));
  const isCommission = m => m?.category === '提成' || commissionIds.has(m?.id);
  const commissionJobs = biz => commissions.filter(m => !biz || m.biz === biz).flatMap(m => m.jobs);
  // db.metrics[]: id,name,category,biz,scope,jobs[],definition,source,algorithm,target,bands,manualScore:{min,max,base,criteria}.
  // Published plan versions carry the notification recipients in people and its time in releasedAt.
  api.forPerson = (db, month, personId, context) =>
    (db.plans || []).find(
      (p) => p.status === '已下发' && p.month === month &&
        (['区域总', '1+N店长', '1+N总经理'].includes(context?.role) ? scoped(context, p) : activePeople(p)).some((x) => x.id === personId),
    );
  api.versionsForPerson = (db, month, personId) =>
    (db.plans || []).filter((p) => p.month === month && ['已下发', '历史版本'].includes(p.status) &&
      p.people?.some((x) => x.id === personId)).map(p => p.status === '已下发' && p.supersededPeople?.includes(personId)
        ? {...p,status:'历史版本'} : p).sort((a, b) => (b.version || 1) - (a.version || 1));
  const C = ['基础绩效', '保护机制', '扣罚项', '行为评价'],
    A = ['达成率', '区间取值', '全量阶梯', '分段累进'],
    un = '通用',
    e = (v) =>
      String(v ?? '').replace(
        /[&<>"']/g,
        (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
      ),
    clone = (v) => JSON.parse(JSON.stringify(v)),
    id = () => globalThis.crypto?.randomUUID?.() || String(Date.now()) + Math.random().toString(36).slice(2),
    now = () => new Date().toLocaleString('zh-CN', { hour12: false }),
    unique = (x) => [...new Set(x.filter(Boolean))],
    num = (x) => x !== null && x !== undefined && String(x).trim() !== '' && Number.isFinite(+x),
    sum = (xs) => xs.reduce((s, x) => s + (Number(x.weight) || 0), 0),
    pct = (x) => Number(x.toFixed(4)),
    weighted = (m) => [C[0], C[3]].includes(m.category),
    HR = (c) => c.role === '后台HRBP',
    allowed = (c, stage) => HR(c) && c.isOpen(stage),
    opt = (xs, val = '', first = '') =>
      (first ? `<option value="">${e(first)}</option>` : '') +
      xs.map((x) => `<option value="${e(x)}"${x === val ? ' selected' : ''}>${e(x)}</option>`).join(''),
    button = (a, t, cls = 'pa-link', v = '') =>
      `<button type="button" class="${cls}" data-${a}="${e(v)}">${e(t)}</button>`,
    row = (cells, tag = 'td') => '<tr>' + cells.map((x) => `<${tag}>${x}</${tag}>`).join('') + '</tr>',
    table = (cols, rows) =>
      `<div class="pa-scroll"><table class="pa-table"><thead>${row(cols.map(e), 'th')}</thead><tbody>${rows || `<tr><td colspan="${cols.length}" class="pa-note">暂无符合条件的记录</td></tr>`}</tbody></table></div>`,
    card = (title, html, actions = '') =>
      `<section class="pa-card"><div class="pa-toolbar"><h2 class="pa-title">${title}</h2><div class="pa-actions">${actions}</div></div>${html}</section>`,
    field = (label, control) => `<label>${label}${control}</label>`,
    sel = (name, xs, v, first) => `<select name="${name}">${opt(xs, v, first)}</select>`,
    input = (name, v = '', extra = '') => `<input name="${name}" value="${e(v)}" ${extra}>`,
    footer = (t) =>
      `<p class="pa-error" role="alert"></p><footer class="pa-actions">${button('cancel', '取消', '')}<button class="pa-primary" type="submit">${t}</button></footer>`,
    businessForJob = p => window.PerfNationalMetrics?.canonicalBiz?.(p.biz, p.scope, p.job) || p.biz,
    grp = p => [businessForJob(p), p.scope, window.PerfNationalMetrics?.canonicalJob?.(p.job) || p.job].join(' / ');
  const predecessors = p => p.priorIds || (p.priorId ? [p.priorId] : []);
  const regional = '区域中台', storeScope = '一线（1+N）';
  const business = '后台业务老师', regionManager = '区域总', storeManager = '1+N店长';
  function activePeople(plan) {
    const superseded = new Set(plan.status === '已下发' ? plan.supersededPeople || [] : []);
    return (plan.people || []).filter(person => !superseded.has(person.id));
  }
  const headquarters = '后台HRBP';
  const isStoreLead = p => p.scope === storeScope && ['1+N店长','1+N总经理','全功能总经理'].includes(p.job);
  api.isStoreLead = isStoreLead;
  function ownerOf(p) {
    if (p.workflowOwner === '1+N总经理') return storeManager;
    return [regionManager, storeManager].includes(p.workflowOwner) ? p.workflowOwner : headquarters;
  }
  function localShare(p) {
    if (p.allocation?.version === 2) return Number(p.allocation.flexShare) || 0;
    if (p.scope === regional) return (p.regionElectives ?? (ownerOf(p) === regionManager)) ? 50 : 0;
    return p.storeElectives ? 20 : 0;
  }
  function routeOwner(p) {
    if (p.scope === regional) return regionManager;
    if (!localShare(p)) return business;
    return isStoreLead(p) ? regionManager : storeManager;
  }
  function statusLabel(p) {
    if (p.status !== '草稿') return p.status;
    if (ownerOf(p) === regionManager) return '待大区办理';
    if (ownerOf(p) === storeManager) return '待店长办理';
    const complete = p.allocation?.version === 2 ? !window.PerfPlanAllocation.validate(p) :
      Math.abs(sum((p.metrics || []).filter(weighted))-100) < 1e-7;
    return routeOwner(p) === business && p.people?.length && complete ? '待业务下发' : '总部配置中';
  }
  const national = '全国';
  const allUnits = '全部组织';
  function unitOf(person) {
    if (person.scope === regional)
      return person.district ? 'district:' + person.district : '';
    const store = window.PerfAdmin.storeTitle(person);
    return store ? 'store:' + store.slice(person.org.trim().length + 3) : '';
  }
  const unitLabel = key => key === allUnits ? key : key.slice(key.indexOf(':') + 1);
  function personOrganization(p) {
    if (p.store) return p.org ? window.PerfAdmin.storeTitle(p) : p.store;
    if (p.district && p.org && !p.district.startsWith(p.org)) return p.org + ' · ' + p.district;
    return p.district || p.org || '原名单';
  }
  function savedAudience(p) {
    const range = p.audience || {};
    return {regions:Array.isArray(range.regions) ? unique(range.regions) : [range.region || p.org || national], unit:range.unit || allUnits};
  }
  function matchesAudience(audience, person) {
    const regions = audience.regions;
    return (regions.includes(national) || regions.includes(person.org)) &&
      (audience.unit === allUnits || audience.unit === unitOf(person));
  }
  function sameAudience(first, second) {
    return first.unit === second.unit && first.regions.length === second.regions.length &&
      first.regions.every(region => second.regions.includes(region));
  }
  api.matchesPlanAudience = (plan,person) => {
    if (!matchesAudience(savedAudience(plan),person)) return false;
    const assigned = plan.handoffUnit;
    if (!assigned || assigned === person.org) return true;
    if (!person.store) return false;
    return assigned === window.PerfAdmin.storeTitle(person) || (assigned === person.store &&
      plan.people?.some(snapshot=>snapshot.id === person.id && snapshot.org === person.org));
  };
  function appliesAt(p) {
    if (p.audience) {
      const {regions,unit} = savedAudience(p);
      return [regions.includes(national) ? '全国共用' : regions.join('、'), unit === allUnits ? '' : unitLabel(unit)].filter(Boolean).join(' · ');
    }
    if (p.scope === regional && p.areaOverride) return p.org;
    return '全国共用';
  }
  function scopeLabel(p) {
    const unit = p.handoffUnit;
    if (p.scope === regional && unit && !p.areaOverride && appliesAt(p) === '全国共用') return '全国模板 · ' + unit;
    if (unit && p.audience?.unit !== allUnits && appliesAt(p).startsWith(unit + ' · ')) return appliesAt(p);
    return appliesAt(p) + (unit && unit !== appliesAt(p) ? ' · ' + unit : '');
  }
  function inCharge(c,p) {
    return !!p && p.status === '草稿' && ownerOf(p) === c.role &&
      (c.role === headquarters || (p.people?.length && scoped(c,p).length === p.people.length));
  }
  function canEditPlan(c, p) {
    if (!c.isOpen('config')) return false;
    if (!p || p.status === '已下发') return c.role === headquarters;
    return inCharge(c, p) && (c.role === headquarters || localShare(p) > 0);
  }
  function canReleasePlan(c,p) {
    return p?.status === '草稿' && c.isOpen('release') && c.role === routeOwner(p) &&
      (c.role === business ? ownerOf(p) === headquarters : inCharge(c,p));
  }
  function canHandoff(c,p) {
    return c.isOpen('config') && c.role === headquarters && inCharge(c,p) && routeOwner(p) !== business;
  }
  function handoffLabel(p) {
    if (p.scope === regional && !localShare(p)) return '交大区下发';
    return routeOwner(p) === regionManager ? '交大区办理' : '交店长办理';
  }
  api.pendingPlans = c => c.db.plans.filter(p => p.month === c.month && p.status === '草稿' &&
    (canEditPlan(c,p) || canReleasePlan(c,p))).length;
  const isComprehensive = m => m?.category === C[3] && (
    ['demo-behavior', 'fixed-manual-evaluation'].includes(m.id) || /综合(?:行为)?评价|店长自主评价/.test(m.name || '')
  );
  api.isComprehensive = isComprehensive;
  const ui = { library: { page: 1, filters: {} }, plans: { page: 1, filters: {} }, districtPlans: { page: 1, filters: {} } };
  api.setLibraryCategory = category => {
    ui.library.filters = category ? {category} : {};
    ui.library.page = 1;
  };
  function compatible(m, p) {
    return (
      !isCommission(m) &&
      (!m.biz || m.biz === un || m.biz === p.biz) &&
      (!m.scope || m.scope === un || m.scope === p.scope) &&
      (!m.jobs?.length || m.jobs.includes(p.job))
    );
  }
  function normalize(m) {
    const cat =
      m.category ||
      (m.type === '行为评价' || m.sourceType === '主观评价' || m.algorithm === '人工评分'
        ? C[3]
        : /保护|保底/.test(m.name)
          ? C[1]
          : /扣罚|处罚/.test(m.name)
            ? C[2]
            : C[0]);
    return {
      ...m,
      id: m.id || id(),
      name: m.name,
      category: cat,
      biz: m.business || m.biz || un,
      scope: m.scope || un,
      jobs: m.jobs || (m.job ? [m.job] : []),
      algorithm: cat === C[3] ? '人工评分' : m.algorithm || '',
      manualScore: m.manualScore || (cat === C[3] ? window.PFScoring?.manual?.(m) : null),
      version: m.version || 1,
    };
  }
  // Earlier quantity examples stored the monthly target in the plan. New drafts
  // reference the two monthly data fields while issued versions retain their snapshot.
  const demoQuantities = new Map([
    ['成交目标达成', ['demoDealsActual', 'demoDealsTarget']],
    ['销量目标达成', ['demoSalesActual', 'demoSalesTarget']],
    ['有效回访量', ['demoVisitsActual', 'demoVisitsTarget']],
    ['按时完成量', ['demoOnTimeActual', 'demoOnTimeTarget']],
    ['交付完成量', ['demoDeliveryActual', 'demoDeliveryTarget']],
    ['服务工单完成量', ['demoServiceActual', 'demoServiceTarget']],
    ['活动有效线索', ['demoMarketActual', 'demoMarketTarget']],
    ['内容有效线索', ['demoMediaActual', 'demoMediaTarget']],
  ]);
  function bindDemoQuantity(m) {
    if (!m.fixedMetric && m.targetMode === 'field' && m.actualKey && m.targetKey && Object.hasOwn(m, 'target')) {
      const copy = { ...m };
      delete copy.target;
      return copy;
    }
    if (m.fixedMetric || m.category !== C[0] || m.algorithm !== A[0] ||
        m.actualKey || m.targetKey || m.ruleRecord || m.customRule || m.targetMode === 'fixed') return m;
    const keys = demoQuantities.get(m.name);
    if (!keys) return m;
    const [actualKey, targetKey] = keys;
    const field = window.PerfMetricBindings?.sourceFields.find(f => f.key === actualKey);
    if (!field || (field.biz !== un && m.biz !== field.biz && m.business !== field.biz)) return m;
    const bound = { ...m, source: field.label, actualKey, targetKey, targetMode: 'field', readingUnit: field.unit };
    delete bound.target;
    return bound;
  }
  const pg = (c, page, total) => {
    const s = ui[page],
      max = Math.max(1, Math.ceil(total / 12));
    s.page = Math.max(1, Math.min(s.page, max));
    c.on('[data-paging]', 'click', (_, el) => {
      s.page += Number(el.dataset.paging);
      c.refresh();
    });
    return `<div class="pa-actions" style="margin-top:12px"><small>共 ${total} 条 · 每页 12 条</small><button data-paging="-1" ${s.page === 1 ? 'disabled' : ''}>上一页</button><span>${s.page} / ${max}</span><button data-paging="1" ${s.page === max ? 'disabled' : ''}>下一页</button></div>`;
  };
  const customAlgorithm = '自定义规则';
  // Only resolve a version for library selection and draft publication. A
  // distributed plan always uses its own immutable copy of ruleRecord.
  function resolveMetric(m, month, person) {
    if (fixedMode() || m.fixedMetric) return m;
    const record = window.PerfRuleStore?.metricVersion?.(m.id, month, person);
    if (record)
      return {
        ...m,
        ...(m.standardBinding && simpleRatio(record) ? ratioSettings(record) : {}),
        algorithm: m.standardBinding && simpleRatio(record) ? A[0] : customAlgorithm,
        customRule: true,
        ruleRecord: clone(record),
      };
    // A legacy metric retains its original method outside the custom version's
    // period and job scope. New custom metrics have no implicit calculation.
    const legacy = !m.standardBinding && m.category === C[0] && A.includes(m.algorithm) && Boolean(m.source);
    return { ...m, customRule: m.customRule && !legacy, ruleRecord: null };
  }
  function simpleRatio(record) {
    const branches = record?.rule?.branches;
    const first = branches?.[0];
    return (
      branches?.length === 1 &&
      first.when == null &&
      first.action.type === 'set' &&
      first.action.value.op === 'div' &&
      first.action.value.args?.length === 2 &&
      first.action.value.args[0]?.field &&
      (first.action.value.args[1]?.field || num(first.action.value.args[1]?.value))
    );
  }
  function metricRuleLabel(m) {
    const record = m.ruleRecord;
    if (!record) return '';
    if (!simpleRatio(record)) return record.name + ' · V' + record.version;
    const [actual, target] = record.rule.branches[0].action.value.args;
    const label = (k) => record.rule.fields.find((f) => f.key === k)?.label || k;
    return (
      label(actual.field) +
      ' ÷ ' +
      (target.field ? label(target.field) : target.value) +
      ' · V' +
      record.version
    );
  }
  function ratioSettings(record) {
    const [actual, target] = record.rule.branches[0].action.value.args;
    return {
      actualKey: actual.field,
      targetKey: target.field || '',
      targetMode: target.field ? 'field' : 'fixed',
      target: target.field ? '' : target.value,
      biz: record.biz,
      scope: record.scope,
      jobs: record.jobs || [],
    };
  }
  function versionOfMetric(m) {
    const versions = window.PerfRuleStore?.versions?.() || [];
    return versions.filter((v) => v.metricId === m.id).sort((a, b) => b.version - a.version)[0];
  }
  function openCustom(c, m, template, compareMetric = '') {
    if (fixedMode() || isCommission(m)) return;
    if (!allowed(c, 'config') || !window.PerfRuleEditor || !window.PerfRuleStore) return;
    const previous = versionOfMetric(m);
    if (!previous && !template && m.actualKey && m.algorithm === A[0])
      template = window.PerfMetricBindings.ratio(m.actualKey, m.targetKey || '', m.target);
    window.PerfRuleStore.registerMetric({
      ...m,
      id: m.id,
      name: m.name,
      definition: m.definition,
      category: C[0],
      biz: m.biz,
      scope: m.scope,
      jobs: [...(m.jobs || [])],
      customRule: true,
      ...(m.catalogEntryId ? { catalogEntryId: m.catalogEntryId } : {}),
    });
    window.PerfRuleEditor.open(
      c,
      previous
        ? { metricId: m.id, ruleId: previous.id, compareMetric }
        : {
            metricId: m.id,
            compareMetric,
            template,
            name: m.name + '计分规则',
            month: c.month,
            record: {
              id: 'metric-rule-' + m.id,
              metric: { id: m.id, name: m.name },
              name: m.name + '计分规则',
              biz: m.biz || un,
              scope: m.scope || un,
              jobs: m.jobs || [],
              effectiveFrom: c.month,
            },
          },
    );
  }
  function jobChoices(c, biz, selected, originalBiz, originalJobs) {
    const extra = biz === originalBiz || biz === un ? originalJobs : [];
    return window.PerfMetricBindings.jobs(c, biz, extra)
      .map(
        (job) =>
          '<label style="display:block;padding:3px"><input type="checkbox" name="jobs" value="' +
          e(job) +
          '" ' +
          (selected.includes(job) ? 'checked' : '') +
          '>' +
          e(job) +
          '</label>',
      )
      .join('');
  }
  function jobsPicker() {
    return '<div><span>适用岗位</span><details style="margin-top:4px"><summary style="border:1px solid #cbd5e2;border-radius:4px;padding:7px 10px;cursor:pointer" data-jobsum></summary><div data-joblist style="max-height:155px;overflow:auto;padding:5px"></div></details></div>';
  }
  function linkJobs(c, form, originalBiz, originalJobs = []) {
    const list = form.querySelector('[data-joblist]');
    const selected = () => [...list.querySelectorAll('input:checked')].map((el) => el.value);
    const summary = () => {
      const biz = form.elements.biz.value;
      form.querySelector('[data-jobsum]').textContent =
        selected().join('、') || (biz === un ? '全部岗位' : biz + '全部岗位');
    };
    function draw(values) {
      list.innerHTML = jobChoices(c, form.elements.biz.value, values, originalBiz, originalJobs);
      summary();
    }
    draw(originalJobs);
    form.elements.biz.addEventListener('change', () => draw(selected()));
    list.addEventListener('change', summary);
    return selected;
  }
  function newCustom(c, entry) {
    if (fixedMode()) return;
    if (!allowed(c, 'config')) return;
    const catalogKey = entry ? 'sales-' + entry.id : '';
    const existing =
      catalogKey && c.db.metrics.find((m) => m.id === catalogKey || m.catalogEntryId === entry.id);
    if (existing) {
      openCustom(c, existing, entry?.rule);
      return;
    }
    c.modal(
      entry ? '从销售资料建立指标' : '新增自定义指标',
      '<form>' +
        field('指标名称', input('name', entry?.name, 'required autofocus maxlength="100"')) +
        field(
          '指标定义',
          '<textarea name="definition" required maxlength="2000">' + e(entry?.definition) + '</textarea>',
        ) +
        '<div class="pa-form-grid">' +
        field(
          '业务线',
          sel('biz', unique([un, entry?.biz, ...c.people.map((p) => p.biz)]), entry?.biz || un),
        ) +
        field('适用层级', sel('scope', unique([un, ...c.people.map((p) => p.scope)]), un)) +
        '</div>' +
        jobsPicker() +
        footer('下一步：设置计算方法') +
        '</form>',
      (d) => {
        const f = d.querySelector('form');
        linkJobs(c, f, entry?.biz || un, entry?.jobs || []);
        f.querySelector('[data-cancel]').onclick = c.close;
        f.onsubmit = (ev) => {
          ev.preventDefault();
          if (!allowed(c, 'config')) return;
          const data = new FormData(f),
            m = {
              id: catalogKey || id(),
              name: data.get('name').trim(),
              definition: data.get('definition').trim(),
              biz: data.get('biz'),
              scope: data.get('scope'),
              jobs: data.getAll('jobs'),
              category: C[0],
              customRule: true,
              ...(entry ? { catalogEntryId: entry.id } : {}),
            };
          let msg = '';
          if (!m.name || !m.definition) msg = '请填写指标名称和定义。';
          if (
            c.db.metrics.some(
              (x) =>
                x.name === m.name &&
                x.biz === m.biz &&
                x.scope === m.scope &&
                [...(x.jobs || [])].sort().join() === [...m.jobs].sort().join(),
            )
          )
            msg = '同一范围已有此指标，请在指标列表中为其配置规则。';
          if (msg) {
            f.querySelector('[role=alert]').textContent = msg;
            return;
          }
          openCustom(c, m, entry?.rule);
        };
      },
    );
  }
  api.newCustom = newCustom;
  api.resolveMetric = resolveMetric;
  function jobMetrics(job) {
    return window.PerfNationalMetrics.forJob(job.biz, job.scope, job.job);
  }
  const managerScoreSource = m => (m.inputs || []).some(input => ['店长评分','店长评定系数'].includes(input));
  function isScoreItem(metric) {
    return ['计算公式', '计分口径'].includes(metric.kind) && !managerScoreSource(metric);
  }
  function workbookItem(metric, job) {
    return { ...metric, workbookMetric: true, version: '2026-12-02', category: C[0],
      biz: job.biz, scope: job.scope, jobs: [job.job], weight: metric.weight ?? '' };
  }
  function checkMetric(m) {
    if (m.category === C[2]) return '扣罚按大数据回传金额单列，请移除旧扣罚项。';
    if (m.workbookMetric) {
      const entry = jobMetrics({biz:m.biz, scope:m.scope, job:m.jobs[0]}).find(x => x.id === m.id);
      return entry && isScoreItem(entry) && entry.formula === m.formula ? '' : '请核对本岗位当前清单中的公式。';
    }
    if (isCommission(m)) return '提成按金额单独核算，不能加入绩效计分项。';
    if (fixedMode()) {
      const master = window.PerfFixedPool.get(m.id);
      if (!m.fixedMetric || !master) return '请选择一期固定指标目录中的指标。';
      if (master.status !== '可选用') return '该指标口径待核对，暂不能下发。';
      if (master.version !== m.version) return '指标口径已更新，请编辑草稿并重新保存。';
      return '';
    }
    if (!m.name?.trim() || !m.definition?.trim()) return '请填写指标名称和指标定义。';
    if (m.category === C[1] && m.protection) {
      if (!window.PerfRuleEngine?.validateProtection) return '保护规则计算未加载。';
      return window.PerfRuleEngine.validateProtection(m.protection, window.PerfRuleStore.fields());
    }
    if (m.customRule || m.ruleRecord) {
      const v = m.ruleRecord;
      if (!v || v.status !== 'published' || !v.rule || v.metricId !== m.id)
        return '本月暂无适用的已发布规则。';
      if (m.category !== C[0] || v.rule.scope !== 'metric') return '基础绩效须绑定指标级规则。';
      if (!window.PerfRuleEngine) return '规则引擎未加载。';
      return window.PerfRuleEngine.validate(v.rule);
    }
    if (m.category === C[3]) {
      const v = m.manualScore || {};
      if (!num(v.min) || !num(v.max) || +v.min < 0 || +v.max <= 0 || +v.min >= +v.max || !v.criteria?.trim())
        return '请填写有效的最低分、最高分及评分标准。';
      if (num(v.base) && (+v.base < +v.min || +v.base > +v.max)) return '基准分须在评分范围内。';
    } else if ([C[1], C[2]].includes(m.category)) {
      if (m.category === C[2] && !['系数', '元'].includes(m.unit)) return '请选择扣罚单位。';
      if (!m.condition?.trim() || !num(m.adjustValue) || +m.adjustValue < 0)
        return '请填写触发条件和非负的调整系数。';
    } else {
      if (!m.source?.trim() || !A.includes(m.algorithm)) return '请在指标库补全业务值和计分方式。';
      if (m.algorithm === A[0]) {
        if (m.targetMode === 'field') {
          const fields = window.PerfRuleStore?.fields?.() || window.PerfMetricBindings?.sourceFields || [];
          if (![m.actualKey, m.targetKey].every(key => fields.some(f => f.key === key && f.type === 'number')))
            return '请在指标库绑定实际值与目标值字段。';
        } else if (m.targetMode === 'fixed') {
          if (!num(m.target) || +m.target <= 0) return '固定计分标准须大于零。';
        } else return '请在指标库绑定实际值与目标值字段，再下发方案。';
      }
      if (m.algorithm !== A[0]) {
        if (!m.bands || window.PFCalc?.bandError?.(m)) return '请补全有效的分档口径。';
      }
    }
    return '';
  }
  function checkPlan(p) {
    if (p.allocation?.version === 2) {
      const issue = window.PerfPlanAllocation.validate(p);
      if (issue) return issue;
    } else {
      if (!p.metrics.some((m) => m.category === C[0])) return '请至少选择一项基础绩效。';
      const ws = p.metrics.filter(weighted);
      if (ws.some((m) => !num(m.weight) || +m.weight <= 0 || +m.weight > 100) || Math.abs(sum(ws) - 100) > 1e-7)
        return '基础绩效与行为评价的权重合计须为 100%，选用项权重须大于 0。';
      const comprehensive = p.metrics.filter(isComprehensive);
      if (comprehensive.length > 1 || (comprehensive.length && Math.abs(sum(comprehensive) - 20) > 1e-7))
        return '综合评价占本期绩效的 20%，请核对综合评价的权重。';
    }
    for (const m of p.metrics) {
      const err = checkMetric(m);
      if (err) return m.name + '：' + err;
      if ((m.workbookMetric && !jobMetrics(p).some(entry => entry.id === m.id)) ||
          (fixedMode() && !m.workbookMetric && !compatible(window.PerfFixedPool.get(m.id), p)))
        return m.name + '不适用于当前业务线、层级或岗位。';
    }
    if (p.commissions?.length) {
      const available = window.PerfCommissionPool?.forPlan(p.month, p) || [];
      const ids = new Set();
      for (const saved of p.commissions) {
        const master = available.find(m => m.id === saved.id);
        if (ids.has(saved.id) || !master || master.version !== saved.version || master.formula !== saved.formula)
          return '提成指标与当月岗位口径不符，请重新编辑草稿并保存。';
        ids.add(saved.id);
      }
    }
    if (!p.people?.length) return '本方案没有可接收人员。';
    return '';
  }
  function fixedSnapshots(metrics) {
    return metrics.map(m => m.workbookMetric ? clone(m) : {...window.PerfFixedPool.snapshot(m.id), weight:m.weight,
      ...(m.allocationGroup ? {allocationGroup:m.allocationGroup,groupWeight:m.groupWeight} : {})});
  }
  api.checkMetric = checkMetric;
  api.normalize = normalize;
  api.validate = checkPlan;
  api.categories = C;
  api.init = function (db, people, month) {
    db.metrics ||= [];
    db.plans ||= [];
    db.planMonths ||= {};
    db.metricHistory ||= [];
    // Previously assigned drafts had no enforceable local budget. Preserve their selections
    // for HQ to review; issued versions and recipients keep the exact historic snapshot.
    const oldStoreDrafts = db.plans.filter(p => p.status === '草稿' && !p.allocationVersion &&
      [regionManager,storeManager].includes(ownerOf(p)));
    for (const p of oldStoreDrafts) {
      p.regionElectives = p.scope === regional;
      p.storeElectives = p.scope === storeScope;
      const share = localShare(p);
      const base = p.metrics.find(m => weighted(m) && !isComprehensive(m));
      if (p.id?.startsWith('workflow-assignment-') && p.metrics.length === 1 && base && !p.updatedAt) {
        base.weight = 100 - share;
        p.headOfficeItems = [base.id];
      } else {
        p.workflowOwner = headquarters;
        p.handoffUnit = '';
        p.headOfficeItems = [];
      }
      p.allocationVersion = 1;
    }
    if (fixedMode()) {
      db.metrics = fixedMetrics().map(m => window.PerfFixedPool.snapshot(m));
      if (!db.planMonths[month]) {
        if (month === '2026-11') seedFixedPlans(db, people, month);
        db.planMonths[month] = true;
      }
      return oldStoreDrafts.length > 0;
    }
    let old = {};
    if (!db.catalogInitialized || !db.planMonths[month]) {
      try {
        old = JSON.parse(localStorage.getItem('autoops.performance.flow.11') || '{}') || {};
      } catch {}
    }
    if (!db.catalogInitialized) {
      const seen = new Map(),
        add = (m, override = false) => {
          const x = normalize(m),
            k = [x.biz, x.scope, x.jobs.join(','), x.name].join('|');
          if (!seen.has(k)) {
            seen.set(k, x);
            db.metrics.push(x);
          } else if (override) {
            const previous = seen.get(k);
            Object.assign(previous, x, { id: previous.id });
          }
          return seen.get(k);
        };
      for (const [biz, nam] of Object.entries({
        销售: '成交目标达成',
        交付: '交付完成量',
        售后: '服务工单完成量',
        市场: '活动有效线索',
        新媒体: '内容有效线索',
      }))
        add({
          id: 'demo-base-' + biz,
          name: nam,
          biz,
          definition: '考核期内归属被考核人的有效业务量。',
          source: nam + '实际值',
          target: 50,
          algorithm: A[0],
          demo: true,
        });
      add({
        id: 'demo-behavior',
        name: '综合行为评价',
        category: C[3],
        definition: '依据本期工作记录评价协作与服务表现。',
        manualScore: {
          min: 0,
          max: 100,
          base: null,
          criteria: '结合服务记录、协作记录及异常处理情况逐项说明评分依据。',
        },
        demo: true,
      });
      add({
        id: 'demo-floor',
        name: '示例 · 绩效保护',
        category: C[1],
        definition: '符合本期保护条件时采用保底系数。',
        condition: '经确认符合本期保护条件',
        adjustValue: 0.8,
        demo: true,
      });
      add({
        id: 'demo-penalty',
        name: '示例 · 服务规范扣罚',
        category: C[2],
        definition: '已确认的服务规范违规事项。',
        condition: '当期存在核实后的服务规范违规事项',
        adjustValue: 0.05,
        unit: '系数',
        demo: true,
      });
      for (const m of old.library || []) if (m && typeof m.name === 'string') add(m, true);
      for (const group of window.PFFrontline || [])
        for (const m of [...(group.metrics || []), ...(group.options || [])])
          add({ business: group.biz, scope: group.scope, job: group.job, ...m });
      db.catalogInitialized = true;
    }
    db.metrics = db.metrics.map(bindDemoQuantity);
    for (const plan of db.plans) {
      if (plan.status === '草稿') plan.metrics = plan.metrics.map(bindDemoQuantity);
    }
    if (window.PerfRuleEditor && !db.protectionTemplatesAdded) {
      const examples = [['store', '新店保护', [1, 0.85]], ['employee', '新员工保护', [1, 1]]].map(([kind, name, coefficients]) => normalize({
        id: 'demo-protection-' + kind, name: '示例 · ' + name, category: C[1], biz: '销售',
        definition: kind === 'store' ? '按门店开业日期判断保护期。' : '按员工入职日期判断保护期。',
        protection: { ...window.PerfRuleEditor.protectionDefaults(kind), coefficients }, algorithm: '按月保护', demo: true,
      }));
      const insert = db.metrics.findIndex(m => m.id === 'demo-floor');
      db.metrics.splice(insert < 0 ? 0 : insert, 0, ...examples.filter(row => !db.metrics.some(m =>
        m.id === row.id || (m.name === row.name && m.category === row.category && m.biz === row.biz))));
      db.protectionTemplatesAdded = true;
    }
    if (db.planMonths[month]) return oldStoreDrafts.length > 0;
    db.planMonths[month] = true;
    const historical = (old.plans || []).filter((p) => p.month === month);
    for (const p of historical) {
      if (!Array.isArray(p.metrics) || !p.people?.length) continue;
      const metrics = p.metrics.map((m) => {
        const x = normalize(m);
        const linked = db.metrics.find(
          (z) =>
            z.name === x.name &&
            z.biz === x.biz &&
            z.scope === x.scope &&
            z.jobs.join('|') === x.jobs.join('|'),
        );
        const snapshot = { ...x, id: linked?.id || x.id, weight: m.weight ?? 0 };
        return p.stage === 'active' ? snapshot : bindDemoQuantity(snapshot);
      });
      for (const [index, a] of (p.adjustments || []).entries()) {
        if (!a?.name) continue;
        const amount = a.type === '金额扣罚',
          deduct = a.type === '扣分';
        metrics.push(
          normalize({
            id: p.id + '-adjust-' + index,
            name: a.name,
            category: amount || deduct ? C[2] : '历史加分（待配置）',
            definition: a.condition || a.name,
            condition: a.condition || '',
            adjustValue: amount && num(a.value) ? +a.value : null,
            unit: amount ? '元' : '分（待配置）',
            weight: 0,
          }),
        );
      }
      const imported = clone(p);
      delete imported.received;
      db.plans.push({
        ...imported,
        status: p.stage === 'active' ? '已下发' : '草稿',
        metrics,
        version: p.version || 1,
      });
    }
    // Seed examples only for the original demo month. New periods start empty.
    if (!historical.length && month === '2026-11') {
      const groups = new Map();
      for (const x of people) {
        const k = grp(x);
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k).push(x);
      }
      let i = 0;
      for (const rows of groups.values()) {
        const x = rows[0],
          b = db.metrics.find((m) => m.id === 'demo-base-' + x.biz);
        if (!b) continue;
        const workflowExample = rows.some(p => ['E121', 'E122'].includes(p.id));
        const active = i++ % 4 !== 2 || workflowExample || rows.some((p) => p.id === 'E011'),
          withBehavior = active && (workflowExample || i % 3 === 1);
        const metrics = [{ ...clone(b), weight: withBehavior ? 80 : 100 }];
        if (withBehavior)
          metrics.push({ ...clone(db.metrics.find((x) => x.id === 'demo-behavior')), weight: 20 });
        if (workflowExample || i % 3 === 1)
          metrics.push({ ...clone(db.metrics.find((x) => x.id === 'demo-penalty')), weight: 0 });
        db.plans.push({
          id: 'demo-' + month + '-' + x.id,
          demo: true,
          title: x.job + '月度绩效方案',
          biz: x.biz,
          org: '全国',
          scope: x.scope,
          job: x.job,
          month,
          status: active ? '已下发' : '草稿',
          metrics,
          people: rows.map(recipientSnapshot),
          version: 1,
          releasedAt: active ? '演示初始下发' : '',
          createdBy: business,
        });
      }
    }
    return oldStoreDrafts.length > 0;
  };
  function seedFixedPlans(db, people, month) {
    const groups = new Map();
    for (const person of people) {
      const key = grp(person);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(person);
    }
    for (const recipients of groups.values()) {
      const person = recipients[0];
      const metric = db.metrics.find(m => m.category === C[0] && m.status === '可选用' && compatible(m, person));
      if (!metric) continue;
      const workflowExample = recipients.some(p => ['E121','E122'].includes(p.id));
      const issued = workflowExample || recipients.some(p => ['E004', 'E011'].includes(p.id));
      const metrics = [{...window.PerfFixedPool.snapshot(metric), weight:workflowExample ? 80 : 100}];
      if (workflowExample) for (const [id, weight] of [['fixed-manual-evaluation',20]]) {
        metrics.push({...window.PerfFixedPool.snapshot(id), weight});
      }
      db.plans.push({
        id: 'fixed-plan-' + month + '-' + person.id, title: person.job + '月度绩效方案', month,
        biz: person.biz, org: '全国', scope: person.scope, job: person.job,
        status: issued ? '已下发' : '草稿', people: recipients.map(recipientSnapshot),
        metrics, version: 1, ...(workflowExample ? {normalDistributionEnabled:false}:{}),
        createdBy: business, releasedAt: issued ? '演示初始下发' : '', demo: true,
      });
    }
  }
  // Independent demo plans also appear for reviewers who already have saved plan versions.
  api.workflowExamples = () => [
    {id:'E121', name:'门店示例员工', biz:'交付', job:'交付体验专家', org:'华东大区', district:'华东一区', store:'华东大区 · 示范一店', scope:'一线（1+N）'},
    {id:'E122', name:'小区示例员工', biz:'市场', job:'市场区域运营岗', org:'华东大区', district:'华东一区', store:'', performanceOrgLevel:'小区', scope:'区域中台'},
  ];
  api.seedWorkflow = (db, people, month) => {
    let added = false;
    for (const person of people) {
      const id = 'review-workflow-' + month + '-' + person.id;
      if (db.plans.some(plan => plan.id === id || (plan.month === month && plan.people?.some(row => row.id === person.id)))) continue;
      const basic = fixedMode() ? (person.store ? 'fixed-person-deliveries' : 'fixed-market-leads') : 'demo-base-' + person.biz;
      const ids = [basic, fixedMode() ? 'fixed-manual-evaluation' : 'demo-behavior'];
      const items = ids.map(id => db.metrics.find(m => m.id === id));
      if (items.some(m => !m)) continue;
      db.plans.push({id, month, title:person.job + '月度绩效方案', biz:person.biz, org:'全国', scope:person.scope,
        job:person.job, status:'已下发', version:1, demo:true, normalDistributionEnabled:false, createdBy:business, releasedAt:'演示初始下发',
        people:[recipientSnapshot(person)], metrics:items.map((m,i) => ({...clone(m),weight:[80,20,0][i]}))});
      added = true;
    }
    // Two recipient-scoped drafts show local processing while the prior published version is still in effect.
    if (fixedMode()) for (const person of people) {
      const draftId = 'workflow-assignment-' + month + '-' + person.id;
      if (db.plans.some(p => p.id === draftId)) continue;
      const prior = api.forPerson(db,month,person.id);
      if (!prior) continue;
      const store = !!person.store;
      const base = prior.metrics.find(m => m.category === C[0] && m.fixedMetric);
      if (!base) continue;
      db.plans.unshift({...clone(prior), id:draftId, title:person.job + '月度绩效方案', org:store ? '全国' : person.org,
        scope:person.scope, workflowOwner:store ? storeManager : regionManager, areaOverride:!store, regionElectives:!store, storeElectives:store, allocationVersion:2,
        allocation:{version:2,fixedShare:60,flexShare:40,mode:store ? 'review' : 'mixed'},
        headOfficeItems:[base.id], handoffUnit:store ? window.PerfAdmin.storeTitle(person) : person.org, status:'草稿', priorIds:[prior.id],
        version:(prior.version || 1)+1, metrics:[{...clone(base),allocationGroup:'fixed',groupWeight:100,weight:60},
          {...window.PerfFixedPool.snapshot('fixed-manual-evaluation'),allocationGroup:'flex',groupWeight:store ? 100 : 50,weight:store ? 40 : 20}], people:[recipientSnapshot(person)],
        createdBy:business, handedOffAt:'演示交办', releasedAt:'',releasedBy:''});
      added=true;
    }
    return added;
  };
  function filterBox(c, key, fields) {
    const s = ui[key];
    c.on('[data-filter-form]', 'submit', (ev, form) => {
      ev.preventDefault();
      s.filters = Object.fromEntries(new FormData(form));
      if (key === 'library') c.syncLibraryCategory(s.filters.category);
      s.page = 1;
      c.refresh();
    });
    if (key === 'library') {
      c.on('[data-filter-form] [name=biz]', 'change', (_, el) => {
        const jobs = el.form.elements.job;
        const choices = libraryJobs(c, el.value);
        jobs.innerHTML = opt(choices, choices.includes(jobs.value) ? jobs.value : '', '全部');
      });
    }
    c.on('[data-reset]', 'click', () => {
      if (key === 'library') c.syncLibraryCategory('');
      s.filters = {};
      s.page = 1;
      c.refresh();
    });
    return card(
      '筛选',
      `<form data-filter-form class="pa-filters">${fields.map(([k, label, options]) => field(label, options ? sel(k, options, s.filters[k], '全部') : input(k, s.filters[k], `placeholder="输入${label}"`))).join('')}<div class="pa-actions">${button('reset', '重置', '')}<button class="pa-primary">查询</button></div></form>`,
    );
  }
  function validRows(items, s) {
    return items.filter((m) =>
      Object.entries(s.filters).every(
        ([key, v]) =>
          !v ||
          (key === 'name'
            ? String(m.name || m.title).includes(v)
            : key === 'job'
              ? (m.job ? m.job === v : !m.jobs?.length || m.jobs.includes(v))
              : key === 'district' ? m.districts?.includes(v) : m[key] === v),
      ),
    );
  }
  function editMetric(c, orig, preset) {
    if (fixedMode() || isCommission(orig || preset)) return;
    if (!allowed(c, 'config')) return;
    const saved = orig?.standardBinding && versionOfMetric(orig);
    const x = {
        ...clone(orig || preset || {}),
        ...(saved && simpleRatio(saved) ? ratioSettings(saved) : {}),
      },
      binding = window.PerfMetricBindings,
      standard = Boolean(orig?.standardBinding && versionOfMetric(orig)),
      legacySource = orig && !x.actualKey && x.source && x.category === C[0] ? x.source : '',
      bizes = unique([un, ...c.people.map((p) => p.biz), ...c.db.metrics.map((m) => m.biz), x.biz]),
      scopes = unique([un, ...c.people.map((p) => p.scope), x.scope]);
    const oldUsage =
      orig && c.db.plans.some((p) => p.status === '已下发' && p.metrics.some((m) => m.id === orig.id));
    const score = x.manualScore || {};
    const protectionUI = window.PerfRuleEditor;
    const initialProtection = x.protection || (orig && x.category === C[1] ? { ...protectionUI.protectionDefaults(), kind:'manual' } : protectionUI.protectionDefaults());
    c.modal(
      orig ? '编辑指标' : '新增指标',
      `<form><div class="pa-form-grid">${field('指标名称', input('name', x.name, 'required maxlength="100" autofocus'))}${field('指标分类', sel('category', C, x.category || C[0]))}${field('业务线', sel('biz', bizes, x.biz || un))}${field('适用层级', sel('scope', scopes, x.scope || un))}${jobsPicker()}</div>${field('指标定义', `<textarea required name="definition" maxlength="2000">${e(x.definition)}</textarea>`)}<fieldset data-kind="base"><legend>基础绩效计分</legend><div class="pa-form-grid">${field('计分方式', sel('algorithm', A, A.includes(x.algorithm) ? x.algorithm : A[0]))}
      ${field('实际值字段', '<select name="actualKey"></select>')}
      <label data-target-mode>目标来源${sel('targetMode', ['读取已有目标', '使用固定目标'], x.targetMode === 'fixed' ? '使用固定目标' : '读取已有目标')}</label>
      <label data-target-field>目标值字段<select name="targetKey"></select></label>
      <label data-target>固定目标值${input('target', x.target ?? '', 'type="number" step="any"')}</label>
      </div><p data-readout class="pa-note" aria-live="polite"></p>
      <label data-bands>分档口径（下限:上限:分值；多档用分号分隔）${input('bands', x.bands, 'placeholder="0:80:60;80:100:85;100:*:110"')}</label></fieldset><fieldset data-kind="score"><legend>人工评分标准</legend><div class="pa-form-grid">${field('最低分', input('min', score.min ?? 0, 'type="number" min="0" step="any"'))}${field('最高分', input('max', score.max ?? 100, 'type="number" min="0" step="any"'))}${field('基准分（选填）', input('base', score.base, 'type="number" step="any"'))}</div>${field('评分标准', `<textarea name="criteria" placeholder="填写评分档次、对应分值和判断依据">${e(score.criteria)}</textarea>`)}</fieldset><fieldset data-kind="protection"><legend>保护配置</legend>${protectionUI.protectionControls(initialProtection, true)}</fieldset><fieldset data-kind="adjust"><legend>适用规则</legend>${field('触发条件', input('condition', x.condition))}<div class="pa-form-grid"><label><span data-adjustlabel></span>${input('adjustValue', x.adjustValue, 'type="number" min="0" step="any"')}</label><label data-unit>扣罚单位${sel('unit', ['系数', '元'], x.unit || '系数')}</label></div></fieldset>${oldUsage ? '<p class="pa-note">已下发方案保留原评分口径。此次修改保存为新版本，供后续方案选用。</p>' : ''}${footer('保存指标')}</form>`,
      (d) => {
        const f = d.querySelector('form'),
          n = f.elements,
          q = (k) => f.querySelector(k),
          jobsVal = linkJobs(c, f, x.biz || un, x.jobs || []),
          isRatio = () => n.algorithm.value === A[0],
          readsTarget = () => isRatio() && n.targetMode.value === '读取已有目标',
          fieldOptions = () => binding.numberFields(c, n.biz.value);
        const legacyKey = '__previous_source__';
        let generatedName = '', generatedDefinition = '';
        function updateProtectionText() {
          const kind = n.category.value === C[1] ? n.protectionKind.value : '';
          const text = kind === 'store' ? ['新店保护', '按门店开业日期判断保护期。'] :
            kind === 'employee' ? ['新员工保护', '按员工入职日期判断保护期。'] : ['', ''];
          if (!orig && (!n.name.value || n.name.value === generatedName)) n.name.value = text[0];
          if (!orig && (!n.definition.value || n.definition.value === generatedDefinition)) n.definition.value = text[1];
          [generatedName, generatedDefinition] = text;
        }
        const readProtection = protectionUI.bindProtection(f, initialProtection, updateProtectionText);
        function refreshFields(initial) {
          const all = fieldOptions();
          const actual = initial ? x.actualKey || (legacySource ? legacyKey : '') : n.actualKey.value;
          const target = initial ? x.targetKey || '' : n.targetKey.value;
          const choices = (items, value, prompt) =>
            '<option value="">' +
            e(prompt) +
            '</option>' +
            items
              .map(
                (item) =>
                  '<option value="' +
                  e(item.key) +
                  '" ' +
                  (item.key === value ? 'selected' : '') +
                  '>' +
                  e(item.label || item.key) +
                  '</option>',
              )
              .join('');
          const prev =
            legacySource && (x.biz === n.biz.value || n.biz.value === un)
              ? [{ key: legacyKey, label: legacySource + '（原取值口径）' }]
              : [];
          n.actualKey.innerHTML = choices([...prev, ...all], actual, '选择实际值字段');
          n.targetKey.innerHTML = choices(all, target, '选择已有目标字段');
        }
        function preview() {
          const biz = n.biz.value,
            jobs = jobsVal(),
            scope = n.scope.value;
          const roster = (c.visiblePeople || c.people).filter(
            (p) =>
              (biz === un || p.biz === biz) &&
              (scope === un || p.scope === scope) &&
              (!jobs.length || jobs.includes(p.job)),
          );
          const keys = [n.actualKey.value, readsTarget() && n.targetKey.value].filter(
            (key) => key && key !== legacyKey,
          );
          const person =
            (keys.length &&
              roster.find((p) => keys.every((key) => binding.preview(c, key, p).value != null))) ||
            roster[0];
          const selected = fieldOptions();
          const readings = new Map(person ? keys.map((k) => [k, binding.preview(c, k, person)]) : []);
          function describe(key) {
            if (!key) return '请选择字段';
            if (key === legacyKey) return legacySource + '（原取值口径）';
            const def = selected.find((item) => item.key === key);
            const point = readings.get(key);
            const val = point?.value == null || point.value === '' ? '待回传' : String(point.value);
            const source = [point?.source, point?.demo && point.value != null ? '示例回传' : '']
              .filter(Boolean)
              .join('，');
            return (def?.label || key) + ' ' + val + (source ? '（' + source + '）' : '');
          }
          const pieces = [];
          if (n.actualKey.value) pieces.push('实际值：' + describe(n.actualKey.value));
          if (readsTarget() && n.targetKey.value) pieces.push('目标值：' + describe(n.targetKey.value));
          if (isRatio() && !readsTarget() && n.target.value) pieces.push('固定目标：' + n.target.value);
          const actualValue = readings.get(n.actualKey.value)?.value;
          const targetValue = readsTarget() ? readings.get(n.targetKey.value)?.value : n.target.value;
          if (isRatio() && num(actualValue) && num(targetValue)) {
            if (+targetValue === 0) pieces.push('目标值为零，暂无法计算');
            else pieces.push('本期绩效系数 ' + Number((actualValue / targetValue).toFixed(4)));
          }
          q('[data-readout]').textContent = pieces.length
            ? [c.month, person ? person.name + '（' + person.id + '）' : '当前范围暂无人员', ...pieces].join(
                ' · ',
              )
            : '选择已有业务字段后，可查看本期取值。';
        }
        function toggle() {
          const cat = n.category.value;
          q('[data-kind=base]').hidden = cat !== C[0];
          q('[data-kind=score]').hidden = cat !== C[3];
          const protectionBox = q('[data-kind=protection]');
          protectionBox.disabled = protectionBox.hidden = cat !== C[1];
          const adjustmentBox = q('[data-kind=adjust]');
          adjustmentBox.disabled = adjustmentBox.hidden = !(cat === C[2] || (cat === C[1] && n.protectionKind.value === 'manual'));
          q('[data-adjustlabel]').textContent = cat === C[1] ? '保底系数' : '每次扣减值';
          q('[data-unit]').hidden = cat !== C[2];
          q('[data-target-mode]').hidden = !isRatio();
          q('[data-target]').hidden = !isRatio() || readsTarget();
          q('[data-target-field]').hidden = !readsTarget();
          q('[data-bands]').hidden = isRatio();
          preview();
        }
        if (standard) {
          n.category.disabled = true;
          n.algorithm.disabled = true;
        }
        refreshFields(true);
        toggle();
        n.category.addEventListener('change', updateProtectionText);
        n.biz.addEventListener('change', () => {
          refreshFields(false);
          preview();
        });
        f.addEventListener('change', toggle);
        n.target.addEventListener('input', preview);
        q('[data-cancel]').onclick = () => c.close();
        f.onsubmit = async (ev) => {
          ev.preventDefault();
          const submit = f.querySelector('[type="submit"]');
          if (!allowed(c, 'config') || submit.disabled) return;
          const v = Object.fromEntries(new FormData(f));
          v.category = n.category.value;
          v.algorithm = n.algorithm.value;
          const protection = v.category === C[1] ? readProtection() : null;
          const actualKey = v.actualKey === legacyKey ? '' : v.actualKey,
            targetKey = readsTarget() ? v.targetKey : '',
            actual = fieldOptions().find((item) => item.key === actualKey),
            boundRatio = v.category === C[0] && isRatio() && Boolean(actual),
            m = normalize({
              ...x,
              id: orig?.id || id(),
              biz: v.biz,
              business: v.biz,
              scope: v.scope,
              jobs: jobsVal(),
              name: v.name.trim(),
              definition: v.definition.trim(),
              category: v.category,
              algorithm: v.category === C[0] ? v.algorithm : v.category === C[3] ? '人工评分' : protection ? '按月保护' : '',
              protection,
              target: v.category === C[0] && isRatio() && !readsTarget() ? v.target : '',
              actualKey: v.category === C[0] ? actualKey : '',
              targetKey: v.category === C[0] ? targetKey : '',
              targetMode: v.category === C[0] && isRatio() ? (readsTarget() ? 'field' : 'fixed') : '',
              standardBinding: boundRatio,
              customRule: boundRatio,
              bands: v.bands.trim(),
              source:
                v.category === C[0]
                  ? actual?.label || (v.actualKey === legacyKey ? legacySource : '')
                  : protection ? protection.anchor : '人工确认',
              condition: v.condition?.trim() || '',
              unit: v.category === C[2] ? v.unit : '系数',
              adjustValue: num(v.adjustValue) ? +v.adjustValue : null,
              manualScore:
                v.category === C[3]
                  ? {
                      min: v.min === '' ? null : +v.min,
                      max: v.max === '' ? null : +v.max,
                      base: v.base === '' ? null : +v.base,
                      criteria: v.criteria.trim(),
                    }
                  : null,
              version: (x.version || 0) + 1,
              updatedAt: now(),
            });
          let err = '';
          if (m.category === C[0] && !m.source) err = '请选择实际值字段。';
          else if (m.category === C[0] && readsTarget() && !targetKey) err = '请选择已有目标对应的字段。';
          else if (m.category === C[0] && readsTarget() && !actual)
            err = '读取已有目标时，请同时选择实际值字段。';
          else if (m.category === C[0] && isRatio() && !readsTarget() && (!num(m.target) || +m.target <= 0))
            err = '固定目标值须大于零。';
          else if (!m.name.trim() || !m.definition.trim()) err = '请填写指标名称和指标定义。';
          else if (!boundRatio) err = checkMetric(m);
          if (
            !err &&
            c.db.metrics.some(
              (y) =>
                y.id !== m.id &&
                y.name === m.name &&
                y.biz === m.biz &&
                y.scope === m.scope &&
                [...y.jobs].sort().join() === [...m.jobs].sort().join(),
            )
          )
            err = '相同业务线、层级和岗位下已有同名指标。';
          if (err) {
            q('[role=alert]').textContent = err;
            return;
          }
          if (boundRatio) {
            submit.disabled = true;
            try {
              const store = window.PerfRuleStore;
              const previous = versionOfMetric(m);
              if (previous?.status === 'draft')
                throw Error('此指标有尚未发布的计算方法草稿，请先在“设置计算方法”中处理。');
              const rule = binding.ratio(actualKey, targetKey, m.target);
              const issue = window.PerfRuleEngine.validate(rule);
              if (issue) throw Error(issue);
              store.registerMetric(m);
              const record = await store.saveRule(
                {
                  id: previous?.id || 'metric-rule-' + m.id,
                  name: m.name + '计分规则',
                  metricId: m.id,
                  biz: m.biz,
                  scope: m.scope,
                  jobs: m.jobs,
                  effectiveFrom: c.month,
                  rule,
                },
                true,
              );
              m.version = record.version;
            } catch (ex) {
              q('[role=alert]').textContent = ex.message;
              submit.disabled = false;
              return;
            }
          }
          if (!orig) c.db.metrics.unshift(m);
          else
            c.db.metrics.splice(
              c.db.metrics.findIndex((z) => z.id === x.id),
              1,
              m,
            );
          c.db.metricHistory.unshift({
            name: m.name,
            version: m.version,
            time: now(),
            role: c.role,
            action: orig ? '编辑' : '新增',
          });
          c.save();
          c.close();
          c.refresh();
          c.toast?.('指标已保存');
        };
      },
    );
  }
  api.openSalesExample = (c) =>
    !fixedMode() && window.PerfMetricBindings.example(c, () =>
      editMetric(c, null, window.PerfMetricBindings.exampleMetric()),
    );
  const pages = (window.PerfAdminPages ||= {});
  api.openComparison = (c, metric) => {
    if (fixedMode() || isCommission(metric)) return window.PerfFixedPoolUI.show(c, metric);
    if (!allowed(c, 'config')) return c.toast('当前月份的方案配置窗口已关闭。');
    const id = 'config-' + metric.id;
    const jobs = [...metric.jobs].sort().join('|');
    const existing = c.db.metrics.find(m => m.id === id) || c.db.metrics.find(m =>
      m.name === metric.name && m.category === metric.category && m.biz === metric.biz &&
      m.scope === metric.scope && [...(m.jobs || [])].sort().join('|') === jobs);
    const {name, category, biz, scope, definition} = metric;
    const preset = {id, name, category, biz, scope, definition, jobs: [...metric.jobs]};
    if (category === C[0]) return openCustom(c, existing || preset, null, metric.id);
    editMetric(c, existing, {...preset, manualScore: metric.manualScore, protection: metric.protection});
  };
  function libraryJobs(c, biz) {
    if (!fixedMode()) return unique([...window.PerfMetricBindings.jobs(c, biz), ...commissionJobs(biz)]);
    const people = c.visiblePeople.filter(p => !biz || biz === un || p.biz === biz);
    return unique([...people.map(p => p.job), ...window.PerfNationalMetrics.catalogue.filter(m => !biz || m.biz === biz).flatMap(m => m.jobs), ...fixedMetrics().filter(m => !biz || m.biz === biz || m.biz === un).flatMap(m => m.jobs || []), ...commissionJobs(biz)]);
  }
  function fixedMetricList(c) {
    const s = ui.library, metrics = [...fixedMetrics(), ...commissions, ...window.PerfNationalMetrics.catalogue];
    const filter = filterBox(c, 'library', [
      ['name', '指标名称'], ['category', '指标分类', unique(metrics.map(m => m.category))],
      ['biz', '业务线', unique(metrics.map(m => m.biz))], ['job', '适用岗位', libraryJobs(c, s.filters.biz)],
    ]);
    const rows = validRows(metrics, s);
    const pager = pg(c, 'library', rows.length);
    c.on('[data-fixed-detail]', 'click', (_, el) => {
      const metric = metrics.find(m => m.id === el.dataset.fixedDetail);
      if (metric) window.PerfFixedPoolUI.show(c, metric);
    });
    return filter + card('固定指标目录', '<p class="pa-note">需要调整指标、参数或公式时，请提交 OA 申请。开发运维按运维单号更新计算规则。</p><div class="pa-fixed-catalog">' + table(
      ['指标名称', '指标分类', '业务线', '适用层级', '适用岗位', '指标口径', '操作'],
      rows.slice((s.page - 1) * 12, s.page * 12).map(m => row([
        e(m.name), e(m.category), e(m.biz), e(m.scope), e(m.jobs?.join('、') || '全部岗位'),
        e(m.formula || '待核对'), button('fixed-detail', '查看指标口径', 'pa-link', m.id),
      ])).join(''),
    ) + '</div>' + pager);
  }
  pages.library = (c) => {
    return fixedMetricList(c);
  };
  function metricList(c) {
    const s = ui.library,
      ms = [...c.db.metrics.filter(m => !isCommission(m)).map(m => resolveMetric(m, c.month)), ...commissions],
      jobs = libraryJobs(c, s.filters.biz),
      filters = filterBox(c, 'library', [
        ['name', '指标名称'],
        ['category', '指标分类', [...C, '提成']],
        ['biz', '业务线', unique(ms.map((m) => m.biz))],
        ['job', '适用岗位', jobs],
      ]),
      rows = validRows(ms, s),
      pagenav = pg(c, 'library', rows.length);
    c.on('[data-m-new]', 'click', () => editMetric(c));
    c.on('[data-m-example]', 'click', () => api.openSalesExample(c));
    c.on('[data-m-custom]', 'click', () => newCustom(c));
    c.on('[data-m-configure]', 'click', (_, el) => {
      const m = c.db.metrics.find((x) => x.id === el.dataset.mConfigure);
      if (m) openCustom(c, m);
    });
    c.on('[data-m-sales]', 'click', () => window.PerfSalesLibrary?.open(c));
    c.on('[data-m-edit]', 'click', (_, el) => {
      const metric = c.db.metrics.find(m => m.id === el.dataset.mEdit);
      if (metric) editMetric(c, metric);
    });
    c.on('[data-m-info]', 'click', (_, el) => {
      const m = ms.find((x) => x.id === el.dataset.mInfo);
      if (!m) return;
      if (isCommission(m)) return window.PerfFixedPoolUI.show(c, m);
      c.modal(
        '指标详情 · ' + m.name,
        table(
          ['项目', '配置'],
          [
            ['指标分类', m.category],
            ['业务线', m.biz],
            ['适用岗位', m.jobs.join('、') || '全部岗位'],
            ['指标定义', m.definition],
            ...(m.protection ? window.PerfRuleEditor.protectionRows(m.protection) : m.customRule
              ? [
                  ['计分方式', m.standardBinding && simpleRatio(m.ruleRecord) ? A[0] : customAlgorithm],
                  ['本月适用规则', m.ruleRecord ? metricRuleLabel(m) : '暂无已发布版本'],
                  ['取值字段', m.ruleRecord?.rule?.fields.map((x) => x.label || x.key).join('、') || '—'],
                ]
              : m.category === C[3]
                ? [
                    ['评分范围', (m.manualScore?.min ?? '—') + ' 至 ' + (m.manualScore?.max ?? '—') + ' 分'],
                    ['评分标准', m.manualScore?.criteria],
                  ]
                : weighted(m)
                  ? [
                      ['业务值', m.source],
                      ['计分方式', m.algorithm],
                      m.algorithm === A[0] && m.targetMode === 'field'
                        ? ['目标值字段', window.PerfMetricBindings.numberFields(c, m.biz).find(f => f.key === m.targetKey)?.label || m.targetKey]
                        : ['计分标准 / 分档', m.algorithm === A[0] ? (m.targetMode === 'fixed' ? m.target : '待绑定大数据字段') : m.bands],
                    ]
                  : [
                      ['触发条件', m.condition],
                      ['调整值', m.adjustValue == null ? '待配置' : m.adjustValue + ' ' + (m.unit || '系数')],
                    ]),
            ['配置版本', 'V' + m.version],
          ]
            .map((v) => row(v.map((z) => e(z || '—'))))
            .join(''),
        ),
      );
    });
    c.on('[data-m-logs]', 'click', () =>
      c.modal(
        '指标变更记录',
        table(
          ['指标', '操作', '版本', '操作角色', '时间'],
          c.db.metricHistory
            .map((h) => row([h.name, h.action, 'V' + h.version, h.role, h.time].map(e)))
            .join(''),
        ),
      ),
    );
    c.on('[data-m-export]', 'click', () =>
      c.csv(
        '指标库清单',
        ['指标名称', '指标分类', '业务线', '适用岗位', '评分标准', '保护配置', '固定提成公式', '提成单位'],
        rows.map((m) => [
          m.name,
          m.category,
          m.biz,
          m.jobs.join('、') || '全部岗位',
          m.manualScore?.criteria || '',
          m.protection ? protectionSummary(m) : '',
          isCommission(m) ? m.formula : '',
          isCommission(m) ? m.unit : '',
        ]),
      ),
    );
    window.PerfExchangeAdmin?.bind(c);
    const actions = s.filters.category === '提成' ? button('m-export', '导出', '') :
      (allowed(c, 'config') ? button('m-new', '＋ 新增指标', 'pa-primary') : '') +
      (window.PerfMetricBindings ? button('m-example', '销量达成示例', '') : '') +
      (allowed(c, 'config') && window.PerfRuleEditor ? button('m-custom', '新增自定义指标', '') : '') +
      (window.PerfSalesLibrary && window.SalesRuleCatalog ? button('m-sales', '销售指标与来源', '') : '') +
      (window.PerfExchangeAdmin?.buttons(c) || '') +
      button('m-logs', '变更记录', '') +
      button('m-export', '导出', '');
    return (
      filters +
      card(
        '指标列表',
        table(
          ['指标名称', '指标分类', '业务线', '适用层级', '适用岗位', '计算方式', '配置状态', '操作'],
          rows
            .slice((s.page - 1) * 12, s.page * 12)
            .map((m) =>
              row([
                e(m.name),
                e(m.category),
                e(m.biz),
                e(m.scope),
                e(m.jobs.join('、') || '全部岗位'),
                e(
                  isCommission(m) ? m.formula : m.customRule
                    ? m.algorithm || customAlgorithm
                    : m.algorithm || ([C[1], C[2]].includes(m.category) ? '条件调整' : '—'),
                ),
                isCommission(m) ? '固定只读' : `<span class="pa-badge ${checkMetric(m) ? 'warn' : 'ok'}">${checkMetric(m) ? '待完善' : '可选用'}</span>`,
                isCommission(m) ? button('m-info', '查看指标口径', 'pa-link', m.id) : button('m-info', '查看', 'pa-link', m.id) +
                  (allowed(c, 'config') && (!m.customRule || (m.standardBinding && simpleRatio(m.ruleRecord)))
                    ? button('m-edit', '编辑', 'pa-link', m.id)
                    : '') +
                  (allowed(c, 'config') && m.category === C[0] && window.PerfRuleEditor
                    ? button('m-configure', '设置计算方法', 'pa-link', m.id)
                    : ''),
              ]),
            )
            .join(''),
        ) + pagenav,
        actions,
      )
    );
  }
  function recipientSnapshot({ id, name, org, scope, performanceOrgLevel, district, store, primaryJob, concurrentJob }) {
    return { id, name, org, scope, performanceOrgLevel, district, store, primaryJob, concurrentJob };
  }
  function scoped(c, p) {
    const leads = c.role === regionManager && isStoreLead(p) && p.handoffUnit && p.handoffUnit === p.org &&
      (ownerOf(p) === regionManager || p.releasedBy === regionManager) ? c.planStoreLeads || [] : [];
    const roster = new Map([...c.visiblePeople, ...leads].map(person => [person.id, person]));
    const districts = c.role === '区域总' ? new Set(c.visiblePeople.map(person => person.district)) : null;
    return activePeople(p).filter(snapshot => {
      const person = roster.get(snapshot.id);
      if (!person) return false;
      if (p.audience && !api.matchesPlanAudience(p,p.status === '草稿' ? person : {...person,...snapshot})) return false;
      const matchesRegion = !p.org || p.org === '全国' || p.org === person.org;
      if (c.role === '1+N店长') {
        const store = window.PerfAdmin.storeTitle(person);
        return p.scope === storeScope && matchesRegion && !!store &&
          (!snapshot.org || snapshot.org === person.org) &&
          (!snapshot.store || window.PerfAdmin.storeTitle({...person,store:snapshot.store}) === store) &&
          (!p.store || window.PerfAdmin.storeTitle({...person,store:p.store}) === store) &&
          c.canSeePerson(person);
      }
      if (c.role !== '区域总') return true;
      if (leads.some(lead => lead.id === person.id && lead.org === p.org))
        return matchesRegion && (!snapshot.org || snapshot.org === person.org) && (!snapshot.store || snapshot.store === person.store);
      if (!matchesRegion || p.scope !== '区域中台' || p.store) return false;
      if (p.performanceOrgLevel != null && p.performanceOrgLevel !== '小区') return false;
      if ((p.district != null && !districts.has(p.district)) ||
          (snapshot.district != null && !districts.has(snapshot.district))) return false;
      // Early versions saved only id/name. Check any stored assignment as well as the monthly roster.
      return c.canSeePerson({ ...person, ...snapshot });
    });
  }
  api.visibleRecipients = scoped;
  function protectionSummary(m) {
    return window.PerfRuleEditor.protectionRows(m.protection).slice(1).map(pair => pair.join('：')).join('；');
  }
  api.commissionBody = p => p.commissions?.length
    ? '<h3>提成</h3>' + table(['提成指标', '固定公式', '单位', '适用月份', '口径版本'],
      p.commissions.map(m => row([m.name, m.formula, m.unit, m.effectiveFrom + ' 至 ' + m.effectiveTo, 'V' + m.version].map(e))).join(''))
    : '';
  function hasMonthlyReadings(m) {
    if (m.fixedMetric || m.category !== C[0] || m.targetMode !== 'field' || !m.targetKey || !m.actualKey) return false;
    if (!m.ruleRecord) return true;
    if (!simpleRatio(m.ruleRecord)) return false;
    const [actual, target] = m.ruleRecord.rule.branches[0].action.value.args;
    return actual.field === m.actualKey && target.field === m.targetKey;
  }
  function planRule(m, fields) {
    function explain(summary, detail) {
      return detail ? '<details class="pa-rule-more"><summary>' + e(summary) + '</summary><p>' + e(detail) + '</p></details>' : e(summary);
    }
    if (m.workbookMetric) return e(m.formula);
    if (hasMonthlyReadings(m)) {
      const actual = fields.get(m.actualKey)?.label || '本月实绩';
      const target = fields.get(m.targetKey)?.label || '本月目标';
      return e(actual + ' ÷ ' + target);
    }
    if (m.fixedMetric) return explain(m.formula, m.scoring);
    if (m.protection) {
      const p = m.protection;
      const action = p.action === 'set' ? '采用固定系数' : '享受系数保底';
      return explain('保护期内' + action + '（' + p.months + '个月）', protectionSummary(m));
    }
    if (m.ruleRecord) return e(metricRuleLabel(m));
    if (m.category === C[3]) {
      const score = m.manualScore || {};
      return explain('人工评分（' + (score.min ?? '—') + '–' + (score.max ?? '—') + ' 分）', score.criteria);
    }
    if (m.category === C[1] || m.category === C[2]) {
      if (!num(m.adjustValue)) return e(m.condition || '待完善规则');
      let effect = '绩效系数最低为 ' + m.adjustValue;
      if (m.category === C[2]) {
        effect = /金额|元/.test([m.adjustUnit, m.penaltyUnit, m.unit, m.adjustType].join(' '))
          ? '扣减 ' + m.adjustValue + ' 元' : '绩效系数扣减 ' + m.adjustValue;
      }
      return explain(effect, m.condition);
    }
    if (m.algorithm === A[0]) {
      return m.targetMode === 'fixed' ? e((m.source || '实际值') + ' ÷ ' + m.target) : '请在指标库关联目标和实绩字段';
    }
    return explain(m.algorithm || '分档计分', window.PFBands?.summary(m) || m.bands);
  }
  function referenceTable(metrics) {
    return metrics.length ? '<details class="pa-source-notes"><summary>查看岗位汇总公式及其他口径（' + metrics.length + '）</summary>' +
      table(['项目', '清单口径'], metrics.map(m => row([e(m.name), e(m.formula)])).join('')) + '</details>' : '';
  }
  function viewRecipients(root, people, context) {
    const roster = new Map(context.visiblePeople.map(person => [person.id, person]));
    window.PlanRecipients.mount(root, {
      people:people.map(snapshot => {
        const person = {...roster.get(snapshot.id), ...snapshot};
        return {...person, organization:personOrganization(person)};
      }),
      readOnly:true, preview:true,
    });
  }
  function planBody(c, p, interactive = false) {
    const a = p.allocation?.version === 2 ? p.allocation : null;
    const title = {fixed:'固定绩效',flex:'弹性和综合评分'};
    const shares = a ? '<p class="pa-note">固定绩效 ' + e(a.fixedShare) + '% · 弹性和综合评分 ' +
      e(a.flexShare) + '%</p>' : '';
    const headers = a ? ['指标','分类','所属部分','组内权重','占总绩效','计分口径'] : ['指标','分类','权重','计分口径'];
    const data = p.metrics
      .map((m) =>
        row([
          e(m.name),
          e(m.category),
          ...(a ? [e(title[m.allocationGroup] || '—'), num(m.groupWeight) ? e(m.groupWeight)+'%' : '—'] : []),
          weighted(m) && num(m.weight) ? e(m.weight) + '%' : '—',
          e(
            m.workbookMetric ? m.formula : m.fixedMetric ? [m.formula, m.scoring].filter(Boolean).join('；') : m.protection ? protectionSummary(m) : hasMonthlyReadings(m) && !m.ruleRecord
              ? '实际值 ÷ 本期目标（大数据按考核月、人员提供）' : m.ruleRecord
              ? metricRuleLabel(m)
              : m.category === C[3]
                ? `${m.manualScore?.min ?? '—'} 至 ${m.manualScore?.max ?? '—'} 分 · ${m.manualScore?.criteria || '待配置'}`
                : m.category === C[0]
                  ? m.algorithm + ' · ' + (m.algorithm !== A[0] ? m.bands : p.status === '草稿' && m.targetMode !== 'fixed' ? '待绑定大数据字段' : m.target)
                  : `${m.condition || '待配置'} · ${m.adjustValue ?? '—'} ${m.unit || '系数'}`,
          ),
        ]),
      )
      .join('');
    return `<p class="pa-note">${e([p.month, p.audience ? scopeLabel(p) : p.org, p.scope, p.job, 'V' + p.version, p.status].join(' / '))}</p><p>绩效正态分布 · ${distributionLabel(p)}</p>${shares}${table(headers, data)}${referenceTable(p.metricReferences || [])}${api.commissionBody(p)}<h3>下发记录</h3>${interactive ? '<div data-receipt-roster></div>' : table(
        ['接收人员', '人员编号', '任职组织', '下发状态'],
        scoped(c, p)
          .map((x) =>
            row([
              e(x.name),
              e(x.id),
              e(personOrganization({...c.visiblePeople.find(person => person.id === x.id), ...x})),
              p.status === '草稿' ? '待下发' : '已下发',
            ]),
          )
          .join(''),
      )}<p class="pa-note">下发时间：${e(p.releasedAt || '—')}</p>`;
  }
  function planDetail(c, p) {
    if (p && ([business,'后台HRBP'].includes(c.role) || scoped(c, p).length))
      c.modal(p.title, planBody(c,p,true), d => viewRecipients(d.querySelector('[data-receipt-roster]'), scoped(c,p), c));
  }
  api.personalPlanBody = (c, planId) => {
    const personId = window.PFIdentity?.employeeId();
    if (!['小区', '1线员工'].includes(c.role) || !c.visiblePeople.some(p => p.id === personId)) return '';
    const plan = api.versionsForPerson(c.db, c.month, personId).find(p => p.id === planId);
    return plan ? planBody(c, plan) : '';
  };
  function editPlan(c, orig, returnToPreview) {
    if (!canEditPlan(c, orig)) return;
    const eligible = c.role === regionManager && orig && isStoreLead(orig)
      ? c.planStoreLeads || [] : c.visiblePeople,
      source = orig || {},
      editing = orig?.status === '草稿',
      rev = orig?.status === '已下发',
      localOwner = c.role === regionManager || c.role === storeManager;
    const hasAssignment = Boolean(source.handoffUnit);
    const previousRevision = source.revisionOf ?? (source.version > 1 && predecessors(source)[0]);
    const canRetarget = !localOwner && !hasAssignment && !rev && !previousRevision;
    const originalAudience = savedAudience(source);
    const assignedStore = hasAssignment && ownerOf(source) === storeManager && source.people?.[0];
    const assignedRegion = assignedStore?.org || (hasAssignment && source.org !== national ? source.org : '');
    let organizationSource;
    try { organizationSource = window.BPortal.planDirectory(); }
    catch { c.toast?.('组织架构读取失败，请重新打开页面后再配置方案。'); return; }
    const {businessLines, organizations:directory} = organizationSource;
    const originalBusiness = source.job ? businessForJob(source) : '';
    let planBusiness = originalBusiness;
    const businessRegions = () => unique(directory.filter(row=>row.biz === planBusiness).map(row=>row.region));
    let regions = !orig ? [] : assignedRegion ? [assignedRegion] : originalAudience.regions.includes(national) ? businessRegions() : [...originalAudience.regions];
    let unit = originalAudience.unit;
    if (assignedStore?.store && unit === allUnits) unit = unitOf({...assignedStore,scope:storeScope});
    let level = source.scope || '', audienceChanged = false, regionChanged = false;
    const model = window.PerfPlanAllocation;
    let allocation;
    const jobs = new Map();
    const directoryJobs = directory.flatMap(row=>row.jobs.map(job=>({biz:row.biz,scope:row.scope,region:row.region,job})));
    for (const row of [...(window.PerfNationalMetrics?.jobs || []), ...directoryJobs, ...eligible, ...(source.job ? [source] : [])]) {
      const key = grp(row);
      if (!jobs.has(key)) jobs.set(key, {biz:businessForJob(row), scope:row.scope, job:window.PerfNationalMetrics?.canonicalJob?.(row.job) || row.job});
    }
    let chosen = source.job ? grp(source) : '';
    let selectedJobs = chosen ? [chosen] : [];
    const drafts = new Map();
    const distributionByJob = new Map();
    const originalJob = chosen;
    const retainsOriginal = () => chosen === originalJob && !audienceChanged;
    const distributionForJob = key => distributionByJob.get(key) ??
      (key === originalJob && !audienceChanged && api.normalDistributionEnabled(orig));
    let items = [], selectedPeople = null, automaticPeople = true;
    const originalPeople = new Set(activePeople(source).map(person=>person.id));
    const matchesDirectory = person => directory.some(row=>row.biz === planBusiness && row.region === person.org && row.scope === person.scope);
    const group = () => jobs.get(chosen),
      commissionChoices = () => window.PerfCommissionPool?.forPlan(c.month, group()) || [],
      participants = (key=chosen) => eligible.filter(x => grp(x) === key && matchesAudience({regions,unit}, x) &&
        (matchesDirectory(x) || (retainsOriginal() && originalPeople.has(x.id))) &&
        (x.scope !== regional || window.PerfAdmin.isDistrictSubject(x)) &&
        (!localOwner || originalPeople.has(x.id))),
      originalUnmatched = rows => {
        if (localOwner || regionChanged || !retainsOriginal()) return [];
        const ids = new Set(rows.map(row => row.id));
        return activePeople(source).filter(person => !ids.has(person.id));
      },
      catalogItems = () => {
        const fromSheet = jobMetrics(group()).filter(isScoreItem).map(m => workbookItem(m, group()));
        if (fromSheet.length) return fromSheet;
        return c.db.metrics.filter(m => m.fixedMetric && m.category === C[0] && m.status === '可选用' && compatible(m, group()));
      },
      policyChoices = () => c.db.metrics.filter(m => [C[1], C[3]].includes(m.category))
        .map(m => resolveMetric(m, c.month, group()))
        .filter(m => compatible(m, group()) && !checkMetric(m));
    function refreshDraftMetrics(restoreSelection) {
      const old = new Map(items.map(m => [m.id, m]));
      const previous = !retainsOriginal() ? [] : source.metrics?.filter(m => !m.workbookMetric && m.category === C[0] && (!fixedMode() || m.fixedMetric)) || [];
      const legacy = previous.filter(m => old.has(m.id)).map(m => ({...clone(m), weight: old.get(m.id).weight}));
      const imported = jobMetrics(group()).filter(isScoreItem)
        .filter(m => restoreSelection || legacy.length ? old.has(m.id) : num(m.weight))
        .map(m => ({ ...workbookItem(m, group()), weight: old.get(m.id)?.weight ?? m.weight ?? '' }));
      const policies = policyChoices().filter(m => old.has(m.id))
        .map(m => ({ ...clone(m), weight: old.get(m.id).weight }));
      items = [...imported, ...legacy, ...policies];
      if (retainsOriginal() && (source.metrics || []).some(m => m.workbookMetric && managerScoreSource(m)) &&
        !items.some(isComprehensive)) {
        const evaluation = policyChoices().find(isComprehensive);
        if (evaluation) items.push({...clone(evaluation), weight:20});
      }
    }
    const audienceFields = '<div class="pa-form-grid pa-plan-audience" data-plan-audience>' +
      field('业务线','<select name="planBusiness" required></select>') + '<div data-plan-regions></div>' +
      field('组织','<select name="planOrganization" required></select>') + '<div data-plan-jobs></div></div>' +
      '<div data-legacy-audience></div><div data-plan-distribution></div><div data-plan-job-tabs></div>';
    const formActions = footer(returnToPreview ? '保存并返回预览' : '保存草稿');
    const saveButtons = !returnToPreview && c.role === headquarters ? formActions.replace('</footer>',
      '<button type="submit" data-preview-draft>保存并预览</button></footer>') : formActions;
    c.modal(
      (localOwner ? (c.role === regionManager ? '大区补充' : '店长选配') : rev ? '修订' : editing ? '编辑' : '新建') + '岗位方案',
      `<form>${audienceFields}<div data-plan-content hidden><div data-plan-routing></div>${field('方案名称', input('title', '', 'required maxlength="100"' + (localOwner ? ' readonly' : '')))}<fieldset class="pa-plan-metrics pa-workbook"><legend>方案指标</legend><div class="pa-evaluation-option" data-evaluation></div><div data-items></div><div data-legacy></div><div class="pa-weight-total" data-total></div><div data-references></div><div data-policies></div></fieldset><div data-commission-picker></div><fieldset><legend>本月下发名单</legend><div data-people></div></fieldset></div>${rev ? '<p class="pa-note">修订将生成新草稿。再次下发前，员工继续使用当前版本。</p>' : ''}${saveButtons}</form>`,
      (d) => {
        const f = d.querySelector('form'),
          q = (k) => f.querySelector(k),
          err = (t) => (q('[role=alert]').textContent = t),
          drawRecipients = () => {
            const rows = participants();
            const unmatched = originalUnmatched(rows);
            if (!selectedPeople) selectedPeople = rows.map((p) => p.id);
            window.PlanRecipients.mount(q('[data-people]'), {
              people:[...rows.map(p => ({...p,organization:personOrganization(p)})),
                ...unmatched.map(p => ({...p,organization:personOrganization(p),unmatched:true}))],
              selectedIds:selectedPeople, readOnly:localOwner,
              onChange:ids => { selectedPeople = ids; automaticPeople = false; },
            });
          };
        const groupTitle = {fixed:'固定绩效',flex:'弹性和综合评分'};
        const modeTitle = {metrics:'弹性指标',review:'综合评分（评述）',mixed:'弹性指标＋综合评分（评述）'};
        const distributionBox = q('[data-plan-distribution]');
        function drawDistribution() {
          if (!selectedJobs.length) { distributionBox.replaceChildren(); return; }
          const controls = selectedJobs.map(key => {
            const job = e(jobs.get(key).job);
            const enabled = distributionForJob(key);
            return '<label class="pa-distribution-job"><span>' + job + '</span>' +
              '<input type="checkbox" role="switch" aria-label="' + job + '绩效正态分布" data-distribution-job="' +
              e(key) + '"' + (enabled ? ' checked' : '') + (localOwner ? ' disabled' : '') + '>' +
              '<span data-switch-state>' + (enabled ? '开启' : '关闭') + '</span></label>';
          });
          distributionBox.innerHTML = '<fieldset><legend>绩效正态分布</legend>' +
            '<p class="pa-note">开启后，该岗位人员在结果发布前参与分布校准。</p>' +
            '<div class="pa-distribution-jobs">' + controls.join('') + '</div></fieldset>';
        }
        distributionBox.onchange = event => {
          const control = event.target;
          const key = control.dataset.distributionJob;
          if (localOwner || !selectedJobs.includes(key)) return;
          distributionByJob.set(key, control.checked);
          control.parentElement.querySelector('[data-switch-state]').textContent = control.checked ? '开启' : '关闭';
        };
        function setMode(mode) {
          allocation.mode = mode;
          items = items.filter(m=>m.allocationGroup !== 'flex' ||
            mode !== 'none' && (isComprehensive(m) ? mode !== 'metrics' : mode !== 'review'));
          if (!['review','mixed'].includes(mode)) return;
          let evaluation = items.find(isComprehensive);
          if (!evaluation) {
            const available = policyChoices().find(isComprehensive);
            if (!available) return;
            evaluation = {...clone(available), allocationGroup:'flex', groupWeight:mode === 'review' ? 100 : ''};
            items.push(evaluation);
          }
          if (mode === 'review') evaluation.groupWeight = 100;
        }
        function syncWeights() {
          for (const item of items) if (weighted(item))
            item.weight = model.overall(item.groupWeight, allocation[item.allocationGroup+'Share']);
        }
        function drawRouting() {
          const area = group().scope === regional;
          const assignee = area || isStoreLead(group()) ? '大区总' : '1+N店长';
          const target = q('[data-plan-routing]');
          const disabled = localOwner ? ' disabled' : '';
          const shareInput = (key,label) => '<label>' + label + '<span class="pa-weight-input"><input name="' + key +
            '" type="number" min="0" max="100" step="0.01" value="' + e(allocation[key]) + '"' + disabled + '><span>%</span></span></label>';
          const modes = area ? ['metrics','review','mixed'] : ['review'];
          const active = allocation.mode !== 'none';
          target.innerHTML = '<fieldset class="pa-allocation"><legend>绩效构成</legend>' +
            '<label><input type="checkbox" name="localElectives"' + (active ? ' checked' : '') + disabled + '> 启用弹性和综合评分</label>' +
            '<div class="pa-allocation-groups">' + shareInput('fixedShare','固定绩效占比') +
            shareInput('flexShare','弹性和综合评分占比') + (active ?
              '<label>评分方式<select name="flexMode"' + (localOwner && !area ? ' disabled' : '') + '>' + modes.map(m=>'<option value="' + m + '"' +
                (allocation.mode === m ? ' selected' : '') + '>' + modeTitle[m] + '</option>').join('') + '</select></label>' : '') + '</div>' +
            '<p class="pa-note">' + (active ? assignee+'负责弹性和综合评分。' : area ? '固定绩效由总部配置，大区总核对后下发。' : '固定绩效由总部配置，后台业务老师直接下发。') + '</p></fieldset>';
          if (f.elements.flexMode) f.elements.flexMode.onchange = event=>{
            setMode(event.target.value); syncWeights(); draw();
          };
          if (localOwner) return;
          const changeShare = (fixed, raw) => {
            const other = fixed ? 'flexShare' : 'fixedShare', key = fixed ? 'fixedShare' : 'flexShare';
            const v = raw === '' ? '' : Number(raw);
            allocation[key] = v;
            allocation[other] = num(v) && v >=0 && v <=100 ? pct(100-v) : '';
            f.elements[other].value = allocation[other];
            if (num(allocation.flexShare) && allocation.flexShare>0 && allocation.mode === 'none') setMode(area ? 'metrics' : 'review');
            syncWeights();
            draw();
          };
          for (const key of ['fixedShare','flexShare']) {
            f.elements[key].oninput = event=>changeShare(key === 'fixedShare',event.target.value);
            f.elements[key].onchange = () => {
              if (allocation.fixedShare === 0) items = items.filter(m=>!weighted(m) || m.allocationGroup !== 'fixed');
              if (allocation.flexShare === 0) setMode('none');
              if ((allocation.mode !== 'none') !== active) drawRouting();
              draw();
            };
          }
          f.elements.localElectives.onchange = event => {
            const on = event.target.checked;
            if (!on) { allocation.fixedShare = 100; allocation.flexShare = 0; }
            // The operator chooses the share; enabling a component does not assign a business weight.
            setMode(on ? area ? 'metrics' : 'review' : 'none');
            drawRouting(); draw();
            if (on) { f.elements.flexShare.focus(); f.elements.flexShare.select(); }
          };
        }
        function drawCommissions(selected = []) {
          const choices = commissionChoices();
          const content = choices.map(m => row([
            '<input type="checkbox" name="commission" value="' + e(m.id) + '" aria-label="' + e(m.name) + '"' + (localOwner ? ' disabled' : '') +
              (selected.some(s => s.id === m.id) ? ' checked' : '') + '>',
            e(m.name), e(m.formula), e(m.unit), e(m.effectiveFrom + ' 至 ' + m.effectiveTo),
          ])).join('');
          q('[data-commission-picker]').innerHTML = choices.length
            ? '<fieldset><legend>提成</legend><p class="pa-note">勾选的提成随方案下发，金额单独核算。</p>' +
              table(['选择', '提成指标', '固定公式', '单位', '适用月份'], content) + '</fieldset>'
            : '';
        }
        const fields = () => new Map(window.PerfMetricBindings.numberFields(c, group().biz).map(field => [field.key, field]));
        function drawTotal() {
          const summary = q('[data-total]');
          summary.hidden = true;
          for (const key of ['fixed','flex']) {
            const total = pct(items.filter(m=>weighted(m) && m.allocationGroup===key).reduce((n,m)=>n + (+m.groupWeight || 0),0));
            const label = q('[data-group-total="'+key+'"]');
            if (label) label.textContent = '组内合计 ' + total + '%';
          }
          for (const el of f.querySelectorAll('[data-effective]')) {
            const current = items.find(m=>m.id === el.dataset.effective);
            el.textContent = current && num(current.weight) ? current.weight+'%' : '—';
          }
        }
        const draw = () => {
          syncWeights();
          const rows = jobMetrics(group()), available = catalogItems(), policies = policyChoices().filter(m=>!weighted(m));
          const previous = (retainsOriginal() ? source.metrics || [] : []).filter(m=>!m.workbookMetric && weighted(m) &&
            !isComprehensive(m) && !available.some(item=>item.id===m.id));
          const choices = new Map([...available,...previous,...policies,...items].map(m=>[m.id,m]));
          function optionRow(metric,key,editable) {
            const current = items.find(m=>m.id===metric.id);
            const isRequiredReview = isComprehensive(metric) && ['review','mixed'].includes(allocation.mode);
            const check = editable && !isRequiredReview ? '<input type="checkbox" data-use="' + e(metric.id) + '" data-group="' + key +
              '" aria-label="纳入' + e(metric.name) + '"' + (current ? ' checked' : '') + '>' : current ? '已纳入' : '—';
            const weight = !current || !weighted(metric) ? '—' : !editable || isComprehensive(metric) && allocation.mode==='review' ?
              (num(current.groupWeight) ? e(current.groupWeight)+'%' : '待配置') :
              '<span class="pa-weight-input"><input type="number" min="0" max="100" step="any" data-weight="' +
              e(metric.id) + '" aria-label="' + e(metric.name) + '组内权重" value="' + e(current.groupWeight) + '"><span>%</span></span>';
            const effective = '<span data-effective="' + e(metric.id) + '">—</span>';
            const name = '<strong class="pa-plan-name">' + e(isComprehensive(metric) ? modeTitle.review : metric.name) + '</strong>';
            return row([check,name,planRule(metric,fields()),weight,effective]);
          }
          const headers = ['选用','指标名称','计算公式 / 计分口径','组内权重','占总绩效'];
          function section(key) {
            const share = allocation[key+'Share'];
            if (key==='flex' && allocation.mode==='none') return '';
            const current = items.filter(m=>weighted(m) && m.allocationGroup===key);
            const editable = key === 'fixed' ? !localOwner : localOwner;
            let options = current;
            if (editable && num(share) && share>0) {
              const candidates = key === 'fixed' || allocation.mode !== 'review' ? [...available,...previous] : [];
              options = [...new Map([...candidates,...current].map(m=>[m.id,m])).values()]
                .filter(m=>!items.some(v=>v.id===m.id && v.allocationGroup!==key));
            }
            const heading = '<header><h3>'+groupTitle[key]+' <small>占总绩效 '+(num(share)?e(share)+'%':'待配置')+'</small></h3>' +
              (share>0 ? '<span data-group-total="'+key+'"></span>' : '')+'</header>';
            let body = '';
            if (share>0 && options.length) body=table(headers,options.map(m=>optionRow(m,key,editable)).join(''));
            else body='<p class="pa-note">' + (!num(share) || +share===0 ? '设置占比后启用本部分。' :
              key === 'flex' && !localOwner ? '下级办理时按所选方式配置本部分。' : '暂无可选计分项。') + '</p>';
            return '<section class="pa-allocation-group" data-allocation-group="'+key+'">'+heading+body+'</section>';
          }
          q('[data-items]').innerHTML = section('fixed')+section('flex');
          q('[data-evaluation]').hidden=true; q('[data-legacy]').replaceChildren();
          q('[data-references]').innerHTML=referenceTable(rows.filter(m=>!isScoreItem(m)));
          const box=q('[data-policies]'),open=box.querySelector('details')?.open;
          const shown=(localOwner ? items : policies).filter(m=>m.category===C[1]);
          box.innerHTML=shown.length ? '<details class="pa-source-notes"'+(open?' open':'')+'><summary>保护政策（选配）</summary>'+
            table(['选用','项目','判定规则'],shown.map(m=>row([localOwner ? '已纳入' : '<input type="checkbox" data-use="'+e(m.id)+'" aria-label="纳入'+
              e(m.name)+'"'+(items.some(x=>x.id===m.id)?' checked':'')+'>',e(m.name),planRule(m,fields())])).join(''))+'</details>' : '';
          for (const el of f.querySelectorAll('[data-use]')) el.onchange = () => {
            const m = choices.get(el.dataset.use);
            if (el.checked) items.push(weighted(m) ? {...clone(m), allocationGroup:el.dataset.group,groupWeight:''} : clone(m));
            else items = items.filter(item=>item.id !== m.id);
            draw();
          };
          for (const el of f.querySelectorAll('[data-weight]')) el.oninput = () => {
            const m=items.find(m=>m.id===el.dataset.weight);
            m.groupWeight=el.value === '' ? '' : Number(el.value);
            m.weight=model.overall(m.groupWeight,allocation[m.allocationGroup+'Share']);
            drawTotal();
          };
          drawTotal();
        };
        const catalogueJobs = new Set((window.PerfNationalMetrics?.jobs || []).map(grp));
        const checkedCommissions = () => Array.from(f.querySelectorAll('[name=commission]:checked'), el => el.value);
        function rememberJob() {
          if (!chosen) return;
          drafts.set(chosen, {
            items, selectedPeople, automaticPeople, title:f.elements.title.value, allocation:{...allocation},
            commissions:checkedCommissions(),
          });
        }
        function showJob(key) {
          chosen = key || '';
          const content = q('[data-plan-content]');
          content.hidden = !chosen;
          f.elements.title.disabled = !chosen;
          f.querySelectorAll('button[type=submit]').forEach(button=>{button.disabled=!chosen;});
          const tabs = q('[data-plan-job-tabs]');
          drawDistribution();
          tabs.innerHTML = selectedJobs.length > 1 ? '<p class="pa-note">分别配置各岗位的指标和接收人，完成后统一保存。</p>' +
            selectedJobs.map(key => '<button type="button" data-plan-job-tab="' + e(key) + '" value="' + e(key) +
              '" aria-pressed="' + (key === chosen) + '">' + e(jobs.get(key).job) + '</button>').join('') : '';
          if (!chosen) {
            f.elements.title.value = '';
            for (const key of ['people','items','legacy','policies','evaluation','references','total','plan-routing','commission-picker'])
              q('[data-' + key + ']').replaceChildren();
            return;
          }
          let draft = drafts.get(chosen);
          if (!draft) {
            const inherit = retainsOriginal();
            items = inherit ? clone(source.metrics || []) : [];
            refreshDraftMetrics(inherit && Boolean(source.workbookVersion || items.some(m=>m.workbookMetric)));
            allocation = model.from(inherit ? source : group());
            const snapshots = new Map((inherit ? source.metrics || [] : []).map(m=>[m.id,m]));
            items = model.assign(items.map(m=>{
              const saved = snapshots.get(m.id);
              return saved?.allocationGroup ? {...m,allocationGroup:saved.allocationGroup,groupWeight:saved.groupWeight} : m;
            }),inherit ? source : {},allocation);
            if (allocation.flexShare > 0 && ['review','mixed'].includes(allocation.mode) && !items.some(isComprehensive))
              setMode(allocation.mode);
            const savedPeople = inherit ? activePeople(source).map(p=>p.id) : null;
            const defaultList = !inherit || (!localOwner && (source.recipientSelectionMode ? source.recipientSelectionMode === 'all' :
              participants().every(p=>savedPeople.includes(p.id))));
            draft = {items, selectedPeople:savedPeople, automaticPeople:defaultList,
              title:inherit && source.title || group().job + '月度绩效方案',
              allocation:{...allocation},
              commissions:inherit ? (source.commissions || []).map(m=>m.id) : []};
          }
          items = draft.items;
          selectedPeople = draft.selectedPeople;
          automaticPeople = draft.automaticPeople;
          allocation = {...draft.allocation};
          f.elements.title.value = draft.title;
          drawRouting(); drawRecipients(); draw();
          drawCommissions(draft.commissions.map(id => ({id})));
        }
        q('[data-plan-job-tabs]').onclick = ev => {
          const tab = ev.target.closest('[data-plan-job-tab]');
          if (tab && selectedJobs.includes(tab.value) && tab.value !== chosen) {
            rememberJob();
            showJob(tab.value);
            err('');
          }
        };
        function resetJobs() {
          audienceChanged = true;
          selectedJobs = [];
          drafts.clear();
          distributionByJob.clear();
          showJob('');
          err('');
        }
        function availableStaff() {
          return new Set(eligible.filter(p=>p.scope === level && businessForJob(p) === planBusiness &&
            matchesDirectory(p) && matchesAudience({regions,unit},p) &&
            (level !== regional || window.PerfAdmin.isDistrictSubject(p))).map(grp));
        }
        function changeRegions(values) {
          const allowed = businessRegions();
          regions = values.filter(region=>allowed.includes(region));
          level = '';
          regionChanged = true;
          resetJobs();
          drawAudience();
        }
        function drawAudience() {
          const mount = window.PerfPlanPickers.mount;
          const legacyUnit = unit !== allUnits;
          const lines = canRetarget ? unique([...businessLines, !audienceChanged && originalBusiness]) : [planBusiness];
          const businessSelect = f.elements.planBusiness;
          businessSelect.innerHTML = opt(lines, planBusiness, lines.length ? '请选择业务线' : '暂无可选业务线');
          businessSelect.disabled = !lines.length || !canRetarget || legacyUnit;
          businessSelect.onchange = () => {
            planBusiness = businessSelect.value;
            changeRegions([]);
          };
          const optionsRegions = canRetarget ? unique([...businessRegions(), ...regions]) : regions;
          mount(q('[data-plan-regions]'), {name:'planRegions',label:'大区',
            placeholder:planBusiness && !optionsRegions.length ? '该业务线暂无可选大区' : '请选择大区',allowSelectAll:true,
            options:optionsRegions.map(value=>({value,label:value})), values:regions,
            disabled:!planBusiness || !optionsRegions.length || !canRetarget || legacyUnit, onChange:changeRegions});
          const organization = f.elements.planOrganization;
          const availableLevels = new Set(directory.filter(row=>row.biz === planBusiness && regions.includes(row.region)).map(row=>row.scope));
          if (level && !audienceChanged) availableLevels.add(level);
          organization.innerHTML = '<option value="">请选择组织</option>' +
            [storeScope,regional].filter(value=>availableLevels.has(value)).map(value=>
              '<option value="' + value + '">' + (value === storeScope ? '1+N' : '区域') + '</option>').join('');
          organization.value = level;
          organization.disabled = !regions.length || !availableLevels.size || !canRetarget || legacyUnit;
          organization.onchange = () => {
            level = organization.value;
            resetJobs();
            drawAudience();
          };
          const staff = availableStaff();
          const assignedJobs = new Set(directoryJobs.filter(job=>job.biz === planBusiness && job.scope === level && regions.includes(job.region)).map(grp));
          const applicable = canRetarget ? [...jobs].filter(([key, job]) => job.biz === planBusiness && job.scope === level &&
            (catalogueJobs.has(key) || assignedJobs.has(key) || staff.has(key) || selectedJobs.includes(key))) :
            selectedJobs.map(key => [key, jobs.get(key)]);
          const options = applicable
            .map(([value, job]) => ({value,label:job.job,group:staff.has(value) ? '本月在岗' : '本月暂无接收人'}));
          mount(q('[data-plan-jobs]'), {name:'planJobs',label:'岗位',placeholder:'请选择岗位',options,values:selectedJobs,
            disabled:!planBusiness || !level || !regions.length || !canRetarget, onChange:values => {
              rememberJob();
              const added = values.find(key=>!selectedJobs.includes(key));
              for (const key of selectedJobs) if (!values.includes(key)) {
                drafts.delete(key);
                distributionByJob.delete(key);
              }
              selectedJobs = values;
              showJob(added || (values.includes(chosen) ? chosen : values[0]));
              err('');
              drawAudience();
            }});
          const note = q('[data-legacy-audience]');
          note.innerHTML = legacyUnit ? '<p class="pa-note">该方案沿用原组织范围：' + e(unitLabel(unit)) + '。' +
            (canRetarget ? ' ' + button('expand-legacy','重新选择适用范围') : '') + '</p>' : '';
          const expand = note.querySelector('[data-expand-legacy]');
          if (expand) expand.onclick = () => {
            unit = allUnits; regions = []; level = ''; planBusiness = ''; regionChanged = true;
            resetJobs(); drawAudience();
          };
        }
        drawAudience();
        showJob(chosen);
        q('[data-cancel]').onclick = returnToPreview ? () => returnToPreview() : () => c.close();
        function buildJobDraft(useOriginalId) {
          const savedRegions = !regionChanged && source.job && originalAudience.regions.includes(national) ? [national] : regions;
          const audience = {regions:assignedRegion ? [assignedRegion] : [...savedRegions],unit};
          const oneRegion = audience.regions.length === 1 ? audience.regions[0] : national;
          const g = group(),
            list = new Set(selectedPeople),
            selectedCommissions = new Set(Array.from(f.querySelectorAll('[name=commission]:checked'), el => el.value)),
            candidates = participants(),
            priorIds = unique([...(rev ? [orig.id] : retainsOriginal() && !regionChanged ? predecessors(source) : []),
              ...(!localOwner ? c.db.plans.filter(v => v.month === c.month && v.status === '已下发' &&
                grp(v) === chosen && activePeople(v).some(person => list.has(person.id))).map(v => v.id) : [])]),
            record = {
              id: useOriginalId ? orig.id : id(),
              title: f.elements.title.value.trim(),
              biz: g.biz,
              org: localOwner || hasAssignment ? source.org : oneRegion,
              audience,
              areaOverride: localOwner || hasAssignment ? !!source.areaOverride : g.scope === regional && oneRegion !== national,
              storeElectives:g.scope === storeScope && allocation.flexShare > 0,
              regionElectives:g.scope === regional && allocation.flexShare > 0,
              allocationVersion:2,
              allocation:{...allocation,mode:allocation.flexShare === 0 ? 'none' : allocation.mode},
              workflowOwner: localOwner ? c.role : headquarters,
              handoffUnit: localOwner ? source.handoffUnit : '',
              headOfficeItems: localOwner ? source.headOfficeItems : [],
              scope: g.scope,
              job: g.job,
              normalDistributionEnabled:distributionForJob(chosen),
              month: c.month,
              status: '草稿',
              version: Math.max(useOriginalId ? orig.version || 1 : 1, ...c.db.plans.filter(p => priorIds.includes(p.id)).map(p => (p.version || 1) + 1)),
              priorIds,
              revisionOf: rev ? orig.id : previousRevision || '',
              recipientSelectionMode:automaticPeople ? 'all' : 'selected',
              people: [...candidates.filter(p => list.has(p.id)).map(recipientSnapshot),
                ...originalUnmatched(candidates).filter(p => list.has(p.id)).map(clone)],
              metrics: clone(items.filter(m=>!weighted(m) || allocation[m.allocationGroup+'Share'] !== 0)),
              workbookVersion: '2026-12-02',
              metricReferences: jobMetrics(g).filter(m => !isScoreItem(m)),
              commissions: commissionChoices().filter(m => selectedCommissions.has(m.id)),
              updatedAt: now(),
              createdBy: source.createdBy || c.role,
            };
          if (!record.title) {
            err('请填写方案名称。');
            return;
          }
          if (c.db.plans.some(p => !p.handoffUnit && !localOwner && p.status === '草稿' && p.month === c.month &&
            sameAudience(savedAudience(p),audience) && grp(p) === chosen && p.id !== orig?.id && !priorIds.includes(p.id))) {
            err('该月、岗位及适用范围已有草稿，请编辑现有草稿。');
            return;
          }
          if (fixedMode()) {
            const invalid = items.find(m => checkMetric(m) || !compatible(m.workbookMetric ? m : window.PerfFixedPool.get(m.id), g));
            if (invalid) {
              err(invalid.name + '不在当前岗位可选的固定指标目录内，请移除或重新选择。');
              return;
            }
            record.metrics = fixedSnapshots(record.metrics);
          }
          const overlap = c.db.plans.find(
            (p) =>
              p.id !== orig?.id &&
              !priorIds.includes(p.id) &&
              p.month === record.month &&
              p.status === '草稿' &&
              record.people.some((y) => p.people.some((x) => x.id === y.id)),
          );
          if (overlap) {
            err(`部分接收人已有《${overlap.title}》。请编辑已有方案，或调整接收人。`);
            return;
          }
          return record;
        }
        f.onsubmit = ev => {
          ev.preventDefault();
          if (!selectedJobs.length || !canEditPlan(c,orig)) return;
          rememberJob();
          const retained = editing ? (selectedJobs.includes(originalJob) ? originalJob : selectedJobs[0]) : '';
          const records = [];
          for (const key of selectedJobs) {
            showJob(key);
            if (!f.reportValidity()) return;
            const record = buildJobDraft(key === retained);
            if (!record) return;
            if (records.some(prior => prior.people.some(p => record.people.some(candidate=>candidate.id === p.id)))) {
              err('同一人员不能同时接收两个岗位方案，请调整本月下发名单。');
              return;
            }
            records.push(record);
          }
          if (editing) c.db.plans.splice(c.db.plans.indexOf(orig),1,...records);
          else c.db.plans.unshift(...records);
          const checked = new Set(Array.from(c.root.querySelectorAll('[data-p-check]:checked'),el=>el.value));
          c.save(); c.close(); c.refresh();
          for (const checkbox of c.root.querySelectorAll('[data-p-check]')) checkbox.checked = checked.has(checkbox.value);
          c.toast?.(records.length > 1 ? '已保存 ' + records.length + ' 个岗位方案草稿' : '草稿已保存');
          if (returnToPreview) returnToPreview(records);
          else if (ev.submitter?.hasAttribute('data-preview-draft')) issue(c,records,{configuration:true});
        };
      },
    );
  }
  function handoff(c, p) {
    if (!canHandoff(c,p)) return;
    const next = routeOwner(p);
    const buckets = new Map();
    let error = '';
    for (const rec of p.people || []) {
      const person = c.visiblePeople.find(v => v.id === rec.id && grp(v) === grp(p));
      const unit = person && (next === regionManager ? person.org : window.PerfAdmin.storeTitle(person));
      if (person && !api.matchesPlanAudience(p,person)) {
        error = '接收人员的任职组织已超出本方案范围，请重新核对名单。';
        break;
      }
      if (!unit || (next === regionManager && !isStoreLead(p) && (!person.district || person.store || person.performanceOrgLevel !== '小区'))) {
        error = '接收人员的任职组织不完整，请先核对本月名册。';
        break;
      }
      if (!buckets.has(unit)) buckets.set(unit, []);
      buckets.get(unit).push(recipientSnapshot(person));
    }
    if (!buckets.size && !error) error = '请先选择本月接收人员。';
    if (!error && p.allocation?.version === 2) {
      error = window.PerfPlanAllocation.validate(p,'handoff');
    } else if (!error) {
      const fixed = (p.metrics || []).filter(weighted), quota = 100 - localShare(p);
      if (!fixed.length || fixed.some(m => !num(m.weight) || +m.weight <= 0 || isComprehensive(m)) ||
          Math.abs(sum(fixed) - quota) > 1e-7)
        error = '请先将总部固定指标权重配足 ' + quota + '%' + (localShare(p) ? '，为接收方预留 ' + localShare(p) + '%' : '') + '。';
    }
    if (!error && c.db.plans.some(v => v.id !== p.id && v.month === p.month && v.status === '草稿' &&
      ownerOf(v) !== headquarters && v.people?.some(one => p.people.some(other => other.id === one.id)))) {
      error = '该岗位的接收人员已有方案正在办理，请先处理已有任务。';
    }
    const summary = table(['办理组织', '下一步', '接收人员'],
      [...buckets].map(([unit], index) => row([e(unit), next === regionManager ? (localShare(p) ? '大区总补充并下发' : '大区总核对并下发') : '店长选配并下发',
        '<div data-handoff-roster="' + index + '"></div>'])).join(''));
    c.modal(handoffLabel(p), summary + '<p class="pa-note">员工将在方案正式下发后收到通知。</p><p class="pa-error" role="alert">' +
      e(error) + '</p><footer class="pa-actions">' + button('cancel','取消','') +
      '<button type="button" class="pa-primary" data-confirm-handoff' + (error ? ' disabled' : '') + '>确认交办</button></footer>', d => {
      d.querySelector('[data-cancel]').onclick = c.close;
      [...buckets.values()].forEach((people,index) => viewRecipients(d.querySelector('[data-handoff-roster="' + index + '"]'), people, c));
      d.querySelector('[data-confirm-handoff]').onclick = () => {
        if (error || !canHandoff(c,p) || !c.db.plans.includes(p)) return;
        const assignments = [...buckets].map(([unit, people], index) => ({
          ...clone(p), id:index ? id() : p.id, workflowOwner:next, handoffUnit:unit,
          org:people[0].org, handedOffAt:now(),
          audience:{regions:[people[0].org],unit:next === storeManager ? unitOf(people[0]) : savedAudience(p).unit},
          regionElectives:p.scope === regional && localShare(p) > 0,
          headOfficeItems:p.metrics.filter(m => !weighted(m) || (p.allocation?.version === 2 ? m.allocationGroup === 'fixed' : +m.weight > 0)).map(m => m.id), people,
        }));
        c.db.plans.splice(c.db.plans.indexOf(p),1,...assignments);
        c.save(); c.close(); c.refresh(); c.toast?.('已交给' + next + '办理');
      };
    });
  }
  function issue(c, plans, {configuration=false, selectedId} = {}) {
    const permitted = p => configuration ? p?.status === '草稿' && canEditPlan(c,p) : canReleasePlan(c,p);
    if (!plans.length || plans.some(p=>!permitted(p) || !c.db.plans.includes(p))) return;
    const errors = () =>
      plans.map((p) => {
        if (configuration) {
          const issue = checkPlan(p);
          if (issue && p.allocation?.version === 2 && localShare(p) && ownerOf(p) === headquarters &&
              window.PerfPlanAllocation.validate(p) && !window.PerfPlanAllocation.validate(p,'handoff'))
            return '待下级完成弹性和综合评分配置';
          return issue;
        }
        if (!permitted(p) || !c.db.plans.includes(p)) return '当前角色无权下发此方案';
        if (c.role === business && c.db.plans.some(v => v.month === p.month && v.status === '草稿' &&
          ownerOf(v) !== headquarters && v.people?.some(one => p.people.some(other => other.id === one.id)))) {
          return '该岗位的接收人员已有方案正在办理，请先处理已有任务。';
        }
        const priorIds = predecessors(p);
        const roster = c.role === regionManager && isStoreLead(p) ? c.planStoreLeads || [] : c.visiblePeople;
        if (p.people.some((y) => !roster.some((x) => x.id === y.id && grp(x) === grp(p) && api.matchesPlanAudience(p,x))))
          return '人员岗位或组织已变更，请重新选择接收人员。';
        if (
          c.db.plans.some(
            (v) =>
              v.month === p.month &&
              v.status === '已下发' &&
              !priorIds.includes(v.id) &&
              activePeople(v).some((x) => p.people.some((y) => x.id === y.id)),
          )
        )
          return '部分人员已有生效方案';
        if (plans.some(v => v !== p && v.people.some(x => p.people.some(y => x.id === y.id)))) return '同一人员不能同时接收两个新版本。';
        for (const m of p.metrics) {
          const master = c.db.metrics.find((x) => x.id === m.id);
          if (!master) continue;
          const current = resolveMetric(master, p.month, p);
          if ((current.protection || m.protection) && current.version !== m.version)
            return m.name + '的保护配置已变更，请重新编辑草稿并保存。';
          if (
            (current.customRule || m.customRule || m.ruleRecord) &&
            (current.ruleRecord?.id !== m.ruleRecord?.id ||
              current.ruleRecord?.version !== m.ruleRecord?.version)
          )
            return m.name + '的适用规则已变更，请重新编辑草稿并保存。';
        }
        if (localShare(p) && p.allocationVersion === 1) {
          const fixedIds = new Set(p.headOfficeItems || []);
          const fixed = p.metrics.filter(m => fixedIds.has(m.id) && weighted(m));
          if (Math.abs(sum(fixed) - (100-localShare(p))) > 1e-7) return '总部固定部分权重与本次分配不一致。';
        }
        return checkPlan(p);
      });
    const errs = errors();
    const hasCommissions = plans.some(p => p.commissions?.length);
    const preview = table(
      ['方案', '适用组织 / 岗位', '绩效正态分布', '本次接收人员', ...(hasCommissions ? ['提成'] : []), '校验'],
      plans.map((p, i) => row([
        e(p.title) + ' · V' + e(p.version) + (predecessors(p).length > 1 ? '<small>下发后替代 ' + predecessors(p).length + ' 个原版本</small>' : ''),
        e(p.scope) + ' / ' + e(p.job) + '<small class="pa-plan-category">' + e(scopeLabel(p)) + '</small>',
        distributionLabel(p), '<div data-preview-roster="' + i + '"></div>',
        ...(hasCommissions ? [(p.commissions || []).map(m => e(m.name) + ' · ' + e(m.formula)).join('<br>') || '—'] : []),
        e(errs[i] || '可下发'),
      ])).join(''),
    );
    const initial = Math.max(0,plans.findIndex(p=>p.id === selectedId));
    const which = plans.length === 1 ? '' : '<label>试算岗位方案<select data-trial-plan aria-label="试算岗位方案">' +
      plans.map((p,index)=>'<option value="'+index+'"'+(index===initial?' selected':'')+'>'+
        e(p.title+' · '+scopeLabel(p)+' · V'+p.version)+'</option>').join('')+'</select></label>';
    const actions = '<section class="pa-release-trial"><div><h3>下发前试算</h3>' +
      '<p class="pa-note">可选用历史月份的数据检验本次方案的指标和权重。</p></div>' +
      '<div class="pa-actions">'+which+button('preview-trial','历史试算','')+button('adjust-draft','调整草稿','')+'</div>' +
      '<p class="pa-note" data-trial-hint hidden></p></section>';
    const confirm = configuration ? '' : '<button data-confirm-release class="pa-primary"'+
      (errs.some(Boolean)?' disabled':'')+'>确认下发（'+plans.length+' 个方案）</button>';
    c.modal(
      configuration ? '岗位方案预览' : '方案下发预览',
      actions+preview+(configuration ? '' : '<p class="pa-note">确认下发后，所选人员可在「我的绩效」查看本版本的指标和口径。修订版下发后生效，原版本可在「岗位方案通知」中查看。</p>')+
      '<p role="alert" class="pa-error"></p><footer class="pa-actions">'+button('cancel',configuration?'完成':'取消','')+confirm+'</footer>',
      (d) => {
        d.querySelector('[data-cancel]').onclick = () => c.close();
        plans.forEach((p,index) => viewRecipients(d.querySelector('[data-preview-roster="' + index + '"]'), scoped(c,p), c));
        const whichPlan = d.querySelector('[data-trial-plan]');
        const current = () => plans[whichPlan ? Number(whichPlan.value) : 0];
        const tryButton = d.querySelector('[data-preview-trial]'), edit = d.querySelector('[data-adjust-draft]');
        function showActions() {
          const p=current(), reason = checkPlan(p);
          tryButton.disabled = !window.PerfPlanTrial || !permitted(p) || !!reason || !scoped(c,p).length;
          edit.hidden = !canEditPlan(c,p);
          const hint = d.querySelector('[data-trial-hint]');
          const index=plans.indexOf(p);
          hint.hidden = !tryButton.disabled;
          hint.textContent = tryButton.disabled ? (errs[index] || reason || '当前范围没有可试算的接收人员。') : '';
        }
        if (whichPlan) whichPlan.onchange = showActions;
        showActions();
        function resume(previous, replacements) {
          const next = plans.flatMap(p => p.id === previous.id && replacements ? replacements : [p]);
          const saved = next.map(p=>c.db.plans.find(item=>item.id === p.id));
          if (saved.some(p=>!permitted(p))) {
            c.close(); c.refresh(); c.toast?.('方案的办理状态已变化，请重新选择。'); return;
          }
          issue(c,saved,{configuration,selectedId:replacements?.[0]?.id || previous.id});
        }
        tryButton.onclick = () => {
          const p=current();
          if (!permitted(p) || tryButton.disabled) return;
          window.PerfPlanTrial.open(c,p,{onBack:()=>resume(p),backLabel:configuration?'返回方案预览':'返回下发预览'});
        };
        edit.onclick = () => {
          const p=current();
          if (canEditPlan(c,p)) editPlan(c,p,records=>resume(p,records));
        };
        if (configuration) return;
        d.querySelector('[data-confirm-release]').onclick = () => {
          const msgs = errors().filter(Boolean);
          if (!c.isOpen('release') || msgs.length) {
            d.querySelector('[role=alert]').textContent = msgs[0] || '当前不在下发时间内。';
            return;
          }
          for (const p of plans) {
            if (fixedMode()) p.metrics = fixedSnapshots(p.metrics);
            for (const prior of c.db.plans.filter(v => v.status === '已下发' && predecessors(p).includes(v.id))) {
              const recipients = new Set(p.people.map(x => x.id));
              prior.supersededPeople = unique([...(prior.supersededPeople || []), ...prior.people.filter(x => recipients.has(x.id)).map(x => x.id)]);
              if (activePeople(prior).length === 0) prior.status = '历史版本';
            }
            Object.assign(p, { status: '已下发', releasedAt: now(), releasedBy: c.role,
              normalDistributionEnabled: api.normalDistributionEnabled(p) });
          }
          c.save();
          c.close();
          c.refresh();
          c.toast?.('方案已下发，接收人员可查看本版方案');
        };
      },
    );
  }
  pages.plans = (c) => {
    const districtView = c.role === '区域总';
    const key = 'plans-' + c.role;
    ui[key] ||= {page:1,filters:{}};
    const s = ui[key],
      all = c.db.plans.filter(
        (p) => p.month === c.month && ([business,'后台HRBP'].includes(c.role) ||
          (p.status === '草稿' ? inCharge(c,p) : scoped(c,p).length)),
      ).map(p => {
        const people = scoped(c, p);
        const districts = unique(people.map(x => x.district ?? c.visiblePeople.find(v => v.id === x.id)?.district));
        return { ...p, districts, stageLabel:statusLabel(p) };
      }),
      filters = filterBox(c, key, [
        ['name', '方案名称'],
        ['biz', '业务线', unique(all.map(x => x.biz))],
        ['scope', '适用组织', unique(all.map(x => x.scope))],
        ['job', '适用岗位', unique(all.map(x => x.job))],
        ...(districtView ? [['district', '所属小区', unique(all.flatMap(p => p.districts))]] : []),
        ['stageLabel', '方案状态', unique(all.map(statusLabel))],
      ]),
      rows = validRows(all, s),
      nav = pg(c, key, rows.length),
      find = (el) => {
        const match = all.find(p => p.id === el.value || Object.values(el.dataset).includes(p.id));
        return match && c.db.plans.find(p => p.id === match.id);
      },
      canRelease = all.some(p => canReleasePlan(c,p)),
      canEdit = canEditPlan(c);
    c.on('[data-p-new]', 'click', () => editPlan(c));
    c.on('[data-p-info]', 'click', (_, el) => planDetail(c, find(el)));
    c.on('[data-p-edit]', 'click', (_, el) => editPlan(c, find(el)));
    c.on('[data-p-issue]', 'click', (_, el) => issue(c, [find(el)]));
    c.on('[data-p-handoff]', 'click', (_, el) => handoff(c,find(el)));
    c.on('[data-p-batch]', 'click', () => {
      const selected = [...c.root.querySelectorAll('[data-p-check]:checked')].map(find);
      if (!selected.length) {
        c.toast?.('请先勾选需要下发的草稿方案');
        return;
      }
      issue(c, selected);
    });
    c.on('[data-p-all]', 'change', (_, el) =>
      c.root.querySelectorAll('[data-p-check]').forEach((n) => (n.checked = el.checked)),
    );
    if (c.role !== '小区') c.on('[data-p-export]', 'click', () =>
      c.csv(
        '岗位方案-' + c.month,
        ['月份', '方案', '岗位', '绩效正态分布', '组织类型', '方案适用范围', '办理组织', ...(districtView ? ['所属小区', '可见接收人员'] : []), '人数', '状态'],
        rows.map((p) => [p.month, p.title, p.job, distributionLabel(p), p.scope, appliesAt(p), p.handoffUnit || '—',
          ...(districtView ? [p.districts.join('、'), scoped(c,p).map(x => x.name).join('、')] : []),
          scoped(c, p).length, statusLabel(p)]),
      ),
    );
    const stats = [
        ['方案数', all.filter((p) => p.status !== '历史版本').length],
        ['草稿', all.filter((p) => p.status === '草稿').length],
        ['已下发', all.filter((p) => p.status === '已下发').length],
        [
          '已覆盖人员',
          unique(all.filter((p) => p.status === '已下发').flatMap((p) => scoped(c, p).map((x) => x.id)))
            .length,
        ],
      ],
      controls =
        (canEdit ? button('p-new', '＋ 新建方案', 'pa-primary') : '') +
        (canRelease ? button('p-batch', '批量下发', '') : '') +
        (c.role === '小区' ? '' : button('p-export', '导出', ''));
    let t = table(
      [
        ...(canRelease ? ['选择'] : []),
        '方案名称',
        '业务线',
        '适用岗位',
        '组织类型',
        '覆盖人数',
        '状态',
        '版本',
        '操作',
      ],
      rows
        .slice((s.page - 1) * 12, s.page * 12)
        .map((p) =>
          row([
            ...(canRelease
              ? [
                  canReleasePlan(c,p)
                    ? `<input type="checkbox" aria-label="选择${e(p.title)}" data-p-check value="${e(p.id)}">`
                    : '',
                ]
              : []),
            e(p.title) + '<small class="pa-plan-category">' + e(scopeLabel(p)) + '</small>',
            e(p.biz),
            e(p.job),
            e(p.scope),
            String(scoped(c, p).length),
            `<span class="pa-badge ${p.status === '已下发' ? 'ok' : p.status === '草稿' ? 'warn' : ''}">${e(statusLabel(p))}</span>`,
            'V' + e(p.version),
            button('p-info', '查看', 'pa-link', p.id) +
              (canEditPlan(c,p)
                ? button('p-edit', p.status === '已下发' ? '修订' : c.role === regionManager ? '补充指标' : c.role === storeManager ? '选配指标' : '编辑', 'pa-link', p.id)
                : '') +
              (canHandoff(c,p) ? button('p-handoff',handoffLabel(p),'pa-link',p.id) : '') +
              (canReleasePlan(c,p) ? button('p-issue', '下发', 'pa-link', p.id) : ''),
          ]),
        )
        .join(''),
    );
    if (canRelease)
      t = t.replace('<th>选择</th>', '<th><input data-p-all type="checkbox" aria-label="全选本页草稿"></th>');
    return (
      filters +
      '<div class="pa-stats">' +
      stats.map(([k, v]) => `<div class="pa-stat"><strong>${v}</strong><span>${k}</span></div>`).join('') +
      '</div>' +
      card('岗位方案与下发', t + nav, controls)
    );
  };
})();
