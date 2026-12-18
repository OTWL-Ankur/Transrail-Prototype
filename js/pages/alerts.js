/* ==========================================================================
   pages/alerts.js — Module 4: Alerts & exception management

   #/alerts        all alerts: summary tiles, search, filters (status view,
                   severity, category, alert type, project, shipment, raised
                   date), sortable table with Project next to Shipment,
                   quick status action, CSV export
   #/alerts/:id    one alert: details, impact, required action, related
                   shipment, status actions (Acknowledge, In Progress,
                   Resolve, Close, Reopen) with history — kept in localStorage
   ========================================================================== */
window.App = window.App || {};
App.pages = App.pages || {};

(function (App) {
  'use strict';

  const U = App.utils;
  const C = App.config;
  const L = App.logic;
  const esc = U.esc;
  const icon = (n, c) => App.icon(n, c);
  const PAGE = 25;
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const dt = (v) => (v ? U.fmtDateTime(v) : '—');

  /** Allowed status changes. */
  const NEXT = {
    Open: ['Acknowledged', 'In Progress', 'Resolved'],
    Acknowledged: ['In Progress', 'Resolved'],
    'In Progress': ['Resolved'],
    Resolved: ['Closed', 'Open'],
    Closed: ['Open'],
  };
  const ACTION = {
    Acknowledged: { label: 'Acknowledge', icon: 'check', done: 'acknowledged' },
    'In Progress': { label: 'Mark in progress', icon: 'activity', done: 'marked in progress' },
    Resolved: { label: 'Mark resolved', icon: 'checkCircle', done: 'resolved' },
    Closed: { label: 'Close alert', icon: 'xCircle', done: 'closed' },
    Open: { label: 'Reopen alert', icon: 'reset', done: 'reopened' },
  };
  /** The one button offered in the list for each status. */
  const QUICK_LABEL = { Acknowledged: 'Acknowledge', 'In Progress': 'Start', Resolved: 'Resolve', Closed: 'Close', Open: 'Reopen' };
  const QUICK = { Open: 'Acknowledged', Acknowledged: 'In Progress', 'In Progress': 'Resolved', Resolved: 'Closed', Closed: null };
  const VIEWS = [['open', 'Open'], ['resolved', 'Resolved'], ['closed', 'Closed'], ['all', 'All']];
  const inView = (a, v) => (v === 'open' ? L.isUnresolved(a) : v === 'resolved' ? a.status === 'Resolved' : v === 'closed' ? a.status === 'Closed' : true);
  const SORTS = {
    id: (a) => a.alertId,
    severity: (a) => C.SEVERITY_RANK[a.severity],
    date: (a) => +a.createdAt,
    status: (a) => C.ALERT_STATUSES.indexOf(a.status),
    shipment: (a) => a.shipmentId,
    project: (a) => a.projectName,
  };

  /* ---------------- Status change dialog ---------------- */
  function changeStatus(alertId, to) {
    const a = App.store.alert(alertId);
    if (!a || !(NEXT[a.status] || []).includes(to)) return;
    const act = ACTION[to];
    const m = App.ui.openModal({
      title: act.label, sub: `${a.alertId} · ${a.title} · ${a.shipmentId}`, size: 'sm',
      body: `<form id="st-form" novalidate>
          <p class="al-change">${App.ui.alertStatusBadge(a.status)}${icon('arrowRight', 'icon-sm')}${App.ui.alertStatusBadge(to)}</p>
          <label class="field"><span class="field__label">Note <em>(optional)</em></span>
            <textarea class="input doc-textarea" name="note" rows="3" maxlength="240" data-autofocus placeholder="${to === 'Resolved' ? 'e.g. Corrected CoC received and submitted to customs' : to === 'Open' ? 'Why is this alert reopened?' : 'Add a short note for the status history'}"></textarea></label>
        </form>`,
      footer: `<button type="button" class="btn" data-modal-close>Cancel</button><button type="submit" form="st-form" class="btn btn--primary">${icon(act.icon, 'icon-sm')}${esc(act.label)}</button>`,
    });
    m.el.querySelector('#st-form').addEventListener('submit', (e) => {
      e.preventDefault();
      App.store.setAlertStatus(a.alertId, to, e.target.note.value.trim());
      m.close();
      App.ui.toast(`${a.alertId} ${act.done}.`);
    });
  }

  /* ================================================================== */
  /* List                                                                */
  /* ================================================================== */
  const list = { st: null, unsub: null, dr: null };

  function readState(q) {
    const view = q.view && VIEWS.some(([k]) => k === q.view) ? q.view
      : q.status === 'unresolved' ? 'open' : (q.status && C.ALERT_STATUSES.includes(q.status) ? 'all' : 'open');
    const sort = SORTS[q.sort] ? q.sort : 'default';
    return {
      view, q: q.q || '', astatus: C.ALERT_STATUSES.includes(q.status) ? q.status : '',
      severity: C.SEVERITIES.includes(q.severity) ? q.severity : '', category: C.ALERT_CATEGORIES.includes(q.category) ? q.category : '',
      type: q.type || '', customer: q.customer || '', shipment: q.shipment || '',
      raised: q.raised ? { preset: q.raised, from: q.rfrom, to: q.rto } : { preset: 'all' },
      sort, dir: q.dir === 'asc' ? 'asc' : 'desc', page: Math.max(1, parseInt(q.page, 10) || 1),
      scope: { period: q.period ? { preset: q.period, from: q.from, to: q.to } : null, mode: q.mode || '', country: q.country || '', shipStatus: q.shipStatus || '' },
    };
  }
  function toQuery(st) {
    const q = { view: st.view };
    if (st.q) q.q = st.q;
    if (st.astatus) q.status = st.astatus;
    ['severity', 'category', 'type', 'customer', 'shipment'].forEach((k) => { if (st[k]) q[k] = st[k]; });
    if (st.raised.preset !== 'all') { q.raised = st.raised.preset; if (st.raised.preset === 'custom') { q.rfrom = st.raised.from; q.rto = st.raised.to; } }
    if (st.sort !== 'default') { q.sort = st.sort; q.dir = st.dir; }
    if (st.page > 1) q.page = String(st.page);
    const sc = st.scope;
    if (sc.period) { q.period = sc.period.preset; if (sc.period.preset === 'custom') { q.from = sc.period.from; q.to = sc.period.to; } }
    ['mode', 'country', 'shipStatus'].forEach((k) => { if (sc[k]) q[k] = sc[k]; });
    return q;
  }
  const hasScope = (st) => !!(st.scope.period || st.scope.mode || st.scope.country || st.scope.shipStatus);
  const hasFilters = (st) => !!(st.q || st.astatus || st.severity || st.category || st.type || st.customer || st.shipment || st.raised.preset !== 'all' || hasScope(st));

  /** Alerts matching everything except the status view. */
  function baseAlerts(st) {
    const ships = hasScope(st) ? new Set(L.filterShipments(App.store.shipments, {
      period: st.scope.period || undefined, mode: st.scope.mode, country: st.scope.country, status: st.scope.shipStatus,
    }).map((s) => s.shipmentId)) : null;
    const raised = L.resolvePeriod(st.raised);
    const tokens = st.q.toLowerCase().split(/\s+/).filter(Boolean);
    const customerOf = new Map(App.store.shipments.map((s) => [s.shipmentId, s.customerCode]));
    return App.store.alerts.filter((a) => {
      if (ships && !ships.has(a.shipmentId)) return false;
      if (st.astatus && a.status !== st.astatus) return false;
      if (st.severity && a.severity !== st.severity) return false;
      if (st.category && a.category !== st.category) return false;
      if (st.type && a.title !== st.type) return false;
      if (st.shipment && a.shipmentId !== st.shipment) return false;
      if (st.customer && customerOf.get(a.shipmentId) !== st.customer) return false;
      if (raised.from && a.createdAt < raised.from) return false;
      if (raised.to && a.createdAt > raised.to) return false;
      if (tokens.length) {
        const hay = `${a.alertId} ${a.title} ${a.category} ${a.shipmentId} ${a.projectName} ${a.customerName} ${a.description} ${a.responsibleParty}`.toLowerCase();
        if (!tokens.every((t) => hay.includes(t))) return false;
      }
      return true;
    });
  }
  function sortList(arr, st) {
    if (st.sort === 'default') return arr.slice().sort(L.alertSort);
    const get = SORTS[st.sort];
    const sign = st.dir === 'asc' ? 1 : -1;
    return arr.slice().sort((a, b) => {
      const x = get(a); const y = get(b);
      return (typeof x === 'string' ? x.localeCompare(y, 'en', { numeric: true }) : x - y) * sign || b.createdAt - a.createdAt;
    });
  }

  function th(key, label, st) {
    const on = st.sort === key;
    return `<th scope="col" aria-sort="${on ? (st.dir === 'asc' ? 'ascending' : 'descending') : 'none'}"><button type="button" class="th-sort" data-sort="${key}">${esc(label)}${icon(on ? (st.dir === 'asc' ? 'sortUp' : 'sortDown') : 'sort', 'icon-xs')}</button></th>`;
  }

  function rowHtml(a) {
    const s = App.store.shipment(a.shipmentId);
    const quick = QUICK[a.status];
    const critOpen = a.severity === 'Critical' && L.isUnresolved(a);
    return `<tr class="is-clickable al-row al-row--${a.severity.toLowerCase()}${critOpen ? ' is-critical' : ''}${L.isUnresolved(a) ? '' : ' is-done'}" tabindex="0" data-alert="${esc(a.alertId)}">
      <td class="nowrap"><a class="id-link" href="#/alerts/${encodeURIComponent(a.alertId)}" tabindex="-1">${esc(a.alertId)}</a>${App.store.isUnread(a) ? '<span class="al-new">New</span>' : ''}</td>
      <td class="al-what"><span class="al-type">${esc(a.title)}</span><span class="al-catline">${esc(a.category)}</span><span class="al-desc" title="${esc(a.description)}">${esc(a.description)}</span></td>
      <td>${App.ui.severityBadge(a.severity)}</td>
      <td class="nowrap"><a class="id-link" href="#/shipments/${encodeURIComponent(a.shipmentId)}">${esc(a.shipmentId)}</a>${s ? `<span class="cell-sub">${esc(s.modeLabel)}</span>` : ''}</td>
      <td class="al-proj"><span class="al-project">${esc(a.projectName)}</span></td>
      <td class="nowrap">${esc(U.fmtDate(a.createdAt))}<span class="cell-sub" title="${esc(U.relTime(a.createdAt))}">${esc(U.fmtTime(a.createdAt))}</span></td>
      <td class="al-st">${App.ui.alertStatusBadge(a.status)}<span class="al-party" title="Responsible party">${esc(a.responsibleParty)}</span></td>
      <td class="c-actions nowrap"><span class="row-actions">
        <a class="btn btn--sm" href="#/alerts/${encodeURIComponent(a.alertId)}">View</a>
        ${quick ? `<button type="button" class="btn btn--sm${a.status === 'Open' ? ' btn--primary' : ''}" data-quick="${esc(a.alertId)}" data-to="${esc(quick)}">${esc(QUICK_LABEL[quick])}</button>`
          : `<button type="button" class="btn btn--sm" data-quick="${esc(a.alertId)}" data-to="Open">Reopen</button>`}
      </span></td>
    </tr>`;
  }

  function renderList(el, route) {
    const st = readState(route.query);
    list.st = st;
    const projects = Object.values(App.master.customers).map((c) => ({ value: c.code, label: c.project })).sort((a, b) => a.label.localeCompare(b.label));
    const types = U.uniq(App.store.alerts.map((a) => a.title)).sort();
    el.innerHTML = `
      <div class="page-head"><div><h2 class="page-head__title">Alerts &amp; Exceptions</h2>
        <div class="page-head__sub">Delays, documentation, customs and port issues on ${esc(C.brand.clientShort)} shipments — critical open alerts first</div></div>
        <div class="page-head__actions"><button type="button" class="btn" data-act="export">${icon('download', 'icon-sm')}Export CSV</button></div></div>
      <div class="doc-stats" id="al-stats"></div>
      <div class="list-toolbar">
        <div class="list-search">${icon('search', 'icon')}<input id="al-q" type="search" autocomplete="off" value="${esc(st.q)}" placeholder="Search alert ID, type, shipment, project, description…" aria-label="Search alerts"></div>
        <div class="segmented view-seg" role="group" aria-label="Alerts to show">${VIEWS.map(([k, l]) => `<button type="button" data-view="${k}" aria-pressed="${st.view === k}">${l} <span class="seg-count" data-vc="${k}"></span></button>`).join('')}</div>
        <button type="button" class="btn btn--ghost btn--sm" data-act="clear">${icon('x', 'icon-sm')}Clear filters</button>
      </div>
      <div class="filterbar" id="al-filters" role="search" aria-label="Alert filters">
        <span class="filterbar__label">${icon('filter', 'icon-sm')}Filters</span>
        ${App.ui.selectHtml('severity', C.SEVERITIES, st.severity, 'All severities', 'Severity')}
        ${App.ui.selectHtml('category', C.ALERT_CATEGORIES, st.category, 'All categories', 'Alert category')}
        ${App.ui.selectHtml('type', types, st.type, 'All alert types', 'Alert type')}
        ${App.ui.selectHtml('astatus', C.ALERT_STATUSES, st.astatus, 'Any status', 'Alert status')}
        ${App.ui.selectHtml('customer', projects, st.customer, 'All projects', 'Project')}
        <span class="al-raised"><span class="al-raised__label">Raised</span><span id="al-period"></span></span>
      </div>
      <div class="applied hidden" id="al-applied"></div>
      <section class="card ship-card"><div class="card__head"><div><h3 class="card__title" id="al-count"></h3><div class="card__sub" id="al-sub"></div></div></div>
        <div class="table-wrap" id="al-wrap"></div><div class="card__foot pager" id="al-pager"></div></section>`;

    list.dr = App.ui.dateRange(st.raised, (v) => { st.raised = v; st.page = 1; update(); });
    el.querySelector('#al-period').replaceWith(list.dr);

    const update = () => {
      if (!el.isConnected) return;
      App.router.setQuery(toQuery(st));
      const base = baseAlerts(st);
      const open = App.store.alerts.filter(L.isUnresolved);
      const weekAgo = U.addDays(new Date(), -7);
      const resolved7 = App.store.alerts.filter((a) => (a.status === 'Resolved' || a.status === 'Closed') && a.statusHistory.some((h) => h.status === 'Resolved' && h.at >= weekAgo)).length;
      el.querySelector('#al-stats').innerHTML = [
        ['crit', 'alert', 'Critical open', open.filter((a) => a.severity === 'Critical').length, 'need immediate attention', 'bad'],
        ['new', 'bell', 'Not yet acknowledged', open.filter((a) => a.status === 'Open').length, `of ${open.length} open alerts`, 'warn'],
        ['progress', 'activity', 'In progress', open.filter((a) => a.status === 'In Progress').length, 'being worked on', 'info'],
        ['resolved', 'checkCircle', 'Resolved in last 7 days', resolved7, 'resolved or closed', 'ok'],
      ].map(([k, ic, l, n, sub, tone]) => `<button type="button" class="doc-stat doc-stat--${tone}" data-stat="${k}"><span class="doc-stat__icon">${icon(ic, 'icon-sm')}</span>
          <span class="doc-stat__label">${esc(l)}</span><b>${n}</b><small>${esc(sub)}</small></button>`).join('');
      VIEWS.forEach(([k]) => { const c = el.querySelector(`[data-vc="${k}"]`); if (c) c.textContent = base.filter((a) => inView(a, k)).length; });
      U.qsa('[data-view]', el).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === st.view)));
      el.querySelector('[data-act="clear"]').disabled = !hasFilters(st);

      const chips = [];
      if (st.shipment) chips.push(['shipment', `Shipment ${st.shipment}`]);
      if (st.scope.period) chips.push(['period', `Shipments: ${L.resolvePeriod(st.scope.period).label}`]);
      if (st.scope.mode) chips.push(['mode', C.MODES[st.scope.mode] ? C.MODES[st.scope.mode].label : st.scope.mode]);
      if (st.scope.country) chips.push(['country', st.scope.country]);
      if (st.scope.shipStatus) chips.push(['shipStatus', `Shipment status: ${st.scope.shipStatus}`]);
      const ap = el.querySelector('#al-applied');
      ap.classList.toggle('hidden', !chips.length);
      ap.innerHTML = chips.length ? `<span class="applied__label">Showing alerts for:</span>${chips.map(([k, l]) => `<span class="chip chip--removable">${esc(l)}<button type="button" data-unset="${k}" aria-label="Remove ${esc(l)}">${icon('x', 'icon-xs')}</button></span>`).join('')}` : '';

      const rows = sortList(base.filter((a) => inView(a, st.view)), st);
      const pages = Math.max(1, Math.ceil(rows.length / PAGE));
      if (st.page > pages) st.page = pages;
      const crit = rows.filter((a) => a.severity === 'Critical' && L.isUnresolved(a)).length;
      el.querySelector('#al-count').textContent = plural(rows.length, 'alert');
      el.querySelector('#al-sub').textContent = st.sort === 'default' ? `Sorted by severity, status and date${crit ? ` · ${crit} critical open` : ''}` : 'Click a column title to change the order';
      el.querySelector('#al-wrap').innerHTML = rows.length ? `<table class="table al-table"><thead><tr>
          ${th('id', 'Alert ID', st)}<th scope="col">Alert type &amp; description</th>${th('severity', 'Severity', st)}${th('shipment', 'Shipment', st)}${th('project', 'Project', st)}
          ${th('date', 'Alert date', st)}${th('status', 'Status / Responsible', st)}<th scope="col" class="c-actions">Actions</th>
        </tr></thead><tbody>${rows.slice((st.page - 1) * PAGE, st.page * PAGE).map(rowHtml).join('')}</tbody></table>`
        : App.ui.emptyState({ icon: st.view === 'open' ? 'checkCircle' : 'search', title: st.view === 'open' ? 'No open alerts' : 'No alerts match', text: hasFilters(st) ? 'Try another view or clear the filters.' : 'There are no alerts in this view.' });
      const from = rows.length ? (st.page - 1) * PAGE + 1 : 0;
      el.querySelector('#al-pager').innerHTML = `<span class="pager__info">Showing <b>${from}–${Math.min(rows.length, st.page * PAGE)}</b> of <b>${rows.length}</b></span>
        <nav class="pager__nav" aria-label="Pagination">
          <button type="button" class="btn btn--sm" data-page="${st.page - 1}" ${st.page <= 1 ? 'disabled' : ''}>${icon('chevronLeft', 'icon-sm')}<span class="pager__word">Previous</span></button>
          <span class="pager__info">Page ${st.page} of ${pages}</span>
          <button type="button" class="btn btn--sm" data-page="${st.page + 1}" ${st.page >= pages ? 'disabled' : ''}><span class="pager__word">Next</span>${icon('chevronRight', 'icon-sm')}</button></nav>`;
    };

    const q = el.querySelector('#al-q');
    q.addEventListener('input', U.debounce(() => { st.q = q.value.trim(); st.page = 1; update(); }, 180));
    el.querySelector('#al-filters').addEventListener('change', (e) => {
      const s = e.target.closest('select');
      if (!s) return;
      st[s.name] = s.value; s.classList.toggle('is-set', !!s.value);
      if (s.name === 'astatus' && s.value) st.view = 'all';
      st.page = 1; update();
    });
    el.addEventListener('click', (e) => {
      const t = e.target;
      const quick = t.closest('[data-quick]');
      if (quick) { changeStatus(quick.dataset.quick, quick.dataset.to); return; }
      const v = t.closest('[data-view]');
      if (v) { st.view = v.dataset.view; st.page = 1; update(); return; }
      const stat = t.closest('[data-stat]');
      if (stat) {
        const k = stat.dataset.stat;
        Object.assign(st, { severity: '', astatus: '', page: 1 });
        if (k === 'crit') { st.view = 'open'; st.severity = 'Critical'; }
        if (k === 'new') { st.view = 'all'; st.astatus = 'Open'; }
        if (k === 'progress') { st.view = 'all'; st.astatus = 'In Progress'; }
        if (k === 'resolved') { st.view = 'resolved'; }
        el.querySelector('select[name=severity]').value = st.severity;
        el.querySelector('select[name=astatus]').value = st.astatus;
        U.qsa('#al-filters select', el).forEach((x) => x.classList.toggle('is-set', !!x.value));
        update(); return;
      }
      const srt = t.closest('[data-sort]');
      if (srt) {
        const k = srt.dataset.sort;
        if (st.sort === k) st.dir = st.dir === 'asc' ? 'desc' : 'asc'; else { st.sort = k; st.dir = k === 'date' || k === 'id' ? 'desc' : 'asc'; }
        update(); return;
      }
      if (t.closest('[data-act="clear"]')) {
        Object.assign(st, { q: '', astatus: '', severity: '', category: '', type: '', customer: '', shipment: '', raised: { preset: 'all' }, page: 1, sort: 'default', scope: { period: null, mode: '', country: '', shipStatus: '' } });
        q.value = ''; list.dr.setValue(st.raised);
        U.qsa('#al-filters select', el).forEach((x) => { x.value = ''; x.classList.remove('is-set'); });
        update(); App.ui.toast('Alert filters cleared.', 'info'); return;
      }
      if (t.closest('[data-act="export"]')) { exportCsv(sortList(baseAlerts(st).filter((a) => inView(a, st.view)), st)); return; }
      const un = t.closest('[data-unset]');
      if (un) { const k = un.dataset.unset; if (k === 'shipment') st.shipment = ''; else st.scope[k] = k === 'period' ? null : ''; st.page = 1; update(); return; }
      const pg = t.closest('[data-page]');
      if (pg && !pg.disabled) { st.page = Number(pg.dataset.page); update(); el.querySelector('.ship-card').scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
      if (t.closest('a, button, select, input')) return;
      const tr = t.closest('tr[data-alert]');
      if (tr) App.router.go(`/alerts/${encodeURIComponent(tr.dataset.alert)}`);
    });
    el.addEventListener('keydown', (e) => {
      const tr = e.target.closest('tr[data-alert]');
      if (tr && e.target === tr && e.key === 'Enter') App.router.go(`/alerts/${encodeURIComponent(tr.dataset.alert)}`);
    });
    list.unsub = App.store.on(() => update());
    update();
  }

  function exportCsv(rows) {
    if (!rows.length) { App.ui.toast('There are no alerts to export with the current filters.', 'info'); return; }
    const head = ['Alert ID', 'Alert Type', 'Category', 'Severity', 'Shipment ID', 'Project', 'Consignee', 'Description', 'Reason', 'Operational Impact', 'Required Action', 'Alert Date', 'Responsible Party', 'Status', 'Last Status Change'];
    const data = rows.map((a) => {
      const last = a.statusHistory[a.statusHistory.length - 1];
      return [a.alertId, a.title, a.category, a.severity, a.shipmentId, a.projectName, a.customerName, a.description, a.reason, a.impact, a.requiredAction, U.fmtDateTime(a.createdAt), a.responsibleParty, a.status, U.fmtDateTime(last.at)];
    });
    U.downloadFile(`transrail-alerts-${U.fileStamp()}.csv`, U.toCsv([head].concat(data)));
    App.ui.toast(`Exported ${plural(rows.length, 'alert')} to CSV.`);
  }

  /* ================================================================== */
  /* Details                                                             */
  /* ================================================================== */
  const detail = { unsub: null };

  function renderDetail(el, route) {
    const id = route.params.id;
    const draw = () => {
      if (!el.isConnected) return;
      const a = App.store.alert(id);
      if (!a) {
        el.innerHTML = `<div class="card">${App.ui.emptyState({ icon: 'search', title: `Alert ${id} was not found`, actionHtml: '<a class="btn btn--primary" href="#/alerts">All alerts</a>' })}</div>`;
        return;
      }
      const s = App.store.shipment(a.shipmentId);
      const sid = encodeURIComponent(a.shipmentId);
      const steps = ['Open', 'Acknowledged', 'In Progress', 'Resolved', 'Closed'];
      const cur = steps.indexOf(a.status);
      const doc = a.docType ? App.store.docsOf(a.shipmentId).find((d) => d.type === a.docType && !d.extra) : null;
      const others = App.store.alertsOf(a.shipmentId).filter((x) => x.alertId !== a.alertId).sort(L.alertSort);
      const actions = (NEXT[a.status] || []).map((to) => `<button type="button" class="btn${to === QUICK[a.status] || (to === 'Open' && a.status === 'Closed') ? ' btn--primary' : ''}" data-to="${esc(to)}">${icon(ACTION[to].icon, 'icon-sm')}${esc(ACTION[to].label)}</button>`).join('');
      const eta = s ? (s.actualArrivalDate || s.revisedETA || s.plannedETA) : null;
      el.innerHTML = `
        <div class="sd-crumbs"><a href="#/alerts" data-back>${icon('arrowLeft', 'icon-xs')}Alerts &amp; Exceptions</a><span>/</span><span>${esc(a.alertId)}</span></div>
        <section class="card al-hero al-hero--${a.severity.toLowerCase()}">
          <div class="al-hero__top">
            <span class="al-hero__icon">${icon('alert')}</span>
            <div class="al-hero__title">
              <div class="al-hero__tags">${App.ui.severityBadge(a.severity)}<span class="al-cat">${esc(a.category)}</span>${App.ui.alertStatusBadge(a.status)}</div>
              <h2>${esc(a.title)}</h2>
              <p><span class="mono">${esc(a.alertId)}</span> · raised ${esc(dt(a.createdAt))} (${esc(U.relTime(a.createdAt))}) · <a href="#/shipments/${sid}">${esc(a.shipmentId)}</a> · ${esc(a.projectName)}</p>
            </div>
          </div>
          <ol class="al-steps" aria-label="Alert status">${steps.map((x, i) => `<li class="${i < cur ? 'is-done' : i === cur ? 'is-current' : ''}"><span>${i < cur ? icon('check', 'icon-xs') : i + 1}</span>${esc(x)}</li>`).join('')}</ol>
          <div class="al-actions">${actions}</div>
        </section>
        <div class="sd-grid">
          <div class="sd-col">
            <section class="card"><div class="card__head"><div><h3 class="card__title">Alert details</h3></div></div>
              <div class="card__body al-blocks">
                <div class="al-block"><h4>${icon('info', 'icon-sm')}Description</h4><p>${esc(a.description)}</p></div>
                <div class="al-block"><h4>${icon('search', 'icon-sm')}Reason for alert</h4><p>${esc(a.reason)}</p></div>
                <div class="al-block al-block--impact"><h4>${icon('alert', 'icon-sm')}Potential operational impact</h4><p>${esc(a.impact)}</p></div>
                <div class="al-block al-block--action"><h4>${icon('checkCircle', 'icon-sm')}Required action</h4><p>${esc(a.requiredAction)}</p></div>
                <dl class="sd-kv">
                  <div class="sd-kv__item"><dt>Alert ID</dt><dd class="mono">${esc(a.alertId)}</dd></div>
                  <div class="sd-kv__item"><dt>Alert type</dt><dd>${esc(a.title)}</dd></div>
                  <div class="sd-kv__item"><dt>Severity</dt><dd>${App.ui.severityBadge(a.severity)}</dd></div>
                  <div class="sd-kv__item"><dt>Current status</dt><dd>${App.ui.alertStatusBadge(a.status)}</dd></div>
                  <div class="sd-kv__item"><dt>Date and time</dt><dd>${esc(dt(a.createdAt))}</dd></div>
                  <div class="sd-kv__item"><dt>Responsible party</dt><dd>${esc(a.responsibleParty)}</dd></div>
                </dl>
                ${doc ? `<div class="al-doc">${icon('file', 'icon-sm')}<div><b>${esc(doc.title)}</b> · ${App.ui.docStatusBadge(doc.status)}<small>This alert concerns a shipment document.</small></div>
                  <a class="btn btn--sm btn--primary" href="#/documents/${sid}">${icon('file', 'icon-sm')}Open shipment documents</a></div>` : ''}
              </div></section>
            <section class="card"><div class="card__head"><div><h3 class="card__title">Status history</h3><div class="card__sub">${plural(a.statusHistory.length, 'change')}, latest first</div></div></div>
              <div class="card__body"><ol class="al-history">${a.statusHistory.slice().reverse().map((h) => `<li>
                ${App.ui.alertStatusBadge(h.status)}<div><b>${esc(dt(h.at))}</b><span>${esc(h.by)}</span>${h.note ? `<p>${esc(h.note)}</p>` : ''}</div></li>`).join('')}</ol></div></section>
          </div>
          <div class="sd-col">
            ${s ? `<section class="card"><div class="card__head"><div><h3 class="card__title">Related shipment</h3><div class="card__sub">${esc(s.shipmentType)}</div></div>
                <div class="card__actions"><a class="btn btn--sm" href="#/shipments/${sid}">Open shipment</a></div></div>
              <div class="card__body">
                <div class="al-ship">${icon(C.MODES[s.mode].icon)}<div><a class="id-link" href="#/shipments/${sid}">${esc(s.shipmentId)}</a> ${App.ui.statusBadge(s.currentStatus, { sm: true })}
                  <b>${esc(s.projectName)}</b><span class="al-ship__sub">${esc(s.customerName)}</span></div></div>
                <dl class="doc-meta">
                  <div><dt>Route</dt><dd>${esc(s.route[0].short)} → ${esc(s.route[s.route.length - 1].short)}, ${esc(s.destinationCountry)}</dd></div>
                  <div><dt>Cargo</dt><dd>${esc(s.cargoDescription)}</dd></div>
                  <div><dt>Reference</dt><dd class="mono">${esc(App.shipmentTools.transportRef(s).main)}</dd></div>
                  <div><dt>DI / PO</dt><dd class="mono">${esc(s.purchaseOrderNumber)}</dd></div>
                  <div><dt>Location</dt><dd>${esc(s.currentLocation)}</dd></div>
                  <div><dt>ETA</dt><dd class="${s.revisedETA && !s.actualArrivalDate ? 'txt-late' : ''}">${esc(U.fmtDate(eta))}${s.revisedETA && !s.actualArrivalDate ? `<small>planned ${esc(U.fmtDate(s.plannedETA))}</small>` : ''}</dd></div>
                  <div><dt>Delay</dt><dd>${s.delayDays ? `${plural(s.delayDays, 'day')}${s.delayReason ? ` · ${esc(s.delayReason)}` : ''}` : 'On plan'}</dd></div>
                </dl>
                <div class="al-ship__links"><a href="#/shipments/${sid}?tab=tracking">${icon('activity', 'icon-xs')}Tracking timeline</a><a href="#/documents/${sid}">${icon('file', 'icon-xs')}Documents</a></div>
              </div></section>` : ''}
            <section class="card"><div class="card__head"><div><h3 class="card__title">Other alerts on this shipment</h3><div class="card__sub">${others.length ? plural(others.length, 'alert') : 'None'}</div></div></div>
              ${others.length ? `<ul class="sd-alerts al-others">${others.map((x) => `<li><a href="#/alerts/${encodeURIComponent(x.alertId)}">${App.ui.severityBadge(x.severity)}<span class="sd-alerts__title">${esc(x.title)}</span><span class="sd-alerts__meta">${esc(x.status)} · ${esc(U.fmtShort(x.createdAt))}</span></a></li>`).join('')}</ul>`
                : '<div class="card__body"><p class="sd-muted" style="margin:0">No other alerts.</p></div>'}</section>
          </div>
        </div>`;
    };
    App.store.markRead(id);
    draw();
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-to]');
      if (b) { changeStatus(id, b.dataset.to); return; }
      const back = e.target.closest('[data-back]');
      if (back) { e.preventDefault(); App.router.back('/alerts'); }
    });
    detail.unsub = App.store.on(() => draw());
  }

  App.alertTools = { changeStatus };

  App.pages.alerts = {
    nav: 'alerts',
    meta() { return { title: 'Alerts & Exceptions', crumb: 'Exception management' }; },
    render: renderList,
    destroy() { if (list.unsub) list.unsub(); list.unsub = null; },
  };
  App.pages.alertDetail = {
    nav: 'alerts',
    meta(m) { const a = App.store.alert(m.params.id); return { title: m.params.id, crumb: a ? `Alerts › ${a.title}` : 'Alerts › Alert details' }; },
    render: renderDetail,
    destroy() { if (detail.unsub) detail.unsub(); detail.unsub = null; },
  };
})(window.App);
