/* Each review option opens its own catalogue and saved rules. */
(() => {
  'use strict';
  const fixed = new URLSearchParams(window.location.search).get('demo') !== 'configurable';
  function controls() {
    const options = [['fixed', '方案一 · 固定公式'], ['configurable', '方案二 · 可配置公式']];
    const selected = fixed ? 'fixed' : 'configurable';
    return '<div class="pa-pool-switch" role="group" aria-label="指标池方案">' +
      options.map(([key, label]) => '<button type="button" data-pool-mode="' + key +
        '" aria-pressed="' + (key === selected) + '"' + (key === selected ? ' disabled' : '') +
        '>' + label + '</button>').join('') + '</div>';
  }
  function switchMode(c, metricId = '') {
    const url = new URL(window.location.href);
    if (fixed) url.searchParams.set('demo', 'configurable');
    else url.searchParams.delete('demo');
    const params = new URLSearchParams({month: c.month});
    if (metricId) params.set('compare', metricId);
    url.hash = 'performance/library?' + params;
    try {
      sessionStorage.setItem('performance.admin.role' + (fixed ? '' : '.fixed'), c.role);
    } catch { /* The URL still selects the review option when storage is unavailable. */ }
    window.location.assign(url.href);
  }
  window.PerfMetricMode = Object.freeze({fixed, controls, switchMode});
})();
