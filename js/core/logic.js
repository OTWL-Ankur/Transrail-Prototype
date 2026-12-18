/* ==========================================================================
   logic.js — business rules and aggregations (shared by every screen)

   Key definitions (one place, so every screen agrees):
   • Active shipment      : not yet delivered.
   • Delayed shipment     : active and behind its planned ETA / delivery
                            (delayDays > 0); always carries a delay reason.
   • Status               : latest operational milestone, unless a documented
                            exception applies (On Hold, then Delayed).
   • In Transit (KPI)     : active, physically moving (In Transit or At Transshipment).
   • At Port (KPI)        : active, at origin/destination port, airport or border
                            (At Origin, Arrived at Destination, Customs Clearance).
   • Open alert           : status Open, Acknowledged or In Progress.
   • Document completion  : on-file required docs ÷ required docs
                            (Not Required documents are excluded).
   • Document pending now : required and outstanding (Pending/Missing/Rejected)
                            AND overdue, rejected, or needed for the shipment's
                            current or next milestone.
   • Period filter        : a shipment is in a period if it was live during it
                            (booked before the period ends, not delivered before it starts).
                            The shipment list can instead date by booking, ETD, ETA or delivery.
   • Delayed filter       : delayDays > 0 — active shipments behind plan, or
                            delivered shipments that arrived late.
   ========================================================================== */
window.App = window.App || {};

(function (App) {
  'use strict';

  const U = App.utils;
  const C = App.config;
  const store = () => App.store;

  const isActive = (s) => !s.isDelivered;
  const isUnresolved = (a) => C.ALERT_UNRESOLVED.includes(a.status);
  const inGroup = (s, key) => isActive(s) && C.STATUS_GROUPS[key].stages.includes(s.stage);

  /* ---------------- Period ---------------- */
  const PERIOD_PRESETS = [
    { key: '30d', label: 'Last 30 days', days: 30 },
    { key: '90d', label: 'Last 90 days', days: 90 },
    { key: '6m', label: 'Last 6 months', months: 6 },
    { key: '12m', label: 'Last 12 months', months: 12 },
    { key: 'ytd', label: 'Year to date' },
    { key: 'all', label: 'All dates' },
  ];
  /** Forward-looking presets, offered where the date basis is ETD or ETA. */
  const FUTURE_PRESETS = [
    { key: 'n7', label: 'Next 7 days', ahead: 7 },
    { key: 'n30', label: 'Next 30 days', ahead: 30 },
  ];

  function resolvePeriod(p) {
    const today = U.startOfDay(new Date());
    const end = U.endOfDay(today);
    if (!p || !p.preset || p.preset === 'all') return { key: 'all', label: 'All dates', from: null, to: null };
    if (p.preset === 'custom') {
      const from = U.startOfDay(p.from); const to = U.endOfDay(p.to);
      return { key: 'custom', label: `${U.fmtDate(from)} – ${U.fmtDate(to)}`, from, to };
    }
    const ahead = FUTURE_PRESETS.find((x) => x.key === p.preset);
    if (ahead) return { key: ahead.key, label: ahead.label, from: today, to: U.endOfDay(U.addDays(today, ahead.ahead - 1)) };
    const def = PERIOD_PRESETS.find((x) => x.key === p.preset) || PERIOD_PRESETS[1];
    let from;
    if (def.days) from = U.addDays(today, -(def.days - 1));
    else if (def.months) from = U.addDays(U.addMonths(today, -def.months), 1);
    else from = new Date(today.getFullYear(), 0, 1);
    return { key: def.key, label: def.label, from, to: end };
  }

  function inPeriod(s, period) {
    if (!period || (!period.from && !period.to)) return true;
    if (period.to && s.createdAt > period.to) return false;
    if (period.from && s.actualDeliveryDate && s.actualDeliveryDate < period.from) return false;
    return true;
  }

  /** Date used when the shipment list filters by a specific date. */
  const DATE_BASIS = {
    activity: { label: 'Any activity', get: null },
    booked: { label: 'Booking date', get: (s) => s.createdAt },
    etd: { label: 'ETD', get: (s) => s.actualETD || s.estimatedETD || s.plannedETD },
    eta: { label: 'ETA', get: (s) => s.actualArrivalDate || s.revisedETA || s.plannedETA },
    delivered: { label: 'Delivery date', get: (s) => s.actualDeliveryDate },
  };
  function inPeriodBy(s, period, by) {
    const basis = DATE_BASIS[by];
    if (!basis || !basis.get) return inPeriod(s, period);
    if (!period || (!period.from && !period.to)) return true;
    const d = basis.get(s);
    if (!d) return false;
    return (!period.from || d >= period.from) && (!period.to || d <= period.to);
  }

  /* ---------------- Documents ---------------- */
  const isOutstanding = (d) => d.required && C.DOC_OUTSTANDING.includes(d.status);
  const isReceived = (d) => d.required && C.DOC_RECEIVED.includes(d.status);

  /** Milestone codes whose documents are "needed now" for a shipment. */
  function dueWindow(s) {
    const ms = s.milestones;
    const ip = ms.findIndex((m) => m.state === 'in_progress');
    const nextUp = ms.findIndex((m, i) => i > ip && m.state === 'upcoming');
    const codes = new Set();
    if (ip >= 0) codes.add(ms[ip].code);
    if (nextUp >= 0) codes.add(ms[nextUp].code);
    return codes;
  }

  function isDocDueNow(d, s) {
    if (!isOutstanding(d)) return false;
    if (d.status !== 'Pending') return true; // Missing or Rejected
    s = s || store().shipment(d.shipmentId);
    if (!s) return false;
    if (s.isDelivered) return true;
    return dueWindow(s).has(d.dueCode);
  }

  function docSummary(s) {
    const docs = store().docsOf(s.shipmentId);
    const required = docs.filter((d) => d.required);
    const count = (st) => docs.filter((d) => d.required && d.status === st).length;
    const out = {
      total: docs.length,
      required: required.length,
      available: count('Available') + count('Reviewed'),
      reviewed: count('Reviewed'),
      underReview: count('Under Review'),
      pending: count('Pending'),
      missing: count('Missing'),
      rejected: count('Rejected'),
      notRequired: docs.filter((d) => !d.required).length,
    };
    out.received = out.available + out.underReview;
    out.outstanding = out.pending + out.missing + out.rejected;
    out.completion = out.required ? Math.round((out.received / out.required) * 100) : 100;
    out.dueNow = docs.filter((d) => isDocDueNow(d, s));
    return out;
  }

  /* ---------------- Shipment filters ---------------- */
  /**
   * f: { period:{preset,from,to}, dateBy, mode, country, status, customer, origin, active,
   *      view ('active'|'delivered'|'all'), group ('in-transit'|'at-port'), delayed,
   *      deliveredIn ('this-month'), docsDue, q (free-text search) }
   */
  function filterShipments(list, f) {
    f = f || {};
    const period = f.period ? resolvePeriod(f.period) : null;
    const now = new Date();
    const monthStart = U.startOfMonth(now);
    const tokens = f.q ? searchTokens(f.q) : null;
    return list.filter((s) => {
      if (period && !inPeriodBy(s, period, f.dateBy)) return false;
      if (f.view === 'active' && s.isDelivered) return false;
      if (f.view === 'delivered' && !s.isDelivered) return false;
      if (f.origin && s.originCode !== f.origin) return false;
      if (tokens && tokens.length && !matchesTokens(s, tokens)) return false;
      if (f.mode && s.mode !== f.mode) return false;
      if (f.country && s.destinationCountry !== f.country) return false;
      if (f.status && s.currentStatus !== f.status) return false;
      if (f.customer && s.customerCode !== f.customer) return false;
      if (f.active && !isActive(s)) return false;
      if (f.group && C.STATUS_GROUPS[f.group] && !inGroup(s, f.group)) return false;
      if (f.delayed && !(s.delayDays > 0)) return false;
      if (f.deliveredIn === 'this-month' && !(s.actualDeliveryDate && s.actualDeliveryDate >= monthStart)) return false;
      if (f.docsDue && docSummary(s).dueNow.length === 0) return false;
      return true;
    });
  }

  /* ---------------- Dashboard aggregates ---------------- */
  /** Current ETA of a shipment: actual arrival, else revised, else planned. */
  const currentEta = (s) => s.actualArrivalDate || s.revisedETA || s.plannedETA;

  function kpis(set, opts) {
    opts = opts || {};
    const now = new Date();
    const weekAgo = U.addDays(now, -7);
    const weekAhead = U.endOfDay(U.addDays(now, 7));
    const active = set.filter(isActive);
    const monthStart = U.startOfMonth(now);
    const prevStart = U.addMonths(monthStart, -1);
    const prevSameDay = U.endOfDay(U.addMonths(U.startOfDay(now), -1));
    const delivered = set.filter((s) => s.actualDeliveryDate && s.actualDeliveryDate >= monthStart);
    const ids = new Set(set.map((s) => s.shipmentId));
    const alerts = store().alerts.filter((a) => ids.has(a.shipmentId) && isUnresolved(a));
    const docsDue = [];
    set.forEach((s) => { docSummary(s).dueNow.forEach((d) => docsDue.push(d)); });
    const inTransit = active.filter((s) => inGroup(s, 'in-transit'));
    const atPort = active.filter((s) => inGroup(s, 'at-port'));
    const delayed = active.filter((s) => s.delayDays > 0);

    const out = {
      active: active.length,
      bookedLast7: active.filter((s) => s.createdAt >= weekAgo).length,
      inTransit: inTransit.length,
      arrivingNext7: inTransit.filter((s) => currentEta(s) <= weekAhead).length,
      atPort: atPort.length,
      atOriginPort: atPort.filter((s) => s.stage === 'At Origin').length,
      deliveredThisMonth: delivered.length,
      // Same calendar days of last month, from the comparison set (mode/country scope only), when given.
      deliveredPrevMonthToDate: opts.compareSet
        ? opts.compareSet.filter((s) => s.actualDeliveryDate && s.actualDeliveryDate >= prevStart && s.actualDeliveryDate <= prevSameDay).length
        : null,
      delayed: delayed.length,
      delayedOnHold: delayed.filter((s) => s.currentStatus === 'On Hold').length,
      delayedAvgDays: delayed.length ? U.sum(delayed, (s) => s.delayDays) / delayed.length : 0,
      docsPending: docsDue.length,
      docsMissing: docsDue.filter((d) => d.status === 'Missing' || d.status === 'Rejected').length,
      docsShipments: new Set(docsDue.map((d) => d.shipmentId)).size,
      openAlerts: alerts.length,
      criticalAlerts: alerts.filter((a) => a.severity === 'Critical').length,
      newAlerts: alerts.filter((a) => a.status === 'Open').length,
      alertsLast7: alerts.filter((a) => a.createdAt >= weekAgo).length,
    };
    return out;
  }

  function statusDistribution(set) {
    const counts = U.groupCount(set, (s) => s.currentStatus);
    return C.STATUSES.map((st) => ({ key: st, label: st, value: counts.get(st) || 0, exception: C.EXCEPTION_STATUSES.includes(st) }));
  }

  function modeDistribution(set) {
    return C.MODE_ORDER.map((m) => {
      const ofMode = set.filter((s) => s.mode === m);
      return { key: m, label: C.MODES[m].label, value: ofMode.length, active: ofMode.filter(isActive).length };
    });
  }

  // A shipment counts in the month it was booked; deliveries count in the month delivered.
  const shipmentMonth = (s) => U.monthKey(s.createdAt);

  function monthlyTrend(list, months) {
    const keys = U.lastMonths(months, new Date());
    const total = new Map(keys.map((k) => [k, 0]));
    const delivered = new Map(keys.map((k) => [k, 0]));
    const delayed = new Map(keys.map((k) => [k, 0]));
    list.forEach((s) => {
      const k = shipmentMonth(s);
      if (total.has(k)) {
        total.set(k, total.get(k) + 1);
        if (s.delayDays > 0) delayed.set(k, delayed.get(k) + 1);
      }
      if (s.actualDeliveryDate) {
        const dk = U.monthKey(s.actualDeliveryDate);
        if (delivered.has(dk)) delivered.set(dk, delivered.get(dk) + 1);
      }
    });
    return {
      keys,
      labels: keys.map((k, i) => (i === 0 || k.endsWith('-01') ? U.monthLabel(k, true) : U.monthLabel(k))),
      fullLabels: keys.map((k) => U.monthLabel(k, true)),
      series: [
        { key: 'total', name: 'Total shipments', color: 'var(--series-1)', values: keys.map((k) => total.get(k)) },
        { key: 'delivered', name: 'Delivered', color: 'var(--series-2)', values: keys.map((k) => delivered.get(k)) },
        { key: 'delayed', name: 'Delayed', color: 'var(--series-3)', values: keys.map((k) => delayed.get(k)) },
      ],
    };
  }

  function alertSort(a, b) {
    const sr = C.SEVERITY_RANK[a.severity] - C.SEVERITY_RANK[b.severity];
    if (sr) return sr;
    const st = C.ALERT_STATUSES.indexOf(a.status) - C.ALERT_STATUSES.indexOf(b.status);
    if (st) return st;
    return b.createdAt - a.createdAt;
  }

  function topAlerts(set, n) {
    const ids = new Set(set.map((s) => s.shipmentId));
    return store().alerts.filter((a) => ids.has(a.shipmentId) && isUnresolved(a)).sort(alertSort).slice(0, n || 5);
  }

  function recentActivity(set, n) {
    return set.slice().sort((a, b) => b.lastUpdated - a.lastUpdated).slice(0, n || 8);
  }

  function destinationCountries(list) {
    return U.uniq((list || store().shipments).map((s) => s.destinationCountry)).sort();
  }

  /* ---------------- Global search ---------------- */
  const norm = (v) => String(v || '').toLowerCase().replace(/[\s\-/]/g, '');

  /** Every reference a user might type, normalised once per shipment. */
  const hayCache = new WeakMap();
  function haystack(s) {
    let h = hayCache.get(s);
    if (h) return h;
    const parts = [
      s.shipmentId, s.projectName, s.projectCode, s.customerName, s.purchaseOrderNumber, s.commercialInvoiceNumber,
      s.houseBillOfLading, s.billOfLadingNumber, s.airwayBillNumber, s.houseAirwayBill, s.bookingReference,
      s.forwarderReference, s.cargoDescription, s.hsCode, s.originCity, s.originShort, s.originPort,
      s.destinationCity, s.destinationCountry, s.destinationPort, s.carrierName, s.vesselName, s.onCarriageVessel,
      s.flightNumber, s.modeLabel, s.currentStatus,
      s.roadDetails && s.roadDetails.vehicleNo, s.roadDetails && s.roadDetails.lrNumber,
    ].concat(s.containerDetails.map((c) => c.number), s.containerDetails.map((c) => c.seal));
    h = parts.filter(Boolean).map(norm).join('|');
    hayCache.set(s, h);
    return h;
  }
  function searchTokens(q) { return String(q).trim().split(/\s+/).map(norm).filter(Boolean); }
  function matchesTokens(s, tokens) { const h = haystack(s); return tokens.every((t) => h.includes(t)); }

  function searchShipments(query, limit) {
    const q = norm(query);
    if (q.length < 2) return [];
    const hits = [];
    store().shipments.forEach((s) => {
      const fields = [
        ['Shipment ID', s.shipmentId],
        ['Project', s.projectName],
        ['Consignee', s.customerName],
        ['DI / PO number', s.purchaseOrderNumber],
        ['Invoice', s.commercialInvoiceNumber],
        ['B/L', s.houseBillOfLading],
        ['Master B/L', s.billOfLadingNumber],
        ['AWB', s.airwayBillNumber],
        ['House AWB', s.houseAirwayBill],
        ['Booking ref', s.bookingReference],
      ];
      s.containerDetails.forEach((c) => fields.push(['Container', c.number]));
      let best = null;
      fields.forEach(([label, value], i) => {
        if (!value) return;
        const nv = norm(value);
        const pos = nv.indexOf(q);
        if (pos < 0) return;
        const score = (pos === 0 ? 0 : 10) + (nv === q ? -5 : 0) + i * 0.1;
        if (!best || score < best.score) best = { label, value, score };
      });
      if (best) hits.push({ shipment: s, field: best.label, value: best.value, score: best.score + (isActive(s) ? 0 : 3) });
    });
    hits.sort((a, b) => a.score - b.score || b.shipment.lastUpdated - a.shipment.lastUpdated);
    return limit ? hits.slice(0, limit) : hits;
  }

  App.logic = {
    PERIOD_PRESETS, FUTURE_PRESETS, DATE_BASIS,
    isActive, isUnresolved, inGroup,
    resolvePeriod, inPeriod, inPeriodBy,
    isOutstanding, isReceived, isDocDueNow, docSummary, dueWindow,
    filterShipments, currentEta,
    kpis, statusDistribution, modeDistribution, monthlyTrend, shipmentMonth,
    alertSort, topAlerts, recentActivity, destinationCountries,
    searchShipments,
  };
})(window.App);
