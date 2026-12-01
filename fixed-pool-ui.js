/* Read-only specification for an indicator in the fixed catalogue. */
(() => {
  'use strict';

  function show(c, metric) {
    const scope = [
      metric.biz === '通用' ? '全部业务线' : metric.biz,
      metric.scope === '通用' ? '全部考核层级' : metric.scope,
      metric.jobs?.join('、') || '全部岗位',
      metric.category === '提成' && metric.effectiveFrom && metric.effectiveTo
        ? metric.effectiveFrom + ' 至 ' + metric.effectiveTo : '',
    ].filter(Boolean).join(' / ');
    const rows = [
      ['计算公式', metric.formula],
      ['指标定义', metric.definition],
      ['适用范围', scope],
    ];
    c.modal('指标详情 · ' + metric.name,
      (metric.category === '提成' ? '' : window.PerfMetricMode.controls()) + '<div class="pa-fixed-detail"><div class="pa-scroll"><table class="pa-table">' +
      '<thead><tr><th scope="col">口径项</th><th scope="col">说明</th></tr></thead><tbody>' +
      rows.map(([label, value]) => '<tr><td>' + label + '</td><td>' + c.esc(value) + '</td></tr>').join('') +
      '</tbody></table></div></div>', dialog => {
        const switcher = dialog.querySelector('[data-pool-mode]:enabled');
        if (switcher) switcher.onclick = () => window.PerfMetricMode.switchMode(c, metric.id);
      });
  }

  window.PerfFixedPoolUI = {show};
})();
