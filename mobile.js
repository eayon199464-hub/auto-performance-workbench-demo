(()=>{'use strict';const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));function metricRow(m) {
  const manual = PFScoring.isManual(m);
  const score = manual ? `<p>人工评分 · ${esc(PFScoring.summary(m))}</p>`
    : `<p>目标 ${esc(m.target ?? '待确认')}　·　${esc(m.algorithm || '待配置')}</p>
       <details><summary>计分口径与来源</summary><p>${esc(m.definition || m.formula || '待确认')}</p>
       <p>取数：${esc(window.PFSource?.summary(m) || m.source || '待确认')}</p>
       ${m.bands ? `<p>分档：${esc(window.PFBands?.summary(m) || m.bands)}</p>` : ''}</details>`;
  return `<div class="pm-metric"><strong>${esc(m.name)}</strong><span>权重 ${esc(m.weight)}%</span>${score}</div>`;
}
function render(root, state) {
  if (state.mobilePage === 'performance' && window.PFMobileResults) return PFMobileResults.render(root, state);
  document.title = '我的岗位方案 · 绩效运营';
  const uid = state.employeeId;
  if (!uid) {
    root.innerHTML = '<main class="pm-shell"><section class="pm-inner"><h1>我的岗位方案</h1><p>请切换至受评人员身份查看本人方案。</p><a class="pf-my-mobile" href="#home">返回工作台 →</a></section></main>';
    return;
  }
  const me = window.pfRoster(state.month).find(person => person.id === uid);
  const plans = window.PFEngine.mobilePlans(uid).sort((a, b) => b.month.localeCompare(a.month));
  const target = state.mobileQuery?.get('plan');
  const plan = target && plans.find(p => p.id === target);
  let content;
  if (!target) {
    const items = plans.map(p =>
      `<a href="#employee/plan?plan=${encodeURIComponent(p.id)}" class="pm-item"><div><strong>${esc(p.title || p.job + '绩效方案')}</strong><p>${esc(p.month)}　·　${esc(p.job)}</p></div><span>查看方案 ›</span></a>`
    ).join('');
    content = `<section class="pm-card"><h2>方案通知 <small>${plans.length} 份</small></h2>${items || '<p>本期尚未收到岗位方案。</p>'}</section>`;
  } else if (plan) {
    content = `<section class="pm-card"><span class="pm-badge done">已下发</span><h2>${esc(plan.title || plan.job + '绩效方案')}</h2>
      <p>考核月份：${esc(plan.month)}　·　${esc(plan.biz)}</p><p>岗位：${esc(plan.job)}　·　${esc(plan.scope)}</p></section>
      <section class="pm-card"><h2>本期指标 <small>${plan.metrics.length} 项</small></h2>${plan.metrics.map(metricRow).join('')}</section>
      ${window.PFJobAdjustments?.summary(plan) || ''}`;
  } else {
    content = '<section class="pm-card"><h2>暂无可查看的方案</h2><p>请从本人的方案通知中选择已下发的方案。</p></section>';
  }
  root.innerHTML = `<main class="pm-shell"><header class="pm-top"><a href="${target ? '#employee/plan' : '#home'}">‹ ${target ? '我的岗位方案' : '工作台'}</a><span>员工服务</span></header>
    <div class="pm-inner"><h1>${target ? '绩效方案详情' : '我的岗位方案'}</h1><p class="pm-profile">${esc(me?.name || '本人')}　·　${esc(me?.job)}　·　${esc(me?.org)}</p>
    ${content}<nav class="pm-card"><a class="pm-item" href="#employee/performance">我的绩效与申诉 ›</a></nav></div></main>`;
}
function seedDemo(d){const exists=d.plans.some(p=>p.month==='2026-10'&&p.people.some(x=>x.id==='E031'));if(exists)return false;const template=d.plans.find(p=>p.biz==='售后'&&p.month==='2026-10'&&p.stage==='active');if(!template)return false;d.plans.push({id:'demo-receipt-E031-202610',month:'2026-10',title:'钣喷技师月度方案（演示）',biz:'售后',org:'华东大区',scope:'一线（1+N）',job:'钣喷技师',stage:'active',people:[{id:'E031',name:'宋野'}],metrics:JSON.parse(JSON.stringify(template.metrics)),log:[{t:'2026-10 · 演示',text:'示例方案已下发，仅用于手机阅读演示。'}]});return true}window.PFMobile={render,seedDemo}})();
