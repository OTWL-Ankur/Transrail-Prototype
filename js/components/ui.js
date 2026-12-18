/* ==========================================================================
   ui.js — reusable UI components
   Badges, KPI cards, empty states, toasts, modals, confirm dialog,
   popovers (dropdowns), date-range picker, segmented control, selects.
   ========================================================================== */
window.App = window.App || {};

(function (App) {
  'use strict';

  const U = App.utils;
  const C = App.config;
  const esc = U.esc;
  const icon = (n, c) => App.icon(n, c);

  /* ---------------- Badges ---------------- */
  function statusBadge(status, opts) {
    const tone = C.STATUS_TONE[status] || 'slate';
    return `<span class="badge tone-${tone}${opts && opts.sm ? ' badge--sm' : ''}"><span class="badge__dot"></span>${esc(status)}</span>`;
  }
  function severityBadge(sev) {
    return `<span class="sev sev--${esc(String(sev).toLowerCase())}"><span class="sev__mark"></span>${esc(sev)}</span>`;
  }
  function alertStatusBadge(st) {
    return `<span class="badge badge--sm tone-${C.ALERT_STATUS_TONE[st] || 'slate'}">${esc(st)}</span>`;
  }
  function docStatusBadge(st) {
    return `<span class="badge badge--sm tone-${C.DOC_STATUS_TONE[st] || 'slate'}">${esc(st)}</span>`;
  }
  function modeChip(mode) {
    const m = C.MODES[mode];
    return `<span class="mode-chip">${icon(m.icon, 'icon-sm')}${esc(m.label)}</span>`;
  }

  /* ---------------- Empty state ---------------- */
  function emptyState(o) {
    return `<div class="empty">
      <div class="empty__icon">${icon(o.icon || 'inbox', 'icon-lg')}</div>
      <div class="empty__title">${esc(o.title || 'Nothing to show')}</div>
      ${o.text ? `<div class="empty__text">${esc(o.text)}</div>` : ''}
      ${o.actionHtml || ''}
    </div>`;
  }

  /* ---------------- KPI card ---------------- */
  /**
   * o: { id, label, value, desc, icon, tone, href, delta:{ diff, upIsGood, text } , alert }
   */
  function kpiCard(o) {
    let delta = '';
    if (o.delta) {
      const d = o.delta.diff;
      let cls = 'flat'; let ic = '';
      if (d > 0) { cls = o.delta.upIsGood === null ? 'flat' : (o.delta.upIsGood ? 'up-good' : 'up-bad'); ic = icon('trendUp', 'icon-xs'); }
      if (d < 0) { cls = o.delta.upIsGood === null ? 'flat' : (o.delta.upIsGood ? 'down-bad' : 'down-good'); ic = icon('trendDown', 'icon-xs'); }
      const sign = d > 0 ? '+' : d < 0 ? '−' : '±';
      delta = `<div class="kpi__delta"><span class="${cls} flex gap-4">${ic}<b>${sign}${Math.abs(d)}</b></span><span>${esc(o.delta.text)}</span></div>`;
    } else if (o.foot) {
      delta = `<div class="kpi__delta"><span>${esc(o.foot)}</span></div>`;
    }
    return `<a class="kpi${o.alert ? ' kpi--alert' : ''}" href="${esc(o.href)}" data-kpi="${esc(o.id)}" aria-label="${esc(`${o.label}: ${o.value}. ${o.desc}. Open filtered list.`)}">
      <div class="kpi__top">
        <span class="kpi__label">${esc(o.label)}</span>
        <span class="kpi__icon tone-${esc(o.tone || 'blue')}">${icon(o.icon || 'info')}</span>
      </div>
      <div class="kpi__value">${esc(U.fmtNum(o.value))}</div>
      <div class="kpi__desc">${esc(o.desc)}</div>
      ${delta}
    </a>`;
  }

  /* ---------------- Toasts ---------------- */
  function toast(message, type) {
    const root = document.getElementById('toast-root');
    if (!root) return;
    const t = document.createElement('div');
    const kind = type || 'success';
    t.className = `toast toast--${kind}`;
    t.setAttribute('role', kind === 'error' ? 'alert' : 'status');
    t.innerHTML = `${icon(kind === 'error' ? 'xCircle' : kind === 'info' ? 'info' : 'checkCircle')}<div>${esc(message)}</div><button class="toast__close" aria-label="Dismiss">${icon('x', 'icon-sm')}</button>`;
    const remove = () => { t.classList.add('is-leaving'); setTimeout(() => t.remove(), 200); };
    t.querySelector('.toast__close').addEventListener('click', remove);
    root.appendChild(t);
    setTimeout(remove, 4200);
  }

  /* ---------------- Modal ---------------- */
  let modalStack = [];
  /**
   * o: { title, sub, body (html), footer (html), size ('sm'|'lg'), onClose }
   * returns { el, close }
   */
  function openModal(o) {
    const root = document.getElementById('modal-root');
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    const titleId = `mt-${Date.now()}`;
    backdrop.innerHTML = `<div class="modal${o.size ? ' modal--' + o.size : ''}" role="dialog" aria-modal="true" aria-labelledby="${titleId}">
      <div class="modal__head">
        <div><div class="modal__title" id="${titleId}">${esc(o.title)}</div>${o.sub ? `<div class="modal__sub">${esc(o.sub)}</div>` : ''}</div>
        <button class="icon-btn modal__close" data-modal-close aria-label="Close dialog">${icon('x')}</button>
      </div>
      <div class="modal__body">${o.body || ''}</div>
      ${o.footer ? `<div class="modal__foot">${o.footer}</div>` : ''}
    </div>`;
    const prevFocus = document.activeElement;
    const close = () => {
      backdrop.remove();
      modalStack = modalStack.filter((m) => m !== api);
      document.removeEventListener('keydown', onKey, true);
      if (o.onClose) o.onClose();
      if (prevFocus && prevFocus.focus) prevFocus.focus();
    };
    const onKey = (e) => {
      if (modalStack[modalStack.length - 1] !== api) return;
      if (e.key === 'Escape') { e.stopPropagation(); close(); }
      if (e.key === 'Tab') {
        const f = U.qsa('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])', backdrop).filter((x) => !x.disabled && x.offsetParent !== null);
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    };
    backdrop.addEventListener('mousedown', (e) => { if (e.target === backdrop) close(); });
    backdrop.addEventListener('click', (e) => { if (e.target.closest('[data-modal-close]')) close(); });
    document.addEventListener('keydown', onKey, true);
    root.appendChild(backdrop);
    const api = { el: backdrop, close };
    modalStack.push(api);
    const first = backdrop.querySelector('[data-autofocus]') || backdrop.querySelector('.modal__foot .btn--primary') || backdrop.querySelector('.modal__close');
    if (first) first.focus();
    return api;
  }

  /** Promise-based confirmation dialog. */
  function confirmDialog(o) {
    return new Promise((resolve) => {
      let answered = false;
      const m = openModal({
        title: o.title || 'Please confirm',
        size: 'sm',
        body: `<p style="color:var(--text-2)">${esc(o.message || '')}</p>`,
        footer: `<button class="btn" data-modal-close>${esc(o.cancelText || 'Cancel')}</button>
                 <button class="btn ${o.danger ? 'btn--danger' : 'btn--primary'}" data-confirm>${esc(o.confirmText || 'Confirm')}</button>`,
        onClose: () => { if (!answered) resolve(false); },
      });
      m.el.querySelector('[data-confirm]').addEventListener('click', () => { answered = true; m.close(); resolve(true); });
    });
  }

  /* ---------------- Popovers (dropdowns) ---------------- */
  const openPops = new Set();
  /**
   * Attach a popover to an anchor. o: { anchor, wrap (positioned container),
   *  className, render(popEl) , onClose }
   */
  function openPopover(o) {
    closeAllPopovers();
    const pop = document.createElement('div');
    pop.className = `popover ${o.className || ''}`;
    o.wrap.appendChild(pop);
    o.render(pop);
    if (o.anchor) o.anchor.setAttribute('aria-expanded', 'true');
    const api = {
      el: pop,
      close() {
        if (!openPops.has(api)) return;
        openPops.delete(api);
        pop.remove();
        if (o.anchor) o.anchor.setAttribute('aria-expanded', 'false');
        if (o.onClose) o.onClose();
      },
    };
    openPops.add(api);
    api.wrap = o.wrap;
    return api;
  }
  function closeAllPopovers() { Array.from(openPops).forEach((p) => p.close()); }
  document.addEventListener('mousedown', (e) => {
    openPops.forEach((p) => { if (!p.wrap.contains(e.target)) p.close(); });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && openPops.size) {
      const anchors = Array.from(openPops).map((p) => p.wrap.querySelector('[aria-expanded]'));
      closeAllPopovers();
      if (anchors[0]) anchors[0].focus();
    }
  });

  /* ---------------- Date range picker ---------------- */
  /**
   * Preset rows + custom range behind a hairline.
   * value: { preset, from, to } ; onChange(value)
   */
  function dateRange(value, onChange, opts) {
    opts = opts || {};
    const wrap = document.createElement('div');
    wrap.className = 'daterange';
    let val = Object.assign({}, value);
    const label = () => App.logic.resolvePeriod(val).label;
    wrap.innerHTML = `<button type="button" class="btn daterange__btn" aria-haspopup="true" aria-expanded="false">
        ${icon('calendar', 'icon-sm')}<span class="daterange__label">${esc(label())}</span>${icon('chevronDown', 'icon-sm')}
      </button>`;
    const btn = wrap.querySelector('button');
    btn.addEventListener('click', () => {
      if (wrap.querySelector('.popover')) { closeAllPopovers(); return; }
      openPopover({
        anchor: btn, wrap, className: 'daterange__pop',
        render(pop) {
          pop.style.top = 'calc(100% + 6px)'; pop.style.left = '0'; pop.style.width = '260px';
          let presets = App.logic.PERIOD_PRESETS.filter((p) => !opts.exclude || !opts.exclude.includes(p.key));
          if (opts.future) presets = App.logic.FUTURE_PRESETS.concat(presets);
          const today = U.toISODate(new Date());
          const maxAttr = opts.future ? '' : ` max="${today}"`;
          pop.innerHTML = `<div role="listbox" aria-label="Date range presets">
            ${presets.map((p) => `<button type="button" role="option" aria-selected="${val.preset === p.key}" class="menu-item${val.preset === p.key ? ' is-selected' : ''}" data-preset="${p.key}">
              ${icon('check', 'check' + (val.preset === p.key ? '' : ' is-empty'))}${esc(p.label)}</button>`).join('')}
            </div>
            <div class="menu-sep"></div>
            <form class="daterange__custom" novalidate>
              <label class="field"><span class="field__label">From</span><input class="input" type="date" name="from"${maxAttr} value="${val.preset === 'custom' ? U.toISODate(val.from) : ''}"></label>
              <label class="field"><span class="field__label">To</span><input class="input" type="date" name="to"${maxAttr} value="${val.preset === 'custom' ? U.toISODate(val.to) : ''}"></label>
              <div class="daterange__error" hidden></div>
              <button class="btn btn--sm btn--primary" type="submit">Apply custom range</button>
            </form>`;
          pop.addEventListener('click', (e) => {
            const b = e.target.closest('[data-preset]');
            if (!b) return;
            val = { preset: b.dataset.preset };
            commit();
          });
          const form = pop.querySelector('form');
          form.addEventListener('submit', (e) => {
            e.preventDefault();
            const f = form.from.value; const t = form.to.value;
            const err = form.querySelector('.daterange__error');
            if (!f || !t) { err.textContent = 'Choose both a start and an end date.'; err.hidden = false; return; }
            if (f > t) { err.textContent = 'The start date must be on or before the end date.'; err.hidden = false; return; }
            val = { preset: 'custom', from: f, to: t };
            commit();
          });
          const sel = pop.querySelector('[aria-selected="true"]') || pop.querySelector('[data-preset]');
          if (sel) sel.focus();
        },
      });
    });
    function commit() {
      closeAllPopovers();
      wrap.querySelector('.daterange__label').textContent = label();
      onChange(Object.assign({}, val));
    }
    wrap.setValue = (v) => { val = Object.assign({}, v); wrap.querySelector('.daterange__label').textContent = label(); };
    /** Offer forward-looking presets and future custom dates (ETD / ETA filters). */
    wrap.setFuture = (on) => { opts.future = !!on; };
    return wrap;
  }

  /* ---------------- Segmented control ---------------- */
  function segmented(options, value, onChange, ariaLabel) {
    const el = document.createElement('div');
    el.className = 'segmented';
    el.setAttribute('role', 'group');
    if (ariaLabel) el.setAttribute('aria-label', ariaLabel);
    el.innerHTML = options.map((o) => `<button type="button" data-v="${esc(o.value)}" aria-pressed="${String(o.value) === String(value)}">${esc(o.label)}</button>`).join('');
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      U.qsa('button', el).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      onChange(b.dataset.v);
    });
    return el;
  }

  /* ---------------- Select ---------------- */
  function selectHtml(name, options, value, allLabel, aria) {
    return `<select class="select${value ? ' is-set' : ''}" name="${esc(name)}" aria-label="${esc(aria || allLabel)}">
      <option value="">${esc(allLabel)}</option>
      ${options.map((o) => {
        const v = typeof o === 'string' ? o : o.value;
        const l = typeof o === 'string' ? o : o.label;
        return `<option value="${esc(v)}"${String(v) === String(value || '') ? ' selected' : ''}>${esc(l)}</option>`;
      }).join('')}
    </select>`;
  }

  App.ui = {
    statusBadge, severityBadge, alertStatusBadge, docStatusBadge, modeChip,
    emptyState, kpiCard, toast,
    openModal, confirm: confirmDialog,
    openPopover, closeAllPopovers,
    dateRange, segmented, selectHtml,
  };
})(window.App);
