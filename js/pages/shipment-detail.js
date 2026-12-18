/* ==========================================================================
   pages/shipment-detail.js — Module 2: Shipment details

   Header with the shipment reference, status and key facts, then tabs:
     Overview (general + cargo information, stage timeline)
     Tracking (full stage timeline with planned / estimated / actual)
     Dates · Cargo & Containers · Route · History
   The active tab is kept in the URL (#/shipments/EXP-2026-141?tab=dates).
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

  const TABS = [
    { key: 'overview', label: 'Overview', icon: 'layers' },
    { key: 'tracking', label: 'Tracking', icon: 'activity' },
    { key: 'dates', label: 'Dates', icon: 'calendar' },
    { key: 'cargo', label: 'Cargo & Containers', icon: 'container' },
    { key: 'route', label: 'Route', icon: 'pin' },
    { key: 'history', label: 'History', icon: 'clock' },
  ];
  const HISTORY_KINDS = [
    { key: '', label: 'All' },
    { key: 'milestone', label: 'Milestones' },
    { key: 'eta', label: 'Schedule changes' },
    { key: 'document', label: 'Documents' },
    { key: 'alert', label: 'Alerts' },
    { key: 'update', label: 'Updates' },
  ];
  const KIND_ICON = { milestone: 'checkCircle', eta: 'clock', exception: 'alert', route: 'pin', update: 'info', document: 'file', alert: 'bell' };

  let root = null;
  let ship = null;
  let tab = 'overview';
  let historyKind = '';
  let unsub = null;

  /* ---------------- Small helpers ---------------- */
  const dt = (v) => (v ? U.fmtDateTime(v) : '—');
  const dd = (v) => (v ? U.fmtDate(v) : '—');
  const kg = (v) => (v || v === 0 ? `${U.fmtNum(v)} kg` : '—');
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  function kv(rows) {
    return `<dl class="sd-kv">${rows.filter(Boolean).map(([k, v, cls]) => `<div class="sd-kv__item"><dt>${esc(k)}</dt><dd class="${cls || ''}">${v === null || v === undefined || v === '' ? '—' : v}</dd></div>`).join('')}</dl>`;
  }
  const t = (v) => esc(v === null || v === undefined || v === '' ? '—' : v);
  const fam = (s) => (s.mode === 'AIR' ? 'AIR' : s.mode === 'ROAD' ? 'ROAD' : 'SEA');

  /* ---------------- Stage timeline ---------------- */
  /** Per-milestone state used by the stage list and the progress bar. */
  function stageInfo(m, now) {
    const planned = m.plannedAt;
    const expected = m.estimatedAt || planned;
    if (m.state === 'completed') {
      const late = Math.max(0, U.diffDays(planned, m.actualAt) || 0);
      return { kind: 'done', badge: 'Recorded', tone: 'done', late };
    }
    const overdueDays = planned && planned < now ? Math.max(0, U.diffDays(planned, now)) : 0;
    if (overdueDays > 0) return { kind: m.state === 'in_progress' ? 'current' : 'upcoming', badge: 'Overdue', tone: 'overdue', overdueDays, expected };
    if (m.state === 'in_progress') return { kind: 'current', badge: 'In progress', tone: 'progress', expected };
    const slip = expected && planned ? U.diffDays(planned, expected) : 0;
    if (slip > 0) return { kind: 'upcoming', badge: `Delayed +${slip}d`, tone: 'delayed', slip, expected };
    return { kind: 'upcoming', badge: 'Not yet recorded', tone: 'pending', expected };
  }

  function stagesHtml(s, detailed) {
    const now = new Date();
    const ms = s.milestones;
    const done = ms.filter((m) => m.state === 'completed').length;
    const pct = Math.round((done / ms.length) * 100);
    const firstOpen = ms.findIndex((m) => m.state !== 'completed');
    const items = ms.map((m, i) => {
      const info = stageInfo(m, now);
      const isCurrent = i === firstOpen;
      const cls = ['stage', `stage--${info.tone}`, info.kind === 'done' ? 'is-done' : '', isCurrent ? 'is-current' : ''].filter(Boolean).join(' ');
      const marker = info.kind === 'done' ? icon('check', 'icon-sm') : (info.tone === 'overdue' ? '!' : String(i + 1));
      const lines = [];
      if (info.kind === 'done') {
        lines.push(`<span class="stage__label">Recorded on</span><span class="date-chip">${esc(dt(m.actualAt))}</span>${info.late ? `<span class="stage__late">+${info.late}d vs plan</span>` : ''}`);
      } else if (m.state === 'in_progress') {
        lines.push(`<span class="stage__label">Started</span><span class="date-chip">${esc(dt(m.startedAt))}</span>`);
      } else {
        lines.push(`<span class="stage__label">${info.tone === 'pending' ? 'Planned' : 'Expected'}</span><span class="date-chip date-chip--est">${esc(dt(info.expected))}</span><span class="stage__est">estimate</span>`);
      }
      if (m.code === 'TRANSSHIPMENT') {
        if (m.departed) lines.push(`<span class="stage__label">Connection departed</span><span class="date-chip">${esc(dt(m.depActualAt))}</span>`);
        else if (m.state === 'completed') lines.push(`<span class="stage__label">Connection ETD</span><span class="date-chip date-chip--est">${esc(dt(m.depEstimatedAt))}</span><span class="stage__est">estimate</span>`);
      }
      const warn = info.tone === 'overdue'
        ? `<div class="stage__warn">${icon('alert', 'icon-xs')}Planned ${esc(U.fmtDate(m.plannedAt))} · ${plural(info.overdueDays, 'day')} overdue${info.expected && info.expected > now ? ` · now expected ${esc(U.fmtDate(info.expected))}` : ''}</div>`
        : info.tone === 'delayed'
          ? `<div class="stage__warn stage__warn--soft">${icon('clock', 'icon-xs')}Planned ${esc(U.fmtDate(m.plannedAt))} · now expected ${esc(U.fmtDate(info.expected))} (+${info.slip}d)</div>`
          : '';
      const detail = detailed ? `<div class="stage__grid">
          <span>Planned</span><b>${esc(dt(m.plannedAt))}</b>
          <span>${m.state === 'completed' ? 'Actual' : 'Estimated'}</span><b class="${m.state === 'completed' ? '' : 'is-est'}">${esc(dt(m.state === 'completed' ? m.actualAt : (m.estimatedAt || m.plannedAt)))}</b>
          <span>Delay</span><b>${m.delayDays ? `+${plural(m.delayDays, 'day')}` : 'On plan'}</b>
        </div>` : '';
      return `<li class="${cls}">
        <span class="stage__marker" aria-hidden="true">${marker}</span>
        <div class="stage__body">
          <div class="stage__top">
            <span class="stage__name">${esc(m.name)}</span>
            <span class="stage-badge stage-badge--${info.tone}">${info.tone === 'done' ? icon('check', 'icon-xs') : info.tone === 'overdue' ? icon('alert', 'icon-xs') : info.tone === 'progress' ? icon('activity', 'icon-xs') : info.tone === 'delayed' ? icon('clock', 'icon-xs') : '<span class="stage-badge__ring"></span>'}${esc(info.badge)}</span>
          </div>
          <div class="stage__line">${lines.join('</div><div class="stage__line">')}</div>
          <div class="stage__meta">${icon('pin', 'icon-xs')}${esc(m.location)}</div>
          ${detailed || isCurrent ? `<div class="stage__desc">${esc(m.description)}</div>` : ''}
          ${warn}${detail}
        </div>
      </li>`;
    }).join('');
    return `<div class="stages">
        <div class="stages__summary">
          <span>${done} of ${ms.length} stages recorded</span>
          <span class="stages__pct">${pct}%</span>
        </div>
        <div class="stages__bar" role="progressbar" aria-valuemin="0" aria-valuemax="${ms.length}" aria-valuenow="${done}" aria-label="Stages recorded"><span style="width:${pct}%"></span></div>
        <ol class="stage-list">${items}</ol>
      </div>`;
  }

  /* ---------------- Route ---------------- */
  function routeProgress(s) {
    const ms = s.milestones;
    const f = fam(s);
    const done = (code) => ms.some((m) => m.code === code && m.state === 'completed');
    const ts = ms.filter((m) => m.code === 'TRANSSHIPMENT');
    const stops = s.route;
    const n = stops.length;
    const reached = stops.map(() => false);
    const left = stops.map(() => false);
    reached[0] = true;
    left[0] = done(f === 'ROAD' ? 'DEPARTED' : 'PICKUP');
    reached[1] = done(f === 'SEA' ? 'GATE_IN' : f === 'AIR' ? 'ORIGIN_AIRPORT' : 'BORDER_ARRIVED');
    left[1] = done(f === 'ROAD' ? 'BORDER_CROSSED' : 'DEPARTED');
    ts.forEach((m, i) => { reached[2 + i] = m.state === 'completed'; left[2 + i] = !!m.departed; });
    reached[n - 2] = done(f === 'ROAD' ? 'BORDER_CROSSED' : 'ARRIVED');
    left[n - 2] = done(f === 'AIR' ? 'RELEASED' : 'OUT_FOR_DELIVERY');
    reached[n - 1] = done('DELIVERED');
    let last = 0;
    reached.forEach((r, i) => { if (r) last = i; });
    return { reached, last, moving: left[last] && last < n - 1 };
  }
  function stopDate(s, i) {
    const n = s.route.length;
    const tsMs = s.milestones.filter((m) => m.code === 'TRANSSHIPMENT');
    if (i === 0) return s.cargoPickupActual ? ['Picked up', s.cargoPickupDate, true] : ['Pickup', s.cargoPickupDate, false];
    if (i === 1) return s.actualETD ? ['Departed', s.actualETD, true] : ['ETD', s.estimatedETD || s.plannedETD, false];
    if (i === n - 1) return s.actualDeliveryDate ? ['Delivered', s.actualDeliveryDate, true] : ['Delivery', s.estimatedDeliveryDate || s.plannedDeliveryDate, false];
    if (i === n - 2) return s.actualArrivalDate ? ['Arrived', s.actualArrivalDate, true] : ['ETA', s.revisedETA || s.plannedETA, false];
    const m = tsMs[i - 2];
    if (!m) return ['', null, false];
    return m.actualAt ? ['Arrived', m.actualAt, true] : ['ETA', m.estimatedAt || m.plannedAt, false];
  }
  function routeHtml(s, compact) {
    const p = routeProgress(s);
    const n = s.route.length;
    const legIcon = C.MODES[s.mode].icon;
    return `<div class="route${compact ? ' route--compact' : ''}" style="--stops:${n}">
      ${s.route.map((r, i) => {
        const state = i < p.last || (i === p.last && p.moving) ? 'passed' : i === p.last ? 'here' : 'next';
        const legState = i < p.last ? 'done' : (i === p.last && p.moving ? 'moving' : 'todo');
        const [lbl, when, actual] = stopDate(s, i);
        return `<div class="route__stop route__stop--${state}">
          ${i < n - 1 ? `<span class="route__leg route__leg--${legState}">${legState === 'moving' ? `<span class="route__vehicle">${icon(legIcon, 'icon-xs')}</span>` : ''}</span>` : ''}
          <span class="route__dot">${state === 'here' ? icon('pin', 'icon-xs') : ''}</span>
          <span class="route__role">${esc(r.role)}</span>
          <span class="route__name">${esc(r.short)}</span>
          ${compact ? '' : `<span class="route__country">${esc(r.country)}${r.code ? ` · ${esc(r.code)}` : ''}</span>`}
          ${when ? `<span class="route__date${actual ? '' : ' is-est'}">${esc(lbl)} ${esc(U.fmtShort(when))}</span>` : ''}
        </div>`;
      }).join('')}
    </div>`;
  }

  /* ---------------- Header ---------------- */
  function headerHtml(s) {
    const ai = App.shipmentTools.alertInfo(s);
    const ds = L.docSummary(s);
    const ref = App.shipmentTools.transportRef(s);
    const eta = s.actualArrivalDate || s.revisedETA || s.plannedETA;
    const etaNote = s.actualArrivalDate ? 'Arrived' : s.revisedETA ? `Revised · was ${U.fmtShort(s.plannedETA)}` : 'Planned';
    const etd = s.actualETD || s.estimatedETD || s.plannedETD;
    const etdNote = s.actualETD ? 'Departed' : (s.estimatedETD && U.diffDays(s.plannedETD, s.estimatedETD) > 0) ? `Revised · was ${U.fmtShort(s.plannedETD)}` : 'Planned';
    const del = s.actualDeliveryDate || s.estimatedDeliveryDate || s.plannedDeliveryDate;
    const delNote = s.actualDeliveryDate ? 'Delivered' : s.delayDays ? `+${s.delayDays}d vs plan` : 'Planned';
    const id = encodeURIComponent(s.shipmentId);
    const exc = s.exception && !s.isDelivered ? s.exception : null;
    return `
      <div class="sd-crumbs"><a href="#/shipments" data-back>${icon('arrowLeft', 'icon-xs')}Shipments</a><span>/</span><span>${esc(s.shipmentId)}</span></div>
      <section class="card sd-hero">
        <div class="sd-hero__top">
          <span class="sd-hero__mode" title="${esc(s.shipmentType)}">${icon(C.MODES[s.mode].icon)}</span>
          <div class="sd-hero__title">
            <h2>${esc(s.shipmentId)} ${App.ui.statusBadge(s.currentStatus)}${s.delayDays ? `<span class="sd-delay">${icon('clock', 'icon-xs')}${s.isDelivered ? `Delivered ${plural(s.delayDays, 'day')} late` : `${plural(s.delayDays, 'day')} behind plan`}</span>` : ''}</h2>
            <p><strong>${esc(s.projectName)}</strong> · ${esc(s.customerName)} · ${esc(s.purchaseOrderNumber)}</p>
          </div>
          <div class="sd-hero__actions">
            <a class="btn btn--sm" href="#/documents/${id}">${icon('file', 'icon-sm')}Documents<span class="sd-pill">${ds.completion}%</span></a>
            <a class="btn btn--sm" href="#/alerts?shipment=${id}">${icon('alert', 'icon-sm')}Alerts${ai.count ? `<span class="sd-pill sd-pill--${ai.top.toLowerCase()}">${ai.count} open</span>` : ''}</a>
            <button type="button" class="btn btn--sm" data-act="copy" title="Copy ${esc(ref.label)}">${icon('copy', 'icon-sm')}Copy ref.</button>
            <button type="button" class="btn btn--sm btn--primary" data-act="summary">${icon('download', 'icon-sm')}Summary CSV</button>
          </div>
        </div>
        ${routeHtml(s, true)}
        <div class="sd-facts">
          <div><span>Current location</span><b>${esc(s.currentLocation)}</b><small>${esc(s.currentMilestone.name)}${s.currentMilestone.state === 'in_progress' ? ' (in progress)' : ''}</small></div>
          <div><span>ETD</span><b>${esc(dd(etd))}</b><small>${esc(etdNote)}</small></div>
          <div><span>ETA</span><b class="${s.revisedETA && !s.actualArrivalDate ? 'txt-late' : ''}">${esc(dd(eta))}</b><small>${esc(etaNote)}</small></div>
          <div><span>${s.isDelivered ? 'Delivered' : 'Delivery'}</span><b class="${!s.isDelivered && s.delayDays ? 'txt-late' : ''}">${esc(dd(del))}</b><small>${esc(delNote)}</small></div>
          <div><span>Transport ref.</span><b class="mono">${esc(ref.main)}</b><small>${esc(ref.sub)}</small></div>
          <div><span>Last updated</span><b>${esc(U.relTime(s.lastUpdated))}</b><small>${esc(dt(s.lastUpdated))}</small></div>
        </div>
      </section>
      ${exc ? `<div class="sd-banner sd-banner--${exc.type === 'On Hold' ? 'hold' : 'delay'}" role="status">
          ${icon('alert', 'icon')}
          <div><strong>${exc.type === 'On Hold' ? 'Shipment on hold' : 'Shipment delayed'}${s.delayReason ? ` — ${esc(s.delayReason)}` : ''}</strong>
          <span>${esc(exc.reason)} · since ${esc(dt(exc.since))}</span></div>
          ${ai.count ? `<a class="btn btn--sm" href="#/alerts?shipment=${id}&status=unresolved">View ${plural(ai.count, 'open alert')}</a>` : ''}
        </div>` : ''}
      <nav class="sd-tabs" role="tablist" aria-label="Shipment sections">
        ${TABS.map((x) => `<button type="button" role="tab" class="sd-tab" data-tab="${x.key}" aria-selected="${x.key === tab}">${icon(x.icon, 'icon-sm')}<span>${esc(x.label)}</span></button>`).join('')}
      </nav>
      <div id="sd-panel" role="tabpanel"></div>`;
  }

  /* ---------------- Tabs ---------------- */
  function generalRows(s) {
    return [
      ['Shipment ID', `<span class="mono">${t(s.shipmentId)}</span>`],
      ['Project', t(s.projectName)],
      ['Customer / Consignee', t(s.customerName)],
      ['DI / PO number', `<span class="mono">${t(s.purchaseOrderNumber)}</span>`],
      ['Commercial invoice', `<span class="mono">${t(s.commercialInvoiceNumber)}</span>`],
      ['Shipment type', t(s.shipmentType)],
      ['Transport mode', App.ui.modeChip(s.mode)],
      ['Cargo description', t(s.cargoDescription)],
      ['HS code', `<span class="mono">${t(s.hsCode)}</span>`],
      ['Origin', `${t(s.originFacility)}<small>${t(s.originCity)}, ${t(s.originCountry)}</small>`],
      ['Destination', `${t(s.deliverySite)}<small>${t(s.destinationCountry)}</small>`],
      ['Country of destination', t(s.destinationCountry)],
      ['Incoterms', t(s.incoterms)],
      ['Freight forwarder ref.', `<span class="mono">${t(s.forwarderReference)}</span>`],
      ['Booking reference', `<span class="mono">${t(s.bookingReference)}</span>`],
      ['Carrier', t(s.carrierName)],
    ];
  }
  function cargoRows(s) {
    const c = s.containerDetails;
    const rows = [
      ['Packages', `${U.fmtNum(s.packageCount)} ${t(s.packageType)}`],
      ['Gross weight', kg(s.grossWeight)],
      ['Net weight', kg(s.netWeight)],
      ['Volume', `${U.fmtNum(s.cbm, 2)} CBM`],
    ];
    if (s.mode === 'FCL') {
      rows.push(['Container count', String(c.length)], ['Container type', `${t(s.containerType)}<small>${t(c[0] && c[0].typeLabel)}</small>`],
        ['Container numbers', c.map((x) => `<span class="mono">${esc(x.number)}</span>`).join('<br>')],
        ['Seal numbers', c.map((x) => `<span class="mono">${esc(x.seal)}</span>`).join('<br>')]);
    } else if (s.mode === 'LCL') {
      rows.push(['Consolidation', `Shared container${c[0] ? ` <span class="mono">${esc(c[0].number)}</span>` : ''}`], ['House B/L', `<span class="mono">${t(s.houseBillOfLading)}</span>`]);
    } else if (s.mode === 'AIR') {
      rows.push(['Chargeable weight', kg(s.chargeableWeight)], ['Air waybill', `<span class="mono">${t(s.airwayBillNumber)}</span>`]);
    } else {
      rows.push(['Vehicle', `<span class="mono">${t(s.roadDetails.vehicleNo)}</span>`], ['Truck type', t(s.roadDetails.truckType)]);
    }
    return rows;
  }

  function overviewHtml(s) {
    const ds = L.docSummary(s);
    const alerts = App.store.alertsOf(s.shipmentId).filter(L.isUnresolved).sort(L.alertSort);
    const id = encodeURIComponent(s.shipmentId);
    return `<div class="sd-grid">
      <div class="sd-col">
        <section class="card"><div class="card__head"><div><h3 class="card__title">General information</h3></div></div>
          <div class="card__body">${kv(generalRows(s))}</div></section>
        <section class="card"><div class="card__head"><div><h3 class="card__title">Cargo information</h3><div class="card__sub">${esc(s.shipmentType)}</div></div></div>
          <div class="card__body">${kv(cargoRows(s))}</div></section>
        <section class="card"><div class="card__head"><div><h3 class="card__title">Documents & alerts</h3></div>
            <div class="card__actions"><a class="btn btn--sm" href="#/documents/${id}">Open documents</a></div></div>
          <div class="card__body">
            <div class="sd-docbar"><div class="sd-docbar__top"><span>${ds.received} of ${ds.required} required documents on file</span><b>${ds.completion}%</b></div>
              <div class="stages__bar"><span style="width:${ds.completion}%"></span></div>
              <div class="sd-docbar__meta">${ds.dueNow.length ? `<span class="txt-late">${plural(ds.dueNow.length, 'document')} needed now</span>` : '<span>Nothing needed right now</span>'}<span>${ds.missing} missing · ${ds.rejected} rejected · ${ds.underReview} under review</span></div>
            </div>
            ${alerts.length ? `<ul class="sd-alerts">${alerts.map((a) => `<li><a href="#/alerts/${encodeURIComponent(a.alertId)}">
                ${App.ui.severityBadge(a.severity)}<span class="sd-alerts__title">${esc(a.title)}</span><span class="sd-alerts__meta">${esc(a.status)} · ${esc(U.fmtShort(a.createdAt))}</span></a></li>`).join('')}</ul>`
              : '<p class="sd-muted">No open alerts on this shipment.</p>'}
          </div></section>
      </div>
      <section class="card sd-stages-card"><div class="card__head"><div><h3 class="card__title">Shipment stages</h3><div class="card__sub">Tracking timeline · ${esc(s.shipmentType)}</div></div>
          <div class="card__actions"><button type="button" class="btn btn--sm" data-tab="tracking">Full timeline</button></div></div>
        <div class="card__body">${stagesHtml(s, false)}</div></section>
    </div>`;
  }

  function trackingHtml(s) {
    return `<section class="card"><div class="card__head"><div><h3 class="card__title">Tracking timeline</h3>
        <div class="card__sub">Recorded stages show the confirmed date; others show the current estimate. Delays are measured against the original plan.</div></div>
        <div class="card__actions sd-legend">
          <span><i class="lg lg--done"></i>Recorded</span><span><i class="lg lg--progress"></i>In progress</span><span><i class="lg lg--overdue"></i>Overdue</span><span><i class="lg lg--delayed"></i>Delayed</span><span><i class="lg lg--pending"></i>Not yet recorded</span>
        </div></div>
      <div class="card__body">${stagesHtml(s, true)}</div></section>`;
  }

  function datesHtml(s) {
    const etaDelta = s.revisedETA ? U.diffDays(s.plannedETA, s.revisedETA) : 0;
    const rows = [
      ['Cargo pickup', s.cargoPickupDate, s.cargoPickupActual ? 'Actual' : 'Planned'],
      ['Planned ETD', s.plannedETD, 'Plan'],
      ['Actual ETD', s.actualETD, s.actualETD ? 'Actual' : (s.estimatedETD ? `Expected ${U.fmtDate(s.estimatedETD)}` : '')],
      ['Planned ETA', s.plannedETA, 'Plan'],
      ['Latest revised ETA', s.revisedETA, s.revisedETA ? `+${plural(etaDelta, 'day')} vs plan` : 'No revision', s.revisedETA ? 'late' : ''],
      ['Actual arrival', s.actualArrivalDate, s.actualArrivalDate ? 'Actual' : ''],
      ['Planned delivery', s.plannedDeliveryDate, 'Plan'],
      !s.isDelivered ? ['Estimated delivery', s.estimatedDeliveryDate, s.delayDays ? `+${plural(s.delayDays, 'day')} vs plan` : 'On plan', s.delayDays ? 'late' : ''] : null,
      ['Actual delivery', s.actualDeliveryDate, s.actualDeliveryDate ? (s.delayDays ? `${plural(s.delayDays, 'day')} late` : 'On time') : ''],
    ].filter(Boolean);
    const slips = s.slips.slice().sort((a, b) => a.on - b.on);
    return `<div class="sd-grid sd-grid--even">
      <section class="card"><div class="card__head"><div><h3 class="card__title">Important dates</h3><div class="card__sub">Shown as DD MMM YYYY</div></div></div>
        ${s.revisedETA ? `<div class="sd-eta-change">${icon('clock', 'icon-sm')}<span>ETA moved from <b>${esc(U.fmtDate(s.plannedETA))}</b> to <b class="txt-late">${esc(U.fmtDate(s.revisedETA))}</b> (+${plural(etaDelta, 'day')})${s.etaChange && s.etaChange.reason ? ` — ${esc(s.etaChange.reason)}` : ''}</span></div>` : ''}
        <div class="table-wrap"><table class="table table--compact sd-dates">
          <thead><tr><th>Date</th><th>Value</th><th>Note</th></tr></thead>
          <tbody>${rows.map(([k, v, note, tone]) => `<tr><td>${esc(k)}</td><td class="nowrap${tone === 'late' ? ' txt-late' : ''}">${esc(dd(v))}</td><td class="muted">${esc(note || '')}</td></tr>`).join('')}</tbody>
        </table></div></section>
      <section class="card"><div class="card__head"><div><h3 class="card__title">Delay summary</h3><div class="card__sub">${s.delayDays ? `${s.isDelivered ? 'Delivered' : 'Running'} ${plural(s.delayDays, 'day')} behind plan` : 'No schedule changes recorded'}</div></div></div>
        <div class="card__body">${slips.length ? `<ol class="sd-slips">${slips.map((x) => `<li>
            <div class="sd-slips__top"><b>+${plural(x.days, 'day')}</b><span class="badge badge--sm tone-amber">${esc(x.reason)}</span><span class="muted">${esc(dt(x.on))}</span></div>
            <p>${esc(x.detail)}</p><small>From milestone: ${esc((s.milestones[x.idx] || {}).name || x.from)}</small></li>`).join('')}</ol>`
          : `<div class="sd-ok">${icon('checkCircle', 'icon')}<span>This shipment is running to its original plan.</span></div>`}</div></section>
    </div>`;
  }

  function cargoHtml(s) {
    const c = s.containerDetails;
    let detail = '';
    if (s.mode === 'FCL' || s.mode === 'LCL') {
      detail = `<section class="card"><div class="card__head"><div><h3 class="card__title">${s.mode === 'FCL' ? `Containers (${c.length})` : 'Consolidation container'}</h3>
          <div class="card__sub">${s.mode === 'FCL' ? `${c.length} × ${esc(s.containerType)} · ${esc(s.carrierName)}` : 'LCL — cargo shares this container with other shippers'}</div></div></div>
        <div class="table-wrap"><table class="table table--compact">
          <thead><tr><th>Container no.</th><th>Type</th><th>Seal no.</th><th>Status</th><th class="num">Packages</th><th class="num">Gross wt</th><th class="num">Net wt</th><th class="num">CBM</th><th>Location</th><th>Last update</th></tr></thead>
          <tbody>${c.map((x) => `<tr><td class="mono nowrap">${esc(x.number)}</td><td>${esc(x.type)}</td><td class="mono">${esc(x.seal)}</td><td>${esc(x.status)}</td>
            <td class="num">${U.fmtNum(x.packages)}</td><td class="num nowrap">${kg(x.grossWeight)}</td><td class="num nowrap">${kg(x.netWeight)}</td><td class="num">${U.fmtNum(x.cbm, 2)}</td>
            <td>${esc(x.location || '—')}</td><td class="nowrap">${esc(dt(x.lastUpdate))}</td></tr>`).join('')}</tbody>
        </table></div></section>`;
    } else if (s.mode === 'AIR') {
      detail = `<section class="card"><div class="card__head"><div><h3 class="card__title">Air waybill & flights</h3></div></div>
        <div class="card__body">${kv([
          ['Air waybill (master)', `<span class="mono">${t(s.airwayBillNumber)}</span>`], ['House AWB', `<span class="mono">${t(s.houseAirwayBill)}</span>`],
          ['Airline', t(s.carrierName)], ['Flight number(s)', t(s.flightNumber)],
          ['Airport of departure', t(s.originPort)], ['Airport of arrival', t(s.destinationPort)],
          ['Packages', `${U.fmtNum(s.packageCount)} ${t(s.packageType)}`], ['Gross weight', kg(s.grossWeight)], ['Chargeable weight', kg(s.chargeableWeight)],
        ])}
        <div class="table-wrap"><table class="table table--compact"><thead><tr><th>Leg</th><th>Flight</th><th>From</th><th>To</th></tr></thead>
          <tbody>${(s.flights || []).map((f, i) => `<tr><td>${i + 1}</td><td class="mono">${esc(f.no)}</td><td>${esc(f.from)}</td><td>${esc(f.to)}</td></tr>`).join('')}</tbody></table></div>
        </div></section>`;
    } else {
      const r = s.roadDetails;
      detail = `<section class="card"><div class="card__head"><div><h3 class="card__title">Truck & border crossing</h3></div></div>
        <div class="card__body">${kv([
          ['Transporter', t(r.transporter)], ['Vehicle number', `<span class="mono">${t(r.vehicleNo)}</span>`], ['Truck type', t(r.truckType)],
          ['Lorry receipt (LR)', `<span class="mono">${t(r.lrNumber)}</span>`], ['Exit border', t(r.exitBorder)], ['Entry border', t(r.entryBorder)],
          ['Packages', `${U.fmtNum(s.packageCount)} ${t(s.packageType)}`], ['Gross weight', kg(s.grossWeight)], ['Current location', t(s.currentLocation)],
        ])}</div></section>`;
    }
    return `<div class="sd-stack">${detail}
      <section class="card"><div class="card__head"><div><h3 class="card__title">Cargo</h3><div class="card__sub">${esc(s.cargoDescription)}</div></div></div>
        <div class="card__body">${kv(cargoRows(s).concat([['HS code', `<span class="mono">${t(s.hsCode)}</span>`], ['Incoterms', t(s.incoterms)]]))}</div></section>
    </div>`;
  }

  function routeTabHtml(s) {
    const isSea = fam(s) === 'SEA';
    const ts = s.transshipmentPorts.map((p) => p.name).join(', ');
    const rows = [
      ['Origin', `${t(s.originFacility)}<small>${t(s.originCity)}, ${t(s.originCountry)}</small>`],
      [fam(s) === 'AIR' ? 'Airport of departure' : fam(s) === 'ROAD' ? 'Exit border' : 'Port of loading', t(s.originPort)],
      fam(s) === 'ROAD' ? null : ['Transshipment', ts ? t(ts) : 'Direct — no transshipment'],
      [fam(s) === 'AIR' ? 'Airport of arrival' : fam(s) === 'ROAD' ? 'Entry border' : 'Port of discharge', t(s.destinationPort)],
      ['Final destination', `${t(s.deliverySite)}<small>${t(s.customerName)}, ${t(s.destinationCountry)}</small>`],
      isSea ? ['Vessel / voyage', `${t(s.vesselName)} · ${t(s.voyageNumber)}${s.onCarriageVessel ? `<small>On-carriage: ${t(s.onCarriageVessel)} · ${t(s.onCarriageVoyage)}</small>` : ''}`] : null,
      fam(s) === 'AIR' ? ['Flight number(s)', t(s.flightNumber)] : null,
      fam(s) === 'ROAD' ? ['Vehicle', `<span class="mono">${t(s.roadDetails.vehicleNo)}</span>`] : null,
      ['Carrier', t(s.carrierName)],
      isSea ? ['Master B/L', `<span class="mono">${t(s.billOfLadingNumber)}</span>`] : null,
      isSea ? ['House B/L', `<span class="mono">${t(s.houseBillOfLading)}</span>`] : null,
      ['Current location', `<b>${t(s.currentLocation)}</b>`],
    ];
    return `<div class="sd-stack">
      <section class="card"><div class="card__head"><div><h3 class="card__title">Route</h3><div class="card__sub">${esc(s.route[0].short)} → ${esc(s.route[s.route.length - 1].short)} · ${esc(s.shipmentType)}</div></div></div>
        <div class="card__body">${routeHtml(s, false)}
        ${s.routeChange ? `<div class="sd-eta-change">${icon('pin', 'icon-sm')}<span>Route changed on ${esc(dt(s.routeChange.on))}: transshipment <b>${esc(s.routeChange.from)}</b> replaced by <b>${esc(s.routeChange.to)}</b></span></div>` : ''}
        </div></section>
      <section class="card"><div class="card__head"><div><h3 class="card__title">Transportation details</h3></div></div>
        <div class="card__body">${kv(rows.filter(Boolean))}</div></section>
    </div>`;
  }

  function historyHtml(s) {
    const list = s.history.filter((e) => !historyKind || e.kind === historyKind || (historyKind === 'eta' && (e.kind === 'exception' || e.kind === 'route')));
    const counts = {};
    s.history.forEach((e) => { const k = e.kind === 'exception' || e.kind === 'route' ? 'eta' : e.kind; counts[k] = (counts[k] || 0) + 1; });
    let lastDay = '';
    return `<section class="card"><div class="card__head"><div><h3 class="card__title">Activity history</h3><div class="card__sub">${plural(s.history.length, 'event')}, latest first</div></div>
        <div class="card__actions"><div class="segmented sd-hist-filter" role="group" aria-label="Filter history">
          ${HISTORY_KINDS.map((k) => `<button type="button" data-hist="${k.key}" aria-pressed="${historyKind === k.key}">${esc(k.label)}${k.key ? ` <span class="seg-count">${counts[k.key] || 0}</span>` : ''}</button>`).join('')}
        </div></div></div>
      <div class="card__body">${list.length ? `<ol class="sd-history">${list.map((e) => {
        const day = U.fmtDate(e.at);
        const head = day !== lastDay ? `<li class="sd-history__day">${esc(day)}</li>` : '';
        lastDay = day;
        return `${head}<li class="sd-history__item sd-history__item--${esc(e.kind)}"><span class="sd-history__icon">${icon(KIND_ICON[e.kind] || 'info', 'icon-xs')}</span>
          <span class="sd-history__time">${esc(U.fmtTime(e.at))}</span><span class="sd-history__text">${esc(e.text)}</span></li>`;
      }).join('')}</ol>` : App.ui.emptyState({ icon: 'clock', title: 'No events of this type' })}</div></section>`;
  }

  const PANEL = { overview: overviewHtml, tracking: trackingHtml, dates: datesHtml, cargo: cargoHtml, route: routeTabHtml, history: historyHtml };

  /* ---------------- Render ---------------- */
  function drawPanel() {
    root.querySelector('#sd-panel').innerHTML = PANEL[tab](ship);
    U.qsa('.sd-tab', root).forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
  }
  function draw() {
    ship = App.store.shipment(ship.shipmentId) || ship;
    root.innerHTML = headerHtml(ship);
    drawPanel();
  }

  function render(el, route) {
    root = el;
    const s = App.store.shipment(route.params.id);
    if (!s) {
      el.innerHTML = `<div class="card">${App.ui.emptyState({ icon: 'search', title: `Shipment ${route.params.id} was not found`, text: 'Check the reference or search again from the top bar.', actionHtml: '<a class="btn btn--primary" href="#/shipments">Go to shipments</a>' })}</div>`;
      return;
    }
    ship = s;
    tab = PANEL[route.query.tab] ? route.query.tab : 'overview';
    historyKind = '';
    draw();

    el.addEventListener('click', (e) => {
      const tb = e.target.closest('[data-tab]');
      if (tb) {
        tab = tb.dataset.tab;
        App.router.setQuery(tab === 'overview' ? {} : { tab });
        drawPanel();
        if (!tb.classList.contains('sd-tab')) root.querySelector('.sd-tabs').scrollIntoView({ block: 'start', behavior: 'smooth' });
        return;
      }
      const h = e.target.closest('[data-hist]');
      if (h) { historyKind = h.dataset.hist; drawPanel(); return; }
      const back = e.target.closest('[data-back]');
      if (back) { e.preventDefault(); App.router.back('/shipments'); return; }
      const act = e.target.closest('[data-act]');
      if (!act) return;
      if (act.dataset.act === 'summary') App.shipmentTools.downloadSummary(ship);
      if (act.dataset.act === 'copy') {
        const ref = App.shipmentTools.transportRef(ship);
        U.copyText(ref.copy).then((ok) => App.ui.toast(ok ? `Copied ${ref.copy}` : `The browser blocked copying. Reference: ${ref.copy}`, ok ? undefined : 'info'));
      }
    });
    el.addEventListener('keydown', (e) => {
      const tb = e.target.closest('.sd-tab');
      if (!tb || !['ArrowRight', 'ArrowLeft'].includes(e.key)) return;
      const tabs = U.qsa('.sd-tab', root);
      const i = tabs.indexOf(tb) + (e.key === 'ArrowRight' ? 1 : -1);
      const next = tabs[(i + tabs.length) % tabs.length];
      next.focus(); next.click();
    });
    unsub = App.store.on(() => { if (root && root.isConnected) draw(); });
  }

  App.pages.shipmentDetail = {
    nav: 'shipments',
    meta(m) {
      const s = App.store.shipment(m.params.id);
      return { title: m.params.id, crumb: s ? `Shipments › ${s.projectName}` : 'Shipments › Shipment details' };
    },
    render,
    destroy() { if (unsub) unsub(); unsub = null; root = null; },
  };
})(window.App);
