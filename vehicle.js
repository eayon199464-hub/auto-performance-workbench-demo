/* Demonstration vehicle allocations. Only HRBP can open the combined vehicle view. */
(() => {
  'use strict';
  const businesses = ['销售', '交付', '售后', '市场', '新媒体'];
  const regions = ['华东大区', '华南大区', '华中大区'];
  const series = ['A车系', 'B车系'];
  const months = ['2026-11', '2026-10', '2026-09'];
  const amounts = [[1750, 950, 450, 400, 250], [1500, 800, 450, 450, 300], [1600, 950, 300, 300, 200],
    [1450, 750, 450, 350, 280], [1400, 800, 350, 500, 350], [1700, 680, 260, 320, 180]];
  const references = [1600, 800, null, null, null];
  const money = value => '¥' + value.toLocaleString('zh-CN', {maximumFractionDigits: 2});
  const percentage = (amount, total) => total > 0 ? (100 * amount / total).toFixed(1) + '%' : '—';
  const allowed = ctx => ctx?.persona === '总部 HRBP' || ctx?.role === '后台HRBP';
  const all = (value, label) => !value || value === label;
  let context, signature = '', filters = {}, selected = '';

  function vehicleData(ctx) {
    if (!allowed(ctx) || !months.includes(ctx.month)) return [];
    const monthIndex = months.indexOf(ctx.month);
    return Array.from({length: 12}, (_, i) => {
      const region = regions[i % regions.length];
      const carSeries = series[i % 4 === 3 ? 1 : 0];
      const ownerStore = i % 2 === 0 ? '示范一店' : '示范二店';
      const lines = amounts[i % amounts.length].map((base, j) => {
        const amount = i === 8 && j === 4 ? 0 : base + (i % 4 - 2) * monthIndex * 20 - (i === 9 && j === 4 ? 130 : 0);
        const scope = (j + i) % 4 === 0 ? '区域中台' : '一线（1+N）';
        // Cross-region assistance is credited to the organization of the participating line.
        const creditedRegion = i % 4 === 0 && j === 1 ? regions[(i + 1) % regions.length] : region;
        return {department: businesses[j], amount, scope, region: creditedRegion,
          store: scope === '区域中台' ? '区域中台' : ownerStore, reference: carSeries === series[0] ? references[j] : null};
      });
      const total = lines.reduce((sum, line) => sum + line.amount, 0);
      const baseLimit = carSeries === series[0] ? 3500 : null;
      const limit = window.perfCap ? window.perfCap(ctx.month, carSeries, baseLimit) : baseLimit;
      return {id: 'V' + ctx.month.replace('-', '').slice(2) + '-' + String(i + 1).padStart(3, '0'), series: carSeries,
        model: carSeries === series[0] ? (i % 2 ? '标准版' : '长续航版') : '旗舰版', region, store: ownerStore,
        lines, total, limit, gap: limit == null ? null : total - limit,
        high: lines.filter(line => line.reference != null && line.amount > line.reference)};
    });
  }
  function qualifiedVehicles(data, ctx) {
    return data.filter(car => (all(ctx.org, '全部组织') || car.region === ctx.org) && car.lines.some(line =>
      line.amount > 0 && (all(ctx.biz, '全部业务') || line.department === ctx.biz) &&
      (all(ctx.scope, '全部层级') || line.scope === ctx.scope)));
  }
  function monthlyCost(cars) {
    const total = cars.reduce((sum, car) => sum + car.total, 0);
    return {total, deliveries: cars.length, average: cars.length ? total / cars.length : null};
  }
  window.vehicleCostSummary = ctx => allowed(ctx) ? monthlyCost(qualifiedVehicles(vehicleData(ctx), ctx)) : null;
  const css=`<style>.vc{background:#fff;border:1px solid #dce6e2;border-radius:14px;margin:18px 0;padding:20px 22px}.vc-head,.vc-tools,.vc-line,.vc-sums,.vc-top{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.vc-head{justify-content:space-between;margin-bottom:12px}.vc-k{color:#087769;font-size:11px;letter-spacing:.1em;font-weight:750}.vc h2{margin:3px 0 0;font-size:20px}.vc-note{margin:7px 0;color:#5a6c68;font-size:13px}.vc-sums{margin:16px 0;gap:0;background:#f4f8f6;border-radius:9px;padding:12px 0}.vc-sums>div{padding:0 20px;border-right:1px solid #d8e4de}.vc-sums>div:last-child{border:0}.vc-sums small{display:block}.vc-sums strong{font-size:20px}.vc-tools{margin:14px 0}.vc-scroll{overflow:auto}.vc table{width:100%;border-collapse:collapse;white-space:nowrap;font-size:14px}.vc th,.vc td{text-align:left;padding:9px 11px;border-bottom:1px solid #e5eae7}.vc-tag{color:#106953;background:#e8f5ed;border-radius:20px;padding:2px 8px;white-space:nowrap;font-size:12px}.vc-red{color:#9b352b;background:#ffebe6}.vc-gray{color:#52615c;background:#edf1ef}.vc a,.vc button{color:#116d60}.vc-details{margin-top:15px;background:#fafcfb;border:1px solid #d9e5df;border-radius:10px;padding:14px}.vc-details h3{font-size:16px}.vc-num{color:#a63a2f;font-weight:650}.vc button[aria-expanded=true]{background:#e2f3ec}.vc-empty{padding:14px;color:#66726b}@media(max-width:640px){.vc{padding:14px 12px}.vc-sums>div{padding:0 8px}.vc-sums small{font-size:11px}.vc-sums strong{font-size:16px}.vc-scroll{max-width:100%}.vc-tools input{max-width:155px}}.vc-cost-section{border-bottom:1px solid #e2e9e6;padding-bottom:14px;margin-bottom:18px}.vc-share-amount{display:block;color:#61716d;font-size:12px;font-variant-numeric:tabular-nums}.vc .vc-picker{display:flex;gap:6px}.vc .vc-picker button[aria-pressed=true]{background:#e5f3ee;border-color:#9dc9bc}.vc td:not(:first-child){font-variant-numeric:tabular-nums}.vc tr.vc-total td{background:#f3f7f5;font-weight:600}</style>`;
  function metric(label, value, unit = '') {
    return '<div><small>' + label + '</small><strong>' + value + '</strong>' + unit + '</div>';
  }

  function costPanel(cars) {
    const {total, deliveries, average} = monthlyCost(cars);
    const status = average === null ? '暂无交付' : average > 3800 ? '超限提醒' : '限额内';
    return '<div class="vc-cost-section"><div class="vc-head"><h2>月均单台提成成本</h2><span class="vc-tag' +
      (average > 3800 ? ' vc-red' : '') + '">' + status + '</span></div><div class="vc-sums">' +
      metric('当月提成总额', money(total)) + metric('当月交付量', deliveries, ' 台') +
      metric('平均每台', average == null ? '—' : money(average)) + metric('月均成本上限', '¥3,800') +
      '</div><p class="vc-note">按交付归属统计，当月提成总额 ÷ 当月交付量。</p></div>';
  }

  function businessMix(data) {
    const byStore = filters.dimension === '门店';
    const groups = new Map(), totals = businesses.map(() => 0);
    for (const car of data) {
      for (const line of car.lines) {
        if ((!all(context.org, '全部组织') && line.region !== context.org) ||
            (!all(context.scope, '全部层级') && line.scope !== context.scope)) continue;
        const key = byStore ? line.region + ' · ' + line.store : line.region;
        if (!groups.has(key)) groups.set(key, businesses.map(() => 0));
        const index = businesses.indexOf(line.department);
        groups.get(key)[index] += line.amount;
        totals[index] += line.amount;
      }
    }
    const columns = all(context.biz, '全部业务') ? businesses : businesses.filter(name => name === context.biz);
    const tableRow = ([name, values], totalRow = false) => {
      const total = values.reduce((sum, amount) => sum + amount, 0);
      return '<tr' + (totalRow ? ' class="vc-total"' : '') + '><td>' + name + '</td>' +
        columns.map(business => {
          const amount = values[businesses.indexOf(business)];
          return '<td><b>' + percentage(amount, total) + '</b><small class="vc-share-amount">' + money(amount) + '</small></td>';
        }).join('') + '<td>' + money(total) + '</td></tr>';
    };
    const body = Array.from(groups.entries()).sort(([a], [b]) => a.localeCompare(b, 'zh-CN')).map(entry => tableRow(entry)).join('');
    return '<div class="vc-cost-section"><div class="vc-head"><h2>业务线提成占比</h2>' +
      '<div class="vc-picker" role="group" aria-label="查看提成占比维度">' +
      ['大区', '门店'].map(dimension => '<button type="button" data-vdimension="' + dimension +
        '" aria-pressed="' + (byStore === (dimension === '门店')) + '">按' + dimension + '</button>').join('') + '</div></div>' +
      '<p class="vc-note">按提成归属统计。演示占比为该业务线提成 ÷ 同组全部业务线提成。</p>' +
      '<div class="vc-scroll"><table><thead><tr><th>' + (byStore ? '大区 / 门店' : '大区') + '</th>' +
      columns.map(name => '<th>' + name + '</th>').join('') + '<th>全部业务线合计</th></tr></thead><tbody>' +
      (body ? body + tableRow(['合计', totals], true) : '<tr><td colspan="' + (columns.length + 2) + '">本期暂无数据</td></tr>') +
      '</tbody></table></div></div>';
  }

  function vehicleStatus(car) {
    const label = car.gap == null ? '上限待配置' : car.gap > 0 ? '超限提醒' : car.gap === 0 ? '恰达上限' : '限额内';
    return '<span class="vc-tag' + (car.gap > 0 ? ' vc-red' : car.gap == null ? ' vc-gray' : '') + '">' + label + '</span>';
  }
  function highLines(car) {
    if (car.limit == null && car.lines.every(line => line.reference == null)) return '参考值待配置';
    return car.high.map(line => line.department + ' +' + money(line.amount - line.reference)).join('、') || '—';
  }
  function detail(car) {
    return '<div class="vc-details"><div class="vc-head"><h3>' + car.id + ' · 整车提成明细</h3><button data-vclose>收起</button></div>' +
      '<p class="vc-note">交付归属：' + car.region + ' · ' + car.store + '　整车提成：' + money(car.total) +
      (car.gap > 0 ? '　超出车系上限：' + money(car.gap) : '') + '</p>' +
      '<div class="vc-scroll"><table><thead><tr><th>业务线</th><th>提成归属</th><th>提成金额</th><th>占整车提成</th>' +
      '<th>部门参考值（演示）</th><th>超出参考值</th></tr></thead><tbody>' + car.lines.map(line =>
        '<tr><td>' + line.department + '</td><td>' + line.region + ' · ' + line.store + '</td><td>' + money(line.amount) +
        '</td><td>' + percentage(line.amount, car.total) + '</td><td>' + (line.reference == null ? '待配置' : money(line.reference)) +
        '</td><td>' + (line.reference != null && line.amount > line.reference ? money(line.amount - line.reference) : '—') +
        '</td></tr>').join('') + '</tbody></table></div></div>';
  }
  function vehicleList(data, compact) {
    const base = data.filter(car => (!filters.series || car.series === filters.series) &&
      (!filters.query || car.id.toLowerCase().includes(filters.query.toLowerCase())));
    const list = base.filter(car => {
      if (filters.risk === '超限车辆') return car.gap > 0;
      if (filters.risk === '部门偏高') return car.high.length > 0;
      if (filters.risk === '上限待配置') return car.gap == null;
      return true;
    }).sort((a, b) => (b.gap ?? -Infinity) - (a.gap ?? -Infinity));
    const shown = compact ? list.slice(0, 3) : list;
    const selectedCar = shown.find(car => car.id === selected);
    return '<div class="vc-sums">' + metric('车辆', base.length, ' 台') + metric('单车超限', base.filter(car => car.gap > 0).length, ' 台') +
      metric('存在部门偏高', base.filter(car => car.high.length).length, ' 台') + metric('上限待配置', base.filter(car => car.gap == null).length, ' 台') +
      '</div><div class="vc-scroll"><table><thead><tr><th>车辆 / 车系</th><th>交付归属</th><th>单车提成 / 车系上限</th>' +
      '<th>超出上限</th><th>偏高部门</th><th>状态</th><th>操作</th></tr></thead><tbody>' +
      shown.map(car => '<tr><td><b>' + car.id + '</b><br>' + car.series + ' · ' + car.model + '</td><td>' + car.region + ' · ' + car.store +
        '</td><td>' + money(car.total) + ' / ' + (car.limit == null ? '待配置' : money(car.limit)) + '</td><td>' +
        (car.gap == null ? '—' : money(Math.max(0, car.gap))) + '</td><td>' + highLines(car) + '</td><td>' +
        vehicleStatus(car) + '</td><td><button data-vdetail="' + car.id + '" aria-expanded="' + (car.id === selected) +
        '">整车明细</button></td></tr>').join('') + '</tbody></table></div>' +
      (shown.length ? '' : '<p class="vc-empty">当前范围没有符合条件的车辆。</p>') + (selectedCar ? detail(selectedCar) : '');
  }
  function selectFilter(attr, label, choices, current) {
    return '<select ' + attr + ' aria-label="' + label + '">' + choices.map(name =>
      '<option' + (current === name ? ' selected' : '') + '>' + name + '</option>').join('') + '</select>';
  }
  function inner(compact) {
    const data = vehicleData(context), cars = qualifiedVehicles(data, context);
    return (compact ? '' : costPanel(cars) + businessMix(data)) + '<div class="vc-head"><h2>单车提成监控</h2>' +
      (compact ? '<button data-go="commission" data-focus="vehicleCommission">查看全部车辆</button>' : '') + '</div>' +
      '<p class="vc-note">整车提成包含各参与部门。超过车系上限时提醒，仍按实际金额展示。</p><div class="vc-tools">' +
      selectFilter('data-vseries', '车系', ['全部车系', ...series], filters.series) +
      selectFilter('data-vfilter', '单车风险筛选', ['全部状态', '超限车辆', '部门偏高', '上限待配置'], filters.risk) +
      (compact ? '' : '<input data-vquery aria-label="搜索车辆代号" placeholder="搜索车辆代号">') +
      '</div><div class="vc-results">' + vehicleList(cars, compact) + '</div>';
  }
  window.vehicleView = (ctx, compact = false) => {
    if (!allowed(ctx)) {
      context = null; signature = ''; filters = {}; selected = '';
      return '';
    }
    const current = [ctx.persona, ctx.role, ctx.org, ctx.month, ctx.biz, ctx.scope, compact].join('|');
    if (current !== signature) { filters = {}; selected = ''; signature = current; }
    context = ctx;
    return css + '<section class="vc" data-vsection="' + (compact ? 'short' : 'long') +
      '" aria-label="整车提成与业务线占比">' + inner(compact) + '</section>';
  };
  function refresh(target, listOnly = false) {
    const panel = target.closest('[data-vsection]');
    if (!panel || !allowed(context)) return;
    const compact = panel.dataset.vsection === 'short';
    if (listOnly) {
      panel.querySelector('.vc-results').innerHTML = vehicleList(qualifiedVehicles(vehicleData(context), context), compact);
    } else {
      panel.innerHTML = inner(compact);
      const input = panel.querySelector('[data-vquery]');
      if (input) input.value = filters.query || '';
    }
  }
  document.addEventListener('change', e => {
    if (e.target.matches('[data-vseries]')) filters.series = e.target.value === '全部车系' ? '' : e.target.value;
    else if (e.target.matches('[data-vfilter]')) filters.risk = e.target.value;
    else return;
    selected = ''; refresh(e.target, true);
  });
  document.addEventListener('input', e => {
    if (!e.target.matches('[data-vquery]')) return;
    filters.query = e.target.value; selected = ''; refresh(e.target, true);
  });
  document.addEventListener('click', e => {
    const button = e.target.closest('[data-vdimension],[data-vdetail],[data-vclose]');
    if (!button) return;
    if (button.dataset.vdimension) { filters.dimension = button.dataset.vdimension; refresh(button); }
    else { selected = button.dataset.vdetail && selected !== button.dataset.vdetail ? button.dataset.vdetail : ''; refresh(button, true); }
  });
})();
