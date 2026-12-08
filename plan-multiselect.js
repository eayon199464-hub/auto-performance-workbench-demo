/* Checkbox pickers used by the position-plan form. The form owns the dependent selections. */
(() => {
  'use strict';
  const controls = new WeakMap();
  let openPicker;
  let sequence = 0;
  const escape = text => String(text ?? '').replace(/[&<>"']/g, char => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;',
  })[char]);

  function render(name, label) {
    const id = 'pa-multi-' + ++sequence;
    return `<div class="pa-plan-multi" data-plan-multi="${escape(name)}">
      <label for="${id}" id="${id}-label">${escape(label)}<span class="pa-multi-kind">多选</span></label>
      <button type="button" class="pa-multi-trigger" data-multi-trigger id="${id}" name="${escape(name)}"
        aria-expanded="false" aria-controls="${id}-menu" aria-labelledby="${id}-label ${id}-summary">
        <span class="pa-multi-summary" id="${id}-summary"></span><span class="pa-multi-chevron" aria-hidden="true"></span>
      </button>
      <div id="${id}-menu" class="pa-multi-menu" data-multi-menu role="group" aria-labelledby="${id}-label" popover="manual" hidden></div>
    </div>`;
  }

  function close(control, returnFocus = false) {
    if (!control || openPicker !== control) return;
    openPicker = null;
    const {menu, trigger} = control;
    if (menu.hidePopover && menu.isConnected && menu.matches(':popover-open')) menu.hidePopover();
    menu.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    if (returnFocus && trigger.isConnected && !trigger.disabled) trigger.focus();
  }

  function position(control) {
    const {trigger, menu} = control;
    if (!trigger.isConnected) { close(control); return; }
    const anchor = trigger.getBoundingClientRect();
    const width = Math.min(Math.max(anchor.width, 238), document.documentElement.clientWidth - 16);
    const viewportHeight = document.documentElement.clientHeight;
    const below = viewportHeight - anchor.bottom - 12;
    const above = anchor.top - 12;
    const space = Math.min(340, below > 200 || below >= above ? below : above);
    const upwards = space > below;
    Object.assign(menu.style, {
      width: width + 'px',
      maxHeight: Math.max(72, space) + 'px',
      left: Math.max(8, Math.min(anchor.left, document.documentElement.clientWidth - width - 8)) + 'px',
      top: upwards ? 'auto' : (anchor.bottom + 4) + 'px',
      bottom: upwards ? (viewportHeight - anchor.top + 4) + 'px' : 'auto',
    });
  }

  function open(control, focusEdge) {
    if (control.trigger.disabled) return;
    if (openPicker !== control) {
      close(openPicker);
      openPicker = control;
      control.menu.hidden = false;
      position(control);
      control.menu.showPopover?.();
      control.trigger.setAttribute('aria-expanded', 'true');
    }
    if (focusEdge) {
      const choices = control.menu.querySelectorAll('input:enabled');
      choices[focusEdge === 'last' ? choices.length - 1 : 0]?.focus();
    }
  }

  function summary(control) {
    const {trigger, props} = control;
    const labels = props.options.filter(option => control.values.has(option.value)).map(option => option.label);
    const text = trigger.querySelector('.pa-multi-summary');
    text.textContent = labels.length < 3 ? labels.join('、') : labels[0] + ' 等' + labels.length + '项';
    if (!labels.length) text.textContent = props.placeholder || '请选择' + props.label;
    trigger.title = labels.join('、');
    trigger.toggleAttribute('data-empty', !labels.length);
    const all = control.menu.querySelector('[data-select-all]');
    if (all) {
      const count = control.allValues.filter(value => control.values.has(value)).length;
      all.checked = count > 0 && count === control.allValues.length;
      all.indeterminate = count > 0 && count < control.allValues.length;
    }
  }

  function install(node) {
    const trigger = node.querySelector('[data-multi-trigger]');
    const menu = node.querySelector('[data-multi-menu]');
    const control = {node, trigger, menu, signature:null};
    controls.set(node, control);
    trigger.onclick = () => openPicker === control ? close(control) : open(control);
    node.addEventListener('keydown', event => {
      if (event.key === 'Escape' && openPicker === control) {
        event.preventDefault();
        event.stopPropagation();
        close(control, true);
        return;
      }
      if (!['ArrowUp','ArrowDown','Home','End'].includes(event.key)) return;
      if (event.target === trigger) {
        if (event.key === 'Home' || event.key === 'End') return;
        open(control, event.key === 'ArrowUp' ? 'last' : 'first');
      } else {
        const choices = [...menu.querySelectorAll('input:enabled')];
        const current = choices.indexOf(event.target);
        if (current < 0) return;
        let next = current;
        if (event.key === 'Home') next = 0;
        if (event.key === 'End') next = choices.length - 1;
        if (event.key === 'ArrowDown') next = Math.min(current + 1, choices.length - 1);
        if (event.key === 'ArrowUp') next = Math.max(current - 1, 0);
        choices[next].focus();
      }
      event.preventDefault();
      event.stopPropagation();
    });
    menu.addEventListener('change', event => {
      const choice = event.target;
      if (!choice.matches('input[type=checkbox]') || choice.disabled) return;
      event.stopPropagation();
      if (choice.hasAttribute('data-select-all')) {
        const checked = choice.checked;
        const options = control.props.options.filter(option => option.disabled && control.values.has(option.value));
        control.values = new Set(options.map(option => option.value));
        if (checked) for (const value of control.allValues) control.values.add(value);
        for (const input of menu.querySelectorAll('input:not([data-select-all])')) input.checked = control.values.has(input.value);
      } else if (choice.checked) control.values.add(choice.value);
      else control.values.delete(choice.value);
      summary(control);
      control.props.onChange?.([...control.values]);
    });
    return control;
  }

  function mount(container, props) {
    let node = container.hasAttribute('data-plan-multi') ? container : container.querySelector('[data-plan-multi]');
    if (!node) {
      container.innerHTML = render(props.name, props.label);
      node = container.firstElementChild;
    }
    const control = controls.get(node) || install(node);
    const {menu, trigger} = control;
    control.props = props;
    control.values = new Set(props.values || []);
    trigger.disabled = !!props.disabled;
    control.allValues = props.allowSelectAll ? (props.selectAllValues || props.options.filter(option =>
      !option.disabled && option.value !== '全国' && !['全国通用','全国共用'].includes(option.label)).map(option => option.value)) : [];
    const signature = JSON.stringify([props.options, control.allValues]);
    if (control.signature !== signature) {
      const active = menu.contains(document.activeElement) ? document.activeElement.value : null;
      const groups = new Map();
      for (const option of props.options) {
        const key = option.group || '';
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(option);
      }
      const all = control.allValues.length ? '<label class="pa-multi-choice pa-multi-all"><input type="checkbox" data-select-all><span>全选</span></label>' : '';
      menu.innerHTML = all + [...groups].map(([group, options]) => {
        const items = options.map(option =>
          '<label class="pa-multi-choice"><input type="checkbox" value="' + escape(option.value) + '"' +
          (option.disabled ? ' disabled' : '') + '><span>' + escape(option.label) + '</span></label>').join('');
        return group ? '<div role="group" aria-label="' + escape(group) + '"><div class="pa-multi-heading" aria-hidden="true">' +
          escape(group) + '</div>' + items + '</div>' : items;
      }).join('') || '<p class="pa-multi-empty">暂无可选' + escape(props.label) + '</p>';
      control.signature = signature;
      if (active != null && openPicker === control) {
        const next = [...menu.querySelectorAll('input:enabled')].find(input => input.value === active);
        (next || trigger).focus();
      }
    }
    for (const checkbox of menu.querySelectorAll('input:not([data-select-all])')) checkbox.checked = control.values.has(checkbox.value);
    summary(control);
    if (openPicker === control) {
      if (trigger.disabled) close(control);
      else position(control);
    }
  }

  function bind(root, props) {
    const node = root.dataset.planMulti === props.name ? root :
      [...root.querySelectorAll('[data-plan-multi]')].find(el => el.dataset.planMulti === props.name);
    if (node) mount(node, props);
  }

  function outside(event) {
    if (openPicker && !openPicker.node.contains(event.target)) close(openPicker);
  }
  document.addEventListener('pointerdown', outside, true);
  document.addEventListener('focusin', outside, true);
  window.addEventListener('resize', () => { if (openPicker) position(openPicker); });
  document.addEventListener('scroll', event => {
    if (openPicker && !openPicker.menu.contains(event.target)) position(openPicker);
  }, true);
  window.PerfPlanMultiSelect = {render, bind};
  window.PerfPlanPickers = {mount};
})();
