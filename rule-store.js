/* Server-backed configuration on the local review service, persistent browser data in the standalone page. */
(() => {
  'use strict';
  const fixed = window.PerfMetricMode?.fixed;
  const model = window.PerfRuleModel,
    storageKey = fixed ? 'performance.fixed-facts.v1' : 'performance.rule-config.v1';
  const endpoint = !fixed && document.querySelector('meta[name="performance-rule-service"]')?.content;
  const catalog = () => window.SalesRuleCatalog?.fields || [];
  let state = model.state(),
    ctx = null,
    etag = '',
    ready = !endpoint,
    error = '';
  const pendingMetrics = new Map();
  const clone = (v) => JSON.parse(JSON.stringify(v));
  function readOffline() {
    const raw = localStorage.getItem(storageKey) || '';
    if (raw !== etag) {
      state = raw ? JSON.parse(raw) : model.state();
      etag = raw;
    }
  }
  if (!endpoint) {
    try {
      readOffline();
    } catch {
      error = '此浏览器无法读取规则配置';
    }
  }
  function updatePage() {
    document.dispatchEvent(new Event('performance-rule-update'));
  }
  async function reload() {
    if (!endpoint) {
      readOffline();
      return;
    }
    const response = await fetch(endpoint, { cache: 'no-store' });
    if (!response.ok) throw Error('规则服务暂时不可用');
    const fresh = await response.json();
    if (!ready || fresh.revision > state.revision || error) {
      state = fresh;
      ready = true;
      error = '';
      updatePage();
    }
  }
  if (endpoint)
    reload().catch((e) => {
      error = e.message;
      updatePage();
    });
  function reconcile() {
    if (!endpoint || document.hidden || document.querySelector('.pa-overlay')) return;
    reload().catch((e) => {
      if (error !== e.message) {
        error = e.message;
        updatePage();
      }
    });
  }
  window.addEventListener('focus', reconcile);
  if (endpoint) window.setInterval(reconcile, 5000);
  window.addEventListener('storage', (e) => {
    if (!endpoint && e.key === storageKey) {
      readOffline();
      updatePage();
    }
  });
  async function save(kind, data) {
    const requesting = kind === 'facts' && data.phase === 'request';
    if (
      ctx?.role !== '后台HRBP' &&
      !(requesting && ['后台业务老师', '区域总', '1+N店长'].includes(ctx?.role))
    )
      throw Error('当前角色无此办理权限');
    if (!ready) throw Error(error || '正在连接规则服务，请稍后重试');
    const windowName = kind === 'facts' ? { initial: 'data', request: 'correction' }[data.phase] : 'config';
    if (windowName && !ctx.isOpen(windowName)) throw Error('办理窗口已关闭');
    let out;
    if (endpoint) {
      const res = await fetch(endpoint + '/' + kind, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Review-Role': ctx.role === '后台HRBP' ? 'hrbp' : 'requester',
        },
        body: JSON.stringify({ revision: state.revision, item: data }),
      });
      const value = await res.json();
      if (!res.ok) {
        if (res.status === 409) await reload();
        throw Error(value.error || '保存失败');
      }
      state = value.state;
      out = value.item;
    } else {
      if ((localStorage.getItem(storageKey) || '') !== etag) {
        readOffline();
        throw Error('其他窗口已修改配置，请重新打开');
      }
      const next = clone(state);
      out = model.apply(next, kind, data, catalog());
      const raw = JSON.stringify(next);
      localStorage.setItem(storageKey, raw);
      etag = raw;
      state = next;
    }
    error = '';
    return out;
  }
  function syncMetrics(db) {
    const copied = new Set();
    const latestFirst = [...state.versions].sort(
      (a, b) => Number(b.status === 'published') - Number(a.status === 'published') || b.version - a.version,
    );
    for (const v of latestFirst) {
      if (!v.metricId || copied.has(v.metricId) || !v.metric) continue;
      copied.add(v.metricId);
      const existing = db.metrics.find((m) => m.id === v.metricId);
      if (!existing) db.metrics.unshift({ ...clone(v.metric), customRule: true });
      else if (v.metric.standardBinding && v.status === 'published') Object.assign(existing, clone(v.metric));
    }
  }
  function saveRule(record, publish) {
    const prior = state.versions.find((v) => v.id === record.id);
    const metric =
      pendingMetrics.get(record.metricId) ||
      ctx?.db.metrics.find((m) => m.id === record.metricId) ||
      prior?.metric;
    const id = record.id || crypto.randomUUID();
    return save('rules', {
      record: {
        ...record,
        id,
        metric: metric
          ? Object.fromEntries(
              [
                'id',
                'name',
                'biz',
                'scope',
                'jobs',
                'definition',
                'category',
                'source',
                'algorithm',
                'actualKey',
                'targetKey',
                'targetMode',
                'target',
                'bands',
                'standardBinding',
                'version',
                'customRule',
              ]
                .filter((k) => metric[k] !== undefined)
                .map((k) => [k, metric[k]]),
            )
          : null,
      },
      publish,
    });
  }
  const facts = {
    connect(c) { ctx = c; },
    fields: () => model.fields(state, catalog()),
    facts: () => state.facts.slice(),
    saveFact: (f) => save('facts', f),
    subject: model.subject,
    values: (period, p) => model.values(state, period, p, catalog()),
  };
  if (fixed) { window.PerfFixedFacts = facts; return; }
  window.PerfRuleStore = {
    ...facts,
    connect(c) { ctx = c; syncMetrics(c.db); },
    mode: () => (endpoint ? '规则数据库' : '本机浏览器'),
    ready: () => ready,
    error: () => error,
    reload,
    versions: () => state.versions.slice(),
    registerMetric: (m) => pendingMetrics.set(m.id, clone(m)),
    saveField: (f) => save('fields', f),
    saveRule,
    globalVersions: (period, p) =>
      model
        .active(state, period, p)
        .filter((v) => !v.metricId)
        .sort((a, b) => a.rule.order - b.rule.order),
    metricVersion: (id, period, p) => model.active(state, period, p).find((v) => v.metricId === id),
  };
})();
