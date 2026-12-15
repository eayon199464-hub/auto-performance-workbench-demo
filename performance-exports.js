/* Monthly result workbooks and the scoped process table shown in the static prototype. */
(() => {
  'use strict';
  const monthly = /^\d{4}-(0[1-9]|1[0-2])$/;
  const resultHeaders = district => [
    '考核月份', '层级', district ? '所属小区' : '区域 / 门店', '工号', '姓名', '岗位',
    '最终绩效系数', '自动扣罚（元）', ...(window.previewManualCash?['人工扣罚（元）','扣罚合计（元）']:[]), '办理状态', '校准档位',
  ];
  function resultRows(month, district, rows, calculate) {
    return rows.map(x => {
      const result = calculate(x);
      return [month, district ? '小区' : x.p.scope === '区域中台' ? '区域' : '门店',
        district ? x.p.district : x.p.scope === '区域中台' ? x.p.org : window.PerfAdmin.storeTitle(x.p), x.p.id, x.p.name, x.p.job,
        result.value ?? null, result.autoYuan ?? '待回传', ...(window.previewManualCash?[result.manualYuan??0,result.amount??'待回传']:[]), (x.r.state==='已核对'&&x.r.cashFreeze?'已冻结':x.r.state), x.r.distribution?.label ?? null];
    });
  }
  async function excel(name, heads, rows) {
    const workbook = new window.ExcelJS.Workbook();
    const sheet = workbook.addWorksheet(name);
    sheet.views = [{state:'frozen', ySplit:1}];
    sheet.addRow(heads);
    sheet.addRows(rows);
    heads.forEach((title,i) => {
      const width = Math.max(title.length, ...rows.slice(0,100).map(r => String(r[i] ?? '').length));
      sheet.getColumn(i+1).width = Math.max(13,Math.min(50, width*2+2));
    });
    const heading = sheet.getRow(1);
    heading.height=26;
    heading.eachCell(cell => {
      cell.font={bold:true,color:{argb:'FFFFFFFF'}};
      cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF284366'}};
      cell.alignment={vertical:'middle'};
    });
    sheet.autoFilter={from:{row:1,column:1},to:{row:1,column:heads.length}};
    const file = await workbook.xlsx.writeBuffer();
    return new Blob([file], {type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  }
  function fileLink(blob, name) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = name + '.xlsx';
    link.className = 'pa-link';
    link.textContent = link.download;
    return link;
  }
  async function processFile(c, entries) {
    const columns = new Map();
    for (const {result} of entries) for (const {m} of result.ds) {
      const key = JSON.stringify([m.id, m.name, m.version || 1]);
      if (!columns.has(key)) columns.set(key, {name:m.name, identifier:m.id, version:m.version || 1});
    }
    const metrics = [...columns];
    const nameCounts = new Map();
    for (const [,item] of metrics) nameCounts.set(item.name, (nameCounts.get(item.name) || 0)+1);
    const head = ['考核月份','大区','小区','门店','业务线','岗位','工号','姓名','方案名称','方案版本','绩效系数','办理状态'];
    for (const [,item] of metrics) {
      const name = nameCounts.get(item.name) > 1 ? item.name + '（' + item.identifier + ' V' + item.version + '）' : item.name;
      head.push(...['实际值','目标值','权重（%）','指标系数','状态'].map(field => name + ' · ' + field));
    }
    const rows = entries.map(({p,pl,r,result}) => {
      const output = [c.month,p.org,p.district,p.store,p.biz,p.job,p.id,p.name,pl?.title,pl?.version,
        result.value ?? null,r?.state || '未下发方案'];
      const inputs = new Map(result.ds.map(d => [JSON.stringify([d.m.id,d.m.name,d.m.version || 1]), d]));
      for (const [key] of metrics) {
        const d = inputs.get(key);
        if (!d) { output.push(null,null,null,null,null); continue; }
        const actual = d.fixedReading?.actual ?? d.input;
        const target = d.fixedReading?.target ?? d.target ?? (d.m.algorithm === '达成率' ? d.m.target : null);
        output.push(actual ?? null, target ?? null, d.m.weight ?? null, d.score ?? null, d.msg || null);
      }
      return output;
    });
    const link = fileLink(await excel('绩效过程宽表',head,rows), c.month+'-绩效过程宽表');
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href),60000);
  }
  function openMonths(c, getRecords, matches, calculate) {
    const district = c.role === '区域总';
    const [year,monthNumber] = c.month.split('-').map(Number);
    const recent = [0,1,2].map(offset => new Date(Date.UTC(year,monthNumber-1-offset,1)).toISOString().slice(0,7));
    const months = [...new Set([...recent, ...Object.keys(c.db.periods || {}), ...Object.keys(c.db.planMonths || {}),
      ...c.db.plans.map(p => p.month)])].filter(m => monthly.test(m)).sort().reverse();
    c.modal('按考核月份导出绩效结果',
      '<form><p class="pa-note">每个月生成一份 Excel，沿用当前筛选条件和该月的数据权限。</p>' +
      '<fieldset><legend>选择考核月份</legend><div data-month-list class="pa-actions"></div></fieldset>' +
      '<div class="pa-actions"><input type="month" aria-label="其他考核月份" data-other-month><button type="button" data-add-month>添加月份</button></div>' +
      '<p class="pa-note" role="status"></p><div class="pa-actions" data-file-list></div><footer class="pa-actions"><button type="button" data-close>关闭</button><button class="pa-primary" type="submit">下载所选月份</button></footer></form>',
      dialog => {
        const form = dialog.querySelector('form'), picker = form.querySelector('[data-other-month]');
        const list = form.querySelector('[data-month-list]'), files = form.querySelector('[data-file-list]');
        const status = form.querySelector('[role=status]');
        const urls = new Set();
        const observer = new MutationObserver(() => {
          if (dialog.isConnected) return;
          observer.disconnect();
          // Keep URLs available long enough for an in-progress multi-file browser download.
          setTimeout(() => urls.forEach(url => URL.revokeObjectURL(url)),60000);
        });
        observer.observe(document.body,{childList:true,subtree:true});
        function addMonth(month, checked) {
          const existing = [...list.querySelectorAll('input')].find(el => el.value === month);
          if (existing) { existing.checked = checked; return; }
          const label = document.createElement('label');
          const box = document.createElement('input');
          box.type = 'checkbox'; box.name = 'month'; box.value = month; box.checked = checked;
          label.append(box,' '+month); list.append(label);
        }
        months.forEach(month => addMonth(month,month===c.month));
        form.querySelector('[data-close]').onclick = c.close;
        form.querySelector('[data-add-month]').onclick = () => {
          if (!monthly.test(picker.value)) { status.textContent='请选择有效的月份。'; return; }
          addMonth(picker.value,true); picker.value=''; status.textContent='';
        };
        form.onsubmit = async event => {
          event.preventDefault();
          const selected = new FormData(form).getAll('month');
          if (!selected.length) { status.textContent='请至少选择一个考核月。'; return; }
          const trigger = form.querySelector('[type=submit]');
          if (trigger.disabled) return;
          trigger.disabled = true;
          files.replaceChildren();
          status.textContent='正在生成 Excel…';
          const empty = [];
          try {
            for (const month of selected) {
              const context = month === c.month ? c : c.forMonth(month);
              const data = getRecords(context).filter(matches);
              if (!data.length) empty.push(month);
              const blob = await excel('人员绩效结果',resultHeaders(district),resultRows(month,district,data,calculate));
              if (!dialog.isConnected) return;
              const link = fileLink(blob, month+'-人员绩效结果');
              urls.add(link.href); files.append(link);
              link.click();
            }
            status.textContent = [files.childElementCount ? '已生成 '+files.childElementCount+' 份文件。也可点击文件名单独下载。' : '',
              empty.length ? empty.join('、')+' 无符合条件的结果，文件仅含表头。' : ''].filter(Boolean).join(' ');
          } catch { status.textContent='文件未全部生成，请重试。已生成的文件可以单独下载。'; }
          finally { trigger.disabled=false; }
        };
      });
  }
  window.PerfMonthlyExports = {resultRows,resultHeaders,processFile,openMonths};
})();
