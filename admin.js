/* Personnel performance back office. Shared shell, role scopes and period settings. */
(() => {
  'use strict';
  const pages = (window.PerfAdminPages ||= {});
  const roles = ['后台HRBP', '后台业务老师', '区域总', '1+N店长', '小区', '1线员工'];
  const roleName = role => role === '1+N店长' ? '1+N店长（总经理）' : role;
  const menus = {
    home: '工作台',
    library: '指标库',
    plans: '岗位方案与下发',
    tracking: '绩效过程跟踪',
    tasks: '综合评价',
    results: '绩效结果管理',
    calendar: '考核时间配置',
    mine: '我的绩效',
  };
  const scopes = {
    后台HRBP: ['home', 'library', 'plans', 'tracking', 'tasks', 'results', 'calendar'],
    后台业务老师: ['home', 'library', 'plans', 'tracking', 'tasks', 'results'],
    区域总: ['home', 'plans', 'tracking', 'tasks', 'results'],
    '1+N店长': ['home', 'plans', 'tracking', 'tasks', 'results'],
    小区: ['home', 'mine', 'plans', 'tracking', 'results'],
    '1线员工': ['home', 'mine'],
  };
  const previousRoles = {
    '总部 HRBP': '后台HRBP',
    方案配置人: '后台HRBP',
    业务老师: '后台业务老师',
    '一线销售 · 沈安': '1线员工',
    '钣喷技师 · 宋野': '1线员工',
    '交付服务总监 · 许澄': '1线员工',
    区域总: '区域总',
    '1+N店长': '1+N店长',
    '1+N总经理': '1+N店长',
    '1+N店长（总经理）': '1+N店长',
    小区: '小区',
  };
  const aliases = {
    rules: 'library',
    jobs: 'plans',
    config: 'plans',
    release: 'plans',
    receipt: 'mine',
    overview: 'home',
    manual: 'tasks',
    settlement: 'results',
  };
  const stages = {
    config: '方案配置',
    release: '方案下发',
    data: '业务值取数',
    evaluation: '综合评价确认',
    appeal: '员工申诉',
    appealReview: '申诉处理',
    correction: 'VHOME 更正申请',
    settlement: '月结核对',
    publish: '结果发布',
    archive: '月结归档',
  };
  const fixedPool = window.PerfMetricMode?.fixed === true;
  const storageKey = fixedPool ? ('performance.admin.cash-split.v1.' + (window.previewManualCash?'later':'current')) : 'performance.admin.v1';
  const session = {
    role: '',
    month: '2026-11',
    tabRole: '',
    tabs: [],
    view: 'home',
    libraryTab: 'metrics',
    libraryCategory: '',
    overviewDemo: false,
    planNoticeId: '',
    root: null,
    options: null,
    dialog: null,
    revision: '',
    db: null,
  };
  const esc = (value) =>
    String(value ?? '').replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
  const permitted = (page) => scopes[session.role]?.includes(page);
  const pathname = (page) => (page === 'home' ? 'home' : 'performance/' + (page === 'plans' ? 'jobs' : page));
  const workspacePath = (page) =>
    page === 'home' && session.overviewDemo ? 'home?preview=all' :
    page === 'library' && session.libraryTab !== 'metrics'
      ? pathname(page) + '?tab=' + session.libraryTab
      : page === 'library' && session.libraryCategory
        ? pathname(page) + '?category=' + encodeURIComponent(session.libraryCategory)
      : page === 'mine' && session.planNoticeId
        ? pathname(page) + '?plan=' + encodeURIComponent(session.planNoticeId)
        : pathname(page);
  function readSession(key) {
    try {
      return sessionStorage.getItem(fixedPool ? key + '.fixed' : key) || '';
    } catch {
      return '';
    }
  }
  function setSession(key, value) {
    try {
      sessionStorage.setItem(fixedPool ? key + '.fixed' : key, value);
    } catch {}
  }
  function load() {
    let latest;
    try {
      latest = localStorage.getItem(storageKey) || '';
    } catch {
      latest = '';
    }
    if (session.db && session.revision === latest) return;
    try {
      session.db = latest ? JSON.parse(latest) : {};
    } catch {
      session.db = {};
    }
    if (!session.db || typeof session.db !== 'object' || Array.isArray(session.db)) session.db = {};
    session.db.periods ||= {};
    session.revision = latest;
  }
  function save() {
    const json = JSON.stringify(session.db);
    try {
      const latest = localStorage.getItem(storageKey) || '';
      if (latest !== session.revision) {
        load();
        refresh();
        toast('其他窗口已更新本期数据，请核对后重新办理。');
        throw new Error('本期数据已更新');
      }
      if (json !== latest) localStorage.setItem(storageKey, json);
      session.revision = json;
    } catch (error) {
      if (error.message === '本期数据已更新') throw error;
      toast('此浏览器无法保存，当前修改仅在本次打开期间有效。');
    }
  }
  function commitAppeal(recordKey, apply) {
    const persist = () => {
      const [month, planId, version, personId] = JSON.parse(recordKey);
      let latest;
      try {
        latest = localStorage.getItem(storageKey) || '';
      } catch {
        throw new Error('无法读取申诉记录，请检查浏览器存储后重试。');
      }
      const next = latest === session.revision ? structuredClone(session.db) : JSON.parse(latest || '{}');
      const plan = window.PerfPlans.forPerson(next, month, personId);
      if (!plan || plan.id !== planId || (plan.version || 1) !== version || !isOpen('appeal', month, next)) {
        throw new Error('方案或申诉时间已变化，请重新核对。');
      }
      // Initial demo results can be rendered before the first record is persisted.
      const cases = (next.resultCases ||= {});
      const record = cases[recordKey] || structuredClone(session.db.resultCases?.[recordKey]);
      if (!record) throw new Error('未找到本期绩效结果，请重新核对。');
      apply(record);
      cases[recordKey] = record;
      const json = JSON.stringify(next);
      try {
        localStorage.setItem(storageKey, json);
      } catch {
        throw new Error('申诉未保存，请检查浏览器存储空间后重试。');
      }
      session.db = next;
      session.revision = json;
    };
    return navigator.locks ? navigator.locks.request(storageKey + '.appeals', persist) : persist();
  }
  function toast(message) {
    if (!session.root) return;
    session.root.querySelector('.pa-toast')?.remove();
    const el = document.createElement('div');
    el.className = 'pa-toast';
    el.setAttribute('role', 'status');
    el.textContent = message;
    session.root.append(el);
    setTimeout(() => el.remove(), 4200);
  }
  function roster(month) {
    const people = window.pfRoster(month).map((person) => {
      const region = typeof person.org === 'string' ? person.org.replace(/大区$/, '') : '';
      return { ...person, district: person.district ?? (person.store && region ? region + '一区' : '') };
    });
    if (window.SalesRuleCatalog) {
      const store = '华东大区 · 销售评审店';
      const jobs = ['全功能总经理', '空间店长', '展厅店长', '全功能销售总监', '销售主管', '产品专家'];
      jobs.forEach((job, index) =>
        people.push({
          id: 'E09' + (index + 1),
          name: '示例' + job,
          job,
          biz: '销售',
          scope: '一线（1+N）',
          org: '华东大区',
          district: '华东一区',
          store,
          teamId: store + ' · 销售一组',
        }),
      );
    }
    if (month === '2026-11') {
      people.push({
        id:'E124', name:'兼岗示例员工', primaryJob:'销售主管', concurrentJob:'产品专家',
        biz:'销售', scope:'一线（1+N）', org:'华东大区', district:'华东一区', store:'华东大区 · 示范一店',
      });
    }
    return people.map(person => ({
      ...person,
      job: person.concurrentJob || person.job,
      appointmentSource: '组织中台',
    }));
  }
  function isDistrictSubject(person) {
    return Boolean(person?.id) && person.scope === '区域中台' && person.performanceOrgLevel === '小区' &&
      !person.store && typeof person.org === 'string' && Boolean(person.org.trim()) &&
      !['未知', '未知大区', '未分配', '—'].includes(person.org.trim()) &&
      typeof person.district === 'string' && Boolean(person.district.trim()) &&
      !['未知', '未知小区', '未分配', '—'].includes(person.district.trim());
  }
  function storeTitle(person) {
    const region=String(person.org || '').trim(), store=String(person.store || '').trim();
    if (!region || !store) return '';
    const prefix=region+' · ';
    return store.startsWith(prefix) ? store : prefix+store;
  }
  function visible(person) {
    switch (session.role) {
      case '区域总':
        return isDistrictSubject(person) && person.org === scopeNames['区域总'];
      case '1+N店长':
        return person.scope === '一线（1+N）' && storeTitle(person) === scopeNames[session.role];
      case '小区':
      case '1线员工':
        return Boolean(person.id) && person.id === window.PFIdentity?.employeeId();
      case '后台HRBP':
      case '后台业务老师':
        return true;
      default:
        return false;
    }
  }
  function changeMonth(value) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return;
    session.month = value;
    if (session.view === 'mine' && session.planNoticeId) {
      session.planNoticeId = '';
      history.replaceState(null, '', '#' + pathname('mine'));
    }
    setSession('performance.admin.month', value);
    refresh();
  }
  function windowText(stage, month = session.month) {
    const range = session.db.periods[month]?.[stage];
    const display = (s) => s.replace('T', ' ');
    if (range?.start && range?.end) return display(range.start) + ' 至 ' + display(range.end);
    if (range?.start) return display(range.start) + ' 起';
    if (range?.end) return '截至 ' + display(range.end);
    return '未限定';
  }
  function hasEnded(stage, month = session.month) {
    const end = session.db.periods[month]?.[stage]?.end;
    return Boolean(end && Date.now() >= new Date(end + '+08:00').getTime() + 60000);
  }
  function isOpen(stage, month = session.month, db = session.db) {
    const range = db.periods?.[month]?.[stage];
    if (!range) return true;
    const now = new Date();
    return (
      (!range.start || now >= new Date(range.start + '+08:00')) &&
      (!range.end || now.getTime() < new Date(range.end + '+08:00').getTime() + 60000)
    );
  }
  function close(returnFocus = true) {
    if (!session.dialog) return;
    const { overlay, restore } = session.dialog;
    overlay.remove();
    session.dialog = null;
    if (returnFocus && restore?.isConnected) restore.focus();
  }
  function modal(title, html, setup) {
    close(false);
    const restore = document.activeElement;
    const overlay = document.createElement('div');
    overlay.className = 'pa-overlay';
    overlay.innerHTML =
      '<section class="pa-modal" role="dialog" aria-modal="true" aria-labelledby="pa-dialog-title">' +
      '<header class="pa-modal-header"><h2 id="pa-dialog-title">' +
      esc(title) +
      '</h2>' +
      '<button type="button" class="pa-close" aria-label="关闭弹窗">×</button></header>' +
      '<div class="pa-modal-body">' +
      html +
      '</div></section>';
    document.body.append(overlay);
    const panel = overlay.querySelector('.pa-modal');
    session.dialog = { overlay, restore };
    panel.querySelector('.pa-close').addEventListener('click', () => close());
    overlay.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
      }
      if (event.key !== 'Tab') return;
      const focusables = [...panel.querySelectorAll('button, input, select, textarea, a[href]')].filter(
        (el) => !el.disabled && el.offsetParent !== null,
      );
      if (event.shiftKey && document.activeElement === focusables[0]) {
        event.preventDefault();
        focusables.at(-1)?.focus();
      } else if (!event.shiftKey && document.activeElement === focusables.at(-1)) {
        event.preventDefault();
        focusables[0]?.focus();
      }
    });
    setup?.(panel);
    (panel.querySelector('[autofocus]') || panel.querySelector('.pa-close')).focus();
    return panel;
  }
  function csv(filename, headers, rows) {
    const cell = (v) => {
      const str = String(v ?? '');
      const safe = /^[=+@-]/.test(str) && !/^[-+]?\d+(\.\d+)?$/.test(str) ? "'" + str : str;
      return '"' + safe.replaceAll('"', '""') + '"';
    };
    const value = [headers, ...rows].map((row) => row.map(cell).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\ufeff', value], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename.replace(/(?:\.csv)?$/, '.csv');
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function go(page) {
    const next = workspacePath(permitted(page) ? page : 'home');
    if (location.hash === '#' + next) refresh();
    else location.hash = next;
  }
  function calendar(ctx) {
    const range = ctx.db.periods[ctx.month] || {};
    ctx.on('[data-edit-times]', 'click', () => {
      if (ctx.role !== '后台HRBP') return;
      const fields = Object.entries(stages)
        .map(([key, label]) => {
          const item = range[key] || {};
          return (
            '<tr><th scope="row">' +
            label +
            '</th><td><input type="datetime-local" name="' +
            key +
            '-start" aria-label="' +
            label +
            '开始时间" value="' +
            esc(item.start) +
            '"></td><td>' +
            '<input type="datetime-local" name="' +
            key +
            '-end" aria-label="' +
            label +
            '结束时间" value="' +
            esc(item.end) +
            '"></td></tr>'
          );
        })
        .join('');
      modal(
        '配置考核时间 · ' + ctx.month,
        '<form id="pa-time-form"><div class="pa-scroll"><table class="pa-table"><thead><tr>' +
          '<th>办理环节</th><th>开始时间</th><th>结束时间</th></tr></thead><tbody>' +
          fields +
          '</tbody></table></div><p class="pa-note">按北京时间生效。开始或结束时间可留空。</p><p role="alert" class="pa-error"></p>' +
          '<footer class="pa-actions"><button type="button" data-cancel>取消</button><button class="pa-primary">保存配置</button></footer></form>',
        (dialog) => {
          dialog.querySelector('[data-cancel]').onclick = () => close();
          dialog.querySelector('form').onsubmit = (event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget),
              next = {};
            for (const [key, label] of Object.entries(stages)) {
              const start = form.get(key + '-start'),
                end = form.get(key + '-end');
              if (start && end && start > end) {
                dialog.querySelector('[role=alert]').textContent = label + '的结束时间早于开始时间，请调整。';
                dialog.querySelector('[name="' + key + '-end"]').focus();
                return;
              }
              if (start || end) next[key] = { start, end };
            }
            ctx.db.periods[ctx.month] = next;
            save();
            close();
            refresh();
            toast('已保存本期考核时间');
          };
        },
      );
    });
    return (
      '<section class="pa-card"><div class="pa-toolbar"><h2 class="pa-title">考核时间（北京时间）</h2>' +
      '<button class="pa-primary" data-edit-times>配置时间</button></div><div class="pa-scroll"><table class="pa-table">' +
      '<thead><tr><th>办理环节</th><th>开始时间</th><th>结束时间</th><th>当前状态</th></tr></thead><tbody>' +
      Object.entries(stages)
        .map(([key, name]) => {
          const item = range[key] || {};
          return (
            '<tr><td>' +
            name +
            '</td><td>' +
            esc(item.start?.replace('T', ' ') || '未限定') +
            '</td><td>' +
            esc(item.end?.replace('T', ' ') || '未限定') +
            '</td><td>' +
            (isOpen(key) ? '可办理' : '未开放') +
            '</td></tr>'
          );
        })
        .join('') +
      '</tbody></table></div></section>'
    );
  }
  pages.calendar = calendar;
  const scopeNames = {
    后台HRBP: '总部 · 全部组织',
    后台业务老师: '总部 · 业务管理',
    区域总: '华东大区',
    '1+N店长': '华东大区 · 示范一店',
    小区: '仅本人',
    '1线员工': '仅本人',
  };
  const homeModes = {roleHref:'#home', allHref:'#home?preview=all'};
  const demoRoles = {hrbp:'后台HRBP', business:'后台业务老师', employee:'1线员工', region:'区域总', store:'1+N店长', gm:'1+N店长'};
  const commissionCatalogueHref = '#performance/library?category=' + encodeURIComponent('提成');
  function demoLink(link, slug, month) {
    const [path, query] = link.href.slice(1).split('?');
    const params = new URLSearchParams(query);
    params.set('month', month);
    return {name:link.name, role:roleName(demoRoles[slug]), href:'#demo/' + slug + '/' + path + '?' + params};
  }
  function demoDirectory(ctx) {
    const month = ctx.month;
    const performanceRoles = {library:'business',plans:'hrbp',tracking:'region',tasks:'business',results:'hrbp',calendar:'hrbp',mine:'employee'};
    const links = Object.entries(performanceRoles).map(([key,role]) =>
      demoLink({name:key === 'library' ? '绩效指标池' : menus[key],href:'#' + pathname(key)},role,month));
    links.push(demoLink({name:'业务老师下发统一方案',href:'#performance/jobs'},'business',month),
      demoLink({name:'门店选配与下发方案',href:'#performance/jobs'},'store',month),
      demoLink({name:'大区补充与下发方案',href:'#performance/jobs'},'region',month),
      demoLink({name:'门店综合评价',href:'#performance/tasks'},'store',month),
      demoLink({name:'小区人员综合评价',href:'#performance/tasks'},'region',month));
    const main = {id:'performance', title:'绩效管理', links};
    const external = (role,slug) => session.options.workbenchModules(month,role,true).map(module =>
      ({id:module.id,title:module.title,links:module.links.map(link => demoLink(link,slug,month))}));
    const operations = external(demoRoles.business, 'business');
    const commission = operations.find(module => module.id === 'commission');
    commission.links.unshift(demoLink({name:'提成指标池',href:commissionCatalogueHref},'hrbp',month),
      demoLink({name:'随岗位方案下发提成',href:'#' + pathname('plans')},'business',month),
      demoLink({name:'整车提成与业务线占比',href:'#commission/vehicles'},'hrbp',month));
    const expenses = external(demoRoles.hrbp, 'hrbp').filter(module => module.id === 'expense');
    const modules = [main,commission,...expenses,...operations.filter(module => module.id === 'incentives')];
    return window.WorkbenchHome.render({month,modules,scope:'打开入口即切换至所示演示角色',
      switcher:{...homeModes,all:true},icon:session.options.icon});
  }
  function home(ctx) {
    if (session.overviewDemo) return demoDirectory(ctx);
    const personal = permitted('mine');
    const perfLink = (key, label = menus[key]) => ({ name: label, href: '#' + pathname(key) });
    const performanceLinks = scopes[ctx.role].filter(key => key !== 'home').map(key =>
      perfLink(key, key === 'library' ? '绩效指标池' : menus[key]));
    const eligiblePlans = (ctx.db.plans || []).filter(plan =>
      plan.month === ctx.month && plan.status !== '历史版本' &&
      (ctx.role === '后台HRBP' || (plan.status === '已下发' && window.PerfPlans.visibleRecipients(ctx, plan).length)));
    const work = window.PerfResultsAdmin.counts(ctx);
    const metrics = [{label: personal ? '本人已发布结果' : '已发布结果', value: work.released,
      unit: personal ? '份' : '人', href: perfLink(personal ? 'mine' : 'results').href}];
    if (ctx.role === '后台HRBP') {
      metrics.unshift({label:'已下发方案', value:eligiblePlans.filter(plan => plan.status === '已下发').length,
        unit:'份', href:perfLink('plans').href});
    } else if (['后台业务老师', '区域总', '1+N店长'].includes(ctx.role)) {
      metrics.unshift({label:'待办评价', value:work.pendingTasks, unit:'项', href:perfLink('tasks').href});
    } else if (permitted('plans') || personal) {
      metrics.unshift({label:personal ? '本人岗位方案' : '已下发方案', value:eligiblePlans.length,
        unit:'份', href:perfLink(personal ? 'mine' : 'plans').href});
    }
    if (permitted('plans') && ['后台HRBP','后台业务老师','区域总','1+N店长'].includes(ctx.role)) {
      metrics.unshift({label:ctx.role === '后台业务老师' ? '待直接下发方案' : ctx.role === '后台HRBP' ? '待配置岗位方案' : '待选配岗位方案',
        value:window.PerfPlans.pendingPlans(ctx), unit:'份', href:perfLink('plans').href});
    }
    const modules = [{id:'performance', title:'绩效管理', links:performanceLinks, metrics:metrics.filter(item => permitted('results') || item.href !== perfLink('results').href)},
      ...session.options.workbenchModules(ctx.month, ctx.role)];
    if (permitted('library')) {
      const issued = eligiblePlans.filter(plan => plan.status === '已下发');
      const catalogue = window.PerfCommissionPool.list();
      const monthMetrics = catalogue.filter(metric => metric.effectiveFrom <= ctx.month && ctx.month <= metric.effectiveTo);
      const commission = modules.find(module => module.id === 'commission') ||
        {id:'commission', title:'人员提成', links:[], metrics:[]};
      const catalogueHref = commissionCatalogueHref;
      commission.links.unshift({name:'提成指标池', href:catalogueHref}, perfLink('plans','随岗位方案下发提成'));
      if (!commission.metrics.length) commission.metrics.push(
        {label:'当月有效提成指标', value:monthMetrics.length, unit:'项', href:catalogueHref},
        {label:'已下发含提成方案', value:issued.filter(plan => plan.commissions?.length).length,
          unit:'份', href:perfLink('plans').href});
      if (!modules.includes(commission)) modules.splice(1, 0, commission);
    }
    const scope = personal && ctx.visiblePeople.length
      ? ctx.visiblePeople[0].name + ' · 仅本人'
      : ctx.role === '区域总' ? '华东大区 · 绩效仅限所辖小区' : scopeNames[ctx.role];
    return window.WorkbenchHome.render({month:ctx.month, scope, modules, switcher:{...homeModes,all:false}, icon:session.options.icon});
  }
  pages.home = home;
  function navLink(key, label, active, icon) {
    return (
      '<a href="#' +
      key +
      '"' +
      (active ? ' aria-current="page" class="active"' : '') +
      '>' +
      (icon ? session.options.icon(icon) : '') +
      '<span>' +
      esc(label) +
      '</span></a>'
    );
  }
  function shell(ctx, content) {
    const active = session.view;
    const links = scopes[ctx.role]
      .filter((k) => k !== 'home')
      .map((k) => navLink(pathname(k), menus[k], active === k))
      .join('');
    const external = session.options.legacyLinks(ctx.role);
    const tabs = session.tabs
      .filter(permitted)
      .map(
        (key) =>
          '<span class="pa-tab-pair"><a href="#' +
          workspacePath(key) +
          '"' +
          (key === active ? ' aria-current="page"' : '') +
          '>' +
          menus[key] +
          '</a>' +
          (key === 'home'
            ? ''
            : '<button aria-label="关闭' +
              menus[key] +
              '页签" class="pa-tab-close" data-close-page="' +
              key +
              '">×</button>') +
          '</span>',
      )
      .join('');
    const month =
      '<label class="pa-month">考核月份 <input aria-label="考核月份" type="month" value="' +
      ctx.month +
      '" data-pa-month></label>';
    return (
      '<div class="pa-shell' +
      (active === 'mine' ? ' pa-personal' : '') +
      '"><header class="pa-head"><a class="pa-brand" href="#home"><img width="36" height="36" alt="" src="' +
      brandImage +
      '"><strong>综合绩效运营平台</strong></a><div class="pa-crumb">运营平台 <span>/</span> ' +
      (active === 'home' ? '工作台' : '绩效管理 <span>/</span> <b>' + menus[active] + '</b>') +
      '</div><div class="pa-head-end"><span class="pa-demo">演示环境</span><label class="pa-role">切换角色 <select aria-label="切换角色" data-pa-role>' +
      roles
        .map((role) => '<option value="' + role + '"' + (role === ctx.role ? ' selected' : '') + '>' + roleName(role) + '</option>')
        .join('') +
      '</select></label></div></header><aside class="pa-side"><nav class="pa-nav" aria-label="业务导航">' +
      navLink('home', '工作台', active === 'home', 'home') +
      (external.includes('budget') ? navLink('budget/library', '人员编制预算', false, 'budget') : '') +
      '<details class="pa-group"' + (active === 'home' && window.matchMedia('(max-width: 760px)').matches ? '' : ' open') + '><summary>' +
      session.options.icon('performance') +
      '<span>绩效管理</span></summary>' +
      links +
      '</details>' +
      (external.includes('commission') ? navLink('commission', '人员提成', false, 'commission') : '') +
      (external.includes('incentives') ? navLink('incentives', '激励政策', false, 'incentives') : '') +
      '</nav></aside><main class="pa-main"><nav class="pa-tabs" aria-label="已打开页面">' +
      tabs +
      '</nav><div class="pa-body"><header class="pa-pagehead"><h1>' +
      menus[active] +
      '</h1>' +
      (active === 'library' && ctx.libraryTab === 'metrics' ? '' : month) +
      '</header>' +
      content +
      '</div></main></div>'
    );
  }
  function monthPeople(month) {
    const people = roster(month);
    if (fixedPool) {
      people.push({
        id: 'E101', name: '示例交付专家', job: '交付服务专家', biz: '交付',
        scope: '一线（1+N）', org: '华东大区', district: '华东一区', store: '华东大区 · 示范一店',
      });
    }
    const examples = month === '2026-11' && people.some(p => p.id === 'E011') ? window.PerfPlans.workflowExamples() : [];
    people.push(...examples);
    return people;
  }
  function monthContext(month) {
    const db = session.db, people = monthPeople(month);
    const examples = people.filter(person => ['E121','E122'].includes(person.id));
    const visiblePeople = people.filter(visible);
    const firstVisit = !db.planMonths?.[month];
    const reassignedDrafts = window.PerfPlans.init(db, people, month);
    const seededWorkflow = examples.length && window.PerfPlans.seedWorkflow(db, examples, month);
    if (firstVisit || seededWorkflow || reassignedDrafts) save();
    return {
      month, visiblePeople,
      historyPeople: (at, plan) => {
        if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(at)) return [];
        const assignedLeads = session.role === '区域总' && plan && window.PerfPlans.isStoreLead(plan) &&
          plan.handoffUnit === scopeNames['区域总'] && plan.workflowOwner === '区域总';
        return monthPeople(at).filter(p => visible(p) || (assignedLeads && p.org === plan.handoffUnit &&
          window.PerfPlans.isStoreLead(p) && p.store && plan.people?.some(recipient => recipient.id === p.id)));
      },
      planStoreLeads: session.role === '区域总' ? people.filter(p => p.scope === '一线（1+N）' &&
        ['1+N店长','1+N总经理','全功能总经理'].includes(p.job) && p.store && p.org === scopeNames['区域总']) : [],
      people: ['后台HRBP', '后台业务老师'].includes(session.role) ? people : visiblePeople,
      isOpen: (stage, at = month) => isOpen(stage, at),
      hasEnded: (stage, at = month) => hasEnded(stage, at),
      windowText: (stage, at = month) => windowText(stage, at),
    };
  }
  function refresh() {
    if (!session.root || !isAdminRoute(location.hash.slice(1))) return;
    close(false);
    load();
    const db = session.db, month = session.month, role = session.role, root = session.root;
    const bindings = [];
    const ctx = {
      db,
      month,
      role,
      libraryTab: session.libraryTab,
      syncLibraryCategory(value) {
        if (!session.libraryCategory || session.libraryCategory === value) return;
        session.libraryCategory = '';
        history.replaceState(null, '', '#' + workspacePath('library'));
      },
      root,
      ...monthContext(month),
      forMonth(at) {
        if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(at)) throw new Error('请选择有效的考核月份。');
        return at === month ? ctx : {...ctx, ...monthContext(at)};
      },
      canSeePerson: visible,
      planNoticeId: session.planNoticeId,
      esc,
      modal,
      close,
      save,
      commitAppeal,
      go,
      csv,
      refresh,
      toast,
      changeMonth,
      on(selector, event, fn) {
        bindings.push({ selector, event, fn });
      },
    };
    window.PerfRuleStore?.connect(ctx);
    window.PerfFixedFacts?.connect(ctx);
    const page = session.view;
    const config = window.PerfRuleStore;
    const waiting =
      config &&
      !config.ready() &&
      ['results', 'tasks', 'mine', 'tracking', 'plans', 'library', 'home'].includes(page);
    const contents = waiting
      ? '<section class="pa-card"><p role="status">' +
        esc(config.error() || '正在读取规则数据库…') +
        '</p><button type="button" data-reconnect>重新连接</button></section>'
      : pages[page](ctx);
    root.innerHTML = shell(ctx, contents);
    root
      .querySelector('[data-reconnect]')
      ?.addEventListener('click', () => config.reload().catch((e) => toast(e.message)));
    for (const { selector, event, fn } of bindings) {
      root.querySelectorAll(selector).forEach((el) => el.addEventListener(event, (e) => fn(e, el)));
    }
    root.querySelectorAll('[data-close-page]').forEach((button) =>
      button.addEventListener('click', () => {
        const tab = button.dataset.closePage,
          index = session.tabs.indexOf(tab);
        if (index < 1) return;
        session.tabs.splice(index, 1);
        if (tab === session.view) go(session.tabs[Math.min(index, session.tabs.length - 1)]);
        else refresh();
      }),
    );
    root.querySelector('[data-pa-month]')?.addEventListener('change', (e) => changeMonth(e.target.value));
    root.querySelector('[data-pa-role]').addEventListener('change', (e) => {
      session.role = e.target.value;
      session.overviewDemo = false;
      session.planNoticeId = '';
      session.options.onRole(session.role);
      setSession('performance.admin.role', session.role);
      session.tabs = ['home'];
      go(permitted(page) ? page : session.role === '1线员工' ? 'mine' : 'home');
    });
    document.title = menus[page] + ' · 综合绩效运营平台';
    if (!waiting && page === 'library' && session.compareMetricId) {
      const metric = window.PerfFixedPool.get(session.compareMetricId);
      session.compareMetricId = '';
      if (metric) window.PerfPlans.openComparison(ctx, metric);
    }
    if (!waiting && session.showSalesCatalog && page === 'library') {
      session.showSalesCatalog = false;
      window.PerfSalesLibrary?.open(ctx);
    }
    if (!waiting && session.showMetricExample && page === 'library') {
      session.showMetricExample = false;
      root.querySelector('[data-m-example]')?.click();
    }
  }
  function isAdminRoute(raw) {
    const key = raw.split(/[/?]/)[0];
    return ['', 'home', 'performance', 'employee'].includes(key);
  }
  function noticeMonth(planId) {
    const employeeId = window.PFIdentity?.employeeId();
    if (!employeeId) return '';
    load();
    const owns = (plan) => plan.id === planId && plan.people?.some((p) => p.id === employeeId);
    const saved = session.db.plans?.find((plan) => owns(plan) && ['已下发', '历史版本'].includes(plan.status));
    if (saved) return saved.month;
    if (fixedPool) return '';
    // Older notifications can point to a month that has not yet been opened in the current workspace.
    try {
      const legacy = JSON.parse(localStorage.getItem('autoops.performance.flow.11') || '{}');
      const issued = legacy.plans?.find((p) => owns(p) && p.stage === 'active' && !session.db.planMonths?.[p.month]);
      return issued?.month || '';
    } catch {
      return '';
    }
  }
  function mount(root, raw, options) {
    close(false);
    session.root = root;
    session.options = options;
    const [path, query] = raw.split('?');
    const [group, sub] = path.split('/');
    const params = new URLSearchParams(query);
    session.compareMetricId = sub === 'library' ? params.get('compare') : '';
    if (!session.role) {
      const saved = readSession('performance.admin.role');
      session.role = roles.includes(saved) ? saved : previousRoles[saved] || previousRoles[options.persona] || '后台HRBP';
      if (saved && saved !== session.role) setSession('performance.admin.role', session.role);
      const priorMonth = readSession('performance.admin.month');
      if (/^\d{4}-(0[1-9]|1[0-2])$/.test(priorMonth)) session.month = priorMonth;
    }
    session.showSalesCatalog = !fixedPool && sub === 'library' && params.get('source') === 'sales';
    session.showMetricExample = !fixedPool && sub === 'library' && params.get('example') === 'sales';
    const linkedMonth = params.get('month');
    if (/^\d{4}-(0[1-9]|1[0-2])$/.test(linkedMonth || '')) {
      session.month = linkedMonth;
      setSession('performance.admin.month', linkedMonth);
    }
    if (
      (['budget', 'commission', 'incentives'].includes(options.arrivingFrom) || options.personaChanged) &&
      previousRoles[options.persona]
    ) {
      session.role = previousRoles[options.persona];
      setSession('performance.admin.role', session.role);
    }
    options.onRole(session.role);
    let page =
      group === 'employee'
        ? 'mine'
        : group === 'performance'
          ? aliases[sub] || sub || (session.role === '后台HRBP' ? 'plans' : scopes[session.role][1])
          : 'home';
    if (!permitted(page)) page = session.role === '1线员工' ? 'mine' : 'home';
    session.overviewDemo = group === 'home' && params.get('preview') === 'all';
    session.view = page;
    session.planNoticeId = page === 'mine' ? params.get('plan') || '' : '';
    if (session.planNoticeId) {
      const month = noticeMonth(session.planNoticeId);
      if (month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
        session.month = month;
        setSession('performance.admin.month', month);
      }
    }
    if (page === 'library') {
      const category = params.get('category') === '提成' ? '提成' : '';
      if (category || session.libraryCategory) window.PerfPlans.setLibraryCategory(category);
      session.libraryCategory = category;
      const tab = params.get('tab') || (sub === 'rules' ? 'rules' : 'metrics');
      session.libraryTab =
        !fixedPool && !session.showMetricExample && !session.showSalesCatalog && ['rules', 'fields'].includes(tab)
          ? tab
          : 'metrics';
    }
    if (session.tabRole !== session.role) {
      session.tabs = ['home'];
      session.tabRole = session.role;
    }
    if (!session.tabs.includes(page)) session.tabs.push(page);
    const hash = '#' + workspacePath(page);
    if (location.hash !== hash) history.replaceState(null, '', hash);
    refresh();
    window.scrollTo(0, 0);
  }
  const brandImage =
    'data:image/png;base64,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';
  document.addEventListener('performance-rule-update', () => {
    if (!session.dialog) refresh();
  });
  window.PerfAdmin = { mount, isAdminRoute, close, isDistrictSubject, storeTitle };
  window.addEventListener('storage', (e) => {
    if (e.key !== storageKey || !isAdminRoute(location.hash.slice(1))) return;
    if (session.dialog?.overlay.querySelector('[data-pr-evidence] input[type=file]')) return;
    refresh();
  });
})();
