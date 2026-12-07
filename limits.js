(() => {
  const overrides = new Map();
  const seriesLimits = new Map([['A车系', 3500], ['B车系', null]]);
  const key = (month, series) => JSON.stringify([month, series]);
  window.perfCap = (month, series, base) => {
    const id = key(month, series);
    return overrides.has(id) ? overrides.get(id) : base;
  };
  window.limitEditor = ctx => ctx.role !== '总部管理者' ? '' :
    '<div class="panel" style="margin:12px 0 20px;padding:15px 20px">' +
    '<div class="panelhead" style="margin:0"><div><b>车系提成上限试调</b><p class="muted">仅供本次演示使用。</p></div>' +
    '<button type="button" id="openCap">试调上限</button></div></div>';
  document.addEventListener('click', e => {
    if (!e.target.closest('#openCap')) return;
    const month = document.querySelector('[data-filter=month]')?.value;
    if (!month) return;
    const dialog = document.createElement('dialog');
    dialog.className = 'mDialog';
    dialog.innerHTML = '<form class="mForm"><h2>试调车系提成上限</h2><p class="muted">仅调整当前月份的演示提醒阈值。</p>' +
      '<label>车系<select name="series"></select></label><label>上限（元/台）<input name="cap" type="number" min="0" step="0.01" required></label>' +
      '<div class="mActions"><button type="button" name="cancel">取消</button><button>应用到演示</button></div></form>';
    document.body.append(dialog);
    const form = dialog.querySelector('form');
    for (const series of seriesLimits.keys()) form.series.add(new Option(series, series));
    const load = () => { form.cap.value = window.perfCap(month, form.series.value, seriesLimits.get(form.series.value)) ?? ''; };
    load();
    form.series.onchange = load;
    form.cancel.onclick = () => dialog.close();
    form.onsubmit = event => {
      event.preventDefault();
      overrides.set(key(month, form.series.value), Number(form.cap.value));
      const trigger = document.getElementById('openCap');
      if (trigger) trigger.textContent = '已应用 · 再次试调';
      dialog.close();
    };
    dialog.onclose = () => dialog.remove();
    dialog.showModal();
  });
})();
