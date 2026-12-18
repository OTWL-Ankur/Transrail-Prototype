/* ==========================================================================
   pages/shipments.js — Module 2: Shipment listing

   One data table of export shipments with search, filters, sorting,
   pagination, column chooser and CSV export. Every filter lives in the URL
   (#/shipments?view=active&mode=FCL…), so dashboard drill-downs land here
   pre-filtered and the browser Back button restores the previous view.
   Phones get a card layout of the same rows.
   ========================================================================== */
window.App = window.App || {};
App.pages = App.pages || {};

(function (App) {
  'use strict';

  const U = App.utils;
  const C = App.config;
  const L = App.logic;
  const M = App.master;
  const esc = U.esc;
  const icon = (n, c) => App.icon(n, c);

  const PAGE_SIZES = [10, 25, 50, 100];
  const VIEWS = [
    { value: 'active', label: 'Active' },
    { value: 'delivered', label: 'Delivered' },
    { value: 'all', label: 'All' },
  ];

  /** Columns in display order. `always` columns cannot be hidden. */
  const COLS = [
    { key: 'id', label: 'Shipment ID', sort: true, always: true },
    { key: 'project', label: 'Project / Consignee', sort: true },
    { key: 'po', label: 'DI / PO No.', sort: true },
    { key: 'invoice', label: 'Commercial Invoice', sort: true },
    { key: 'mode', label: 'Mode', sort: true },
    { key: 'origin', label: 'Origin', sort: true },
    { key: 'destination', label: 'Destination', sort: true },
    { key: 'ref', label: 'Transport Ref.', long: 'Container / AWB / Transport Ref.' },
    { key: 'etd', label: 'ETD', sort: true },
    { key: 'eta', label: 'ETA', sort: true },
    { key: 'status', label: 'Status', sort: true },
    { key: 'alerts', label: 'Alerts', sort: true },
    { key: 'updated', label: 'Last Updated', sort: true },
    { key: 'actions', label: 'Actions', always: true },
  ];
  /** Order in which columns step aside when the table does not fit the screen
   *  (mode is also shown under every shipment ID, so it goes early). */
  const AUTO_HIDE = ['invoice', 'mode', 'updated', 'origin', 'po', 'etd', 'ref'];

  const SORT_VALUE = {
    id: (s) => s.shipmentId,
    project: (s) => `${s.projectName} ${s.shipmentId}`,
    po: (s) => s.purchaseOrderNumber,
    invoice: (s) => s.commercialInvoiceNumber,
    mode: (s) => C.MODE_ORDER.indexOf(s.mode),
    origin: (s) => s.originShort,
    destination: (s) => `${s.destinationCountry} ${s.destinationCity}`,
    etd: (s) => +(s.actualETD || s.estimatedETD || s.plannedETD),
    eta: (s) => +L.currentEta(s),
    status: (s) => C.STATUSES.indexOf(s.currentStatus),
    alerts: (s) => alertInfo(s).score,
    updated: (s) => +s.lastUpdated,
  };
  const DESC_FIRST = { updated: true, alerts: true };
  const FILTER_KEYS = ['q', 'status', 'mode', 'origin', 'country', 'customer', 'delayed', 'docs', 'pending', 'group', 'delivered', 'period', 'dateBy'];

  let root = null;
  let st = null;
  let dr = null;
  let unsub = null;
  let onResize = null;
  let onScroll = null;
  let autoHidden = [];
  let alertCache = new Map();

  /* ---------------- State <-> URL ---------------- */
  function readState(q) {
    const any = FILTER_KEYS.some((k) => q[k]) || q.active;
    const sort = SORT_VALUE[q.sort] ? q.sort : 'updated';
    return {
      q: q.q || '',
      view: VIEWS.some((v) => v.value === q.view) ? q.view : (q.active ? 'active' : (any ? 'all' : 'active')),
      status: q.status || '',
      mode: C.MODES[q.mode] ? q.mode : '',
      origin: q.origin || '',
      country: q.country || '',
      customer: q.customer || '',
      delayed: !!q.delayed,
      docs: !!(q.docs || q.pending),
      group: C.STATUS_GROUPS[q.group] ? q.group : '',
      delivered: q.delivered === 'this-month' ? 'this-month' : '',
      period: q.period ? { preset: q.period, from: q.from, to: q.to } : { preset: 'all' },
      dateBy: L.DATE_BASIS[q.dateBy] ? q.dateBy : 'activity',
      sort,
      dir: q.dir === 'asc' || q.dir === 'desc' ? q.dir : (DESC_FIRST[sort] ? 'desc' : 'asc'),
      page: Math.max(1, parseInt(q.page, 10) || 1),
      size: PAGE_SIZES.includes(Number(q.size)) ? Number(q.size) : 25,
    };
  }
  function toQuery() {
    const q = { view: st.view };
    if (st.q) q.q = st.q;
    ['status', 'mode', 'origin', 'country', 'customer', 'group', 'delivered'].forEach((k) => { if (st[k]) q[k] = st[k]; });
    if (st.delayed) q.delayed = '1';
    if (st.docs) q.docs = '1';
    if (st.period.preset && st.period.preset !== 'all') {
      q.period = st.period.preset;
      if (st.period.preset === 'custom') { q.from = st.period.from; q.to = st.period.to; }
    }
    if (st.dateBy !== 'activity') q.dateBy = st.dateBy;
    if (st.sort !== 'updated' || st.dir !== 'desc') { q.sort = st.sort; q.dir = st.dir; }
    if (st.page > 1) q.page = String(st.page);
    if (st.size !== 25) q.size = String(st.size);
    return q;
  }
  function hasFilters() {
    return !!(st.q || st.status || st.mode || st.origin || st.country || st.customer || st.delayed || st.docs
      || st.group || st.delivered || (st.period.preset && st.period.preset !== 'all') || st.dateBy !== 'activity');
  }

  /* ---------------- Data ---------------- */
  function filterArgs(view) {
    return {
      q: st.q, view, status: st.status, mode: st.mode, origin: st.origin, country: st.country, customer: st.customer,
      group: st.group, delayed: st.delayed, deliveredIn: st.delivered, docsDue: st.docs,
      period: st.period, dateBy: st.dateBy,
    };
  }
  function sorted(list) {
    const get = SORT_VALUE[st.sort];
    const sign = st.dir === 'desc' ? -1 : 1;
    return list.slice().sort((a, b) => {
      const x = get(a); const y = get(b);
      const c = typeof x === 'string' ? x.localeCompare(y, 'en', { numeric: true, sensitivity: 'base' }) : x - y;
      return c * sign || (b.lastUpdated - a.lastUpdated);
    });
  }
  function currentList() { return sorted(L.filterShipments(App.store.shipments, filterArgs(st.view))); }

  /** Open alerts on a shipment: count, highest severity and a sort score. */
  function alertInfo(s) {
    let info = alertCache.get(s.shipmentId);
    if (info) return info;
    const open = App.store.alertsOf(s.shipmentId).filter(L.isUnresolved);
    const rank = open.length ? Math.min(...open.map((a) => C.SEVERITY_RANK[a.severity])) : 9;
    const top = open.length ? C.SEVERITIES[rank] : null;
    info = { open, count: open.length, top, score: open.length ? (4 - rank) * 100 + open.length : 0 };
    alertCache.set(s.shipmentId, info);
    return info;
  }

  /** The reference a user tracks the shipment by, per transport mode. */
  function transportRef(s) {
    const c = s.containerDetails;
    if (s.mode === 'FCL') {
      return {
        main: c[0].number,
        sub: c.length > 1 ? `+${c.length - 1} more · ${c.length} × ${s.containerType}` : `1 × ${s.containerType}`,
        copy: c.map((x) => x.number).join(', '), label: c.length > 1 ? 'container numbers' : 'container number',
      };
    }
    if (s.mode === 'LCL') return { main: s.houseBillOfLading, sub: c[0] ? `LCL house B/L · box ${c[0].number}` : 'LCL house B/L', copy: s.houseBillOfLading, label: 'house B/L number' };
    if (s.mode === 'AIR') return { main: s.airwayBillNumber, sub: `AWB · ${s.flightNumber}`, copy: s.airwayBillNumber, label: 'air waybill number' };
    return { main: s.roadDetails.vehicleNo, sub: `LR ${s.roadDetails.lrNumber}`, copy: `${s.roadDetails.vehicleNo} / LR ${s.roadDetails.lrNumber}`, label: 'vehicle and LR number' };
  }
  const loadingPlace = (s) => (s.route[1] ? s.route[1].short : s.originPort);
  const dischargePlace = (s) => (s.route.length > 2 ? s.route[s.route.length - 2].short : s.destinationPort);

  /* ---------------- Column visibility ---------------- */
  function loadPrefs() {
    try { return JSON.parse(localStorage.getItem(C.storage.ui)) || {}; } catch (e) { return {}; }
  }
  function savePrefs(patch) {
    const p = Object.assign(loadPrefs(), patch);
    Object.keys(p).forEach((k) => { if (p[k] === undefined) delete p[k]; });
    try { localStorage.setItem(C.storage.ui, JSON.stringify(p)); } catch (e) { /* ignore */ }
  }
  const isPhone = () => window.matchMedia('(max-width: 760px)').matches;
  const custom = () => loadPrefs().shipCols || null;
  function hiddenCols() { const c = custom(); return c ? c.hidden : autoHidden; }
  function visibleCols() {
    if (isPhone()) return COLS;
    const h = hiddenCols();
    return COLS.filter((c) => c.always || !h.includes(c.key));
  }

  /* ---------------- Cells ---------------- */
  function etdCell(s) {
    if (s.actualETD) return `${esc(U.fmtDate(s.actualETD))}<span class="cell-sub">Departed</span>`;
    if (s.estimatedETD && U.diffDays(s.plannedETD, s.estimatedETD) > 0) {
      return `<span class="txt-late" title="Planned ETD ${esc(U.fmtDate(s.plannedETD))}">${esc(U.fmtDate(s.estimatedETD))}</span><span class="cell-sub">+${U.diffDays(s.plannedETD, s.estimatedETD)}d · was ${esc(U.fmtShort(s.plannedETD))}</span>`;
    }
    return `${esc(U.fmtDate(s.plannedETD))}<span class="cell-sub">Planned</span>`;
  }
  function etaCell(s) {
    if (s.actualArrivalDate) return `${esc(U.fmtDate(s.actualArrivalDate))}<span class="cell-sub">Arrived</span>`;
    if (s.revisedETA) return `<span class="txt-late" title="Planned ETA ${esc(U.fmtDate(s.plannedETA))}">${esc(U.fmtDate(s.revisedETA))}</span><span class="cell-sub">+${s.etaChange.days}d · was ${esc(U.fmtShort(s.plannedETA))}</span>`;
    return `${esc(U.fmtDate(s.plannedETA))}<span class="cell-sub">On schedule</span>`;
  }
  function statusCell(s) {
    let sub = '';
    if (s.isDelivered) sub = `${s.delayDays ? `${s.delayDays}d late · ` : ''}${U.fmtShort(s.actualDeliveryDate)}`;
    else if (s.currentStatus !== s.stage) sub = `Stage: ${s.stage}`;
    else if (s.delayDays) sub = `${s.delayDays}d behind plan`;
    return `${App.ui.statusBadge(s.currentStatus, { sm: true })}${sub ? `<span class="cell-sub">${esc(sub)}</span>` : ''}`;
  }
  function alertCell(s) {
    const a = alertInfo(s);
    if (!a.count) return '<span class="alert-none" title="No open alerts">—</span>';
    const sev = a.top.toLowerCase();
    return `<a class="alert-ind sev-${sev}" href="#/alerts?shipment=${encodeURIComponent(s.shipmentId)}&status=unresolved"
      title="${a.count} open alert${a.count === 1 ? '' : 's'} · highest ${esc(a.top)}" aria-label="${a.count} open alerts, highest severity ${esc(a.top)}">${icon('alert', 'icon-xs')}${a.count}</a>`;
  }
  const CELL = {
    id: (s) => `<span class="ship-id">${icon(C.MODES[s.mode].icon, 'icon-sm muted')}<a class="id-link" href="#/shipments/${encodeURIComponent(s.shipmentId)}" tabindex="-1">${esc(s.shipmentId)}</a></span><span class="cell-sub" title="Booked ${esc(U.fmtDate(s.createdAt))}">${esc(s.modeLabel)} · ${esc(U.fmtShort(s.createdAt))}</span>`,
    project: (s) => `<span class="cell-main" title="${esc(s.projectName)}">${esc(s.projectName)}</span><span class="cell-sub cell-clip" title="${esc(s.customerName)}">${esc(s.customerName)}</span>`,
    po: (s) => `<span class="mono">${esc(s.purchaseOrderNumber)}</span>`,
    invoice: (s) => `<span class="mono">${esc(s.commercialInvoiceNumber)}</span>`,
    mode: (s) => App.ui.modeChip(s.mode),
    origin: (s) => `${esc(s.originShort)}<span class="cell-sub">${esc(loadingPlace(s))}</span>`,
    destination: (s) => `${esc(s.destinationCity)}, ${esc(s.destinationCountry)}<span class="cell-sub">via ${esc(dischargePlace(s))}</span>`,
    ref: (s) => { const r = transportRef(s); return `<span class="mono">${esc(r.main)}</span><span class="cell-sub cell-clip ref-sub" title="${esc(r.sub)}">${esc(r.sub)}</span>`; },
    etd: etdCell,
    eta: etaCell,
    status: statusCell,
    alerts: alertCell,
    updated: (s) => `${esc(U.relTime(s.lastUpdated))}<span class="cell-sub">${esc(U.fmtDateTime(s.lastUpdated))}</span>`,
    actions: (s) => `<span class="row-actions">
        <a class="btn btn--sm" href="#/shipments/${encodeURIComponent(s.shipmentId)}">View</a>
        <button type="button" class="btn btn--sm btn--icon" data-menu="${esc(s.shipmentId)}" aria-haspopup="true" aria-expanded="false" aria-label="More actions for ${esc(s.shipmentId)}" title="More actions">${icon('more', 'icon-sm')}</button>
      </span>`,
  };

  /* ---------------- Render ---------------- */
  function render(el, route) {
    root = el;
    st = readState(route.query);
    const plants = Object.entries(M.places).filter(([, p]) => p.kind === 'plant').map(([k, p]) => ({ value: k, label: p.label || p.short }));
    const projects = Object.values(M.customers).map((c) => ({ value: c.code, label: c.project })).sort((a, b) => a.label.localeCompare(b.label));
    const basis = Object.entries(L.DATE_BASIS).map(([k, v]) => ({ value: k, label: v.label }));

    el.innerHTML = `
      <div class="page-head">
        <div>
          <h2 class="page-head__title">Shipments</h2>
          <div class="page-head__sub">${esc(C.brand.clientName)} · export shipments from plant to project site</div>
        </div>
        <div class="page-head__actions">
          <button type="button" class="btn" data-act="export">${icon('download', 'icon-sm')}Export CSV</button>
        </div>
      </div>

      <div class="list-toolbar">
        <div class="list-search">
          ${icon('search', 'icon')}
          <input id="ship-q" type="search" autocomplete="off" spellcheck="false" value="${esc(st.q)}"
            placeholder="Search ID, project, container, DI/PO, invoice, B/L, AWB, vehicle…" aria-label="Search shipments">
          <button type="button" class="list-search__clear${st.q ? '' : ' hidden'}" data-act="clear-q" aria-label="Clear search">${icon('x', 'icon-sm')}</button>
        </div>
        <div class="segmented view-seg" id="ship-view" role="group" aria-label="Shipments to show">
          ${VIEWS.map((v) => `<button type="button" data-view="${v.value}" aria-pressed="${st.view === v.value}">${esc(v.label)} <span class="seg-count" data-count="${v.value}"></span></button>`).join('')}
        </div>
        <button type="button" class="btn btn--ghost btn--sm" data-act="clear">${icon('x', 'icon-sm')}Clear filters</button>
      </div>

      <div class="filterbar ship-filters" role="search" aria-label="Shipment filters">
        <span class="filterbar__label">${icon('filter', 'icon-sm')}Filters</span>
        <span class="date-filter">
          ${App.ui.selectHtml('dateBy', basis.slice(1), st.dateBy === 'activity' ? '' : st.dateBy, 'Date: any activity', 'Date basis')}
          <span id="ship-period"></span>
        </span>
        ${App.ui.selectHtml('status', C.STATUSES, st.status, 'All statuses', 'Shipment status')}
        ${App.ui.selectHtml('mode', C.MODE_ORDER.map((m) => ({ value: m, label: C.MODES[m].label })), st.mode, 'All modes', 'Transport mode')}
        ${App.ui.selectHtml('origin', plants, st.origin, 'All origins', 'Origin plant')}
        ${App.ui.selectHtml('country', L.destinationCountries(), st.country, 'All destinations', 'Destination country')}
        ${App.ui.selectHtml('customer', projects, st.customer, 'All projects', 'Project / consignee')}
        <button type="button" class="toggle-chip" data-flag="delayed" aria-pressed="${st.delayed}">${icon('clock', 'icon-sm')}Delayed</button>
        <button type="button" class="toggle-chip" data-flag="docs" aria-pressed="${st.docs}">${icon('file', 'icon-sm')}Documents pending</button>
      </div>
      <div class="applied hidden" id="ship-applied"></div>

      <section class="card ship-card" aria-labelledby="ship-count">
        <div class="card__head">
          <div><h3 class="card__title" id="ship-count"></h3><div class="card__sub" id="ship-summary"></div></div>
          <div class="card__actions">
            <div class="col-wrap" style="position:relative">
              <button type="button" class="btn btn--sm" data-act="columns" aria-haspopup="true" aria-expanded="false">${icon('columns', 'icon-sm')}Columns<span class="col-badge hidden" id="col-badge"></span></button>
            </div>
          </div>
        </div>
        <div class="table-wrap" id="ship-wrap"></div>
        <div class="card__foot pager" id="ship-pager"></div>
      </section>`;

    dr = App.ui.dateRange(st.period, (v) => { st.period = v; st.page = 1; update(); }, { future: st.dateBy === 'etd' || st.dateBy === 'eta' });
    el.querySelector('#ship-period').replaceWith(dr);

    // search
    const input = el.querySelector('#ship-q');
    const runSearch = U.debounce(() => {
      st.q = input.value.trim();
      el.querySelector('[data-act="clear-q"]').classList.toggle('hidden', !input.value);
      st.page = 1;
      update();
    }, 180);
    input.addEventListener('input', runSearch);
    input.addEventListener('keydown', (e) => { if (e.key === 'Escape' && input.value) { input.value = ''; runSearch(); } });

    el.querySelector('.ship-filters').addEventListener('change', onFilterChange);
    el.addEventListener('click', onClick);
    el.addEventListener('change', (e) => {
      if (e.target.name === 'size') { st.size = Number(e.target.value); st.page = 1; update(); }
    });
    el.addEventListener('keydown', (e) => {
      const tr = e.target.closest('tr[data-ship]');
      if (tr && e.target === tr && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openShipment(tr.dataset.ship); }
    });

    onResize = U.debounce(() => { if (root && root.isConnected) { App.ui.closeAllPopovers(); drawTable(); } }, 150);
    window.addEventListener('resize', onResize);
    onScroll = () => { if (document.querySelector('.row-menu')) App.ui.closeAllPopovers(); };
    const view = document.getElementById('view');
    if (view) view.addEventListener('scroll', onScroll, { passive: true });
    el.querySelector('#ship-wrap').addEventListener('scroll', onScroll, { passive: true });

    unsub = App.store.on(() => { alertCache = new Map(); update(); });
    update();
  }

  /** Recompute the list and redraw everything below the filters. */
  function update() {
    if (!root || !root.isConnected) return;
    alertCache = new Map();
    App.router.setQuery(toQuery());

    // view counts reflect every other filter
    const base = L.filterShipments(App.store.shipments, filterArgs('all'));
    const counts = { all: base.length, active: base.filter(L.isActive).length };
    counts.delivered = counts.all - counts.active;
    VIEWS.forEach((v) => { const c = root.querySelector(`[data-count="${v.value}"]`); if (c) c.textContent = U.fmtNum(counts[v.value]); });
    U.qsa('#ship-view [data-view]', root).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === st.view)));

    root.querySelector('.list-toolbar [data-act="clear"]').disabled = !hasFilters();
    renderApplied();
    drawTable();
  }

  function renderApplied() {
    const box = root.querySelector('#ship-applied');
    const chips = [];
    if (st.group) chips.push(['group', C.STATUS_GROUPS[st.group].label]);
    if (st.delivered) chips.push(['delivered', 'Delivered this month']);
    box.classList.toggle('hidden', !chips.length);
    box.innerHTML = chips.length ? `<span class="applied__label">From the dashboard:</span>${chips.map(([k, l]) => `<span class="chip chip--removable">${esc(l)}<button type="button" data-unset="${k}" aria-label="Remove filter ${esc(l)}">${icon('x', 'icon-xs')}</button></span>`).join('')}` : '';
  }

  /** Table, header counts and pager. Hides low-priority columns until the table fits. */
  function drawTable() {
    const list = currentList();
    const pages = Math.max(1, Math.ceil(list.length / st.size));
    if (st.page > pages) { st.page = pages; App.router.setQuery(toQuery()); }

    root.querySelector('#ship-count').textContent = U.plural(list.length, 'shipment');
    const delayed = list.filter((s) => !s.isDelivered && s.delayDays > 0).length;
    const hold = list.filter((s) => s.currentStatus === 'On Hold').length;
    const withAlerts = list.filter((s) => alertInfo(s).count).length;
    const late = list.filter((s) => s.isDelivered && s.delayDays > 0).length;
    const parts = [];
    if (st.view !== 'delivered') parts.push(`${delayed} delayed`, `${hold} on hold`);
    if (st.view !== 'active') parts.push(`${late} delivered late`);
    parts.push(`${withAlerts} with open alerts`);
    root.querySelector('#ship-summary').textContent = parts.join(' · ');

    const wrap = root.querySelector('#ship-wrap');
    const paint = () => { wrap.innerHTML = tableHtml(list); };
    if (!custom() && !isPhone()) {
      autoHidden = [];
      paint();
      let i = 0;
      while (list.length && wrap.scrollWidth > wrap.clientWidth + 2 && i < AUTO_HIDE.length) {
        autoHidden.push(AUTO_HIDE[i++]);
        paint();
      }
    } else paint();

    const hidden = isPhone() ? [] : hiddenCols();
    const badge = root.querySelector('#col-badge');
    badge.textContent = hidden.length ? `${hidden.length} hidden` : '';
    badge.classList.toggle('hidden', !hidden.length);
    root.querySelector('#ship-pager').innerHTML = pagerHtml(list.length, pages);
    const pop = document.querySelector('.col-pop');
    if (pop) drawColumns(pop);
  }

  function tableHtml(list) {
    if (!list.length) {
      return App.ui.emptyState({
        icon: 'search', title: 'No shipments match these filters',
        text: st.q ? `Nothing matches “${st.q}” with the current filters.` : 'Try another view or clear the filters.',
        actionHtml: hasFilters() ? `<button type="button" class="btn btn--primary btn--sm" data-act="clear">${icon('x', 'icon-sm')}Clear filters</button>` : '',
      });
    }
    const cols = visibleCols();
    const slice = list.slice((st.page - 1) * st.size, st.page * st.size);
    return `<table class="table ship-table">
      <thead><tr>${cols.map(thHtml).join('')}</tr></thead>
      <tbody>${slice.map((s) => `<tr class="is-clickable${alertInfo(s).top === 'Critical' ? ' has-critical' : ''}" tabindex="0" data-ship="${esc(s.shipmentId)}" aria-label="Open shipment ${esc(s.shipmentId)}">
        ${cols.map((c) => `<td class="c-${c.key}">${CELL[c.key](s)}</td>`).join('')}
      </tr>`).join('')}</tbody>
    </table>`;
  }
  function thHtml(c) {
    if (!c.sort) return `<th scope="col" class="c-${c.key}"${c.long ? ` title="${esc(c.long)}"` : ''}>${esc(c.label)}</th>`;
    const on = st.sort === c.key;
    const aria = on ? (st.dir === 'asc' ? 'ascending' : 'descending') : 'none';
    const ic = on ? (st.dir === 'asc' ? 'sortUp' : 'sortDown') : 'sort';
    return `<th scope="col" class="c-${c.key}" aria-sort="${aria}"><button type="button" class="th-sort" data-sort="${c.key}" title="Sort by ${esc(c.label)}">${esc(c.label)}${icon(ic, 'icon-xs')}</button></th>`;
  }

  function pagerHtml(total, pages) {
    const p = st.page;
    const from = total ? (p - 1) * st.size + 1 : 0;
    const to = Math.min(total, p * st.size);
    const nums = [];
    for (let n = 1; n <= pages; n++) {
      if (n === 1 || n === pages || Math.abs(n - p) <= 1) nums.push(n);
      else if (nums[nums.length - 1] !== '…') nums.push('…');
    }
    return `<span class="pager__info">Showing <b>${U.fmtNum(from)}–${U.fmtNum(to)}</b> of <b>${U.fmtNum(total)}</b></span>
      <label class="pager__size">Rows per page
        <select class="select" name="size" aria-label="Rows per page">${PAGE_SIZES.map((n) => `<option value="${n}"${n === st.size ? ' selected' : ''}>${n}</option>`).join('')}</select>
      </label>
      <nav class="pager__nav" aria-label="Pagination">
        <button type="button" class="btn btn--sm" data-page="${p - 1}" ${p <= 1 ? 'disabled' : ''} aria-label="Previous page">${icon('chevronLeft', 'icon-sm')}<span class="pager__word">Previous</span></button>
        ${nums.map((n) => (n === '…' ? '<span class="pager__gap" aria-hidden="true">…</span>'
    : `<button type="button" class="btn btn--sm pager__num${n === p ? ' is-current' : ''}" data-page="${n}" ${n === p ? 'aria-current="page"' : ''} aria-label="Page ${n}">${n}</button>`)).join('')}
        <button type="button" class="btn btn--sm" data-page="${p + 1}" ${p >= pages ? 'disabled' : ''} aria-label="Next page"><span class="pager__word">Next</span>${icon('chevronRight', 'icon-sm')}</button>
      </nav>`;
  }

  /* ---------------- Events ---------------- */
  function onFilterChange(e) {
    const s = e.target.closest('select');
    if (!s) return;
    if (s.name === 'dateBy') {
      st.dateBy = s.value || 'activity';
      const future = st.dateBy === 'etd' || st.dateBy === 'eta';
      dr.setFuture(future);
      if (!future && L.FUTURE_PRESETS.some((p) => p.key === st.period.preset)) { st.period = { preset: 'all' }; dr.setValue(st.period); }
    } else {
      st[s.name] = s.value;
    }
    s.classList.toggle('is-set', !!s.value);
    st.page = 1;
    update();
  }

  function clearFilters() {
    Object.assign(st, {
      q: '', status: '', mode: '', origin: '', country: '', customer: '', delayed: false, docs: false,
      group: '', delivered: '', period: { preset: 'all' }, dateBy: 'activity', page: 1,
    });
    root.querySelector('#ship-q').value = '';
    root.querySelector('[data-act="clear-q"]').classList.add('hidden');
    U.qsa('.ship-filters select', root).forEach((x) => { x.value = ''; x.classList.remove('is-set'); });
    U.qsa('.ship-filters [data-flag]', root).forEach((b) => b.setAttribute('aria-pressed', 'false'));
    dr.setFuture(false);
    dr.setValue(st.period);
    update();
    App.ui.toast('Shipment filters cleared.', 'info');
  }

  function onClick(e) {
    const t = e.target;
    const act = t.closest('[data-act]');
    if (act) {
      const a = act.dataset.act;
      if (a === 'clear') { clearFilters(); return; }
      if (a === 'clear-q') { const i = root.querySelector('#ship-q'); i.value = ''; act.classList.add('hidden'); st.q = ''; st.page = 1; update(); i.focus(); return; }
      if (a === 'export') { exportCsv(); return; }
      if (a === 'columns') { toggleColumns(act); return; }
    }
    const view = t.closest('[data-view]');
    if (view) { st.view = view.dataset.view; st.page = 1; update(); return; }
    const flag = t.closest('[data-flag]');
    if (flag) {
      const k = flag.dataset.flag;
      st[k] = !st[k];
      flag.setAttribute('aria-pressed', String(st[k]));
      st.page = 1;
      update();
      return;
    }
    const unset = t.closest('[data-unset]');
    if (unset) { st[unset.dataset.unset] = ''; st.page = 1; update(); return; }
    const sortBtn = t.closest('[data-sort]');
    if (sortBtn) {
      const k = sortBtn.dataset.sort;
      if (st.sort === k) st.dir = st.dir === 'asc' ? 'desc' : 'asc';
      else { st.sort = k; st.dir = DESC_FIRST[k] ? 'desc' : 'asc'; }
      update();
      const again = root.querySelector(`[data-sort="${k}"]`);
      if (again) again.focus();
      return;
    }
    const pg = t.closest('[data-page]');
    if (pg && !pg.disabled) {
      st.page = Number(pg.dataset.page);
      update();
      root.querySelector('.ship-card').scrollIntoView({ block: 'start', behavior: 'smooth' });
      return;
    }
    const menu = t.closest('[data-menu]');
    if (menu) { openRowMenu(menu); return; }
    if (t.closest('a, button, input, select, label')) return;
    const tr = t.closest('tr[data-ship]');
    if (tr) openShipment(tr.dataset.ship);
  }

  function openShipment(id) { App.router.go(`/shipments/${encodeURIComponent(id)}`); }

  /* ---------------- Columns menu ---------------- */
  function toggleColumns(btn) {
    const wrap = btn.parentElement;
    if (wrap.querySelector('.col-pop')) { App.ui.closeAllPopovers(); return; }
    App.ui.openPopover({
      anchor: btn, wrap, className: 'col-pop',
      render(pop) {
        drawColumns(pop);
        pop.addEventListener('change', (e) => {
          const cb = e.target.closest('[data-col]');
          if (!cb) return;
          const hidden = new Set(hiddenCols());
          if (cb.checked) hidden.delete(cb.dataset.col); else hidden.add(cb.dataset.col);
          savePrefs({ shipCols: { hidden: Array.from(hidden) } });
          drawTable();
        });
        pop.addEventListener('click', (e) => {
          const b = e.target.closest('[data-col-act]');
          if (!b) return;
          if (b.dataset.colAct === 'auto') { savePrefs({ shipCols: undefined }); App.ui.toast('Columns now fit the screen automatically.', 'info'); }
          if (b.dataset.colAct === 'all') { savePrefs({ shipCols: { hidden: [] } }); App.ui.toast('All columns shown. Scroll the table sideways if it is wider than the screen.', 'info'); }
          drawTable();
        });
      },
    });
  }
  function drawColumns(pop) {
    const hidden = hiddenCols();
    const auto = !custom();
    pop.innerHTML = `<div class="col-pop__head">Columns shown</div>
      ${COLS.filter((c) => !c.always).map((c) => `<label class="col-opt"><input type="checkbox" data-col="${c.key}" ${hidden.includes(c.key) ? '' : 'checked'}><span>${esc(c.long || c.label)}</span></label>`).join('')}
      <div class="menu-sep"></div>
      <button type="button" class="menu-item${auto ? ' is-selected' : ''}" data-col-act="auto">${icon('check', 'check' + (auto ? '' : ' is-empty'))}Fit to screen automatically</button>
      <button type="button" class="menu-item" data-col-act="all">${icon('columns', 'icon-sm')}Show all columns</button>`;
  }

  /* ---------------- Row menu ---------------- */
  function openRowMenu(btn) {
    if (btn.dataset.closedAt && Date.now() - Number(btn.dataset.closedAt) < 300) return;
    const s = App.store.shipment(btn.dataset.menu);
    if (!s) return;
    const r = btn.getBoundingClientRect();
    const holder = document.createElement('div');
    holder.className = 'float-holder';
    holder.style.left = `${Math.round(r.right)}px`;
    holder.style.top = `${Math.round(r.bottom + 4)}px`;
    document.body.appendChild(holder);
    const info = alertInfo(s);
    const due = L.docSummary(s).dueNow.length;
    const ref = transportRef(s);
    const id = encodeURIComponent(s.shipmentId);
    App.ui.openPopover({
      anchor: btn, wrap: holder, className: 'row-menu',
      onClose() { holder.remove(); btn.dataset.closedAt = String(Date.now()); },
      render(pop) {
        pop.setAttribute('role', 'menu');
        pop.innerHTML = `<div class="row-menu__head">${esc(s.shipmentId)}<span>${esc(s.projectName)}</span></div>
          <a class="menu-item" role="menuitem" href="#/shipments/${id}">${icon('eye', 'icon-sm')}View shipment details</a>
          <a class="menu-item" role="menuitem" href="#/documents/${id}">${icon('file', 'icon-sm')}Open documents${due ? `<span class="menu-item__meta">${due} pending</span>` : ''}</a>
          <a class="menu-item" role="menuitem" href="#/alerts?shipment=${id}">${icon('alert', 'icon-sm')}Open alerts${info.count ? `<span class="menu-item__meta">${info.count} open</span>` : ''}</a>
          <div class="menu-sep"></div>
          <button type="button" class="menu-item" role="menuitem" data-row-act="copy">${icon('copy', 'icon-sm')}Copy ${esc(ref.label)}</button>
          <button type="button" class="menu-item" role="menuitem" data-row-act="summary">${icon('download', 'icon-sm')}Download shipment summary (CSV)</button>`;
        const pr = pop.getBoundingClientRect();
        if (pr.bottom > window.innerHeight - 8) holder.style.top = `${Math.max(8, Math.round(r.top - 4 - pr.height))}px`;
        pop.addEventListener('click', (e) => {
          const b = e.target.closest('[data-row-act]');
          if (e.target.closest('a')) { App.ui.closeAllPopovers(); return; }
          if (!b) return;
          App.ui.closeAllPopovers();
          if (b.dataset.rowAct === 'copy') {
            U.copyText(ref.copy).then((ok) => App.ui.toast(ok ? `Copied ${ref.copy}` : `The browser blocked copying. Reference: ${ref.copy}`, ok ? undefined : 'info'));
          }
          if (b.dataset.rowAct === 'summary') downloadSummary(s);
        });
        const first = pop.querySelector('.menu-item');
        if (first) first.focus();
      },
    });
  }

  /* ---------------- CSV ---------------- */
  const d = (v) => (v ? U.fmtDate(v) : '');
  const EXPORT_COLS = [
    ['Shipment ID', (s) => s.shipmentId],
    ['Project', (s) => s.projectName],
    ['Consignee', (s) => s.customerName],
    ['DI / PO Number', (s) => s.purchaseOrderNumber],
    ['Commercial Invoice Number', (s) => s.commercialInvoiceNumber],
    ['Transport Mode', (s) => s.shipmentType],
    ['Origin Plant', (s) => `${s.originFacility}, ${s.originCity}`],
    ['Port / Airport / Border of Exit', (s) => s.originPort],
    ['Destination', (s) => `${s.destinationCity}, ${s.destinationCountry}`],
    ['Port / Airport / Border of Entry', (s) => s.destinationPort],
    ['Container / AWB / Transport Reference', (s) => transportRef(s).copy],
    ['House B/L or AWB', (s) => s.houseBillOfLading || s.houseAirwayBill || (s.roadDetails && s.roadDetails.lrNumber) || ''],
    ['Carrier', (s) => s.carrierName],
    ['Vessel / Flight / Vehicle', (s) => s.vesselName || s.flightNumber || (s.roadDetails && s.roadDetails.vehicleNo) || ''],
    ['Cargo Description', (s) => s.cargoDescription],
    ['HS Code', (s) => s.hsCode],
    ['Packages', (s) => `${s.packageCount} ${s.packageType}`],
    ['Gross Weight (kg)', (s) => s.grossWeight],
    ['Incoterms', (s) => s.incoterms],
    ['Booked', (s) => d(s.createdAt)],
    ['Planned ETD', (s) => d(s.plannedETD)],
    ['Actual ETD', (s) => d(s.actualETD)],
    ['Planned ETA', (s) => d(s.plannedETA)],
    ['Revised ETA', (s) => d(s.revisedETA)],
    ['Actual Arrival', (s) => d(s.actualArrivalDate)],
    ['Planned Delivery', (s) => d(s.plannedDeliveryDate)],
    ['Actual Delivery', (s) => d(s.actualDeliveryDate)],
    ['Current Status', (s) => s.currentStatus],
    ['Current Location', (s) => s.currentLocation],
    ['Delay (days)', (s) => s.delayDays || 0],
    ['Delay Reason', (s) => s.delayReason || ''],
    ['Open Alerts', (s) => alertInfo(s).count],
    ['Highest Alert Severity', (s) => alertInfo(s).top || ''],
    ['Documents Pending', (s) => L.docSummary(s).dueNow.length],
    ['Last Updated', (s) => U.fmtDateTime(s.lastUpdated)],
  ];
  function exportCsv() {
    const list = currentList();
    if (!list.length) { App.ui.toast('There are no shipments to export with the current filters.', 'info'); return; }
    const rows = [EXPORT_COLS.map((c) => c[0])].concat(list.map((s) => EXPORT_COLS.map((c) => c[1](s))));
    U.downloadFile(`transrail-shipments-${st.view}-${U.fileStamp()}.csv`, U.toCsv(rows));
    App.ui.toast(`Exported ${U.plural(list.length, 'shipment')} to CSV.`);
  }
  function downloadSummary(s) {
    const rows = [['Field', 'Value']].concat(EXPORT_COLS.map((c) => [c[0], c[1](s)]));
    rows.push(['', ''], ['Milestone', 'Planned / Actual']);
    s.milestones.forEach((m) => rows.push([m.name, m.actualAt ? `Actual ${U.fmtDateTime(m.actualAt)}` : `${m.state === 'in_progress' ? 'In progress' : 'Estimated'} ${U.fmtDateTime(m.estimatedAt || m.plannedAt)}`]));
    U.downloadFile(`${s.shipmentId}-summary.csv`, U.toCsv(rows));
    App.ui.toast(`Summary for ${s.shipmentId} downloaded.`);
  }

  /** Shared with the shipment details page. */
  App.shipmentTools = {
    transportRef,
    alertInfo(s) { alertCache.delete(s.shipmentId); return alertInfo(s); },
    downloadSummary(s) { alertCache = new Map(); downloadSummary(s); },
  };

  App.pages.shipments = {
    nav: 'shipments',
    meta() { return { title: 'Shipments', crumb: 'Shipment management' }; },
    render,
    destroy() {
      if (unsub) unsub();
      unsub = null;
      if (onResize) window.removeEventListener('resize', onResize);
      const view = document.getElementById('view');
      if (view && onScroll) view.removeEventListener('scroll', onScroll);
      onResize = null; onScroll = null;
      App.ui.closeAllPopovers();
      root = null;
    },
  };
})(window.App);
