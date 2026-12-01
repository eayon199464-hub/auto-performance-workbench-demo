/* The two review links use separate performance workspaces. */
(() => {
  'use strict';
  const fixed = new URLSearchParams(window.location.search).get('demo') !== 'configurable';
  window.PerfMetricMode = Object.freeze({fixed});
})();
