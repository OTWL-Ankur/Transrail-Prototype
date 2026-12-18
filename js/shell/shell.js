/* ==========================================================================
   shell.js — application shell
   Top bar (brand, page title, global search, date, notifications, account
   menu) and sidebar (navigation, collapse). Mobile: off-canvas nav.
   ========================================================================== */
window.App = window.App || {};

(function (App) {
  'use strict';

  const U = App.utils;
  const C = App.config;
  const esc = U.esc;
  const icon = (n, c) => App.icon(n, c);

  const NAV = [
    { key: 'dashboard', label: 'Dashboard', icon: 'dashboard', href: '#/dashboard' },
    { key: 'shipments', label: 'Shipments', icon: 'ship', href: '#/shipments' },
    { key: 'documents', label: 'Documents', icon: 'file', href: '#/documents' },
    { key: 'alerts', label: 'Alerts & Exceptions', icon: 'alert', href: '#/alerts' },
    { key: 'reports', label: 'Reports & Analytics', icon: 'chart', href: '#/reports' },
  ];

  let els = {};

  function loadUi() {
    try { return JSON.parse(localStorage.getItem(C.storage.ui)) || {}; } catch (e) { return {}; }
  }
  function saveUi(patch) {
    const ui = Object.assign(loadUi(), patch);
    try { localStorage.setItem(C.storage.ui, JSON.stringify(ui)); } catch (e) { /* ignore */ }
  }

  function render() {
    const b = C.brand;
    const app = document.getElementById('app');
    app.innerHTML = `
      <header class="topbar">
        <button type="button" class="icon-btn topbar__menu" data-action="toggle-nav" aria-label="Open navigation" aria-controls="sidebar" aria-expanded="false">${icon('menu')}</button>
        <a class="topbar__brand" href="#/dashboard" aria-label="${esc(b.portalName)} — dashboard">
          <img class="brand-logo" src="${esc(b.logo)}" alt="${esc(b.clientShort)}">
          <span class="brand-mark"><img src="${esc(b.mark)}" alt=""></span>
          <span class="brand-text"><strong>Export Logistics</strong><span>Shipment Portal</span></span>
        </a>
        <div class="topbar__main">
          <div class="topbar__title"><h1 id="page-title">Dashboard</h1><span class="topbar__crumb" id="page-crumb"></span></div>
          <div class="topbar__actions">
            <div class="gsearch" id="gsearch">
              <button class="icon-btn gsearch__toggle" data-action="open-search" aria-label="Search shipments">${icon('search')}</button>
              <div class="gsearch__field">
                ${icon('search', 'icon')}
                <input id="gsearch-input" type="search" autocomplete="off" spellcheck="false"
                  placeholder="Search shipment, project, container, DI/PO, invoice, B/L, AWB…"
                  aria-label="Search shipments by ID, project, consignee, container, DI or PO, invoice, B/L or AWB number"
                  role="combobox" aria-expanded="false" aria-controls="gsearch-results" aria-autocomplete="list">
                <button class="gsearch__clear hidden" data-action="clear-search" aria-label="Clear search">${icon('x', 'icon-sm')}</button>
                <span class="kbd" aria-hidden="true">/</span>
              </div>
            </div>
            <span class="topbar__divider"></span>
            <span class="topbar__date" title="Today">${icon('calendar', 'icon-sm')}<span>${esc(U.fmtDayLong(new Date()))}</span></span>
            <div class="notif-wrap" style="position:relative">
              <button class="icon-btn" id="notif-btn" data-action="toggle-notif" aria-haspopup="true" aria-expanded="false" aria-label="Notifications">
                ${icon('bell')}<span class="count-badge hidden" id="notif-count"></span>
              </button>
            </div>
            <span class="topbar__divider"></span>
            <div class="profile-wrap" style="position:relative">
              <button type="button" class="profile" id="profile-btn" data-action="toggle-profile" aria-haspopup="true" aria-expanded="false" aria-label="Account menu for ${esc(b.user.name)}">
                <span class="avatar" aria-hidden="true">${esc(b.user.initials)}</span>
                <span class="profile__text"><strong>${esc(b.user.name)}</strong><span>${esc(b.user.role)}</span></span>
                ${icon('chevronDown', 'icon-xs profile__chev')}
              </button>
            </div>
          </div>
        </div>
      </header>

      <aside class="sidebar" id="sidebar" aria-label="Main navigation">
        <div class="sidebar__mobile-head">
          <img class="brand-logo" src="${esc(b.logo)}" alt="${esc(b.clientShort)}">
          <span class="brand-text"><strong>Export Logistics</strong><span>Shipment Portal</span></span>
          <button class="icon-btn ml-auto" data-action="close-nav" aria-label="Close navigation" style="color:#cbd5e1">${icon('x')}</button>
        </div>
        <nav class="nav">
          <div class="nav__label">${esc(b.clientLegal)}</div>
          ${NAV.map((n) => `<a class="nav__item" href="${n.href}" data-nav="${n.key}" data-tip="${esc(n.label)}">
              ${icon(n.icon)}<span class="nav__text">${esc(n.label)}</span><span class="nav__pill hidden" data-pill="${n.key}"></span>
            </a>`).join('')}
        </nav>
        <div class="sidebar__footer">
          <div class="side-note"><span>Logistics partner</span><strong>${esc(b.forwarderName)}</strong></div>
          <button class="side-btn side-btn--collapse" data-action="collapse" data-tip="Expand sidebar" aria-label="Collapse sidebar">${icon('panelLeft')}<span>Collapse sidebar</span></button>
        </div>
      </aside>
      <div class="scrim" data-action="close-nav"></div>
      <main class="content" id="view" tabindex="-1"></main>`;

    els = {
      app,
      title: document.getElementById('page-title'),
      crumb: document.getElementById('page-crumb'),
      search: document.getElementById('gsearch'),
      input: document.getElementById('gsearch-input'),
      clear: app.querySelector('[data-action="clear-search"]'),
      notifBtn: document.getElementById('notif-btn'),
      notifCount: document.getElementById('notif-count'),
      menuBtn: app.querySelector('[data-action="toggle-nav"]'),
    };

    if (loadUi().collapsed) app.classList.add('is-collapsed');
    syncCollapseLabel();
    bind();
    updateCounts();
  }

  function syncCollapseLabel() {
    const btn = els.app.querySelector('[data-action="collapse"]');
    const collapsed = els.app.classList.contains('is-collapsed');
    btn.setAttribute('aria-label', collapsed ? 'Expand sidebar' : 'Collapse sidebar');
    btn.querySelector('span').textContent = collapsed ? 'Expand sidebar' : 'Collapse sidebar';
  }

  function setNavOpen(open) {
    els.app.classList.toggle('nav-open', open);
    if (els.menuBtn) els.menuBtn.setAttribute('aria-expanded', String(open));
    if (open) { const first = els.app.querySelector('.nav__item'); if (first) first.focus(); }
  }

  /* ---------------- Events ---------------- */
  function bind() {
    els.app.addEventListener('click', async (e) => {
      const a = e.target.closest('[data-action]');
      if (!a) return;
      const act = a.dataset.action;
      if (act === 'toggle-nav') setNavOpen(!els.app.classList.contains('nav-open'));
      if (act === 'close-nav') setNavOpen(false);
      if (act === 'collapse') {
        els.app.classList.toggle('is-collapsed');
        saveUi({ collapsed: els.app.classList.contains('is-collapsed') });
        syncCollapseLabel();
        setTimeout(() => window.dispatchEvent(new Event('resize')), 220);
      }
      if (act === 'toggle-profile') toggleProfile();
      if (act === 'restore-data') {
        App.ui.closeAllPopovers();
        const ok = await App.ui.confirm({
          title: 'Restore default data?',
          message: 'This clears the changes saved in this browser — alert status updates, document actions and read notifications — and reloads the shipment records as issued.',
          confirmText: 'Restore defaults',
          danger: true,
        });
        if (ok) {
          App.store.reset();
          setNavOpen(false);
          App.ui.toast('Saved changes cleared. Shipment records restored.');
          App.router.refresh();
        }
      }
      if (act === 'sign-out') {
        App.ui.closeAllPopovers();
        App.auth.signOut();
      }
      if (act === 'toggle-notif') toggleNotifications();
      if (act === 'open-search') { els.search.classList.add('is-open'); els.input.focus(); }
      if (act === 'clear-search') { els.input.value = ''; els.clear.classList.add('hidden'); els.input.focus(); App.ui.closeAllPopovers(); }
    });

    els.app.addEventListener('click', (e) => {
      if (e.target.closest('.nav__item')) setNavOpen(false);
    });

    // Global search
    let active = -1;
    let hits = [];
    const runSearch = U.debounce(() => {
      const q = els.input.value.trim();
      els.clear.classList.toggle('hidden', !q);
      if (q.length < 2) { App.ui.closeAllPopovers(); els.input.setAttribute('aria-expanded', 'false'); return; }
      hits = App.logic.searchShipments(q, 8);
      active = hits.length ? 0 : -1;
      showResults(q, hits, active);
    }, 120);
    els.input.addEventListener('input', runSearch);
    els.input.addEventListener('focus', () => { if (els.input.value.trim().length >= 2) runSearch(); });
    els.input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' && hits.length) { e.preventDefault(); active = (active + 1) % hits.length; highlight(active); }
      if (e.key === 'ArrowUp' && hits.length) { e.preventDefault(); active = (active - 1 + hits.length) % hits.length; highlight(active); }
      if (e.key === 'Enter') {
        e.preventDefault();
        const q = els.input.value.trim();
        if (q.length < 2) return;
        const list = App.logic.searchShipments(q, 8);
        const pickIdx = active >= 0 && active < list.length ? active : 0;
        if (list[pickIdx]) openShipment(list[pickIdx].shipment.shipmentId);
        else App.ui.toast(`No shipment matches "${q}".`, 'info');
      }
      if (e.key === 'Escape') { els.input.blur(); els.search.classList.remove('is-open'); }
    });
    els.input.addEventListener('blur', () => {
      setTimeout(() => { if (!els.search.contains(document.activeElement)) els.search.classList.remove('is-open'); }, 150);
    });

    document.addEventListener('keydown', (e) => {
      const tag = (e.target.tagName || '').toLowerCase();
      if (e.key === '/' && !['input', 'textarea', 'select'].includes(tag) && !e.target.isContentEditable && !document.querySelector('.modal-backdrop')) {
        e.preventDefault();
        els.search.classList.add('is-open');
        els.input.focus();
        els.input.select();
      }
    });

    App.store.on(() => updateCounts());
  }

  function openShipment(id) {
    App.ui.closeAllPopovers();
    els.input.value = '';
    els.clear.classList.add('hidden');
    els.input.blur();
    els.search.classList.remove('is-open');
    App.router.go(`/shipments/${encodeURIComponent(id)}`);
  }

  function highlightText(value, q) {
    const v = String(value);
    const nq = q.toLowerCase().replace(/[\s\-/]/g, '');
    // map normalized index back to original string positions
    const map = []; let norm = '';
    for (let i = 0; i < v.length; i++) { if (!/[\s\-/]/.test(v[i])) { map.push(i); norm += v[i].toLowerCase(); } }
    const p = norm.indexOf(nq);
    if (p < 0) return esc(v);
    const s = map[p]; const e = map[p + nq.length - 1] + 1;
    return `${esc(v.slice(0, s))}<mark>${esc(v.slice(s, e))}</mark>${esc(v.slice(e))}`;
  }

  function showResults(q, list, activeIdx) {
    const wrap = els.search;
    let pop = wrap.querySelector('.search-pop');
    if (!pop) {
      const api = App.ui.openPopover({ anchor: els.input, wrap, className: 'search-pop', render() {} });
      pop = api.el;
      pop.id = 'gsearch-results';
      pop.setAttribute('role', 'listbox');
      pop.addEventListener('mousedown', (e) => e.preventDefault());
      pop.addEventListener('click', (e) => {
        const b = e.target.closest('[data-ship]');
        if (b) openShipment(b.dataset.ship);
      });
    }
    els.input.setAttribute('aria-expanded', 'true');
    if (!list.length) {
      pop.innerHTML = `<div class="empty" style="padding:22px 12px">
        <div class="empty__title">No shipments match “${esc(q)}”</div>
        <div class="empty__text">Search by shipment ID, project, consignee, container number, DI or PO, invoice, B/L or AWB number.</div></div>`;
      return;
    }
    const total = App.logic.searchShipments(q).length;
    pop.innerHTML = `<div class="search-pop__head"><span>${total} matching shipment${total === 1 ? '' : 's'}${total > list.length ? ` · showing ${list.length}` : ''}</span><span>↑↓ to move · Enter to open</span></div>
      ${list.map((h, i) => {
        const s = h.shipment;
        return `<button type="button" role="option" id="gs-opt-${i}" class="search-hit${i === activeIdx ? ' is-active' : ''}" data-ship="${esc(s.shipmentId)}" aria-selected="${i === activeIdx}">
          <span class="search-hit__icon">${icon(C.MODES[s.mode].icon, 'icon-sm')}</span>
          <span style="min-width:0">
            <span class="search-hit__title">${h.field === 'Shipment ID' ? highlightText(s.shipmentId, q) : esc(s.shipmentId)} ${App.ui.statusBadge(s.currentStatus, { sm: true })}</span>
            <span class="search-hit__sub" style="display:block">${h.field === 'Project' ? highlightText(s.projectName, q) : esc(s.projectName)} · ${esc(s.destinationCity)}, ${esc(s.destinationCountry)}</span>
          </span>
          <span style="text-align:right">
            <span class="search-hit__field" style="display:block">${esc(h.field)}</span>
            ${h.field !== 'Shipment ID' && h.field !== 'Project' ? `<span class="search-hit__sub${h.field === 'Consignee' ? '' : ' mono'}">${highlightText(h.value, q)}</span>` : ''}
          </span>
        </button>`;
      }).join('')}`;
    if (activeIdx >= 0) els.input.setAttribute('aria-activedescendant', `gs-opt-${activeIdx}`);
  }

  function highlight(i) {
    U.qsa('.search-hit', els.search).forEach((b, k) => {
      b.classList.toggle('is-active', k === i);
      b.setAttribute('aria-selected', String(k === i));
      if (k === i) b.scrollIntoView({ block: 'nearest' });
    });
    els.input.setAttribute('aria-activedescendant', `gs-opt-${i}`);
  }

  /* ---------------- Notifications ---------------- */
  function toggleNotifications() {
    const wrap = els.notifBtn.parentElement;
    if (wrap.querySelector('.notif-pop')) { App.ui.closeAllPopovers(); return; }
    App.ui.openPopover({
      anchor: els.notifBtn, wrap, className: 'notif-pop',
      render(pop) { renderNotif(pop); },
    });
  }

  function renderNotif(pop) {
    const list = App.store.alerts.filter(App.logic.isUnresolved).sort((a, b) => b.createdAt - a.createdAt).slice(0, 12);
    const unread = App.store.unreadAlerts().length;
    pop.innerHTML = `<div class="notif-pop__head"><strong>Notifications</strong>
        <button class="btn btn--link btn--sm" data-mark-all ${unread ? '' : 'disabled'}>Mark all as read</button></div>
      <div class="notif-list">
        ${list.length ? list.map((a) => `<button type="button" class="notif${App.store.isUnread(a) ? ' is-unread' : ''}" data-alert="${esc(a.alertId)}">
            <span class="notif__dot" aria-hidden="true"></span>
            <span>
              <span class="notif__title">${esc(a.title)} · ${esc(a.shipmentId)}</span>
              <span class="notif__meta">${App.ui.severityBadge(a.severity)}<span>${esc(a.projectName)}</span><span>${esc(U.relTime(a.createdAt))}</span></span>
            </span>
          </button>`).join('') : App.ui.emptyState({ icon: 'bell', title: 'No open alerts', text: 'You are all caught up.' })}
      </div>
      <div class="notif-pop__foot"><a class="btn btn--ghost btn--sm" href="#/alerts?status=unresolved" data-view-all>View all open alerts ${icon('arrowRight', 'icon-xs')}</a></div>`;
    pop.querySelector('[data-mark-all]').addEventListener('click', () => {
      App.store.markAllRead();
      renderNotif(pop);
      App.ui.toast('All notifications marked as read.');
    });
    pop.addEventListener('click', (e) => {
      const b = e.target.closest('[data-alert]');
      if (b) {
        App.store.markRead(b.dataset.alert);
        App.ui.closeAllPopovers();
        App.router.go(`/alerts/${encodeURIComponent(b.dataset.alert)}`);
      }
      if (e.target.closest('[data-view-all]')) App.ui.closeAllPopovers();
    });
  }

  /* ---------------- Account menu ---------------- */
  function toggleProfile() {
    const btn = document.getElementById('profile-btn');
    const wrap = btn.parentElement;
    if (wrap.querySelector('.profile-pop')) { App.ui.closeAllPopovers(); return; }
    const b = C.brand;
    App.ui.openPopover({
      anchor: btn, wrap, className: 'profile-pop',
      render(pop) {
        const since = App.auth.signedInAt();
        pop.setAttribute('role', 'menu');
        pop.innerHTML = `<div class="profile-pop__head">
            <span class="avatar avatar--lg" aria-hidden="true">${esc(b.user.initials)}</span>
            <span style="min-width:0"><strong>${esc(b.user.name)}</strong><span>${esc(b.clientName)}</span><span class="mono">${esc(App.auth.userId())}</span></span>
          </div>
          <div class="profile-pop__meta">${since ? `Signed in ${esc(U.fmtDateTime(since))}` : ''}</div>
          <div class="profile-pop__list">
            <button type="button" role="menuitem" class="menu-item" data-action="restore-data">${icon('reset', 'icon-sm')}<span>Restore default data</span></button>
            <button type="button" role="menuitem" class="menu-item menu-item--danger" data-action="sign-out">${icon('logout', 'icon-sm')}<span>Sign out</span></button>
          </div>`;
      },
    });
  }

  /* ---------------- Counts & route sync ---------------- */
  function updateCounts() {
    if (!els.app) return;
    const unread = App.store.unreadAlerts().length;
    els.notifCount.textContent = unread > 99 ? '99+' : String(unread);
    els.notifCount.classList.toggle('hidden', unread === 0);
    els.notifBtn.setAttribute('aria-label', unread ? `Notifications, ${unread} unread` : 'Notifications');

    const k = App.logic.kpis(App.store.shipments);
    const pills = {
      shipments: { v: k.active, neutral: true, title: 'Active shipments' },
      documents: { v: k.docsPending, neutral: true, title: 'Documents pending now' },
      alerts: { v: k.openAlerts, neutral: false, title: 'Open alerts' },
    };
    U.qsa('[data-pill]', els.app).forEach((p) => {
      const d = pills[p.dataset.pill];
      if (!d || !d.v) { p.classList.add('hidden'); return; }
      p.textContent = d.v;
      p.title = d.title;
      p.classList.toggle('is-neutral', d.neutral);
      p.classList.remove('hidden');
    });
  }

  function onRoute(match) {
    const page = match.route.page;
    const meta = page.meta ? page.meta(match) : { title: page.title };
    els.title.textContent = meta.title || '';
    els.crumb.textContent = meta.crumb || '';
    document.title = `${meta.title} · ${C.brand.portalName}`;
    U.qsa('.nav__item', els.app).forEach((a) => {
      const on = a.dataset.nav === page.nav;
      a.classList.toggle('is-active', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    setNavOpen(false);
    updateCounts();
  }

  App.shell = { render, onRoute, updateCounts };
})(window.App);
