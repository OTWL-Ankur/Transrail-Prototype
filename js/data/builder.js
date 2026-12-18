/* ==========================================================================
   builder.js — turns seeds into complete, internally consistent records

   Output (App.data after App.store.init):
     shipments[]  — full shipment records (milestones, containers, dates, history)
     documents[]  — every required/conditional document per shipment
     alerts[]     — every alert, each linked to an existing shipment

   Consistency is by construction:
     • planned milestone dates are derived from a few key dates
     • actual = planned + cumulative schedule slips (each slip has a reason)
     • upcoming milestones never carry actual timestamps
     • document status follows milestone progress (unless explicitly overridden)
   ========================================================================== */
window.App = window.App || {};

(function (App) {
  'use strict';

  const U = App.utils;
  const M = App.master;
  const C = App.config;

  /** Bump when seed data changes so stale localStorage overrides are discarded. */
  const DATA_VERSION = 5;

  const FAMILY = { FCL: 'SEA', LCL: 'SEA', AIR: 'AIR', ROAD: 'ROAD' };

  const TEMPLATE = {
    SEA: ['CREATED', 'BOOKING', 'PICKUP', 'ORIGIN_WH', 'EXPORT_CUSTOMS', 'GATE_IN', 'DEPARTED', 'TS', 'ARRIVED', 'IMPORT_CUSTOMS', 'RELEASED', 'OUT_FOR_DELIVERY', 'DELIVERED'],
    AIR: ['CREATED', 'PICKUP', 'ORIGIN_AIRPORT', 'EXPORT_CUSTOMS', 'DEPARTED', 'TS', 'ARRIVED', 'IMPORT_CUSTOMS', 'RELEASED', 'DELIVERED'],
    ROAD: ['CREATED', 'BOOKING', 'PICKUP', 'DEPARTED', 'BORDER_ARRIVED', 'EXPORT_CUSTOMS', 'BORDER_CROSSED', 'IMPORT_CUSTOMS', 'RELEASED', 'OUT_FOR_DELIVERY', 'DELIVERED'],
  };

  const NAMES = {
    SEA: {
      CREATED: 'Shipment Created', BOOKING: 'Booking Confirmed', PICKUP: 'Cargo Picked Up',
      ORIGIN_WH: 'Cargo Received at Origin Warehouse', EXPORT_CUSTOMS: 'Export Customs Clearance',
      GATE_IN: 'Gate In at Origin Port', DEPARTED: 'Vessel Departed', TRANSSHIPMENT: 'Transshipment',
      ARRIVED: 'Vessel Arrived at Destination Port', IMPORT_CUSTOMS: 'Import Customs Clearance',
      RELEASED: 'Cargo Released', OUT_FOR_DELIVERY: 'Out for Delivery', DELIVERED: 'Delivered',
    },
    AIR: {
      CREATED: 'Shipment Created', PICKUP: 'Cargo Picked Up', ORIGIN_AIRPORT: 'Received at Origin Airport',
      EXPORT_CUSTOMS: 'Export Customs Clearance', DEPARTED: 'Flight Departed', TRANSSHIPMENT: 'Transshipment',
      ARRIVED: 'Flight Arrived', IMPORT_CUSTOMS: 'Import Customs Clearance', RELEASED: 'Cargo Released',
      DELIVERED: 'Delivered',
    },
    ROAD: {
      CREATED: 'Shipment Created', BOOKING: 'Truck Booking Confirmed', PICKUP: 'Cargo Loaded & Picked Up',
      DEPARTED: 'Departed Origin', BORDER_ARRIVED: 'Arrived at Border Checkpost',
      EXPORT_CUSTOMS: 'Export Customs Clearance', BORDER_CROSSED: 'Border Crossed',
      IMPORT_CUSTOMS: 'Import Customs Clearance', RELEASED: 'Cargo Released',
      OUT_FOR_DELIVERY: 'Out for Delivery', DELIVERED: 'Delivered',
    },
  };

  /** Default local times for derived milestones. */
  const TIMES = {
    SEA: { CREATED: '10:15', BOOKING: '15:40', PICKUP: '09:30', ORIGIN_WH: '18:20', EXPORT_CUSTOMS: '14:05', GATE_IN: '21:45', DEPARTED: '06:30', TRANSSHIPMENT: '11:00', TS_DEP: '18:00', ARRIVED: '04:50', IMPORT_CUSTOMS: '16:10', RELEASED: '11:25', OUT_FOR_DELIVERY: '07:30', DELIVERED: '14:40' },
    AIR: { CREATED: '11:20', PICKUP: '09:00', ORIGIN_AIRPORT: '15:30', EXPORT_CUSTOMS: '19:10', DEPARTED: '02:15', TRANSSHIPMENT: '06:40', TS_DEP: '14:20', ARRIVED: '09:35', IMPORT_CUSTOMS: '15:20', RELEASED: '10:00', DELIVERED: '15:00' },
    ROAD: { CREATED: '12:05', BOOKING: '16:30', PICKUP: '08:00', DEPARTED: '13:30', BORDER_ARRIVED: '18:40', EXPORT_CUSTOMS: '10:20', BORDER_CROSSED: '16:45', IMPORT_CUSTOMS: '13:30', RELEASED: '17:00', OUT_FOR_DELIVERY: '06:30', DELIVERED: '15:10' },
  };

  const ETA_CODE = { SEA: 'ARRIVED', AIR: 'ARRIVED', ROAD: 'BORDER_CROSSED' };

  /** Documents: which apply per transport family, when they fall due, and upload offset (hours) vs the due milestone. */
  const DOC_SET = {
    SEA: ['CI', 'PL', 'SB', 'INSP', 'INS', 'DBL', 'BL', 'COO', 'CCD', 'DO', 'POD'],
    AIR: ['CI', 'PL', 'SB', 'INSP', 'INS', 'AWB', 'COO', 'CCD', 'POD'],
    ROAD: ['CI', 'PL', 'SB', 'INS', 'COO', 'OTH', 'CCD', 'POD'],
  };
  const DOC_DUE = { CI: 'PICKUP', PL: 'PICKUP', SB: 'EXPORT_CUSTOMS', INSP: 'EXPORT_CUSTOMS', INS: 'DEPARTED', DBL: 'GATE_IN', BL: 'DEPARTED', AWB: 'DEPARTED', COO: 'DEPARTED', OTH: 'DEPARTED', CCD: 'IMPORT_CUSTOMS', DO: 'RELEASED', POD: 'DELIVERED' };
  const DOC_OFFSET_H = { CI: -30, PL: -30, SB: 0, INSP: -20, INS: -18, DBL: -30, BL: 26, AWB: -4, COO: -10, OTH: 0, CCD: 0, DO: 0, POD: 20 };
  const EXPORTER_DOCS = ['CI', 'PL', 'INSP', 'COO', 'INS'];
  const INSURED_TERMS = ['CIF', 'CIP', 'DAP', 'DDP'];

  /* ------------------------------------------------------------------ */
  /* Context & small helpers                                             */
  /* ------------------------------------------------------------------ */

  function makeContext() {
    const now = new Date();
    const today = U.startOfDay(now);
    const shift = U.diffDays(App.seed.BASE_DATE, today);
    return {
      now, today, shift,
      /** authored date string → shifted Date (local time). */
      d(s) { const v = U.parseDate(s); return v ? U.addDays(v, shift) : null; },
    };
  }

  const hasTime = (s) => typeof s === 'string' && /T\d\d:\d\d/.test(s);
  function setTime(d, hhmm) {
    const out = new Date(d.getTime());
    const [h, m] = hhmm.split(':').map(Number);
    out.setHours(h, m, 0, 0);
    return out;
  }
  const addHours = (d, h) => new Date(d.getTime() + h * U.MS_HOUR);
  /** Keep the date, move the clock into office hours (08:30–19:30). */
  function officeHours(d, salt) {
    const out = new Date(d.getTime());
    const hr = out.getHours();
    if (hr < 8 || (hr === 8 && out.getMinutes() < 30)) out.setHours(9, U.hash(salt) % 50, 0, 0);
    else if (hr >= 20) out.setHours(18, 10 + (U.hash(salt) % 45), 0, 0);
    return out;
  }
  const maxDate = (a, b) => (a > b ? a : b);
  const minDate = (a, b) => (a < b ? a : b);

  function digits(seedStr, n) {
    const r = U.rng(U.hash(seedStr));
    let s = String(1 + Math.floor(r() * 9));
    for (let i = 1; i < n; i++) s += Math.floor(r() * 10);
    return s;
  }

  /** ISO 6346 container check digit. */
  const ISO_VAL = (() => {
    const map = {}; let v = 10;
    for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') { if (v % 11 === 0) v++; map[ch] = v; v++; }
    return map;
  })();
  function containerNumber(prefix, seedStr) {
    const six = digits(seedStr, 6);
    const code = prefix + six;
    let total = 0;
    for (let i = 0; i < 10; i++) {
      const ch = code[i];
      total += (/\d/.test(ch) ? Number(ch) : ISO_VAL[ch]) * Math.pow(2, i);
    }
    return `${prefix} ${six}-${(total % 11) % 10}`;
  }
  function awbNumber(prefix, seedStr) {
    const serial = digits(seedStr, 7);
    return `${prefix}-${serial}${Number(serial) % 7}`;
  }

  /** Resolve {d:..}, {s:..}, {c0}, {fwd} and {client} placeholders in authored text. */
  function fillText(text, ctx, ship) {
    if (!text) return '';
    return String(text)
      .replace(/\{fwd\}/g, C.brand.forwarderShort)
      .replace(/\{client\}/g, C.brand.clientShort)
      .replace(/\{d:([\d-]+)\}/g, (_, s) => U.fmtDate(ctx.d(s)))
      .replace(/\{s:([\d-]+)\}/g, (_, s) => U.fmtShort(ctx.d(s)))
      .replace(/\{c(\d)\}/g, (_, i) => (ship && ship.containerDetails[i] ? ship.containerDetails[i].number : 'container'));
  }

  /** Indian financial-year export invoice number, e.g. TLL/EXP/26-27/0412. */
  const fyOf = (d) => (d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1);
  function invoiceNumber(created, fySeq) {
    const y = fyOf(created);
    const fy = `${String(y).slice(2)}-${String(y + 1).slice(2)}`;
    return `TLL/EXP/${fy}/${String(fySeq).padStart(4, '0')}`;
  }

  /* ------------------------------------------------------------------ */
  /* Shipment                                                            */
  /* ------------------------------------------------------------------ */

  function buildShipment(seed, ctx, seq, invNo, id) {
    const lane = M.lanes[seed.lane];
    const mode = lane.mode;
    const fam = FAMILY[mode];
    const cust = M.customers[lane.cust];
    const prod = M.products[seed.product];
    const carrier = M.carriers[lane.carrier];
    const plant = M.places[lane.plant];
    const cfs = M.places[lane.pol === 'INMUN' ? 'CFS_MUN' : 'CFS_NSA'];
    const FC = C.brand.forwarderCode;
    const T = TIMES[fam];
    const h = (s) => `${seed.key}:${s}`;
    const yy = String(ctx.d(seed.dates.created).getFullYear()).slice(2);
    const now = ctx.now;

    const pol = fam === 'ROAD' ? null : M.places[lane.pol];
    const pod = fam === 'ROAD' ? null : M.places[lane.pod];
    const exitB = fam === 'ROAD' ? M.places[lane.exitBorder] : null;
    const entryB = fam === 'ROAD' ? M.places[lane.entryBorder] : null;
    const K = seed.dates;
    const day = (s) => U.startOfDay(ctx.d(s));

    // ---- Via (transshipment) stops -------------------------------------
    const viaSpec = (seed.via || defaultVia(lane, seed)).map((v) => ({
      place: M.places[v.port],
      code: v.port,
      arr: hasTime(v.arr) ? ctx.d(v.arr) : setTime(day(v.arr), T.TRANSSHIPMENT),
      dep: hasTime(v.dep) ? ctx.d(v.dep) : setTime(day(v.dep), T.TS_DEP),
    }));

    // ---- Transport identities ------------------------------------------
    const ident = {};
    if (fam === 'SEA') {
      const vi = U.hash(h('vessel')) % carrier.vessels.length;
      ident.vessel = seed.vessel || carrier.vessels[vi];
      ident.voyage = `${digits(h('voy'), 3).slice(0, 3)}${lane.voy || 'W'}`;
      if (viaSpec.length) {
        const pool = carrier.feeders || carrier.vessels.filter((v) => v !== ident.vessel);
        ident.vessel2 = seed.vessel2 || pool[U.hash(h('vessel2')) % pool.length];
        ident.voyage2 = `${digits(h('voy2'), 3)}${lane.voy || 'W'}`;
      }
      ident.mbl = `${carrier.scac}${lane.pol === 'INMUN' ? 'MUN' : 'BOM'}${digits(h('mbl'), 7)}`;
      ident.hbl = `${FC}${lane.pol === 'INMUN' ? 'MUN' : 'NSA'}${String(260000 + seq * 37).slice(-6)}`;
      ident.booking = digits(h('bkg'), 9);
    } else if (fam === 'AIR') {
      ident.flights = (lane.flights || []).slice();
      ident.awb = awbNumber(carrier.awbPrefix, h('awb'));
      ident.hawb = `${FC}-BOM-${digits(h('hawb'), 6)}`;
      ident.booking = `${carrier.iata}${digits(h('bkg'), 7)}`;
    } else {
      ident.vehicle = seed.vehicle || `${plant.rto} ${'ABCDEFGHJKLMNPRSTUVWXZ'[U.hash(h('veh')) % 22]}${'ABCDEFGHJKLMNPRSTUVWXZ'[U.hash(h('veh2')) % 22]} ${digits(h('vehno'), 4)}`;
      ident.lr = `${carrier.lrPrefix}/${plant.lr}/${yy}/${digits(h('lr'), 5)}`;
      ident.booking = `${carrier.lrPrefix}-BK-${digits(h('bkg'), 6)}`;
    }
    const fwdRef = `${FC}-EX-${yy}-${String(10400 + seq * 7)}`;

    // ---- Milestone skeleton --------------------------------------------
    const items = [];
    TEMPLATE[fam].forEach((code) => {
      if (code === 'TS') viaSpec.forEach((v, i) => items.push({ code: 'TRANSSHIPMENT', key: `TS${i}`, via: i }));
      else items.push({ code, key: code });
    });
    const idxOf = (code) => items.findIndex((it) => it.code === code);

    // ---- Planned dates --------------------------------------------------
    const P = {};
    const explicit = {};
    const at = (d, hhmm) => setTime(d, hhmm);
    const etdDay = day(K.etd), etaDay = day(K.eta), delDay = day(K.delivery), pickDay = day(K.pickup);

    P.CREATED = hasTime(K.created) ? ctx.d(K.created) : at(day(K.created), T.CREATED);
    if (T.BOOKING) P.BOOKING = K.booking ? at(day(K.booking), T.BOOKING) : at(U.addDays(day(K.created), 1), T.BOOKING);
    P.PICKUP = hasTime(K.pickup) ? ctx.d(K.pickup) : at(pickDay, T.PICKUP);
    explicit.PICKUP = hasTime(K.pickup);
    P.DEPARTED = hasTime(K.etd) ? ctx.d(K.etd) : at(etdDay, T.DEPARTED);
    explicit.DEPARTED = hasTime(K.etd);

    if (fam === 'SEA') {
      P.ORIGIN_WH = at(minDate(U.addDays(pickDay, 1), etdDay), T.ORIGIN_WH);
      P.EXPORT_CUSTOMS = at(maxDate(U.startOfDay(P.ORIGIN_WH), U.addDays(etdDay, -3)), T.EXPORT_CUSTOMS);
      P.GATE_IN = at(maxDate(U.startOfDay(P.EXPORT_CUSTOMS), U.addDays(etdDay, -2)), T.GATE_IN);
    } else if (fam === 'AIR') {
      P.ORIGIN_AIRPORT = at(U.addDays(pickDay, lane.toAirport || 0), T.ORIGIN_AIRPORT);
      P.EXPORT_CUSTOMS = at(U.diffDays(pickDay, etdDay) >= 1 ? U.addDays(etdDay, -1) : etdDay, T.EXPORT_CUSTOMS);
    } else {
      P.BORDER_ARRIVED = at(U.addDays(etaDay, -1), T.BORDER_ARRIVED);
      P.EXPORT_CUSTOMS = at(etaDay, T.EXPORT_CUSTOMS);
    }
    viaSpec.forEach((v, i) => { P[`TS${i}`] = v.arr; explicit[`TS${i}`] = true; });
    const etaCode = ETA_CODE[fam];
    P[etaCode] = hasTime(K.eta) ? ctx.d(K.eta) : at(etaDay, T[etaCode]);
    explicit[etaCode] = hasTime(K.eta);

    const span = U.diffDays(etaDay, delDay);
    if (fam === 'SEA') {
      P.IMPORT_CUSTOMS = at(U.addDays(etaDay, Math.max(1, Math.round(span * 0.35))), T.IMPORT_CUSTOMS);
      P.RELEASED = at(maxDate(U.startOfDay(P.IMPORT_CUSTOMS), U.addDays(etaDay, Math.max(1, Math.round(span * 0.6)))), T.RELEASED);
      P.OUT_FOR_DELIVERY = at(delDay, T.OUT_FOR_DELIVERY);
    } else if (fam === 'AIR') {
      P.IMPORT_CUSTOMS = at(etaDay, T.IMPORT_CUSTOMS);
      P.RELEASED = at(U.addDays(etaDay, 1), T.RELEASED);
    } else {
      P.IMPORT_CUSTOMS = at(U.addDays(etaDay, 1), T.IMPORT_CUSTOMS);
      P.RELEASED = at(U.addDays(etaDay, 1), T.RELEASED);
      P.OUT_FOR_DELIVERY = at(delDay, T.OUT_FOR_DELIVERY);
    }
    P.DELIVERED = hasTime(K.delivery) ? ctx.d(K.delivery) : at(delDay, T.DELIVERED);
    explicit.DELIVERED = hasTime(K.delivery);

    Object.entries(seed.plan || {}).forEach(([code, v]) => { P[code] = ctx.d(v); explicit[code] = true; });

    // enforce chronological planned dates
    items.forEach((it, i) => {
      it.plannedAt = P[it.key];
      if (i > 0 && it.plannedAt < items[i - 1].plannedAt) it.plannedAt = U.addMinutes(items[i - 1].plannedAt, 40);
    });

    // ---- Slips (schedule changes) --------------------------------------
    const slips = (seed.slips || []).map((s) => ({
      from: s.from, idx: idxOf(s.from), days: s.days, reason: s.reason,
      detail: fillText(s.detail, ctx, null), on: ctx.d(s.on),
    }));
    const slipAt = items.map((_, i) => U.sum(slips.filter((s) => s.idx <= i), (s) => s.days));

    // ---- Progress & actuals -------------------------------------------
    const progIdx = idxOf(seed.progress);
    const ip = seed.inProgress;
    const ipIdx = ip ? idxOf(ip.code) : -1;

    items.forEach((it, i) => {
      const est = U.addDays(it.plannedAt, slipAt[i]);
      if (i <= progIdx) {
        it.state = 'completed';
        if (seed.actual && seed.actual[it.code]) it.actualAt = ctx.d(seed.actual[it.code]);
        else {
          const jitter = explicit[it.key] ? 0 : (U.hash(h(`j:${it.key}`)) % 61) - 25;
          it.actualAt = U.addMinutes(est, jitter);
        }
      } else if (i === ipIdx) {
        it.state = 'in_progress';
        it.startedAt = ctx.d(ip.at);
        it.estimatedAt = est;
      } else {
        it.state = 'upcoming';
        it.estimatedAt = est;
      }
    });

    // keep actual timestamps in the past and in order
    const completed = items.filter((it) => it.state === 'completed');
    completed.forEach((it, i) => {
      const latest = new Date(now.getTime() - (completed.length - i) * 4 * U.MS_MIN);
      if (it.actualAt > latest) it.actualAt = latest;
      if (i > 0 && it.actualAt <= completed[i - 1].actualAt) it.actualAt = U.addMinutes(completed[i - 1].actualAt, 15);
    });
    items.forEach((it) => {
      if (it.state === 'in_progress') {
        const prev = completed.length ? completed[completed.length - 1].actualAt : it.plannedAt;
        if (it.startedAt < prev) it.startedAt = U.addMinutes(prev, 20);
        if (it.startedAt > now) it.startedAt = U.addMinutes(now, -3);
      }
      const ref = it.actualAt || it.estimatedAt;
      it.delayDays = Math.max(0, U.diffDays(it.plannedAt, ref) || 0);
    });

    // transshipment departure details
    items.forEach((it, i) => {
      if (it.code !== 'TRANSSHIPMENT') return;
      const v = viaSpec[it.via];
      it.port = v.code;
      it.depPlannedAt = v.dep;
      it.depEstimatedAt = U.addDays(v.dep, slipAt[i + 1] || slipAt[i]);
      it.departed = progIdx > i || (progIdx === i && !!seed.tsDeparted);
      if (it.departed) {
        let dep = it.depEstimatedAt;
        if (dep > now) dep = U.addMinutes(now, -5);
        it.depActualAt = dep;
      }
    });

    // ---- Names, locations, descriptions --------------------------------
    const first = (arr) => arr && arr[0];
    const nextStopAfter = (i) => {
      const nxt = items.slice(i + 1).find((x) => x.code === 'TRANSSHIPMENT');
      return nxt ? viaSpec[nxt.via].place : pod;
    };
    const flightFor = (legIdx) => (ident.flights ? ident.flights[Math.min(legIdx, ident.flights.length - 1)] : '');
    const lastFlight = ident.flights ? ident.flights[ident.flights.length - 1] : '';

    const shipCtx = { seed, lane, mode, fam, cust, prod, carrier, plant, cfs, pol, pod, exitB, entryB, ident, viaSpec, id };

    items.forEach((it, i) => {
      const nm = NAMES[fam][it.code];
      it.name = it.code === 'TRANSSHIPMENT' ? `${nm} – ${viaSpec[it.via].place.short}` : nm;
      it.location = milestoneLocation(it, shipCtx);
      it.description = milestoneDescription(it, i, shipCtx, { nextStopAfter, flightFor, lastFlight, seed });
      it.seq = i + 1;
    });

    // ---- Stage, status, exception, delay -------------------------------
    const curIdx = ipIdx >= 0 ? ipIdx : progIdx;
    const cur = items[curIdx];
    const stage = stageFor(cur);
    const delivered = items[items.length - 1].state === 'completed';
    const totalSlip = slipAt[slipAt.length - 1] || 0;
    const plannedDelivery = items[items.length - 1].plannedAt;
    const actualDelivery = delivered ? items[items.length - 1].actualAt : null;
    const delayDays = delivered ? Math.max(0, U.diffDays(plannedDelivery, actualDelivery)) : Math.max(0, totalSlip);
    const primarySlip = slips.slice().sort((a, b) => b.days - a.days)[0] || null;

    let exception = null;
    if (seed.exception) {
      exception = { type: seed.exception.type, since: ctx.d(seed.exception.since), reason: fillText(seed.exception.reason, ctx, null) };
    } else if (!delivered && delayDays > 0) {
      exception = { type: 'Delayed', since: primarySlip ? primarySlip.on : now, reason: primarySlip ? primarySlip.detail : 'Behind schedule' };
    }
    const status = delivered ? 'Delivered' : (exception ? exception.type : stage);

    // ---- Key dates ------------------------------------------------------
    const depIt = items[idxOf('DEPARTED')];
    const etaIdx = idxOf(etaCode);
    const etaIt = items[etaIdx];
    const etaSlip = slipAt[etaIdx];
    const revisedETA = etaSlip ? U.addDays(etaIt.plannedAt, etaSlip) : null;
    const pickupIt = items[idxOf('PICKUP')];

    // ---- Cargo & containers --------------------------------------------
    const jit = (k, pct) => 1 + (((U.hash(h(k)) % 1000) / 1000) * 2 - 1) * pct;
    const pkgs = seed.pkgs;
    const grossWeight = Math.round(pkgs * prod.kg * jit('gw', 0.02));
    const netWeight = Math.round(grossWeight * (0.925 + (U.hash(h('nw')) % 30) / 1000));
    const cbm = Math.round(pkgs * prod.cbm * jit('cbm', 0.03) * 100) / 100;
    const chargeableWeight = fam === 'AIR' ? Math.ceil(Math.max(grossWeight, cbm * 167) * 2) / 2 : null;

    const containerDetails = buildContainers(seed, shipCtx, { pkgs, grossWeight, netWeight, cbm, items, cur, curIdx, delivered, exception, now, h });

    // ---- Route ----------------------------------------------------------
    const route = [];
    route.push({ role: 'Origin', name: plant.name, short: plant.short, country: plant.country });
    if (fam === 'ROAD') {
      route.push({ role: 'Exit Border', name: exitB.name, short: exitB.short, country: exitB.country });
      route.push({ role: 'Entry Border', name: entryB.name, short: entryB.short, country: entryB.country });
    } else {
      route.push({ role: fam === 'AIR' ? 'Airport of Departure' : 'Port of Loading', name: pol.name, short: pol.short, code: pol.code, country: pol.country });
      viaSpec.forEach((v) => route.push({ role: 'Transshipment', name: v.place.name, short: v.place.short, code: v.code, country: v.place.country }));
      route.push({ role: fam === 'AIR' ? 'Airport of Arrival' : 'Port of Discharge', name: pod.name, short: pod.short, code: pod.code, country: pod.country });
    }
    route.push({ role: 'Final Destination', name: `${cust.name} – ${cust.site}, ${cust.city}`, short: cust.city, country: cust.country });

    const destPlace = pod || entryB;
    const shipment = {
      key: seed.key,
      seq,
      shipmentId: id,
      generated: !!seed.generated,
      customerName: cust.name,
      customerCode: cust.code,
      consigneeName: cust.name,
      projectName: cust.project,
      projectCode: cust.projectCode,
      deliverySite: `${cust.site}, ${cust.city}`,
      purchaseOrderNumber: seed.po,
      commercialInvoiceNumber: invNo,
      mode,
      modeLabel: C.MODES[mode].label,
      shipmentType: C.MODES[mode].long,
      cargoDescription: cargoText(prod, cust) + (seed.cargoNote || ''),
      hsCode: prod.hs,
      originCountry: plant.country,
      originCode: lane.plant,
      originShort: plant.short,
      originCity: plant.city,
      originFacility: plant.name,
      originPort: fam === 'ROAD' ? exitB.name : pol.name,
      originPortCode: fam === 'ROAD' ? null : pol.code,
      destinationCountry: cust.country,
      destinationCity: cust.city,
      destinationPort: destPlace.name,
      destinationPortCode: fam === 'ROAD' ? null : pod.code,
      transshipmentPorts: viaSpec.map((v) => ({ code: v.code, name: v.place.name, short: v.place.short })),
      route,
      routeChange: seed.routeChange ? { from: M.places[seed.routeChange.from].short, to: M.places[seed.routeChange.to].short, on: ctx.d(seed.routeChange.on) } : null,
      incoterms: lane.inco,
      packageCount: pkgs,
      packageType: prod.pkg,
      grossWeight, netWeight, cbm, chargeableWeight,
      containerDetails,
      containerCount: mode === 'FCL' ? containerDetails.length : 0,
      containerType: mode === 'FCL' ? (seed.ctype || lane.ctype) : (mode === 'LCL' ? 'LCL (shared)' : null),
      carrierName: carrier.name,
      carrierCode: lane.carrier,
      vesselName: ident.vessel || null,
      voyageNumber: ident.voyage || null,
      onCarriageVessel: ident.vessel2 || null,
      onCarriageVoyage: ident.voyage2 || null,
      billOfLadingNumber: ident.mbl || null,
      houseBillOfLading: ident.hbl || null,
      airwayBillNumber: ident.awb || null,
      houseAirwayBill: ident.hawb || null,
      flightNumber: ident.flights ? ident.flights.join(' / ') : null,
      flights: ident.flights ? ident.flights.map((no, i) => {
        const from = i === 0 ? pol : viaSpec[i - 1].place;
        const to = i < viaSpec.length ? viaSpec[i].place : pod;
        return { no, from: from.short, to: to.short };
      }) : null,
      roadDetails: fam === 'ROAD' ? { transporter: carrier.name, vehicleNo: ident.vehicle, truckType: lane.truck, lrNumber: ident.lr, exitBorder: exitB.name, entryBorder: entryB.name } : null,
      bookingReference: ident.booking,
      forwarderReference: fwdRef,
      createdAt: items[0].actualAt,
      cargoPickupDate: pickupIt.actualAt || pickupIt.estimatedAt,
      cargoPickupActual: !!pickupIt.actualAt,
      plannedETD: depIt.plannedAt,
      actualETD: depIt.actualAt || null,
      estimatedETD: depIt.actualAt ? null : depIt.estimatedAt,
      plannedETA: etaIt.plannedAt,
      revisedETA,
      actualArrivalDate: etaIt.actualAt || null,
      plannedDeliveryDate: plannedDelivery,
      estimatedDeliveryDate: delivered ? null : U.addDays(plannedDelivery, totalSlip),
      actualDeliveryDate: actualDelivery,
      etaChange: etaSlip ? {
        from: etaIt.plannedAt, to: revisedETA, days: etaSlip,
        reason: (slips.filter((s) => s.idx <= etaIdx).sort((a, b) => b.days - a.days)[0] || {}).reason || null,
      } : null,
      slips,
      delayDays,
      delayReason: primarySlip ? primarySlip.reason : null,
      delayDetail: primarySlip ? primarySlip.detail : null,
      stage,
      currentStatus: status,
      exception,
      isDelivered: delivered,
      currentMilestone: { code: cur.code, name: cur.name, state: cur.state },
      currentLocation: currentLocation(cur, curIdx, shipCtx, nextStopAfter),
      milestones: items,
      documents: [],
      alerts: [],
      history: [],
      lastUpdated: null,
      emptyReturn: seed.emptyReturn || null,
    };

    shipment._docs = buildDocuments(seed, shipment, shipCtx, ctx);
    shipment.history = buildHistory(seed, shipment, ctx);
    return shipment;
  }

  /** Product description with the project voltage filled in. */
  function cargoText(prod, cust) {
    if (cust.kv) return prod.desc.replace('{kv}', cust.kv);
    return prod.desc.replace(' – {kv} towers', '').replace(' – {kv}', '');
  }

  function defaultVia(lane, seed) {
    if (!lane.via || !lane.via.length) return [];
    const etd = U.parseDate(seed.dates.etd);
    const eta = U.parseDate(seed.dates.eta);
    const span = Math.max(2, U.diffDays(etd, eta));
    const arr = U.addDays(etd, Math.round(span * 0.5));
    return lane.via.map((port) => ({ port, arr: U.toISODate(arr), dep: U.toISODate(U.addDays(arr, 2)) }));
  }

  function stageFor(it) {
    switch (it.code) {
      case 'CREATED': case 'BOOKING': return 'Booking Confirmed';
      case 'PICKUP': return 'Cargo Picked Up';
      case 'ORIGIN_WH': case 'ORIGIN_AIRPORT': case 'GATE_IN': case 'BORDER_ARRIVED': return 'At Origin';
      case 'EXPORT_CUSTOMS': return it.state === 'in_progress' ? 'Customs Clearance' : 'At Origin';
      case 'DEPARTED': return 'In Transit';
      case 'TRANSSHIPMENT': return it.departed ? 'In Transit' : 'At Transshipment';
      case 'ARRIVED': case 'BORDER_CROSSED': case 'RELEASED': return 'Arrived at Destination';
      case 'IMPORT_CUSTOMS': return it.state === 'in_progress' ? 'Customs Clearance' : 'Arrived at Destination';
      case 'OUT_FOR_DELIVERY': return 'Out for Delivery';
      case 'DELIVERED': return 'Delivered';
      default: return 'Booking Confirmed';
    }
  }

  function milestoneLocation(it, S) {
    const { fam, plant, cfs, pol, pod, exitB, entryB, cust, viaSpec } = S;
    switch (it.code) {
      case 'CREATED': return `${plant.name}, ${plant.city}`;
      case 'BOOKING': return fam === 'ROAD' ? `${plant.name}, ${plant.city}` : pol.name;
      case 'PICKUP': return `${plant.name}, ${plant.city}`;
      case 'ORIGIN_WH': return cfs.name;
      case 'ORIGIN_AIRPORT': return pol.name;
      case 'EXPORT_CUSTOMS': return fam === 'ROAD' ? exitB.name : pol.name;
      case 'GATE_IN': return pol.name;
      case 'DEPARTED': return fam === 'ROAD' ? `${plant.name}, ${plant.city}` : pol.name;
      case 'TRANSSHIPMENT': return viaSpec[it.via].place.name;
      case 'ARRIVED': return pod.name;
      case 'BORDER_ARRIVED': return exitB.name;
      case 'BORDER_CROSSED': return entryB.name;
      case 'IMPORT_CUSTOMS': case 'RELEASED': return fam === 'ROAD' ? entryB.name : pod.name;
      case 'OUT_FOR_DELIVERY': return `${(pod || entryB).short} → ${cust.city}`;
      case 'DELIVERED': return `${cust.site}, ${cust.city}`;
      default: return '';
    }
  }

  function currentLocation(cur, curIdx, S, nextStopAfter) {
    const { fam, plant, cfs, pol, pod, exitB, entryB, cust, viaSpec } = S;
    switch (cur.code) {
      case 'CREATED': case 'BOOKING': return `${plant.name}, ${plant.city}`;
      case 'PICKUP':
        if (fam === 'SEA') return `On road — en route to ${cfs.short}`;
        if (fam === 'AIR') return `On road — en route to ${pol.short}`;
        return `${plant.name}, ${plant.city}`;
      case 'ORIGIN_WH': return cfs.name;
      case 'ORIGIN_AIRPORT': return pol.name;
      case 'EXPORT_CUSTOMS': return fam === 'ROAD' ? exitB.name : (fam === 'SEA' ? cfs.name : pol.name);
      case 'GATE_IN': return pol.name;
      case 'DEPARTED':
        if (fam === 'SEA') return `At sea — en route to ${nextStopAfter(curIdx).short}`;
        if (fam === 'AIR') return `In flight — en route to ${nextStopAfter(curIdx).short}`;
        return `On road — en route to ${exitB.short}`;
      case 'TRANSSHIPMENT':
        if (cur.departed) return fam === 'AIR' ? `In flight — en route to ${nextStopAfter(curIdx).short}` : `At sea — en route to ${nextStopAfter(curIdx).short}`;
        return viaSpec[cur.via].place.name;
      case 'ARRIVED': case 'IMPORT_CUSTOMS': case 'RELEASED': return fam === 'ROAD' ? entryB.name : pod.name;
      case 'BORDER_ARRIVED': return exitB.name;
      case 'BORDER_CROSSED': return entryB.name;
      case 'OUT_FOR_DELIVERY': return `En route to ${cust.site.toLowerCase()} — ${cust.city}`;
      case 'DELIVERED': return `${cust.city}, ${cust.country}`;
      default: return '';
    }
  }

  function milestoneDescription(it, i, S, X) {
    const { fam, mode, cust, carrier, cfs, pol, pod, exitB, entryB, ident, viaSpec, seed, prod } = S;
    const done = it.state === 'completed';
    const prog = it.state === 'in_progress';
    const n = seed.containers || 1;
    const ctype = seed.ctype || S.lane.ctype;
    switch (it.code) {
      case 'CREATED':
        return `Shipment opened by ${C.brand.forwarderShort} against ${seed.po}`;
      case 'BOOKING':
        if (fam === 'ROAD') return done ? `Truck ${ident.vehicle} (${S.lane.truck}) assigned by ${carrier.name}` : `Truck allocation by ${carrier.name}`;
        return done ? `Space confirmed with ${carrier.name} on ${ident.vessel} voy. ${ident.voyage}` : `Awaiting space confirmation with ${carrier.name}`;
      case 'PICKUP':
        if (mode === 'FCL') return done ? `${n} × ${ctype} stuffed and sealed at factory; picked up for ${cfs.short}` : `Factory stuffing and pickup of ${n} × ${ctype}`;
        if (mode === 'LCL') return done ? `${seed.pkgs} ${prod.pkg} collected from factory for consolidation` : `Collection of ${seed.pkgs} ${prod.pkg} from factory`;
        if (fam === 'AIR') return done ? `${seed.pkgs} ${prod.pkg} collected from factory for ${pol.short}` : `Collection of ${seed.pkgs} ${prod.pkg} from factory`;
        return done ? `${seed.pkgs} ${prod.pkg} loaded on truck ${ident.vehicle}` : `Loading of ${seed.pkgs} ${prod.pkg} at factory`;
      case 'ORIGIN_WH':
        if (mode === 'LCL') return done ? `Cargo received, measured and consolidated at ${cfs.short}` : `Receipt and consolidation at ${cfs.short}`;
        return done ? `Container${n > 1 ? 's' : ''} received at ${cfs.short} for export processing` : `Receipt at ${cfs.short}`;
      case 'ORIGIN_AIRPORT':
        return done ? `Cargo accepted at ${pol.short}; security screening completed` : `Airport acceptance and screening at ${pol.short}`;
      case 'EXPORT_CUSTOMS':
        if (done) return `Shipping bill assessed; Let Export Order granted${fam === 'ROAD' ? ` at ${exitB.short}` : ''}`;
        if (prog) return `Shipping bill filed; assessment in progress${fam === 'ROAD' ? ` at ${exitB.short}` : ''}`;
        return `Shipping bill filing and Let Export Order${fam === 'ROAD' ? ` at ${exitB.short}` : ''}`;
      case 'GATE_IN':
        return done ? `Container${n > 1 ? 's' : ''} gated in at terminal ahead of vessel cut-off` : `Terminal gate-in before vessel cut-off`;
      case 'DEPARTED':
        if (fam === 'SEA') return done ? `${ident.vessel} voy. ${ident.voyage} sailed from ${pol.short}` : `Scheduled sailing on ${ident.vessel} voy. ${ident.voyage}`;
        if (fam === 'AIR') return done ? `${X.flightFor(0)} departed ${pol.short}` : `Booked on ${X.flightFor(0)}`;
        return done ? `Truck departed factory for ${exitB.short}` : `Truck departure from factory`;
      case 'TRANSSHIPMENT': {
        const v = viaSpec[it.via].place;
        if (fam === 'AIR') {
          const f2 = X.flightFor(it.via + 1);
          if (done && it.departed) return `Transferred at ${v.short}; departed on ${f2} (${U.fmtDateTime(it.depActualAt)})`;
          if (done) return `Arrived ${v.short}; connecting on ${f2}, ETD ${U.fmtDateTime(it.depEstimatedAt)}`;
          return `Transfer at ${v.short} to ${f2}`;
        }
        if (done && it.departed) return `Discharged at ${v.short}; departed on ${ident.vessel2} (${U.fmtDate(it.depActualAt)})`;
        if (done) return `Discharged at ${v.short}; awaiting connection on ${ident.vessel2}, ETD ${U.fmtDate(it.depEstimatedAt)}`;
        return `Transshipment at ${v.short} onto ${ident.vessel2}`;
      }
      case 'ARRIVED':
        if (fam === 'AIR') return done ? `${X.lastFlight} landed at ${pod.short}` : `Expected arrival of ${X.lastFlight} at ${pod.short}`;
        return done ? `${ident.vessel2 || ident.vessel} berthed at ${pod.short}; cargo discharged` : `Expected arrival of ${ident.vessel2 || ident.vessel} at ${pod.short}`;
      case 'BORDER_ARRIVED':
        return done ? `Truck reported at ${exitB.short} parking` : `Arrival at ${exitB.short}`;
      case 'BORDER_CROSSED':
        return done ? `Crossed into ${entryB.country} at ${entryB.short}` : `Border crossing into ${entryB.country}`;
      case 'IMPORT_CUSTOMS':
        if (done) return `Import declaration cleared by destination customs`;
        if (prog) return seed.exception && seed.exception.type === 'On Hold' ? 'Held by destination customs — awaiting corrected documents' : 'Import declaration filed; clearance in progress';
        return `Import customs clearance by destination agent`;
      case 'RELEASED':
        if (fam === 'AIR') return done ? `Cargo released by ground handler at ${pod.short}` : `Release by ground handler`;
        return done ? `Cargo released by ${fam === 'ROAD' ? 'customs' : 'carrier / terminal'}; delivery order issued` : `${fam === 'ROAD' ? 'Customs' : 'Carrier / terminal'} release`;
      case 'OUT_FOR_DELIVERY':
        return done ? `Loaded for final delivery to the ${cust.site.toLowerCase()}, ${cust.city}` : `Final-mile delivery to ${cust.city}`;
      case 'DELIVERED':
        return done ? `Delivered at the ${cust.site.toLowerCase()}, ${cust.city}; proof of delivery signed` : `Delivery to the ${cust.site.toLowerCase()}, ${cust.city}`;
      default: return '';
    }
  }

  function containerStatusFor(curCode, cur, ctx2, idx) {
    const { delivered, exception, mode, seed } = ctx2;
    if (delivered) {
      const ret = seed.emptyReturn ? seed.emptyReturn[idx] : true;
      return ret ? 'Delivered — empty returned' : 'Delivered — empty return pending';
    }
    switch (curCode) {
      case 'CREATED': case 'BOOKING': return mode === 'LCL' ? 'Consolidation planned' : 'Empty released for stuffing';
      case 'PICKUP': return mode === 'LCL' ? 'Cargo en route to CFS' : 'Stuffed & sealed — en route to CFS';
      case 'ORIGIN_WH': return mode === 'LCL' ? 'Stuffed at CFS (consolidated)' : 'At CFS — export processing';
      case 'EXPORT_CUSTOMS': return cur.state === 'in_progress' ? 'At CFS — awaiting customs clearance' : 'Customs cleared — awaiting gate-in';
      case 'GATE_IN': return 'Gated in at terminal';
      case 'DEPARTED': return 'Loaded on vessel';
      case 'TRANSSHIPMENT': return cur.departed ? 'Loaded on connecting vessel' : 'Discharged — awaiting transshipment';
      case 'ARRIVED': return 'Discharged at port of discharge';
      case 'IMPORT_CUSTOMS':
        if (cur.state === 'in_progress') return exception && exception.type === 'On Hold' ? 'On customs hold' : 'Under import customs clearance';
        return 'Customs cleared — awaiting release';
      case 'RELEASED': return 'Released — awaiting delivery';
      case 'OUT_FOR_DELIVERY': return 'Out for delivery';
      default: return '—';
    }
  }

  function buildContainers(seed, S, x) {
    const { mode, carrier, lane } = S;
    if (mode !== 'FCL' && mode !== 'LCL') return [];
    const count = mode === 'FCL' ? (seed.containers || 1) : 1;
    const ctype = mode === 'FCL' ? (seed.ctype || lane.ctype) : '40HC';
    const out = [];
    let pkgLeft = x.pkgs;
    for (let i = 0; i < count; i++) {
      const share = mode === 'FCL' ? Math.round(x.pkgs / count) : x.pkgs;
      const p = i === count - 1 ? pkgLeft : Math.min(share, pkgLeft);
      pkgLeft -= p;
      const frac = p / x.pkgs;
      const prefix = carrier.boxPrefixes[(U.hash(x.h(`box${i}`)) % carrier.boxPrefixes.length)];
      out.push({
        number: containerNumber(prefix, x.h(`ctr${i}`)),
        type: ctype,
        typeLabel: M.containerTypes[ctype].label,
        seal: `${carrier.sealPrefix}${digits(x.h(`seal${i}`), 7)}`,
        shared: mode === 'LCL',
        packages: p,
        grossWeight: Math.round(x.grossWeight * frac),
        netWeight: Math.round(x.netWeight * frac),
        cbm: Math.round(x.cbm * frac * 100) / 100,
        status: containerStatusFor(x.cur.code, x.cur, { delivered: x.delivered, exception: x.exception, mode, seed }, i),
        location: null, // filled after shipment currentLocation is known (same as shipment)
        lastUpdate: x.cur.actualAt || x.cur.startedAt || null,
      });
    }
    return out;
  }

  /* ------------------------------------------------------------------ */
  /* Documents                                                           */
  /* ------------------------------------------------------------------ */

  function docNumberFor(type, sh, S, seq) {
    const h = (k) => `${sh.key}:doc:${type}:${k}`;
    const yyyy = sh.createdAt.getFullYear();
    const yy = String(yyyy).slice(2);
    switch (type) {
      case 'CI': return sh.commercialInvoiceNumber;
      case 'PL': return sh.commercialInvoiceNumber.replace('/EXP/', '/PL/');
      case 'SB': return digits(h('sb'), 7);
      case 'INSP': return S.cust.inspection ? `${S.cust.inspection.prefix}${yy}-${digits(h('coc'), 6)}` : `IC/${yy}/${digits(h('ic'), 5)}`;
      case 'INS': return `MC-${yyyy}-${digits(h('ins'), 6)}`;
      case 'DBL': return `${sh.houseBillOfLading}-DRAFT`;
      case 'BL': return sh.houseBillOfLading;
      case 'AWB': return sh.airwayBillNumber;
      case 'COO': return `COO/${yy}/${digits(h('coo'), 6)}`;
      case 'OTH': return sh.roadDetails ? sh.roadDetails.lrNumber : `OTH-${seq}`;
      case 'CCD': return `${(sh.destinationPortCode || 'IMP').slice(0, 2)}-${digits(h('ccd'), 9)}`;
      case 'DO': return `DO-${sh.destinationPortCode || 'X'}-${digits(h('do'), 6)}`;
      case 'POD': return `POD-${sh.shipmentId.slice(-3)}-${digits(h('pod'), 4)}`;
      default: return null;
    }
  }

  function buildDocuments(seed, sh, S, ctx) {
    const fam = S.fam;
    const items = sh.milestones;
    const now = ctx.now;
    const createdAt = items[0].actualAt;
    const exporterParty = `${C.brand.clientShort} – Export Documentation`;
    const fwdParty = `${C.brand.forwarderShort} – Documentation Desk`;
    const docs = [];

    DOC_SET[fam].forEach((type) => {
      let required = true;
      let reqNote = '';
      if (type === 'INSP') { required = !!S.cust.inspection; reqNote = required ? `${S.cust.inspection.label} required` : 'No inspection certificate required for this destination'; }
      if (type === 'INS') { required = INSURED_TERMS.includes(S.lane.inco); reqNote = required ? `Seller insures under ${S.lane.inco}` : `Buyer insures under ${S.lane.inco}`; }
      if (type === 'COO') { required = !!S.cust.coo; reqNote = required ? S.cust.coo : 'Not required for this destination'; }

      const dueCode = (type === 'COO' && fam === 'ROAD') ? 'EXPORT_CUSTOMS' : DOC_DUE[type];
      const dueIt = items.find((it) => it.code === dueCode);
      const typeName = type === 'OTH' ? 'Lorry Receipt (LR) / CMR' : C.DOC_TYPE_NAME[type];

      let receivedAt = null;
      if (dueIt && dueIt.state === 'completed') {
        receivedAt = officeHours(addHours(dueIt.actualAt, DOC_OFFSET_H[type]), `${sh.key}:${type}:up`);
        if (DOC_OFFSET_H[type] < 0 && receivedAt > dueIt.actualAt) receivedAt = addHours(dueIt.actualAt, -1);
        if (receivedAt < createdAt) receivedAt = addHours(createdAt, 2);
        if (receivedAt > now) receivedAt = null;
      }

      const doc = {
        docId: `DOC-${String(sh.seq).padStart(3, '0')}-${type}`,
        shipmentId: sh.shipmentId,
        customerName: sh.customerName,
        type,
        typeName: C.DOC_TYPE_NAME[type],
        title: typeName,
        required,
        requirementNote: reqNote,
        dueCode: dueCode,
        dueMilestone: dueIt ? dueIt.name : null,
        dueBy: dueIt ? (dueIt.actualAt || dueIt.estimatedAt || dueIt.plannedAt) : null,
        number: null,
        status: 'Pending',
        remarks: '',
        versions: [],
        reviewedAt: null,
        reviewedBy: null,
      };

      const override = seed.docs && seed.docs[type];
      const ov = typeof override === 'string' ? { status: override } : (override || null);
      const uploader = EXPORTER_DOCS.includes(type) ? exporterParty : fwdParty;
      const fileBase = `${sh.shipmentId}_${C.DOC_TYPE_NAME[type].replace(/[^A-Za-z]+/g, '_').replace(/_+$/, '')}`;
      const sizeKb = (k) => 90 + (U.hash(`${doc.docId}:${k}`) % 780);
      const mkVersion = (v, at, note, status) => ({
        version: v,
        fileName: `${fileBase}_v${v}.pdf`,
        fileSize: sizeKb(v),
        uploadedAt: at,
        uploadedBy: uploader,
        note: note || '',
        status: status || null,
      });

      if (!required) {
        doc.status = 'Not Required';
        doc.remarks = reqNote;
      } else if (ov) {
        doc.status = ov.status;
        doc.remarks = fillText(ov.remark || '', ctx, sh);
        if (['Available', 'Reviewed', 'Under Review', 'Rejected'].includes(ov.status)) {
          if (ov.versions) {
            doc.versions = ov.versions.map((v, i) => mkVersion(i + 1, ctx.d(v.at), fillText(v.note, ctx, sh), v.status));
          } else {
            const at = ov.at ? ctx.d(ov.at) : (receivedAt || new Date(now.getTime() - 2 * U.MS_HOUR));
            doc.versions = [mkVersion(1, at, '', ov.status === 'Rejected' ? 'Rejected' : null)];
          }
          if (ov.status === 'Reviewed') {
            const last = doc.versions[doc.versions.length - 1].uploadedAt;
            doc.reviewedAt = minDate(addHours(last, 20), new Date(now.getTime() - U.MS_HOUR));
            doc.reviewedBy = C.brand.user.name;
          }
        }
      } else if (receivedAt) {
        const ageDays = (now - receivedAt) / U.MS_DAY;
        const reviewed = ageDays > 3 && (U.hash(`${doc.docId}:rv`) % 100) < 88;
        doc.status = reviewed ? 'Reviewed' : 'Available';
        // occasional revised commercial invoice on history shipments
        if (type === 'CI' && seed.generated && U.hash(`${doc.docId}:rev`) % 9 === 0) {
          doc.versions = [mkVersion(1, addHours(receivedAt, -26), ''), mkVersion(2, receivedAt, 'Revised — unit price correction on line 3')];
        } else {
          doc.versions = [mkVersion(1, receivedAt, '')];
        }
        if (reviewed) {
          const rv = setTime(U.addDays(receivedAt, 1), `${10 + (U.hash(`${doc.docId}:rh`) % 7)}:${U.pad(U.hash(`${doc.docId}:rm`) % 60)}`);
          doc.reviewedAt = minDate(rv, new Date(now.getTime() - U.MS_HOUR));
          doc.reviewedBy = U.hash(`${doc.docId}:rb`) % 3 === 0 ? C.brand.user.name : `${C.brand.clientShort} – Project Logistics`;
        }
      } else {
        doc.status = 'Pending';
      }

      if (doc.versions.length) {
        doc.number = docNumberFor(type, sh, S, sh.seq);
      }
      docs.push(doc);
    });
    return docs;
  }

  /* ------------------------------------------------------------------ */
  /* History (audit trail)                                               */
  /* ------------------------------------------------------------------ */

  function buildHistory(seed, sh, ctx) {
    const ev = [];
    const items = sh.milestones;
    items.forEach((it) => {
      if (it.state === 'completed') ev.push({ at: it.actualAt, kind: 'milestone', text: `${it.name} — ${it.location}` });
      if (it.state === 'in_progress') ev.push({ at: it.startedAt, kind: 'milestone', text: `${it.name} started — ${it.location}` });
      if (it.code === 'TRANSSHIPMENT' && it.departed && it.depActualAt) {
        const leg = sh.mode === 'AIR' ? (sh.flights && sh.flights[it.via + 1] ? sh.flights[it.via + 1].no : 'connecting flight') : sh.onCarriageVessel;
        ev.push({ at: it.depActualAt, kind: 'milestone', text: `Departed ${M.places[it.port].short} on ${leg}` });
      }
    });

    // schedule changes
    const etaIdx = items.findIndex((it) => it.code === ETA_CODE[FAMILY[sh.mode]]);
    let etaShift = 0; let delShift = 0;
    sh.slips.slice().sort((a, b) => a.on - b.on).forEach((s) => {
      if (s.idx <= etaIdx) {
        const from = U.addDays(sh.plannedETA, etaShift);
        etaShift += s.days;
        const to = U.addDays(sh.plannedETA, etaShift);
        ev.push({ at: s.on, kind: 'eta', text: `ETA changed from ${U.fmtDate(from)} to ${U.fmtDate(to)} (+${s.days} ${s.days === 1 ? 'day' : 'days'}) — ${s.reason}: ${s.detail}` });
      }
      const dFrom = U.addDays(sh.plannedDeliveryDate, delShift);
      delShift += s.days;
      const dTo = U.addDays(sh.plannedDeliveryDate, delShift);
      if (s.idx > etaIdx) ev.push({ at: s.on, kind: 'eta', text: `Planned delivery changed from ${U.fmtDate(dFrom)} to ${U.fmtDate(dTo)} (+${s.days} ${s.days === 1 ? 'day' : 'days'}) — ${s.reason}: ${s.detail}` });
    });

    if (sh.exception && !sh.isDelivered) {
      ev.push({ at: sh.exception.since, kind: 'exception', text: sh.exception.type === 'On Hold' ? `Shipment placed On Hold — ${sh.exception.reason}` : `Shipment marked as Delayed — ${sh.delayReason}` });
    }
    if (sh.routeChange) ev.push({ at: sh.routeChange.on, kind: 'route', text: `Route changed — transshipment port ${sh.routeChange.from} replaced by ${sh.routeChange.to}` });
    (seed.events || []).forEach((e) => ev.push({ at: ctx.d(e.at), kind: 'update', text: fillText(e.text, ctx, sh) }));

    // tracking events define "last updated"
    const now = ctx.now;
    ev.forEach((e) => { if (e.at > now) e.at = U.addMinutes(now, -2); });
    sh.lastUpdated = ev.reduce((m, e) => (e.at > m ? e.at : m), sh.milestones[0].actualAt);

    // documents
    sh._docs.forEach((d) => {
      d.versions.forEach((v) => {
        ev.push({ at: v.uploadedAt, kind: 'document', text: `${d.title} uploaded (v${v.version}) by ${v.uploadedBy}` });
        if (v.status === 'Rejected') ev.push({ at: U.addMinutes(v.uploadedAt, 95), kind: 'document', text: `${d.title} v${v.version} rejected — ${v.note}` });
      });
      if (d.reviewedAt) ev.push({ at: d.reviewedAt, kind: 'document', text: `${d.title} marked as reviewed by ${d.reviewedBy}` });
    });
    return ev;
  }

  /* ------------------------------------------------------------------ */
  /* History generator (Nov 2025 – Nov 2026, all delivered)             */
  /* ------------------------------------------------------------------ */

  const DELAY_OPTIONS = {
    SEA: [
      { reason: 'Vessel Schedule Changes', from: 'DEPARTED', min: 2, max: 5, detail: 'Vessel schedule revised by carrier; sailing delayed', lead: -1 },
      { reason: 'Port Congestion', from: 'ARRIVED', min: 2, max: 4, detail: 'Berthing delay at destination port due to congestion', lead: -2 },
      { reason: 'Customs Clearance', from: 'IMPORT_CUSTOMS', min: 1, max: 4, detail: 'Import customs examination / documentary check at destination', lead: 1 },
      { reason: 'Weather', from: 'ARRIVED', min: 1, max: 3, detail: 'Adverse weather en route; vessel reduced speed', lead: -3 },
      { reason: 'Documentation', from: 'RELEASED', min: 1, max: 3, detail: 'Release delayed pending original documents at destination', lead: 1 },
      { reason: 'Inland Transportation', from: 'DELIVERED', min: 1, max: 2, detail: 'Final-mile trucking capacity shortage at destination', lead: 'del' },
    ],
    AIR: [
      { reason: 'Airline Schedule Changes', from: 'DEPARTED', min: 1, max: 2, detail: 'Flight offloaded / rescheduled by the airline', lead: 0 },
      { reason: 'Customs Clearance', from: 'IMPORT_CUSTOMS', min: 1, max: 2, detail: 'Destination customs held cargo for inspection', lead: 0 },
      { reason: 'Documentation', from: 'RELEASED', min: 1, max: 1, detail: 'Release delayed pending corrected commercial invoice', lead: 0 },
    ],
    ROAD: [
      { reason: 'Inland Transportation', from: 'EXPORT_CUSTOMS', min: 1, max: 4, detail: 'Truck queue at border parking', lead: 0 },
      { reason: 'Customs Clearance', from: 'IMPORT_CUSTOMS', min: 1, max: 3, detail: 'Destination customs query on valuation', lead: 1 },
      { reason: 'Other', from: 'DELIVERED', min: 1, max: 1, detail: 'Consignee unavailable to receive on the planned date', lead: 'del' },
    ],
  };

  const ALERT_FOR_REASON = {
    'Vessel Schedule Changes': { category: 'Shipment Delay', title: 'Vessel departure delayed', severity: 'High', party: 'Carrier' },
    'Port Congestion': { category: 'Container & Port', title: 'Port congestion', severity: 'Medium', party: 'Carrier' },
    'Customs Clearance': { category: 'Customs', title: 'Cargo under customs examination', severity: 'High', party: 'Destination Agent' },
    'Weather': { category: 'Shipment Delay', title: 'ETA revised', severity: 'Medium', party: 'Carrier' },
    'Documentation': { category: 'Documentation', title: 'Bill of Lading pending', severity: 'Medium', party: '{fwd} – Documentation Desk' },
    'Airline Schedule Changes': { category: 'Shipment Delay', title: 'Flight cancellation', severity: 'High', party: 'Airline' },
    'Inland Transportation': { category: 'Shipment Delay', title: 'Delivery delay', severity: 'Medium', party: 'Transporter' },
    'Other': { category: 'Other Exception', title: 'Delivery unsuccessful', severity: 'Low', party: 'Destination Agent' },
  };

  function generateHistory() {
    const r = U.rng(20261218);
    const ri = (a, b) => a + Math.floor(r() * (b - a + 1));
    const pick = (arr) => arr[Math.floor(r() * arr.length)];
    const weights = [
      ['KEN-TWR', 4], ['KEN-CND', 3], ['TZA-TWR', 4], ['TZA-CND', 3], ['MOZ-TWR', 2], ['NGA-TWR', 3], ['CMR-CND', 2],
      ['NER-TWR', 2], ['ZMB-POL', 2], ['BGD-CND', 2], ['QAT-POL', 2], ['OMN-TWR', 3], ['CHL-CND', 1], ['NIC-TWR', 1], ['POL-CND', 1],
      ['KEN-LCL', 2], ['NGA-LCL', 2], ['MOZ-LCL', 1], ['QAT-LCL', 2], ['OMN-LCL', 1],
      ['KEN-AIR', 2], ['NGA-AIR', 2], ['QAT-AIR', 1], ['ZMB-AIR', 1], ['TZA-AIR', 1],
      ['BGD-RDT', 3], ['BGD-RDC', 2],
    ];
    const total = U.sum(weights, (w) => w[1]);
    const pickLane = () => { let x = r() * total; for (const [k, w] of weights) { x -= w; if (x < 0) return k; } return weights[0][0]; };
    // departures per month, Nov 2025 .. Nov 2026 (Dec 2026 onwards is the authored live pipeline)
    const perMonth = [12, 11, 12, 12, 14, 13, 12, 14, 15, 13, 14, 15, 9];
    const firstMonth = new Date(2025, 10, 1);
    const base = U.parseDate(App.seed.BASE_DATE);
    const cutoff = U.addDays(base, -4);
    const iso = U.toISODate;
    const isoT = (d, hhmm) => `${iso(d)}T${hhmm}`;
    const seeds = [];
    const alerts = [];
    let n = 0;

    perMonth.forEach((count, m) => {
      let made = 0; let tries = 0;
      while (made < count && tries < 120) {
        tries++;
        const laneKey = pickLane();
        const lane = M.lanes[laneKey];
        const fam = FAMILY[lane.mode];
        // stratified across the month so departures (and therefore deliveries) are evenly spread
        const day = 2 + Math.floor(((made + r()) * 26) / count);
        const etd = new Date(firstMonth.getFullYear(), firstMonth.getMonth() + m, day);
        const transit = lane.transit + (r() < 0.3 ? 1 : 0);
        const eta = U.addDays(etd, transit);
        const lastMile = lane.lastMile + (fam === 'SEA' ? ri(0, 1) : 0);
        const delivery = U.addDays(eta, lastMile);
        const pickupLead = lane.mode === 'FCL' ? 6 : lane.mode === 'LCL' ? 7 : fam === 'AIR' ? 1 + (lane.toAirport || 0) : 0;
        const pickup = U.addDays(etd, -pickupLead);
        const created = U.addDays(pickup, -(fam === 'SEA' ? ri(5, 9) : fam === 'AIR' ? ri(2, 4) : ri(3, 6)));

        const slips = [];
        if (r() < 0.28) {
          const opt = pick(DELAY_OPTIONS[fam]);
          const days = ri(opt.min, opt.max);
          let onDay;
          if (opt.lead === 'del') onDay = delivery;
          else if (opt.from === 'DEPARTED') onDay = U.addDays(etd, opt.lead);
          else if (opt.from === 'EXPORT_CUSTOMS') onDay = U.addDays(eta, -1);
          else onDay = U.addDays(eta, opt.lead);
          slips.push({ from: opt.from, days, reason: opt.reason, detail: opt.detail, on: isoT(onDay, '10:00') });
        }
        const totalSlip = U.sum(slips, (s) => s.days);
        if (U.addDays(delivery, totalSlip) > cutoff) continue;

        const prodKey = pick(lane.products);
        const prod = M.products[prodKey];
        let pkgs; let containers = null;
        if (lane.mode === 'FCL') {
          containers = ri(lane.boxes ? lane.boxes[0] : 1, lane.boxes ? lane.boxes[1] : 2);
          const ct = M.containerTypes[lane.ctype];
          const perBoxMax = Math.max(4, Math.floor(Math.min((ct.maxPayload * 0.85) / prod.kg, (ct.capacity * 0.85) / prod.cbm)));
          const perBox = Math.max(4, Math.floor(perBoxMax * (0.7 + 0.3 * r())));
          pkgs = perBox * containers;
        } else if (lane.mode === 'LCL') pkgs = ri(4, 14);
        else if (fam === 'AIR') pkgs = ri(3, 16);
        else {
          const perTruck = Math.max(4, Math.floor(M.TRUCK_PAYLOAD / prod.kg));
          pkgs = ri(Math.ceil(perTruck * 0.6), perTruck);
        }

        let via;
        if (lane.via && lane.via.length) {
          if (fam === 'AIR') {
            via = [{ port: lane.via[0], arr: isoT(etd, '06:40'), dep: isoT(etd, '14:20') }];
          } else {
            const arr = U.addDays(etd, Math.round(transit * (lane.viaFrac || 0.5)));
            via = [{ port: lane.via[0], arr: iso(arr), dep: iso(U.addDays(arr, 2)) }];
          }
        }

        n++; made++;
        const key = `H${String(n).padStart(2, '0')}`;
        const cust = M.customers[lane.cust];
        const poNum = `${cust.poPrefix}${digits(`${key}:po`, cust.poDigits || 4)}`;
        seeds.push({
          key, lane: laneKey, product: prodKey, pkgs, containers, po: poNum, generated: true,
          dates: { created: iso(created), pickup: iso(pickup), etd: iso(etd), eta: iso(eta), delivery: iso(delivery) },
          via, progress: 'DELIVERED', slips,
          vehicle: undefined,
        });

        // alerts that were raised and closed for this shipment
        const closedBefore = U.addDays(base, -20);
        if (slips.length) {
          const s = slips[0];
          const a = ALERT_FOR_REASON[s.reason];
          const raised = U.parseDate(s.on);
          const resolved = U.addDays(raised, Math.max(1, s.days));
          const hist = [['Acknowledged', isoT(raised, '11:30'), ''], ['Resolved', isoT(resolved, '16:00'), 'Shipment moving again']];
          if (resolved < closedBefore) hist.push(['Closed', isoT(U.addDays(resolved, 2), '09:30'), 'Closed after review']);
          alerts.push({
            ship: key, category: a.category, title: lane.mode === 'AIR' && s.reason === 'Documentation' ? 'Incorrect document information' : a.title,
            severity: a.severity, at: isoT(raised, '10:00'), party: a.party,
            description: `${s.detail} (+${s.days} ${s.days === 1 ? 'day' : 'days'}).`,
            reason: s.detail, impact: `Schedule moved by ${s.days} ${s.days === 1 ? 'day' : 'days'}.`,
            action: 'Monitor and keep the project team informed.', history: hist, generated: true,
          });
        } else if (r() < 0.16) {
          const opts = lane.mode === 'FCL'
            ? [{ category: 'Container & Port', title: 'Container approaching demurrage risk', severity: 'Medium', party: 'Destination Agent', when: eta, text: 'Free time at destination port nearing expiry; clearance expedited.' }]
            : [
              { category: 'Documentation', title: 'Packing list missing', severity: 'Low', party: '{client} – Export Documentation', when: U.addDays(pickup, -1), text: 'Packing list not uploaded before pickup; received the same day.' },
              { category: 'Other Exception', title: 'Shipment status not updated', severity: 'Low', party: 'Carrier', when: U.addDays(etd, 3), text: 'Carrier tracking feed delayed; manual update obtained.' },
            ];
          const o = pick(opts);
          const hist = [['Acknowledged', isoT(o.when, '12:10'), ''], ['Resolved', isoT(o.when, '18:30'), 'Issue addressed']];
          if (o.when < closedBefore) hist.push(['Closed', isoT(U.addDays(o.when, 1), '10:00'), '']);
          alerts.push({
            ship: key, category: o.category, title: o.title, severity: o.severity, at: isoT(o.when, '09:20'), party: o.party,
            description: o.text, reason: o.text, impact: 'No impact on delivery.', action: 'None — resolved.', history: hist, generated: true,
          });
        }
      }
    });
    return { seeds, alerts };
  }

  /* ------------------------------------------------------------------ */
  /* Alerts                                                              */
  /* ------------------------------------------------------------------ */

  /** Document an alert asks for, when the title names one. */
  const ALERT_DOC_TYPE = {
    'Commercial invoice missing': 'CI', 'Packing list missing': 'PL', 'Certificate of Origin pending': 'COO',
    'Bill of Lading pending': 'BL', 'Incorrect document information': 'CI',
  };

  function buildAlert(a, ship, ctx, alertId) {
    const fill = (t) => fillText(t, ctx, ship);
    const now = ctx.now;
    const past = (d) => (d > now ? U.addMinutes(now, -5) : d);
    const createdAt = past(ctx.d(a.at));
    const statusHistory = [{ status: 'Open', at: createdAt, by: 'System (auto-detected)', note: 'Alert raised' }];
    (a.history || []).forEach(([st, at, note]) => {
      statusHistory.push({ status: st, at: past(ctx.d(at)), by: `${C.brand.forwarderShort} – Operations`, note: fill(note || '') });
    });
    return {
      alertId,
      category: a.category,
      type: a.title,
      title: a.title,
      severity: a.severity,
      shipmentId: ship.shipmentId,
      customerName: ship.customerName,
      projectName: ship.projectName,
      docType: a.doc || ALERT_DOC_TYPE[a.title] || null,
      createdAt,
      status: statusHistory[statusHistory.length - 1].status,
      description: fill(a.description),
      reason: fill(a.reason),
      impact: fill(a.impact),
      requiredAction: fill(a.action),
      responsibleParty: a.party === 'Carrier' ? `Carrier – ${ship.carrierName}` : a.party === 'Airline' ? `Airline – ${ship.carrierName}` : a.party === 'Transporter' ? `Transporter – ${ship.carrierName}` : fill(a.party),
      statusHistory,
      generated: !!a.generated,
    };
  }

  /* ------------------------------------------------------------------ */
  /* Validation (developer check — logs to console)                      */
  /* ------------------------------------------------------------------ */

  function validate(data, ctx) {
    const issues = [];
    const ids = new Set();
    data.shipments.forEach((s) => {
      if (ids.has(s.shipmentId)) issues.push(`Duplicate shipment id ${s.shipmentId}`);
      ids.add(s.shipmentId);
      s.milestones.forEach((m, i) => {
        if (i > 0 && m.plannedAt < s.milestones[i - 1].plannedAt) issues.push(`${s.shipmentId}: planned dates out of order at ${m.code}`);
        if (m.state !== 'completed' && m.actualAt) issues.push(`${s.shipmentId}: upcoming milestone ${m.code} has an actual date`);
        if (m.actualAt && m.actualAt > ctx.now) issues.push(`${s.shipmentId}: ${m.code} actual is in the future`);
        if (m.state === 'upcoming' && m.estimatedAt < U.addMinutes(ctx.now, -6 * 60)) issues.push(`${s.shipmentId}: upcoming ${m.code} estimate ${U.fmtDateTime(m.estimatedAt)} is already past`);
      });
      const done = s.milestones.filter((m) => m.state === 'completed');
      done.forEach((m, i) => { if (i > 0 && m.actualAt < done[i - 1].actualAt) issues.push(`${s.shipmentId}: actual dates out of order at ${m.code}`); });
      if (s.isDelivered && s.milestones.some((m) => m.state !== 'completed')) issues.push(`${s.shipmentId}: delivered but milestones incomplete`);
      if (s.delayDays > 0 && !s.delayReason) issues.push(`${s.shipmentId}: delayed without a reason`);
      s.containerDetails.forEach((c) => {
        const ct = M.containerTypes[c.type];
        if (!c.shared && c.grossWeight > ct.maxPayload) issues.push(`${s.shipmentId}: container ${c.number} overweight`);
        if (!c.shared && c.cbm > ct.capacity) issues.push(`${s.shipmentId}: container ${c.number} over volume`);
      });
    });
    data.alerts.forEach((a) => { if (!ids.has(a.shipmentId)) issues.push(`Alert ${a.alertId} references unknown shipment`); });
    data.documents.forEach((d) => { if (!ids.has(d.shipmentId)) issues.push(`Document ${d.docId} references unknown shipment`); });
    return issues;
  }

  /* ------------------------------------------------------------------ */
  /* Build all                                                           */
  /* ------------------------------------------------------------------ */

  function build() {
    const ctx = makeContext();
    const hist = generateHistory();
    const seeds = App.seed.shipments.concat(hist.seeds);
    seeds.sort((a, b) => (a.dates.created < b.dates.created ? -1 : a.dates.created > b.dates.created ? 1 : (a.key < b.key ? -1 : 1)));

    // Shipment IDs run per calendar year and invoice numbers per Indian financial year, both in
    // booking order and both taken from the displayed (shifted) booking date, so they stay
    // consistent with the dates on screen whenever the portal is opened.
    const yearCounters = {};
    const fyCounters = {};
    const firstFy = fyOf(ctx.d(seeds[0].dates.created));
    const shipments = seeds.map((seed, i) => {
      const created = ctx.d(seed.dates.created);
      const year = created.getFullYear();
      const fy = fyOf(created);
      yearCounters[year] = (yearCounters[year] || 0) + 1;
      // the client's own invoice series is already part-way through the first financial year
      fyCounters[fy] = (fyCounters[fy] || (fy === firstFy ? 402 : 0)) + 1;
      const id = `EXP-${year}-${String(yearCounters[year]).padStart(3, '0')}`;
      return buildShipment(seed, ctx, i + 1, invoiceNumber(created, fyCounters[fy]), id);
    });

    const byKey = new Map(shipments.map((s) => [s.key, s]));
    shipments.forEach((s) => { s.containerDetails.forEach((c) => { c.location = s.currentLocation; }); });

    // alerts
    const alertSeeds = App.seed.alerts.concat(hist.alerts)
      .filter((a) => byKey.has(a.ship))
      .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
    const alerts = alertSeeds.map((a, i) => {
      const ship = byKey.get(a.ship);
      const alert = buildAlert(a, ship, ctx, `ALT-${1001 + i}`);
      ship.alerts.push(alert.alertId);
      ship.history.push({ at: alert.createdAt, kind: 'alert', text: `Alert raised: ${alert.title} (${alert.severity})` });
      return alert;
    });

    // documents
    const documents = [];
    shipments.forEach((s) => {
      s._docs.forEach((d) => { documents.push(d); s.documents.push(d.docId); });
      delete s._docs;
      s.history.sort((a, b) => b.at - a.at);
    });

    const data = { version: DATA_VERSION, builtAt: ctx.now, shift: ctx.shift, shipments, documents, alerts };
    const issues = validate(data, ctx);
    if (issues.length && typeof console !== 'undefined') console.warn('[data-check]', issues);
    data.issues = issues;
    return data;
  }

  App.builder = { build, stageFor, DATA_VERSION, FAMILY, ETA_CODE, fillText };
})(window.App);
