/* Read-only definitions and period-specific data for the fixed metric pool. */
(() => {
  'use strict';
  const showValue = value => value == null || value === '' ? '—' : String(value);
  function show(c, metric) {
    const e = c.esc;
    const pool = window.PerfFixedPool;
    const sample = pool.example(metric);
    const people = c.visiblePeople.filter(person =>
      (!metric.biz || metric.biz === '通用' || metric.biz === person.biz) &&
      (!metric.scope || metric.scope === '通用' || metric.scope === person.scope) &&
      (!metric.jobs?.length || metric.jobs.includes(person.job)));
    const table = (columns, rows) => '<div class="pa-scroll"><table class="pa-table"><thead><tr>' +
      columns.map(col => '<th scope="col">' + e(col) + '</th>').join('') +
      '</tr></thead><tbody>' + rows.map(row => '<tr>' + row.map(cell => '<td>' + e(showValue(cell)) +
        '</td>').join('') + '</tr>').join('') + '</tbody></table></div>';
    function calculate(person, month) {
      const plan = window.PerfPlans.forPerson(c.db, month, person.id);
      const caseId = plan && JSON.stringify([month, plan.id, plan.version || 1, person.id]);
      const resultCase = c.db.resultCases?.[caseId];
      return pool.calculate(metric, {month, person, values: resultCase?.fixedInputs, manual: resultCase?.manual?.[metric.id]});
    }
    function inputTable(result) {
      const inputs = result.inputs || [];
      return table(['输入字段', '来源', '单位', '字段值'], inputs.map(f => [
        f.label || f.key, f.source || metric.source, f.unit, f.value,
      ]));
    }
    function display(result) {
      const stats = [
        ['实际值', result.actualText || showValue(result.actual)],
        ['目标 / 标准', result.targetText || showValue(result.target)],
        metric.category === '保护机制'
          ? ['保底系数', showValue(result.floor)]
          : ['单项得分', result.scoreText || (result.score == null ? '—' : result.score + ' 分')],
      ];
      const evidence = [result.substitution, result.reason].filter(Boolean);
      return inputTable(result) + '<div class="pa-stats">' + stats.map(([label,value]) =>
        '<div class="pa-stat"><strong>' + e(showValue(value)) + '</strong><span>' + e(label) +
        '</span></div>').join('') + '</div>' + evidence.map(text => '<p class="pa-note">' + e(text) + '</p>').join('');
    }
    c.modal('指标详情 · ' + metric.name,
      '<div class="pa-fixed-detail">' + table(['口径项', '说明'], [
        ['适用范围', [metric.biz, metric.scope, metric.jobs?.join('、') || '全部岗位'].filter(Boolean).join(' / ')],
        ['指标编号与版本', metric.id + ' / V' + metric.version],
        ['指标定义', metric.definition], ['固定公式', metric.formula], ['计分口径', metric.scoring],
        ['数据来源', metric.source], ['目录状态', metric.status],
      ]) + '<h3>取值与计算</h3><div class="pa-form-grid"><label>查看对象<select name="fixedPerson">' +
      (!people.length ? '<option value="">当月暂无适用人员</option>' : '') + people.map(p => '<option value="' + e(p.id) + '">' +
        e([p.name, p.job, p.id].join(' · ')) + '</option>').join('') +
      '<option value="sample">口径演示样例</option></select></label>' +
      '<label>考核月份<input type="month" name="fixedMonth"></label></div>' +
      '<p class="pa-note" data-fixed-context></p><div data-fixed-values aria-live="polite"></div></div>',
      dialog => {
        const personInput = dialog.querySelector('[name=fixedPerson]');
        const monthInput = dialog.querySelector('[name=fixedMonth]');
        let month = c.month;
        const initialPerson = people.find(p => {
          const result = calculate(p, month);
          return result.score != null || result.floor != null;
        }) || people[0];
        personInput.value = initialPerson?.id || '';
        function draw() {
          const person = people.find(p => p.id === personInput.value);
          const isSample = personInput.value === 'sample';
          const result = isSample ? sample : person ? calculate(person, month) : {
            inputs: metric.inputs, status: '暂无适用人员', reason: '当前可见名册中没有符合该指标适用范围的人员。',
          };
          monthInput.disabled = isSample;
          monthInput.value = isSample ? sample.period || c.month : month;
          const objectText = person
            ? [person.store || person.org, person.name].filter(Boolean).join(' · ')
            : isSample ? sample.exampleLabel || '匿名演示样例' : month;
          dialog.querySelector('[data-fixed-context]').textContent =
            objectText + ' · ' + (result.status || metric.status);
          dialog.querySelector('[data-fixed-values]').innerHTML = display(result);
        }
        personInput.onchange = draw;
        monthInput.onchange = () => {
          if (monthInput.value) month = monthInput.value;
          draw();
        };
        draw();
      });
  }
  window.PerfFixedPoolUI = {show};
})();
