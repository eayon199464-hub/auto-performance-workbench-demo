/* The form keeps the full selection. This view renders only the current page. */
(() => {
  'use strict';
  const pageSize = 20;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;',
  })[char]);

  function mount(root, {people, selectedIds, onChange, readOnly = false, preview = false}) {
    const rows = people.map(person => ({
      ...person,
      search: [person.name, person.id, person.organization, person.concurrentJob].filter(Boolean).join(' ').toLowerCase(),
    }));
    const requested = selectedIds && new Set(selectedIds);
    const selected = new Set(rows.filter(p => !requested || requested.has(p.id)).map(p => p.id));
    let matches = rows;
    let page = 1;
    let query = '';
    let selectedOnly = false;
    let lastPageKey;
    root.innerHTML = '<details class="pa-recipient-list" data-recipient-list><summary data-recipient-summary></summary>' +
      '<div class="pa-recipient-panel" data-recipient-panel></div></details>';
    const details = root.firstElementChild;
    const summary = details.querySelector('summary');
    const panel = details.querySelector('[data-recipient-panel]');

    function drawSummary() {
      const total = rows.length;
      const count = preview ? '接收 ' + total + ' 人' : '已选 ' + selected.size + ' 人 / 候选 ' + total + ' 人';
      summary.innerHTML = '<strong>' + count + '</strong><span class="pa-recipient-disclose">' +
        (details.open ? '收起名单' : '查看名单') + '</span>';
      if (!total) summary.querySelector('.pa-recipient-disclose').textContent = details.open ? '收起' : '查看';
    }

    function drawPage() {
      const pages = Math.max(1, Math.ceil(matches.length / pageSize));
      page = Math.min(page, pages);
      const start = (page - 1) * pageSize;
      const controls = panel.querySelector('[data-recipient-bulk]');
      if (controls) {
        const checked = matches.reduce((n,person) => n + Number(selected.has(person.id)), 0);
        controls.innerHTML = '<button type="button" class="pa-link" data-recipient-add ' +
          (checked === matches.length ? 'disabled' : '') + '>全选' + (query || selectedOnly ? '匹配的 ' : '全部 ') + matches.length + ' 人</button>' +
          '<button type="button" class="pa-link" data-recipient-remove ' + (!checked ? 'disabled' : '') +
          '>取消' + (query || selectedOnly ? '匹配项' : '全部选择') + '</button>';
      }
      const body = matches.slice(start,start + pageSize).map(person => {
        const name = esc(person.name || '—'), id = esc(person.id);
        const flags = [person.unmatched && '当月任职待核对', person.concurrentJob && '兼岗：' + person.concurrentJob].filter(Boolean);
        return '<tr>' + (!readOnly ? '<td><input type="checkbox" name="recipients" value="' + id + '" aria-label="选择' +
          name + '（' + id + '）" ' + (selected.has(person.id) ? 'checked' : '') + '></td>' : '') +
          '<td><span>' + name + '</span><small>' + id + '</small></td><td>' + esc(person.organization || '—') +
          (flags.length ? '<small>' + esc(flags.join(' · ')) + '</small>' : '') + '</td></tr>';
      }).join('');
      const content = panel.querySelector('[data-recipient-results]');
      content.innerHTML = body ? '<table class="pa-recipient-table"><thead><tr>' + (!readOnly ? '<th scope="col">选择</th>' : '') +
        '<th scope="col">姓名 / 工号</th><th scope="col">任职组织</th></tr></thead><tbody>' + body + '</tbody></table>' :
        '<p class="pa-recipient-empty">' + (rows.length ? '未找到符合条件的人员' : '本月暂无接收人员') + '</p>';
      const pageKey = JSON.stringify([query, selectedOnly, page]);
      if (lastPageKey !== pageKey) content.scrollTop = 0;
      lastPageKey = pageKey;
      const pager = panel.querySelector('[data-recipient-pager]');
      pager.innerHTML = '<span>共 ' + matches.length + ' 人' + (matches.length ? '，第 ' + page + ' / ' + pages + ' 页' : '') + '</span>' +
        (pages > 1 ? '<button type="button" data-recipient-prev ' + (page === 1 ? 'disabled' : '') + '>上一页</button>' +
          '<button type="button" data-recipient-next ' + (page === pages ? 'disabled' : '') + '>下一页</button>' : '');
    }

    function filterRows() {
      const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
      matches = rows.filter(row => (!selectedOnly || selected.has(row.id)) && terms.every(term => row.search.includes(term)));
      drawPage();
    }

    function changed() {
      onChange?.([...selected]);
      drawSummary();
      if (selectedOnly) filterRows(); else drawPage();
    }

    function openPanel() {
      drawSummary();
      if (!details.open) return;
      panel.innerHTML = (!preview ? '<p class="pa-recipient-source">名册来源：组织中台</p>' : '') +
        '<div class="pa-recipient-filters"><input type="search" data-recipient-search aria-label="搜索姓名、工号或组织" ' +
        'placeholder="搜索姓名、工号或组织">' + (!readOnly ? '<label><input type="checkbox" data-recipient-only> 仅看已选</label>' : '') +
        '</div>' + (!readOnly ? '<div class="pa-recipient-bulk" data-recipient-bulk></div>' : '') +
        '<div data-recipient-results></div><div class="pa-recipient-pager" data-recipient-pager></div>';
      panel.querySelector('[data-recipient-search]').value = query;
      if (!readOnly) panel.querySelector('[data-recipient-only]').checked = selectedOnly;
      filterRows();
    }

    details.addEventListener('toggle', openPanel);
    panel.addEventListener('input', event => {
      if (!event.target.matches('[data-recipient-search]')) return;
      query = event.target.value;
      page = 1;
      filterRows();
    });
    panel.addEventListener('keydown', event => {
      if (event.target.matches('[data-recipient-search]') && event.key === 'Enter') event.preventDefault();
    });
    panel.addEventListener('change', event => {
      if (readOnly) return;
      const input = event.target;
      if (input.matches('[data-recipient-only]')) {
        selectedOnly = input.checked;
        page = 1;
        filterRows();
      } else if (input.matches('[name=recipients]')) {
        if (input.checked) selected.add(input.value); else selected.delete(input.value);
        changed();
        if (!selectedOnly) panel.querySelector('[name=recipients][value="' + CSS.escape(input.value) + '"]')?.focus({preventScroll:true});
      }
    });
    panel.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button || button.disabled) return;
      if (button.hasAttribute('data-recipient-prev')) { page--; drawPage(); }
      if (button.hasAttribute('data-recipient-next')) { page++; drawPage(); }
      if (readOnly || !button.matches('[data-recipient-add],[data-recipient-remove]')) return;
      const adding = button.hasAttribute('data-recipient-add');
      for (const person of matches) {
        if (adding) selected.add(person.id); else selected.delete(person.id);
      }
      changed();
    });
    drawSummary();
  }
  window.PlanRecipients = Object.freeze({mount});
})();
