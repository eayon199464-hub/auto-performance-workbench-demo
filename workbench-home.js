/* Module directory shared by the performance and operations workspaces. */
(() => {
  'use strict';

  const moduleIcons = {performance: 'performance', commission: 'commission', expense: 'budget', incentives: 'incentives'};
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
  const localLink = href => typeof href === 'string' && href[0] === '#' && href.length > 1;

  function renderLinks(links, title) {
    const available = (links || []).filter(link => link?.name && localLink(link.href));
    if (!available.length) return '';
    return '<nav class="wh-links" aria-label="' + escape(title + '功能入口') + '">' +
      available.map(link => '<a class="wh-link" href="' + escape(link.href) + '"><span class="wh-link-name">' +
        escape(link.name) + '</span>' + (link.role ? '<small class="wh-link-role">' + escape(link.role) + '</small>' : '') +
        '<i class="wh-arrow" aria-hidden="true"></i></a>').join('') + '</nav>';
  }

  function renderMetrics(metrics, title) {
    const items = (metrics || []).filter(metric => metric?.label);
    if (!items.length) return '';
    return '<dl class="wh-metrics" aria-label="' + escape(title + '当月数据') + '">' +
      items.map(metric => {
        const value = typeof metric.value === 'number' && Number.isFinite(metric.value)
          ? metric.value.toLocaleString('zh-CN') : metric.value;
        const shownValue = value === '' || value == null ? '—' : value;
        const content = '<span class="wh-number">' + escape(shownValue) + '</span>' +
          (metric.unit && shownValue !== '—' ? '<small>' + escape(metric.unit) + '</small>' : '');
        const number = localLink(metric.href)
          ? '<a href="' + escape(metric.href) + '" aria-label="' + escape([metric.label, shownValue, metric.unit || ''].join(' ')) +
            '">' + content + '</a>' : content;
        return '<div class="wh-metric"><dt>' + escape(metric.label) + '</dt><dd>' + number + '</dd></div>';
      }).join('') + '</dl>';
  }

  function renderModule(module, icon) {
    const auxiliary = module.id === 'incentives';
    const symbol = icon?.(moduleIcons[module.id]);
    const accent = symbol ? '<span class="wh-icon" aria-hidden="true">' + symbol + '</span>' : '';
    const heading = '<h2 class="wh-module-title" id="wh-' + module.id + '-title">' + accent +
      '<span>' + escape(module.title) + '</span></h2>';
    const overview = module.overview ? '<div class="wh-overview">' + module.overview + '</div>' : '';
    return '<section class="wh-module wh-' + module.id + (auxiliary ? ' wh-auxiliary' : '') +
      '" data-wb-module="' + module.id + '" aria-labelledby="wh-' + module.id + '-title">' +
      heading + renderLinks(module.links, module.title) + renderMetrics(module.metrics, module.title) + overview + '</section>';
  }

  function renderSwitcher(switcher) {
    if (!switcher || !localLink(switcher.roleHref) || !localLink(switcher.allHref)) return '';
    const choices = [
      ['当前角色', switcher.roleHref, !switcher.all],
      ['全部功能演示', switcher.allHref, switcher.all],
    ];
    return '<nav class="wh-switcher" aria-label="工作台视图">' +
      choices.map(([name, href, active]) => '<a href="' + escape(href) + '"' +
        (active ? ' aria-current="page"' : '') + '>' + name + '</a>').join('') + '</nav>';
  }

  function render({ month, scope, modules = [], icon, switcher }) {
    const visible = modules.filter(module => module && Object.hasOwn(moduleIcons, module.id) &&
      (module.links?.some(link => link?.name && localLink(link.href)) || module.metrics?.length || module.overview));
    const main = visible.filter(module => module.id !== 'incentives');
    const auxiliary = visible.filter(module => module.id === 'incentives');
    const context = scope ? '<p class="wh-scope">' + (switcher?.all ? '' : '<span>数据范围</span>') + '<strong>' +
      escape(scope) + '</strong></p>' : '';
    const mode = renderSwitcher(switcher);
    return '<div class="wh-home" aria-label="' + escape((month || '') + ' 工作台') + '">' +
      (context || mode ? '<div class="wh-context">' + context + mode + '</div>' : '') +
      (main.length ? '<div class="wh-panels" data-count="' + main.length + '">' +
        main.map(module => renderModule(module, icon)).join('') + '</div>' : '') +
      auxiliary.map(module => renderModule(module, icon)).join('') +
      (visible.length ? '' : '<p class="wh-empty">当前角色暂无可用的工作台入口。</p>') + '</div>';
  }

  window.WorkbenchHome = {render};
})();
