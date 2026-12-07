(()=>{'use strict';const root=document.querySelector('#app'), tabs={home:'工作台',budget:'人员编制预算',performance:'人员绩效',commission:'人员提成',incentives:'激励政策'},roles=['总部管理者','区域负责人','一线员工'], businesses=['销售','交付','售后','市场','新媒体'], orgs=['华东大区','华南大区','华中大区'],months=['2026-11','2026-10','2026-09'];const state={key:'home',role:roles[0],month:months[0],biz:'全部业务',org:'全部组织',scope:'全部层级',focus:''};const personas={ '方案配置人':['总部管理者','方案配置人'], '统一审批人':['总部管理者','统一审批人'], '区域总':['区域负责人','区域总'], '业务老师':['总部管理者','业务老师'], '结果管理员':['总部管理者','结果管理员'], '一线销售 · 沈安':['一线员工','员工','E011'], '钣喷技师 · 宋野':['一线员工','员工','E031'], '交付服务总监 · 许澄':['一线员工','员工','E032'], '大数据接口演示':['接口演示','大数据接口演示']};Object.assign(personas,{'总部 HRBP':['预算负责人','总部 HRBP'],'总部一级负责人':['预算负责人','总部一级负责人'],'1+N店长':['预算负责人','1+N店长'],'小区':['小区负责人','小区','E004']});const defaultEmployee='一线销售 · 沈安';function applyPersona(name){if(name==='1+N总经理'||name==='1+N店长（总经理）')name='1+N店长';if(name==='一级专业负责人')name='总部一级负责人';if(name==='运营管理中心')name='总部 HRBP';if(!Object.hasOwn(personas,name))name='方案配置人';state.persona=name;[state.role,state.actor,state.employeeId]=personas[name];try{sessionStorage.setItem('pf.demo.identity',name)}catch{}};let remembered='';try{remembered=sessionStorage.getItem('pf.demo.identity')}catch{}const initialRoute=location.hash.split('?')[0];applyPersona(remembered||((initialRoute.startsWith('#employee/')||['#performance/mine','#performance/receipt'].includes(initialRoute))?defaultEmployee:initialRoute.startsWith('#budget')?'总部 HRBP':(!initialRoute||initialRoute==='#home'||initialRoute.startsWith('#performance'))?'总部 HRBP':initialRoute.startsWith('#commission')||initialRoute.startsWith('#incentives')?'业务老师':'方案配置人'));window.PFIdentity={employeeId:()=>state.employeeId||null};function perfState(s){return s.persona==='总部 HRBP'?{...s,actor:'方案配置人',role:'总部管理者'}:s}function personaControl(){const inPerf=state.key==='performance';const options=Object.keys(personas).filter(n=>!inPerf||n!=='方案配置人');const name=inPerf&&state.persona==='方案配置人'?'总部 HRBP':state.persona;return `${BPortal.affiliation(state)}<label class="pf-identity">当前操作身份 <select aria-label="当前操作身份" data-filter="persona">${options.map(option=>`<option value="${option}" ${option===name?'selected':''}>${option==='1+N店长'?'1+N店长（总经理）':option}</option>`).join('')}</select></label>`}const paths={home:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',budget:'M3 21v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3 M13 4a4 4 0 1 1 0 7 M17 14a4 4 0 0 1 4 4v3 M12 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0',performance:'M4 20V4 M4 20h17 M8 15v-4 M13 15V7 M18 15v-6',commission:'M3 6h18v13H3z M3 10h18 M15 15h3',incentives:'M3 8h18v4H3z M5 12v9h14v-9 M12 8v13 M12 8C3 9 5 0 9 4l3 4c8 1 7-8 3-4z'};const svg=k=>`<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" style="vertical-align:middle;flex-shrink:0" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[k]}"/></svg>`;const opts=(a,s)=>a.map(x=>`<option ${s===x?'selected':''}>${x}</option>`).join('');const select=(k,a)=>`<select aria-label="${({role:'角色',month:'考核月份',biz:'业务线',org:'组织',scope:'人员层级'})[k]}" data-filter="${k}">${opts(a,state[k])}</select>`;const n=(x)=>x.toLocaleString('zh-CN');const sum=(r,k)=>r.reduce((a,b)=>a+b[k],0);const count=(r,k)=>r.filter(x=>x[k]).length;const names=['林晨','陈悦','王宁','李然','周岚','许航','方晴','赵凯','吴桐','顾言','沈安','杨帆','徐青','叶琳','曹宇','陆洋','宋佳','罗昕','丁凡','唐月','苏林','马越','胡扬','孟欣','朱航','江予','金辰','石羽','段宁','秦安'];const jobs=['产品专家','交付体验专家','服务顾问','获客运营经理','门店主播'];function baseRows(month){let t=months.indexOf(month);let list=Array.from({length:30},(_,i)=>{let b=i%5,isArea=i%4===3,org=orgs[Math.floor(i/5)%3],p=(i+t*3)%8;return {id:'E'+String(i+1).padStart(3,'0'),name:names[i],biz:businesses[b],org,scope:isArea?'区域中台':'一线（1+N）',job:isArea?businesses[b]+'区域运营岗':jobs[b],covered:p!==1,final:p>2||t===2&&p!==1,capacity:i%6?1:2,budget:9000+b*1200,used:7000+((i*719+t*113)%6500),commission:p%3===0?0:800+(i*137+t*55)%2200,pendingCommission:p%3===0,reward:p===4?600+b*150:0,pendingReward:p===5,policy:p===4||p===5?['服务质量专项','季度协作奖励','客户体验激励'][i%3]:''}});list.push({...list[2],id:'E031',name:'宋野',job:'钣喷技师',scope:'一线（1+N）',demo:true});if(month==='2026-11')list.push({...list[6],id:'E032',name:'许澄',biz:'交付',job:'交付服务总监',org:'华南大区',scope:'一线（1+N）',demo:true,sourceCase:true});return list.map(person=>{
  const store=person.scope==='一线（1+N）'?person.org+' · '+(Number(person.id.slice(1))<=15||person.id==='E031'?'示范一店':'示范二店'):'';
  // The demo roster records each known district assignment alongside the employee's region.
  if (person.id === 'E004') {
    return {...person, store, performanceOrgLevel: '小区', district: '华东一区'};
  }
  return {...person,store};
})}window.pfRoster=baseRows;function rows(section=state.key,s=state){if (['commission','incentives'].includes(section) && !months.includes(s.month)) return [];let roster=baseRows(s.month);if(section!=='performance')roster=roster.filter(x=>!x.sourceCase);if(s.actor==='大数据接口演示'&&!(section==='performance'&&s.key==='performance'&&s.page==='tracking'))roster=roster.filter(x=>x.id==='E032');if(section==='performance'&&s.persona==='1+N店长')roster=roster.filter(x=>x.store==='华东大区 · 示范一店');return roster.map(x=>window.PFEngine?window.PFEngine.sync(x,s.month):x).filter(x=>(s.role!==roles[2]||x.id===s.employeeId)&&(s.role!==roles[1]||x.org===orgs[0])&&(s.biz==='全部业务'||x.biz===s.biz)&&(s.org==='全部组织'||x.org===s.org)&&(s.scope==='全部层级'||x.scope===s.scope))}
const budgetNames={library:'岗位预算库',ledger:'额度台账',staff:'人员调整',expenses:'人员费用使用情况',review:'人效复盘'};
const pageNames=PFDesk.pages;
const homeDescriptions={home:'查看本期运营数据，跟进需要处理的事项。',commission:'核对本月提成及其归属。',incentives:'查看激励政策与人员奖励明细。'};
const performanceIdentities = {'后台HRBP':'总部 HRBP','后台业务老师':'业务老师','区域总':'区域总','1+N店长':'1+N店长','1+N总经理':'1+N店长','1线员工':defaultEmployee,'小区':'小区'};
function performanceIdentity(role) {
  if (role === '1线员工' && state.actor === '员工' && state.employeeId) return state.persona;
  return performanceIdentities[role] || '小区';
}
function budgetHomeState(month, role) {
  const persona = performanceIdentity(role);
  return {...state, month, persona, role:personas[persona][0], actor:personas[persona][1], key:'home', biz:'全部业务', org:'全部组织', scope:'全部层级',focus:''};
}
const operations = {
  commission: {ledger: '', pending: 'pendingCommission', records: 'commissionRecords', vehicles: 'vehicleCommission'},
  incentives: {policies: '', rewards: 'rewardDetails'},
};
function externalLinks(role) {
  const allowed = {'后台HRBP':['budget','commission'], '后台业务老师':['commission','incentives'],
    '区域总':['budget','commission','incentives'], '1+N店长':['budget'], '小区':[], '1线员工':['commission','incentives']};
  return allowed[role] || [];
}
function canOpenModule(key, s) {
  if (key==='budget') return BPortal.canAccess(s);
  if (!Object.hasOwn(operations,key)) return true;
  if (s.persona==='总部 HRBP') return key==='commission';
  if (s.persona==='方案配置人') return false;
  return ['总部管理者','区域负责人','一线员工'].includes(s.role);
}
function budgetRolePage(key) {
  return ['home','budget','performance'].includes(key) || (state.persona === '总部 HRBP' && key === 'commission');
}
function moduleSummaries(s, allowed, navigationOnly = false) {
  const groups = [];
  const link = (key, name) => ({name, href:'#' + key + '?month=' + encodeURIComponent(s.month)});
  const metric = (key, label, amount, unit) => ({
    href:link(key,label).href, label, value:amount == null ? '—' : n(Math.round(amount*100)/100), unit,
  });
  function add(id, title, links, getMetrics) {
    groups.push({id, title, links, metrics:navigationOnly ? [] : getMetrics()});
  }
  if (allowed.includes('commission')) {
    const canSeeCost = s.persona === '总部 HRBP';
    const links = canSeeCost ? [link('commission/vehicles','整车提成与业务线占比')] :
      [link('commission/ledger','提成明细'),link('commission/pending','待核算业务'),link('commission/records','核对记录')];
    add('commission','人员提成',links,() => {
      const people = rows('commission',s);
      if (canSeeCost) return [metric('commission/vehicles','单台提成成本',window.vehicleCostSummary(s)?.average,'元/台')];
      return [
        metric('commission/ledger','已核定提成',sum(people,'commission'),'元'),
        metric('commission/pending','待核算业务',count(people,'pendingCommission'),'笔'),
      ];
    });
  }
  if (allowed.includes('budget') && BPortal.canAccess(s)) {
    add('expense','人员费用',[
      link('budget/expenses','人员费用使用情况'),link('budget/review','人效复盘'),link('budget/library','岗位预算库'),
      link('budget/ledger','额度台账'),link('budget/staff','人员调整'),
    ],() => {
      const expenses = BWorkbench.summary(s);
      return [metric('budget/expenses','当月发生费用',expenses?.cost,'元'),
        metric('budget/expenses','本年累计费用',expenses?.cumulative,'元')];
    });
  }
  if (allowed.includes('incentives')) {
    add('incentives','激励政策',[
      link('incentives/policies','政策清单'),link('incentives/rewards','奖励明细'),
    ],() => {
      const policies = new Set(rows('incentives',s).map(person => person.policy).filter(Boolean));
      return [metric('incentives/policies','有效政策',policies.size,'项')];
    });
  }
  return groups;
}
function budgetReport() { return state.key==='budget' && ['expenses','review'].includes(state.page); }
function operatePage(key, people) {
  if (key==='commission' && state.page==='vehicles') return window.vehicleView({...state, rows:people},false) + window.limitEditor(state);
  const content = window.moduleView(key,{...state,rows:people});
  return key === 'commission' && state.page === 'ledger' ? content + window.limitEditor(state) : content;
}
let personaChanged = false;
const demoRoles = {hrbp:'后台HRBP', business:'后台业务老师', employee:'1线员工', region:'区域总', store:'1+N店长', gm:'1+N店长'};
function route(raw,focus='',push=false){
  if (raw.startsWith('demo/')) {
    const target = /^demo\/(hrbp|business|employee|region|store|gm)\/((?:performance|budget|commission|incentives|employee)(?:[/?].*)?)$/.exec(raw);
    if (!target) {
      history.replaceState(null,'','#home?preview=all');
      return route('home?preview=all');
    }
    const role = demoRoles[target[1]];
    applyPersona(performanceIdentity(role));
    personaChanged = true;
    state.org = '全部组织'; state.biz = '全部业务'; state.scope = '全部层级';
    try { sessionStorage.setItem('performance.admin.role' + (window.PerfMetricMode?.fixed ? '.fixed' : ''), role); } catch {}
    history.replaceState(null,'','#'+target[2]);
    return route(target[2]);
  }
  const overview = raw.split('?')[0] === 'home' && new URLSearchParams(raw.split('?')[1]).get('preview') === 'all';
  if (state.persona==='总部一级负责人' && window.PerfAdmin?.isAdminRoute(raw) &&
      raw.split('?')[0]!=='home') {
    route('home?month='+state.month,'',push);
    return;
  }
  if (window.PerfAdmin && PerfAdmin.isAdminRoute(raw) && !(raw.split('?')[0]==='home' && state.persona==='总部一级负责人' && !overview)) {
    if (push && location.hash !== '#'+raw) history.pushState(null,'','#'+raw);
    const arrivingFrom=state.key, changed = personaChanged;
    let preserveBudgetPersona = overview && state.persona==='总部一级负责人';
    personaChanged = false;
    state.key='admin';
    PerfAdmin.mount(root,raw,{
      icon:svg, persona:state.persona, arrivingFrom, personaChanged:changed, onRole:role=>{
        if (preserveBudgetPersona) preserveBudgetPersona=false;
        else applyPersona(performanceIdentity(role));
      },
      legacyLinks: externalLinks,
      workbenchModules(month, role, navigationOnly = false) {
        const context = budgetHomeState(month, role);
        return moduleSummaries(context, externalLinks(role), navigationOnly);
      }
    });
    return;
  }
  window.PerfAdmin?.close(false);

  if(['employee/receipt','employee/plan','employee/performance'].includes(raw.split('?')[0])){
    state.key='mobile';state.page=raw.split('?')[0]==='employee/performance'?'performance':'plan';state.mobilePage=state.page;state.focus='';state.mobileQuery=new URLSearchParams(raw.split('?')[1]||'');
    if(location.hash!=='#'+raw)history[push?'pushState':'replaceState'](null,'','#'+raw);
    render();window.scrollTo(0,0);return;
  }
  let [k,sub]=raw.split('?')[0].split('/');
  const selectedMonth = new URLSearchParams(raw.split('?')[1]).get('month');
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(selectedMonth || '')) state.month=selectedMonth;
  if (!canOpenModule(k,state)) { route('home?month='+state.month,'',push); return; }
  if (k==='performance' && sub==='overview') k='home';
  if (k==='performance' && state.employeeId) { route('employee/performance', '', push); return; }
  if (k==='performance' && sub==='release') { sub='jobs';focus='release'; }
  if (state.actor==='大数据接口演示' && !['home','performance'].includes(k)) k='home';
  if (state.role==='预算负责人' && !budgetRolePage(k)) k='home';
  if (!Object.hasOwn(tabs,k) || (state.role===roles[2] && k==='budget')) k='home';
  state.page='';
  if (k==='performance') {
    const role=PFDesk.roleOf(perfState(state));
    const defaultPage=role.pages.includes(role.entry) ? role.entry : role.pages[0];
    const requested=focus==='uncovered' ? 'jobs' : sub==='config' ? 'jobs' : sub || defaultPage;
    if (Object.hasOwn(pageNames,requested) && role.pages.includes(requested)) {
      state.page=requested;
    } else {
      k='home';
    }
  } else if (Object.hasOwn(operations,k)) {
    const names = operations[k];
    const legacyPage = Object.keys(names).find(page => names[page]===focus);
    state.page = Object.hasOwn(names,sub) ? sub : legacyPage || Object.keys(names)[0];
    if (k==='commission' && state.persona==='总部 HRBP') state.page='vehicles';
    else if (k==='commission' && state.page==='vehicles') state.page='ledger';
    focus = names[state.page];
  } else if (k==='budget') {
    state.page=focus==='budgetStaff' ? 'staff' : focus==='budgetLedger' ? 'ledger' : Object.hasOwn(budgetNames,sub) ? sub : 'library';
  }
  if (!['home','budget'].includes(k)) {
    if (state.scope==='总部后台') state.scope='全部层级';
    if (state.org==='总部') state.org='全部组织';
  }
  if (state.key==='admin' && (k==='budget' || operations[k])) {
    state.org='全部组织'; state.biz='全部业务'; state.scope='全部层级';
    if (!selectedMonth) {
      try {
        const adminMonth=sessionStorage.getItem('performance.admin.month'+(window.PerfMetricMode?.fixed?'.fixed':''));
        if (/^\d{4}-(0[1-9]|1[0-2])$/.test(adminMonth||'')) state.month=adminMonth;
      } catch {}
    }
  }
  state.key=k;
  state.focus=focus;
  const path=k+(state.page?'/'+state.page:'')+((k==='budget'||operations[k])?'?month='+state.month:'');
  if(location.hash!=='#'+path)history[push?'pushState':'replaceState'](null,'','#'+path);
  render();window.scrollTo(0,0);
}
let reviewSection = {key:'', tab:''};
function trackingViews(s, people) {
  const views=[];
  if(s.actor!=='大数据接口演示') views.push(['metrics','过程指标']);
  if(s.month==='2026-11' && people.some(p=>p.id==='E032')) views.push(['source','交付业务值']);
  if(['区域总','业务老师'].includes(s.actor)) views.push(['manual','评价与扣罚']);
  if(['业务老师','大数据接口演示'].includes(s.actor)) views.push(['appeals','待处理申诉']);
  return views;
}
function performanceContent(s,r) {
  if(s.page==='library') return PFExchange.library(s,r);
  if(s.page==='results') return PFSettlement.render(s,r);
  if(s.page==='tracking') {
    const tabs=trackingViews(s,r);
    const key=[s.persona,s.month,s.biz,s.org,s.scope].join('|');
    if(reviewSection.key!==key || !tabs.some(([id])=>id===reviewSection.tab))
      reviewSection={key,tab:s.actor==='大数据接口演示'?'appeals':tabs[0]?.[0]};
    const nav=tabs.length>1?'<nav class="px-work-tabs" aria-label="过程跟踪">'+tabs.map(([id,label])=>
      '<button type="button" data-review-set="'+id+'" aria-pressed="'+(reviewSection.tab===id)+'">'+label+'</button>'
    ).join('')+'</nav>':'';
    let body;
    if(reviewSection.tab==='appeals') body=PFMobileResults.inbox(s,r);
    else if(reviewSection.tab==='source') body=PFDeliveryCase.render(s,r);
    else {
      const employees=r.filter(p=>!p.sourceCase);
      body=PFReview.render(reviewSection.tab==='manual'?'manual':'tracking',{...s,rows:employees},employees);
    }
    return nav+body;
  }
  return PFEngine.render({...s,rows:r,openPlanPage(plan) {
    if(state.org!=='全部组织') state.org=plan.org;
    navigate('performance/jobs');
  }});
}
function performanceBindings(s,r) {
  if(s.page==='library') PFExchange.bind({...s,rows:r},render);
  else if(s.page==='results') PFSettlement.bind(s,r,render);
  else if(s.page==='tracking') {
    if(reviewSection.tab==='appeals') PFMobileResults.bindInbox(s,r,render);
    else if(reviewSection.tab==='source') PFDeliveryCase.bind({...s,rows:r},render);
    else PFReview.bind({...s,rows:r.filter(p=>!p.sourceCase)},render);
    document.querySelectorAll('[data-review-set]').forEach(button=>button.onclick=()=>{
      reviewSection.tab=button.dataset.reviewSet;
      render();
    });
  } else PFEngine.bind(render);
  PFDesk.bind(s);
}
function navigate(k,f=''){
  if ((k==='home' || k.startsWith('performance/')) && state.key!=='admin' && !k.includes('?')) k+='?month='+state.month;
  route(k,f,true);
}
window.portalNavigate=navigate;
const go=(k,f='')=>`data-go="${k}" data-focus="${f}"`;

function home() {
  return window.WorkbenchHome.render({month:state.month,scope:'总部一级负责人 · 本人负责的组织',icon:svg,
    modules:moduleSummaries(state,['budget']),switcher:{all:false,roleHref:'#home?month='+state.month,allHref:'#home?preview=all&month='+state.month}});
}
function render(){if(state.key==='mobile'){window.PFMobile.render(root,state);return}let r=rows(),k=state.key,employee=state.role===roles[2],names=k==='budget'?budgetNames:k==='performance'?pageNames:{},pn=names[state.page]||'',subnav=Object.entries(names).filter(([a])=>k!=='performance'||PFDesk.allowed(perfState(state),a)).map(([a,l])=>`<a class="pf-subnavlink ${state.page===a?'sel':''}" href="#${k}/${a}${k==='budget'?'?month='+state.month:''}" ${state.page===a?'aria-current="page"':''}>${l}</a>`).join('');document.title=(pn||tabs[k])+' · 综合绩效运营平台';root.innerHTML=`<div class="shell"><aside class="sidebar"><div class="brand"><span class="brandmark">◈</span><div class="brandtext"><strong>绩效运营</strong><small style="display:block;letter-spacing:2px">AUTO OPS</small></div></div><div class="navlabel">运营管理</div><nav>${Object.entries(tabs).filter(([v])=>canOpenModule(v,state)&&(state.role!=='接口演示'||['home','performance'].includes(v))&&(v!=='performance'||state.persona!=='总部一级负责人'&&PFDesk.roleOf(perfState(state)).pages.length>0)&&(state.role!=='预算负责人'||budgetRolePage(v))&&(!employee||v!=='budget')).map(([v,l])=>`<button class="navbtn ${k===v?'active':''}" ${go(v)}>${svg(v)} <span>${l}</span></button>${pn&&v===k?`<div class="pf-subnav" aria-label="${tabs[k]}二级页面">${subnav}</div>`:''}`).join('')}</nav></aside><main class="main"><header class="topbar"><span class="crumb">运营平台　/　<b>${tabs[k]}</b>${pn?`　/　${pn}`:''}</span><span style="margin-left:auto" class="badge">演示环境</span><span class="role">${k==='budget'?BPortal.identity(state):personaControl()}</span></header><div class="content">${k!=='home'&&employee?'<a class="pf-my-mobile" href="#employee/performance">我的绩效 →</a>':''}<div class="heading"><div><h1>${k==='home'?'运营工作台':pn||tabs[k]}</h1>${['budget','performance','home'].includes(k)?'':`<p class="muted">${homeDescriptions[k]||''}</p>`}</div></div>${pn?`<nav class="pf-mobilesub" aria-label="${tabs[k]}分区">${subnav}</nav>`:''}${k==='budget'&&!budgetReport()||k==='performance'&&state.persona==='总部一级负责人'?'':`<div class="filters">${k==='performance'&&state.page==='library'?'':`<label>月份 ${select('month',[...new Set([...months,state.month])].sort().reverse())}</label>`}<label>业务 ${select('biz',['全部业务',...businesses])}</label>${k==='performance'&&state.page==='library'?'':state.role===roles[0]||state.persona==='总部 HRBP'?`<label>组织 ${select('org',k==='home'?['全部组织','总部',...orgs]:['全部组织',...orgs])}</label>`:`<span class="badge">${employee?'本人 · '+state.persona.split(' · ')[1]:(state.actor==='大数据接口演示'?'业务值回传':state.persona==='1+N店长'?'华东 · 示范一店':state.actor==='区域总'?'华东大区':'本人负责的组织')}</span>`}${employee||k==='performance'&&(state.page==='library'||state.persona==='1+N店长')?'':`<label>层级 ${select('scope',k==='home'?['全部层级','总部后台','区域中台','一线（1+N）']:['全部层级','区域中台','一线（1+N）'])}</label>`}</div>` }${k==='home'?home():budgetReport()?BWorkbench.render(state,state.page):k==='budget'?BPortal.render(state):k==='performance'?performanceContent(perfState(state),r):operatePage(k,r)}<div class="footer">演示数据 · 核算结果仅用于产品评审</div></div></main></div>`;if(budgetReport()){BPortal.bindHome(render);BWorkbench.bind(state,render)}else if(k==='budget')BPortal.bind(render);if(k==='performance')performanceBindings(perfState(state),r)}root.addEventListener('click',e=>{const a=e.target.closest('[data-go]');if(a)navigate(a.dataset.go,a.dataset.focus)});root.addEventListener('change',e=>{let k=e.target.dataset.filter;if(!k)return;if(k==='persona'){BPortal.beforePersona(e.target.value,state);personaChanged=true;applyPersona(e.target.value);state.org='全部组织';state.biz='全部业务';state.scope='全部层级';if(state.key==='home'||!canOpenModule(state.key,state)){navigate('home?month='+state.month);return}if(state.persona==='小区'){navigate('home?month='+state.month);return}if(state.employeeId){if(operations[state.key]){route(state.key+'/'+state.page+'?month='+state.month);return}navigate('employee/performance');return}if(state.actor==='大数据接口演示'&&state.key!=='performance'){navigate('performance/tracking');return}if(state.key==='performance'&&!PFDesk.allowed(perfState(state),state.page)){navigate('performance');return}if(state.role==='预算负责人'&&!budgetRolePage(state.key)){navigate('home');return}render();return}state[k]=e.target.value;if(k==='month'&&(operations[state.key]||state.key==='budget'||state.key==='home')){route(state.key+(state.page?'/'+state.page:'')+'?month='+state.month);return}if(k==='role'){state.org='全部组织';state.biz='全部业务';state.scope='全部层级';if(state.role===roles[2]&&(state.key==='budget'||state.key==='performance'&&['jobs','library'].includes(state.page))){route(state.key==='budget'?'home':'performance/release');return}}render()});window.addEventListener('hashchange',()=>route(location.hash.slice(1)||'home'));route(location.hash.slice(1)||'home')})();
