/* ==========================================================================
   pages/dashboard.js — Module 1: Dashboard
   One filter row scopes every KPI, chart and list below it. Every KPI card,
   chart bar/row, alert and shipment row drills down to a filtered view.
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
  const FILTER_KEY = 'trl-dash-filters';

  const DEFAULTS = { period: { preset: '90d' }, mode: '', country: '', status: '', trendMonths: '6' };

  let state = null;
  let root = null;
  let unsub = null;
  let lineChart = null;
  const tableView = { trend: false, mode: false, status: false };

  function loadFilters() {
    try { return Object.assign({}, DEFAULTS, JSON.parse(sessionStorage.getItem(FILTER_KEY)) || {}); } catch (e) { return Object.assign({}, DEFAULTS); }
  }
  function saveFilters() {
    try { sessionStorage.setItem(FILTER_KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
  }

  /** Query params carrying the dashboard scope into drill-down views. */
  function scopeQuery(extra) {
    const q = {};
    if (state.mode) q.mode = state.mode;
    if (state.country) q.country = state.country;
    const p = state.period || {};
    if (p.preset && p.preset !== 'all') {
      q.period = p.preset;
      if (p.preset === 'custom') { q.from = p.from; q.to = p.to; }
    }
    return Object.assign(q, extra || {});
  }
  /** Shipment-status scope travels as `status` to Shipments and as
   *  `shipStatus` to Documents/Alerts (where `status` means their own status). */
  const href = (path, extra, withStatus) => {
    const q = scopeQuery(extra);
    if (withStatus && state.status) {
      if (path === '/shipments') { if (!q.status) q.status = state.status; } else q.shipStatus = state.status;
    }
    return '#' + path + U.buildQuery(q);
  };

  /* ---------------- Render ---------------- */
  function render(el) {
    root = el;
    state = loadFilters();
    const countries = L.destinationCountries();
    el.innerHTML = `
      <div class="page-head">
        <div>
          <h2 class="page-head__title">Export logistics overview</h2>
          <div class="page-head__sub">${esc(C.brand.clientName)} · export shipments managed by ${esc(C.brand.forwarderName)} · updated ${esc(U.fmtDateTime(new Date()))}</div>
        </div>
      </div>

      <div class="filterbar" role="search" aria-label="Dashboard filters">
        <span class="filterbar__label">${icon('filter', 'icon-sm')}Filters</span>
        <span id="f-period"></span>
        ${App.ui.selectHtml('mode', C.MODE_ORDER.map((m) => ({ value: m, label: C.MODES[m].label })), state.mode, 'All transport modes', 'Transport mode')}
        ${App.ui.selectHtml('country', countries, state.country, 'All destinations', 'Destination country')}
        ${App.ui.selectHtml('status', C.STATUSES, state.status, 'All statuses', 'Shipment status')}
        <button class="btn btn--ghost btn--sm" data-act="clear" ${isDefault() ? 'disabled' : ''}>${icon('x', 'icon-sm')}Clear filters</button>
        <span class="filterbar__spacer"></span>
        <span class="filterbar__meta" id="scope-meta"></span>
      </div>

      <div class="kpi-grid" id="kpis"></div>

      <div class="dash-grid">
        <section class="card span-8" aria-labelledby="t-trend">
          <div class="card__head">
            <div><h3 class="card__title" id="t-trend">Shipment trends</h3><div class="card__sub">Shipments by booking month · deliveries by delivery month</div></div>
            <div class="card__actions">
              <span id="trend-period"></span>
              <button class="btn btn--sm btn--icon viewtoggle" data-toggle="trend" aria-pressed="false" title="Show as table" aria-label="Show trend as table">${icon('table', 'icon-sm')}</button>
            </div>
          </div>
          <div class="trend-legend" id="trend-legend"></div>
          <div class="card__body"><div id="trend-body"></div></div>
        </section>

        <section class="card span-4" aria-labelledby="t-mode">
          <div class="card__head">
            <div><h3 class="card__title" id="t-mode">Shipment mode distribution</h3><div class="card__sub">Shipments in the selected period</div></div>
            <div class="card__actions"><button class="btn btn--sm btn--icon viewtoggle" data-toggle="mode" aria-pressed="false" title="Show as table" aria-label="Show mode distribution as table">${icon('table', 'icon-sm')}</button></div>
          </div>
          <div class="card__body" id="mode-body"></div>
        </section>

        <section class="card span-7" aria-labelledby="t-status">
          <div class="card__head">
            <div><h3 class="card__title" id="t-status">Shipment status overview</h3><div class="card__sub">Select a bar to open the matching shipments</div></div>
            <div class="card__actions"><button class="btn btn--sm btn--icon viewtoggle" data-toggle="status" aria-pressed="false" title="Show as table" aria-label="Show status overview as table">${icon('table', 'icon-sm')}</button></div>
          </div>
          <div class="status-meta" id="status-meta"></div>
          <div class="card__body" id="status-body"></div>
        </section>

        <section class="card span-5" aria-labelledby="t-alerts">
          <div class="card__head">
            <div><h3 class="card__title" id="t-alerts">Top operational alerts</h3><div class="card__sub">Five most important open alerts</div></div>
            <div class="card__actions"><a class="btn btn--sm" id="alerts-all" href="#/alerts">View all</a></div>
          </div>
          <div class="card__body card__body--flush" id="alerts-body"></div>
        </section>

        <section class="card span-12" aria-labelledby="t-recent">
          <div class="card__head">
            <div><h3 class="card__title" id="t-recent">Recent shipment activity</h3><div class="card__sub">Latest tracking updates across shipments in scope</div></div>
            <div class="card__actions"><a class="btn btn--sm" id="ship-all" href="#/shipments">View all shipments</a></div>
          </div>
          <div class="card__body card__body--flush" id="recent-body"></div>
        </section>
      </div>`;

    // Date range control
    const dr = App.ui.dateRange(state.period, (v) => { state.period = v; changed(); });
    el.querySelector('#f-period').replaceWith(dr);

    // Trend period (own control, required by spec)
    const seg = App.ui.segmented(
      [{ value: '3', label: '3M' }, { value: '6', label: '6M' }, { value: '12', label: '12M' }],
      state.trendMonths,
      (v) => { state.trendMonths = v; saveFilters(); renderTrend(attrScoped()); },
      'Trend period',
    );
    el.querySelector('#trend-period').replaceWith(seg);

    el.querySelector('.filterbar').addEventListener('change', (e) => {
      const s = e.target.closest('select');
      if (!s) return;
      state[s.name] = s.value;
      s.classList.toggle('is-set', !!s.value);
      changed();
    });
    el.querySelector('[data-act="clear"]').addEventListener('click', () => {
      state = Object.assign({}, DEFAULTS, { trendMonths: state.trendMonths });
      dr.setValue(state.period);
      U.qsa('.filterbar select', el).forEach((s) => { s.value = ''; s.classList.remove('is-set'); });
      changed();
      App.ui.toast('Dashboard filters cleared.', 'info');
    });

    el.addEventListener('click', onClick);
    el.addEventListener('keydown', (e) => {
      const tr = e.target.closest('tr[data-ship]');
      if (tr && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); App.router.go(`/shipments/${encodeURIComponent(tr.dataset.ship)}`); }
    });

    unsub = App.store.on(() => update());
    update();
  }

  function isDefault() {
    return (!state.period || state.period.preset === DEFAULTS.period.preset) && !state.mode && !state.country && !state.status;
  }

  function changed() {
    saveFilters();
    const clear = root.querySelector('[data-act="clear"]');
    clear.disabled = isDefault();
    update();
  }

  function attrScoped() {
    return L.filterShipments(App.store.shipments, { mode: state.mode, country: state.country, status: state.status });
  }

  function update() {
    if (!root || !root.isConnected) return;
    const all = App.store.shipments;
    const scoped = L.filterShipments(all, { period: state.period, mode: state.mode, country: state.country, status: state.status });
    const attr = attrScoped();
    // Last month's deliveries are compared within the same mode/destination scope; not meaningful under a status filter.
    const compareSet = state.status ? null : L.filterShipments(all, { mode: state.mode, country: state.country });
    const k = L.kpis(scoped, { compareSet });

    const period = L.resolvePeriod(state.period);
    root.querySelector('#scope-meta').textContent = `${U.plural(scoped.length, 'shipment')} in scope · ${period.label}`;
    root.querySelector('#alerts-all').setAttribute('href', href('/alerts', { status: 'unresolved' }));
    root.querySelector('#ship-all').setAttribute('href', href('/shipments', {}, true));

    renderKpis(k);
    renderTrend(attr);
    renderMode(scoped);
    renderStatus(scoped);
    renderAlerts(scoped);
    renderRecent(scoped);
  }

  /* ---------------- KPI cards ---------------- */
  function renderKpis(k) {
    const monthName = U.MONTHS[U.addMonths(U.startOfMonth(new Date()), -1).getMonth()];
    const avgDelay = Math.round(k.delayedAvgDays * 10) / 10;
    const cards = [
      {
        id: 'active', label: 'Total Active Shipments', value: k.active, icon: 'layers', tone: 'blue',
        desc: 'Booked, moving or awaiting delivery', href: href('/shipments', { active: '1' }, true),
        foot: `${k.bookedLast7} booked in the last 7 days`,
      },
      {
        id: 'transit', label: 'Shipments In Transit', value: k.inTransit, icon: 'ship', tone: 'blue',
        desc: 'At sea, in the air, on the road or at transshipment', href: href('/shipments', { group: 'in-transit' }, true),
        foot: `${k.arrivingNext7} due to arrive in the next 7 days`,
      },
      {
        id: 'port', label: 'Shipments At Port', value: k.atPort, icon: 'anchor', tone: 'cyan',
        desc: 'At origin or destination port, airport or border post', href: href('/shipments', { group: 'at-port' }, true),
        foot: `${k.atOriginPort} at origin · ${k.atPort - k.atOriginPort} at destination`,
      },
      {
        id: 'delivered', label: 'Delivered This Month', value: k.deliveredThisMonth, icon: 'checkCircle', tone: 'green',
        desc: `Delivered since 01 ${U.MONTHS[new Date().getMonth()]} ${new Date().getFullYear()}`,
        href: href('/shipments', { status: 'Delivered', delivered: 'this-month' }),
        delta: k.deliveredPrevMonthToDate === null ? null
          : { diff: k.deliveredThisMonth - k.deliveredPrevMonthToDate, upIsGood: true, text: `vs ${k.deliveredPrevMonthToDate} delivered by ${new Date().getDate()} ${monthName}` },
      },
      {
        id: 'delayed', label: 'Delayed Shipments', value: k.delayed, icon: 'clock', tone: 'red', alert: k.delayed > 0,
        desc: `Behind planned ETA or delivery date${k.delayedOnHold ? ` · incl. ${k.delayedOnHold} on hold` : ''}`,
        href: href('/shipments', { delayed: '1', active: '1' }, true),
        foot: k.delayed ? `Average ${avgDelay} ${avgDelay === 1 ? 'day' : 'days'} behind plan` : 'All active shipments on schedule',
      },
      {
        id: 'docs', label: 'Documents Pending', value: k.docsPending, icon: 'file', tone: 'amber',
        desc: 'Needed for the current or next milestone, or overdue',
        href: href('/documents', { pending: '1' }, true), foot: `${k.docsMissing} missing or rejected · ${U.plural(k.docsShipments, 'shipment')}`,
      },
      {
        id: 'alerts', label: 'Open Alerts', value: k.openAlerts, icon: 'alert', tone: 'orange', alert: k.criticalAlerts > 0,
        desc: `${k.criticalAlerts} critical · ${k.newAlerts} not yet acknowledged`,
        href: href('/alerts', { status: 'unresolved' }, true), foot: `${k.alertsLast7} raised in the last 7 days`,
      },
    ];
    root.querySelector('#kpis').innerHTML = cards.map(App.ui.kpiCard).join('');
  }

  /* ---------------- Trend ---------------- */
  function renderTrend(list) {
    const months = Number(state.trendMonths || 6);
    const t = L.monthlyTrend(list, months);
    const body = root.querySelector('#trend-body');
    root.querySelector('#trend-legend').innerHTML = tableView.trend ? '' : App.charts.legend(t.series, 'line');
    if (lineChart) { lineChart.destroy(); lineChart = null; }
    if (tableView.trend) {
      body.innerHTML = App.charts.table(
        [{ label: 'Month' }].concat(t.series.map((s) => ({ label: s.name, num: true }))),
        t.keys.map((k, i) => [t.fullLabels[i]].concat(t.series.map((s) => U.fmtNum(s.values[i])))),
        'Monthly shipment trend',
      );
      return;
    }
    const holder = document.createElement('div');
    holder.className = 'linechart';
    body.replaceChildren(holder);
    lineChart = App.charts.line(holder, t, { title: `Shipment trend, last ${months} months`, height: 250 });
  }

  /* ---------------- Mode ---------------- */
  function renderMode(set) {
    const parts = L.modeDistribution(set).map((p) => Object.assign(p, {
      color: C.MODE_COLOR[p.key], icon: C.MODES[p.key].icon, sub: `${p.active} active`,
    }));
    const body = root.querySelector('#mode-body');
    if (tableView.mode) {
      const total = U.sum(parts, (p) => p.value);
      body.innerHTML = App.charts.table(
        [{ label: 'Mode' }, { label: 'Shipments', num: true }, { label: 'Active', num: true }, { label: 'Share', num: true }],
        parts.map((p) => [p.label, U.fmtNum(p.value), U.fmtNum(p.active), total ? `${Math.round((p.value / total) * 100)}%` : '0%']),
        'Shipments by transport mode',
      );
      return;
    }
    if (!set.length) { body.innerHTML = App.ui.emptyState({ icon: 'layers', title: 'No shipments in scope', text: 'Adjust or clear the filters above.' }); return; }
    App.charts.segbar(body, parts, {
      unit: 'shipments', hint: 'Select to open these shipments',
      onSelect: (key) => App.router.go('/shipments', Object.assign(scopeQuery({ mode: key }), state.status ? { status: state.status } : {})),
    });
  }

  /* ---------------- Status ---------------- */
  function renderStatus(set) {
    const rows = L.statusDistribution(set);
    const active = set.filter(L.isActive).length;
    root.querySelector('#status-meta').innerHTML = `<span>In scope <b>${U.fmtNum(set.length)}</b></span><span>Active <b>${U.fmtNum(active)}</b></span><span>Delivered <b>${U.fmtNum(set.length - active)}</b></span>`;
    const body = root.querySelector('#status-body');
    if (tableView.status) {
      body.innerHTML = App.charts.table(
        [{ label: 'Status' }, { label: 'Shipments', num: true }, { label: 'Share', num: true }],
        rows.map((r) => [r.label, U.fmtNum(r.value), set.length ? `${Math.round((r.value / set.length) * 100)}%` : '0%']),
        'Shipments by status',
      );
      return;
    }
    App.charts.hbars(body, rows, {
      unit: 'shipments', total: set.length, groupLabel: 'Exceptions', hint: 'Select to open these shipments',
      onSelect: (status) => App.router.go('/shipments', scopeQuery({ status })),
    });
  }

  /* ---------------- Alerts ---------------- */
  function renderAlerts(set) {
    const list = L.topAlerts(set, 5);
    const body = root.querySelector('#alerts-body');
    if (!list.length) {
      body.innerHTML = App.ui.emptyState({ icon: 'checkCircle', title: 'No open alerts', text: 'There are no unresolved exceptions for the shipments in scope.' });
      return;
    }
    body.innerHTML = `<div class="alert-list">${list.map((a) => `
      <div class="alert-row" data-alert="${esc(a.alertId)}">
        <span class="alert-row__bar sev-${esc(a.severity.toLowerCase())}" aria-hidden="true"></span>
        <div style="min-width:0">
          <a class="alert-row__title" href="#/alerts/${encodeURIComponent(a.alertId)}">${esc(a.title)}</a>
          <div class="alert-row__meta">
            ${App.ui.severityBadge(a.severity)}
            <a class="shipment-ref" href="#/shipments/${encodeURIComponent(a.shipmentId)}" title="Open shipment ${esc(a.shipmentId)}">${esc(a.shipmentId)}</a>
            <span class="alert-row__project" title="${esc(a.projectName)}">${esc(a.projectName)}</span>
            <span>${esc(a.category)}</span>
            <span title="${esc(U.fmtDateTime(a.createdAt))}">${esc(U.fmtDate(a.createdAt))}</span>
          </div>
          <div class="alert-row__desc">${esc(a.description)}</div>
        </div>
        <div class="alert-row__side">${App.ui.alertStatusBadge(a.status)}<span class="subtle" style="font-size:11px">${esc(a.alertId)}</span></div>
      </div>`).join('')}</div>`;
  }

  /* ---------------- Recent activity ---------------- */
  function etaCell(s) {
    if (s.isDelivered) return `${esc(U.fmtDate(s.actualArrivalDate))}<span class="cell-sub">Arrived</span>`;
    if (s.actualArrivalDate) return `${esc(U.fmtDate(s.actualArrivalDate))}<span class="cell-sub">Arrived</span>`;
    if (s.revisedETA) return `<span style="color:var(--red);font-weight:600">${esc(U.fmtDate(s.revisedETA))}</span><span class="cell-sub">Planned ${esc(U.fmtDate(s.plannedETA))} · +${s.etaChange.days}d</span>`;
    return `${esc(U.fmtDate(s.plannedETA))}<span class="cell-sub">On schedule</span>`;
  }

  function renderRecent(set) {
    const list = L.recentActivity(set, 8);
    const body = root.querySelector('#recent-body');
    if (!list.length) { body.innerHTML = App.ui.emptyState({ icon: 'ship', title: 'No shipments in scope', text: 'Adjust or clear the filters above.' }); return; }
    body.innerHTML = `<div class="table-wrap"><table class="table recent-table">
      <thead><tr>
        <th scope="col">Shipment ID</th><th scope="col">Project</th><th scope="col" class="col-origin">Origin</th><th scope="col">Destination</th>
        <th scope="col">Current Status</th><th scope="col">ETA</th><th scope="col" class="col-updated">Last Updated</th>
      </tr></thead>
      <tbody>${list.map((s) => {
        const last = s.history[0];
        return `<tr class="is-clickable" data-ship="${esc(s.shipmentId)}" tabindex="0" aria-label="Open shipment ${esc(s.shipmentId)}">
          <td><span class="flex gap-8">${icon(C.MODES[s.mode].icon, 'icon-sm muted')}<a class="id-link" href="#/shipments/${encodeURIComponent(s.shipmentId)}" tabindex="-1">${esc(s.shipmentId)}</a></span><span class="cell-sub">${esc(s.modeLabel)}</span></td>
          <td><span class="truncate" style="display:block;max-width:240px" title="${esc(s.projectName)} — ${esc(s.customerName)}">${esc(s.projectName)}</span><span class="cell-sub">${esc(s.purchaseOrderNumber)}</span></td>
          <td class="col-origin">${esc(s.originCity)}<span class="cell-sub">${esc(s.originPort)}</span></td>
          <td>${esc(s.destinationCity)}<span class="cell-sub">${esc(s.destinationCountry)}</span></td>
          <td>${App.ui.statusBadge(s.currentStatus, { sm: true })}${s.currentStatus !== s.stage && !s.isDelivered ? `<span class="cell-sub">Stage: ${esc(s.stage)}</span>` : ''}</td>
          <td class="nowrap">${etaCell(s)}</td>
          <td class="col-updated nowrap" title="${esc(last ? last.text : '')}">${esc(U.relTime(s.lastUpdated))}<span class="cell-sub">${esc(U.fmtDateTime(s.lastUpdated))}</span></td>
        </tr>`;
      }).join('')}</tbody></table></div>`;
  }

  /* ---------------- Interactions ---------------- */
  function onClick(e) {
    const t = e.target.closest('[data-toggle]');
    if (t) {
      const key = t.dataset.toggle;
      tableView[key] = !tableView[key];
      t.setAttribute('aria-pressed', String(tableView[key]));
      t.classList.toggle('is-on', tableView[key]);
      t.title = tableView[key] ? 'Show as chart' : 'Show as table';
      t.innerHTML = icon(tableView[key] ? 'lineChart' : 'table', 'icon-sm');
      update();
      return;
    }
    if (e.target.closest('a')) return;
    const row = e.target.closest('.alert-row[data-alert]');
    if (row) { App.router.go(`/alerts/${encodeURIComponent(row.dataset.alert)}`); return; }
    const tr = e.target.closest('tr[data-ship]');
    if (tr) App.router.go(`/shipments/${encodeURIComponent(tr.dataset.ship)}`);
  }

  App.pages.dashboard = {
    nav: 'dashboard',
    meta() { return { title: 'Dashboard', crumb: `${C.brand.clientShort} · Export logistics` }; },
    render,
    destroy() {
      if (unsub) unsub();
      unsub = null;
      if (lineChart) lineChart.destroy();
      lineChart = null;
      root = null;
      App.charts.tooltip.hide();
    },
  };
})(window.App);
