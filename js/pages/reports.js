/* ==========================================================================
   pages/reports.js — Module 5: Reports & Analytics

   Three tabs over one filter row (date range, destination, mode, project,
   shipment status), all computed from the same shipment dataset:
     Executive  — headline KPIs, volume and on-time trends, delay reasons,
                  destinations, shipment summary, key insights
     Delivery   — on-time delivery, transit time (planned vs actual),
                  delay analysis, latest late deliveries
     Lanes      — trade-lane and carrier comparison, forwarder performance,
                  destination port and project volumes
   Export CSV (current tab), Print, Clear filters.

   Definitions
   • On-time delivery (OTD) = delivered on or before the planned (committed)
     delivery date ÷ all delivered shipments.
   • Transit time = departure (ETD) to arrival (ETA) at the port / airport /
     border; planned uses planned dates, actual uses actual dates.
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

  const TABS = [
    { key: 'exec', label: 'Executive Performance', icon: 'dashboard' },
    { key: 'delivery', label: 'Delivery & Transit', icon: 'clock' },
    { key: 'lanes', label: 'Trade Lanes & Carriers', icon: 'globe' },
  ];
  const TARGET = 90; // on-time delivery target %
  const tone = (p) => (p === null ? '' : p >= TARGET ? 'good' : p >= 75 ? 'warn' : 'bad');
  const toneWord = { good: 'On target', warn: 'Watch', bad: 'Below target' };
  const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);
  const avg = (arr) => (arr.length ? Math.round((U.sum(arr) / arr.length) * 10) / 10 : null);
  const fmtP = (v) => (v === null ? '—' : `${v}%`);
  const fmtD = (v) => (v === null ? '—' : `${v} d`);
  const plural = (n, w) => `${U.fmtNum(n)} ${w}${n === 1 ? '' : 's'}`;

  /* ---------------- Metrics ---------------- */
  const onTime = (s) => s.isDelivered && s.delayDays === 0;
  const daysBetween = (a, b) => (a && b ? Math.round(((b - a) / U.MS_DAY) * 10) / 10 : null);
  const plannedTransit = (s) => daysBetween(s.plannedETD, s.plannedETA);
  const actualTransit = (s) => daysBetween(s.actualETD, s.actualArrivalDate);
  const laneOf = (s) => {
    const pol = s.route[1] ? s.route[1].short : s.originPort;
    const pod = s.route.length > 2 ? s.route[s.route.length - 2].short : s.destinationPort;
    return { key: `${pol}|${pod}|${s.destinationCountry}|${C.MODES[s.mode].family}`, from: pol, to: pod, country: s.destinationCountry, family: C.MODES[s.mode].family };
  };
  const FAMILY_LABEL = { SEA: 'Sea', AIR: 'Air', ROAD: 'Road' };
  const carrierType = (s) => (s.mode === 'AIR' ? 'Airline' : s.mode === 'ROAD' ? 'Road transporter' : 'Shipping line');

  function stats(list) {
    const del = list.filter((s) => s.isDelivered);
    const ot = del.filter(onTime).length;
    const late = list.filter((s) => s.delayDays > 0);
    const pt = list.map(plannedTransit).filter((v) => v !== null);
    const at = del.map(actualTransit).filter((v) => v !== null);
    return {
      n: list.length, delivered: del.length, active: list.length - del.length, onTime: ot, lateDelivered: del.length - ot,
      otd: pct(ot, del.length), late: late.length, avgDelay: avg(late.map((s) => s.delayDays)),
      planned: avg(pt), actual: avg(at),
      onHold: list.filter((s) => s.currentStatus === 'On Hold').length,
      delayedActive: list.filter((s) => !s.isDelivered && s.delayDays > 0).length,
    };
  }
  function groupBy(list, keyFn) {
    const m = new Map();
    list.forEach((s) => { const k = keyFn(s); if (!m.has(k)) m.set(k, []); m.get(k).push(s); });
    return m;
  }
  function monthKeys(period) {
    const p = L.resolvePeriod(period);
    let n = 12;
    if (p.from) {
      const a = new Date(p.from); const b = p.to ? new Date(p.to) : new Date();
      n = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth() + 1;
    } else n = 13;
    n = Math.max(3, Math.min(24, n));
    const end = p.to && p.to < new Date() ? p.to : new Date();
    return U.lastMonths(n, end);
  }
  const monthLabels = (keys) => keys.map((k, i) => (i === 0 || k.endsWith('-01') ? U.monthLabel(k, true) : U.monthLabel(k)));

  /* ---------------- State ---------------- */
  let root = null;
  let st = null;
  let charts = [];
  let unsub = null;
  const tableView = {};

  function readState(q) {
    return {
      tab: TABS.some((t) => t.key === q.tab) ? q.tab : 'exec',
      period: q.period ? { preset: q.period, from: q.from, to: q.to } : { preset: '12m' },
      country: q.country || '', mode: C.MODES[q.mode] ? q.mode : '', customer: q.customer || '', status: q.status || '',
      laneSort: q.laneSort || 'n', laneDir: q.laneDir === 'asc' ? 'asc' : 'desc',
    };
  }
  function toQuery() {
    const q = {};
    if (st.tab !== 'exec') q.tab = st.tab;
    if (st.period.preset !== '12m') { q.period = st.period.preset; if (st.period.preset === 'custom') { q.from = st.period.from; q.to = st.period.to; } }
    ['country', 'mode', 'customer', 'status'].forEach((k) => { if (st[k]) q[k] = st[k]; });
    if (st.laneSort !== 'n' || st.laneDir !== 'desc') { q.laneSort = st.laneSort; q.laneDir = st.laneDir; }
    return q;
  }
  const isDefault = () => st.period.preset === '12m' && !st.country && !st.mode && !st.customer && !st.status;
  const scoped = () => L.filterShipments(App.store.shipments, { period: st.period, country: st.country, mode: st.mode, customer: st.customer, status: st.status });

  /* ---------------- Building blocks ---------------- */
  function tile(label, value, sub, opts) {
    opts = opts || {};
    return `<div class="rp-tile${opts.tone ? ` rp-tile--${opts.tone}` : ''}" ${opts.title ? `title="${esc(opts.title)}"` : ''}>
      <span class="rp-tile__label">${esc(label)}</span>
      <b>${esc(value)}</b>
      <small>${opts.tone ? `<span class="rp-dot rp-dot--${opts.tone}"></span>${esc(toneWord[opts.tone])} · ` : ''}${esc(sub)}</small>
    </div>`;
  }
  function card(id, title, sub, opts) {
    opts = opts || {};
    return `<section class="card rp-card ${opts.span || 'span-6'}" aria-labelledby="t-${id}">
      <div class="card__head"><div><h3 class="card__title" id="t-${id}">${esc(title)}</h3>${sub ? `<div class="card__sub">${esc(sub)}</div>` : ''}</div>
        ${opts.toggle ? `<div class="card__actions"><button type="button" class="btn btn--sm btn--icon viewtoggle${tableView[id] ? ' is-on' : ''}" data-tview="${id}" aria-pressed="${!!tableView[id]}" title="${tableView[id] ? 'Show as chart' : 'Show as table'}" aria-label="Toggle table view">${icon(tableView[id] ? 'lineChart' : 'table', 'icon-sm')}</button></div>` : ''}</div>
      <div class="card__body${opts.flush ? ' card__body--flush' : ''}" id="b-${id}"></div>
    </section>`;
  }
  /** Render a chart, or its data table when the table view is on. */
  function chartOrTable(id, drawChart, cols, rows, caption) {
    const body = root.querySelector(`#b-${id}`);
    if (!body) return;
    if (tableView[id]) { body.innerHTML = App.charts.table(cols, rows, caption); return; }
    drawChart(body);
  }
  function lineChart(id, keys, series, opts) {
    chartOrTable(id, (body) => {
      const legend = series.length > 1 ? `<div class="trend-legend">${App.charts.legend(series, 'line')}</div>` : '';
      body.innerHTML = `${legend}<div class="linechart"></div>`;
      charts.push(App.charts.line(body.querySelector('.linechart'), { keys, labels: monthLabels(keys), fullLabels: keys.map((k) => U.monthLabel(k, true)), series }, Object.assign({ height: 220 }, opts)));
    }, [{ label: 'Month' }].concat(series.map((s) => ({ label: s.name, num: true }))),
    keys.map((k, i) => [U.monthLabel(k, true)].concat(series.map((s) => (s.values[i] === null ? '—' : `${U.fmtNum(s.values[i])}${opts && opts.suffix ? opts.suffix : ''}`)))), opts && opts.title);
  }
  function barChart(id, rows, opts, cols, tableRows) {
    chartOrTable(id, (body) => {
      if (!rows.length) { body.innerHTML = App.ui.emptyState({ icon: 'chart', title: 'No data for these filters' }); return; }
      App.charts.hbars(body, rows, opts);
      if (rows.some((r) => r.tone)) {
        body.insertAdjacentHTML('beforeend', `<div class="rp-legend rp-legend--inline"><span><i class="rp-dot rp-dot--good"></i>${TARGET}% or more · on target</span><span><i class="rp-dot rp-dot--warn"></i>75–${TARGET - 1}% · watch</span><span><i class="rp-dot rp-dot--bad"></i>below 75%</span></div>`);
      }
    }, cols, tableRows, opts.title);
  }
  function sortTh(key, label, cur, dir, attr, cls) {
    const on = cur === key;
    return `<th scope="col" class="${cls || ''}" aria-sort="${on ? (dir === 'asc' ? 'ascending' : 'descending') : 'none'}"><button type="button" class="th-sort" ${attr}="${key}">${esc(label)}${icon(on ? (dir === 'asc' ? 'sortUp' : 'sortDown') : 'sort', 'icon-xs')}</button></th>`;
  }
  const otdCell = (v) => (v === null ? '<span class="muted">—</span>' : `<span class="rp-otd"><span class="rp-otd__bar"><span class="rp-otd__fill rp-otd__fill--${tone(v)}" style="width:${v}%"></span></span><b>${v}%</b></span>`);

  /* ================================================================== */
  /* Executive                                                           */
  /* ================================================================== */
  function execHtml(list, sm) {
    const alerts = alertsIn(list);
    const open = alerts.filter(L.isUnresolved).length;
    const docs = docCompletion(list);
    return `<div class="rp-tiles">
        ${tile('Shipments', U.fmtNum(sm.n), `${U.fmtNum(sm.active)} active · ${U.fmtNum(sm.delivered)} delivered`)}
        ${tile('On-time delivery', fmtP(sm.otd), `${U.fmtNum(sm.onTime)} of ${U.fmtNum(sm.delivered)} delivered on time`, { tone: tone(sm.otd), title: `Target ${TARGET}%` })}
        ${tile('Average transit', fmtD(sm.actual), `planned ${fmtD(sm.planned)} · port to port`)}
        ${tile('Delayed shipments', U.fmtNum(sm.late), `average ${fmtD(sm.avgDelay)} behind plan`)}
        ${tile('Open exceptions', U.fmtNum(open), `${U.fmtNum(alerts.length)} alerts raised in total`)}
        ${tile('Document completion', fmtP(docs.pct), `${U.fmtNum(docs.received)} of ${U.fmtNum(docs.required)} required documents`)}
      </div>
      <div class="rp-insights" id="rp-insights"></div>
      <div class="dash-grid">
        ${card('vol', 'Monthly shipment volume', 'Shipments booked and delivered each month', { span: 'span-8', toggle: true })}
        ${card('mode', 'Shipments by mode', 'Share of shipments in the period', { span: 'span-4' })}
        ${card('otdtrend', 'On-time delivery trend', `Share of deliveries on or before the planned date · target ${TARGET}%`, { span: 'span-6', toggle: true })}
        ${card('reasons', 'Top delay reasons', 'Delayed shipments by main cause', { span: 'span-6', toggle: true })}
        ${card('dest', 'Shipments by destination country', 'Select a country to filter every report', { span: 'span-6', toggle: true })}
        ${card('summary', 'Shipment summary', 'By transport mode', { span: 'span-6', flush: true })}
      </div>`;
  }
  function execDraw(list, sm) {
    const keys = monthKeys(st.period);
    const booked = keys.map((k) => list.filter((s) => U.monthKey(s.createdAt) === k).length);
    const deliv = keys.map((k) => list.filter((s) => s.actualDeliveryDate && U.monthKey(s.actualDeliveryDate) === k).length);
    lineChart('vol', keys, [
      { key: 'booked', name: 'Booked', color: 'var(--series-1)', values: booked },
      { key: 'delivered', name: 'Delivered', color: 'var(--series-2)', values: deliv },
    ], { title: 'Monthly shipment volume' });
    lineChart('otdtrend', keys, [{ key: 'otd', name: 'On-time delivery', color: 'var(--series-1)', values: monthlyOtd(list, keys) }], { title: 'On-time delivery by month', max: 100, suffix: '%' });

    const parts = C.MODE_ORDER.map((m) => ({ key: m, label: C.MODES[m].label, value: list.filter((s) => s.mode === m).length, color: C.MODE_COLOR[m], icon: C.MODES[m].icon, sub: `${list.filter((s) => s.mode === m && !s.isDelivered).length} active` }));
    const mb = root.querySelector('#b-mode');
    if (list.length) App.charts.segbar(mb, parts, { unit: 'shipments', hint: 'Select to filter by this mode', onSelect: (k) => setFilter('mode', k) });
    else mb.innerHTML = App.ui.emptyState({ icon: 'chart', title: 'No data for these filters' });

    const reasons = reasonRows(list).slice(0, 6);
    barChart('reasons', reasons, { unit: 'shipments', title: 'Delay reasons' }, [{ label: 'Reason' }, { label: 'Shipments', num: true }], reasons.map((r) => [r.label, U.fmtNum(r.value)]));

    const dest = Array.from(groupBy(list, (s) => s.destinationCountry)).map(([k, v]) => ({ key: k, label: k, value: v.length, tip: `${v.filter((s) => !s.isDelivered).length} active · OTD ${fmtP(stats(v).otd)}` })).sort((a, b) => b.value - a.value);
    barChart('dest', dest, { unit: 'shipments', hint: 'Select to filter by this country', onSelect: (k) => setFilter('country', k), title: 'Shipments by destination' },
      [{ label: 'Destination' }, { label: 'Shipments', num: true }], dest.map((r) => [r.label, U.fmtNum(r.value)]));

    const rows = C.MODE_ORDER.map((m) => [C.MODES[m].label, list.filter((s) => s.mode === m)]).concat([['All modes', list]]);
    root.querySelector('#b-summary').innerHTML = `<div class="table-wrap"><table class="table table--compact rp-table">
      <thead><tr><th>Mode</th><th class="num">Total</th><th class="num">Active</th><th class="num">Delivered</th><th class="num">Delayed</th><th class="num">On hold</th><th class="num">OTD</th></tr></thead>
      <tbody>${rows.map(([l, v], i) => { const x = stats(v); return `<tr class="${i === rows.length - 1 ? 'rp-total' : ''}"><td>${esc(l)}</td><td class="num">${x.n}</td><td class="num">${x.active}</td><td class="num">${x.delivered}</td><td class="num">${x.late}</td><td class="num">${x.onHold}</td><td class="num">${fmtP(x.otd)}</td></tr>`; }).join('')}</tbody></table></div>`;

    // insights
    const ins = [];
    if (sm.otd !== null) ins.push(['clock', `<b>${sm.otd}%</b> of deliveries arrived on or before the planned date — ${sm.otd >= TARGET ? 'on' : 'below'} the ${TARGET}% target.`]);
    const byDest = Array.from(groupBy(list.filter((s) => s.isDelivered), (s) => s.destinationCountry)).filter(([, v]) => v.length >= 3).map(([k, v]) => [k, stats(v).otd]).sort((a, b) => a[1] - b[1]);
    if (byDest.length > 1) ins.push(['pin', `Weakest destination: <b>${esc(byDest[0][0])}</b> (${byDest[0][1]}% on time); strongest: <b>${esc(byDest[byDest.length - 1][0])}</b> (${byDest[byDest.length - 1][1]}%).`]);
    if (reasons.length && reasons[0].value) ins.push(['alert', `Main cause of delay: <b>${esc(reasons[0].label)}</b> — ${reasons[0].value} of ${sm.late} delayed shipments.`]);
    if (sm.actual !== null && sm.planned !== null) { const d = Math.round((sm.actual - sm.planned) * 10) / 10; ins.push(['activity', `Average transit is <b>${sm.actual} days</b>, ${d > 0 ? `${d} days longer than` : d < 0 ? `${-d} days shorter than` : 'the same as'} planned.`]); }
    root.querySelector('#rp-insights').innerHTML = ins.length ? `<div class="rp-insights__head">${icon('info', 'icon-sm')}Key insights</div><ul>${ins.map(([ic, t]) => `<li>${icon(ic, 'icon-sm')}<span>${t}</span></li>`).join('')}</ul>` : '';
  }
  function monthlyOtd(list, keys) {
    return keys.map((k) => {
      const d = list.filter((s) => s.actualDeliveryDate && U.monthKey(s.actualDeliveryDate) === k);
      return d.length ? Math.round((d.filter(onTime).length / d.length) * 100) : null;
    });
  }
  function reasonRows(list) {
    const late = list.filter((s) => s.delayDays > 0);
    return C.DELAY_REASONS.map((r) => ({ key: r, label: r, value: late.filter((s) => s.delayReason === r).length, tip: `${pct(late.filter((s) => s.delayReason === r).length, late.length) || 0}% of delayed shipments` }))
      .sort((a, b) => b.value - a.value);
  }
  function alertsIn(list) {
    const ids = new Set(list.map((s) => s.shipmentId));
    return App.store.alerts.filter((a) => ids.has(a.shipmentId));
  }
  function docCompletion(list) {
    let req = 0; let rec = 0;
    list.forEach((s) => { const d = L.docSummary(s); req += d.required; rec += d.received; });
    return { required: req, received: rec, pct: pct(rec, req) };
  }

  /* ================================================================== */
  /* Delivery & Transit                                                  */
  /* ================================================================== */
  function deliveryHtml(list, sm) {
    return `<div class="rp-tiles">
        ${tile('On-time delivery', fmtP(sm.otd), `target ${TARGET}%`, { tone: tone(sm.otd) })}
        ${tile('Delivered on time', U.fmtNum(sm.onTime), `of ${U.fmtNum(sm.delivered)} delivered`)}
        ${tile('Delivered late', U.fmtNum(sm.lateDelivered), `${U.fmtNum(sm.delayedActive)} active shipments also delayed`)}
        ${tile('Average delay', fmtD(sm.avgDelay), 'across delayed shipments')}
        ${tile('Planned transit', fmtD(sm.planned), 'average, port to port')}
        ${tile('Actual transit', fmtD(sm.actual), sm.actual !== null && sm.planned !== null ? `${sm.actual - sm.planned >= 0 ? '+' : ''}${Math.round((sm.actual - sm.planned) * 10) / 10} d vs plan` : 'delivered shipments')}
      </div>
      <div class="dash-grid">
        ${card('otdm', 'On-time delivery by month', `Deliveries on or before the planned date · target ${TARGET}%`, { span: 'span-6', toggle: true })}
        ${card('otdd', 'On-time delivery by destination', 'Delivered shipments · select a country to filter', { span: 'span-6', toggle: true })}
        ${card('transit', 'Transit time by mode', 'Average days from departure to arrival · planned vs actual', { span: 'span-6', flush: true })}
        ${card('transitd', 'Actual transit time by destination', 'Average days, delivered shipments', { span: 'span-6', toggle: true })}
        ${card('delaym', 'Delayed shipments by month', 'By booking month · delivered late or running behind plan', { span: 'span-12', toggle: true })}
        ${card('delayr', 'Delay reasons', 'Every delayed shipment counted once, by its main cause', { span: 'span-6', toggle: true })}
        ${card('delaymode', 'Delays by mode and destination', 'Delayed shipments and average delay', { span: 'span-6', flush: true })}
        ${card('late', 'Latest late deliveries', 'Most recent deliveries after the planned date · select a row to open the shipment', { span: 'span-12', flush: true })}
      </div>`;
  }
  function deliveryDraw(list) {
    const keys = monthKeys(st.period);
    lineChart('otdm', keys, [{ key: 'otd', name: 'On-time delivery', color: 'var(--series-1)', values: monthlyOtd(list, keys) }], { title: 'On-time delivery by month', max: 100, suffix: '%' });

    const delivered = list.filter((s) => s.isDelivered);
    const byDest = Array.from(groupBy(delivered, (s) => s.destinationCountry)).map(([k, v]) => { const x = stats(v); return { key: k, label: k, value: x.otd, tone: tone(x.otd), tip: `${x.onTime} of ${x.delivered} on time · ${toneWord[tone(x.otd)]}` }; }).sort((a, b) => b.value - a.value);
    barChart('otdd', byDest, { max: 100, format: (v) => `${v}%`, hint: 'Select to filter by this country', onSelect: (k) => setFilter('country', k), title: 'OTD by destination' },
      [{ label: 'Destination' }, { label: 'OTD', num: true }, { label: 'On time / delivered', num: true }], byDest.map((r) => [r.label, `${r.value}%`, r.tip.split(' ·')[0]]));

    const modes = C.MODE_ORDER.map((m) => [m, list.filter((s) => s.mode === m)]).filter(([, v]) => v.length);
    root.querySelector('#b-transit').innerHTML = `<div class="table-wrap"><table class="table table--compact rp-table">
      <thead><tr><th>Mode</th><th class="num">Shipments</th><th class="num">Planned</th><th class="num">Actual</th><th class="num" title="Actual minus planned">+/−</th><th><span class="sr-only">Planned vs actual</span></th></tr></thead>
      <tbody>${modes.map(([m, v]) => { const x = stats(v); const diff = x.actual !== null && x.planned !== null ? Math.round((x.actual - x.planned) * 10) / 10 : null; const max = Math.max(x.planned || 0, x.actual || 0, 1);
        return `<tr><td>${App.ui.modeChip(m)}</td><td class="num">${x.n}</td><td class="num">${fmtD(x.planned)}</td><td class="num">${fmtD(x.actual)}</td>
          <td class="num ${diff > 0 ? 'txt-late' : ''}">${diff === null ? '—' : `${diff > 0 ? '+' : ''}${diff} d`}</td>
          <td><div class="rp-pva"><span class="rp-pva__p" style="width:${((x.planned || 0) / max) * 100}%" title="Planned ${fmtD(x.planned)}"></span><span class="rp-pva__a" style="width:${((x.actual || 0) / max) * 100}%" title="Actual ${fmtD(x.actual)}"></span></div></td></tr>`; }).join('')}</tbody></table></div>
      <div class="rp-legend"><span><i class="rp-sw rp-sw--p"></i>Planned</span><span><i class="rp-sw rp-sw--a"></i>Actual</span></div>`;

    const td = Array.from(groupBy(delivered, (s) => s.destinationCountry)).map(([k, v]) => { const x = stats(v); return { key: k, label: k, value: x.actual || 0, tip: `planned ${fmtD(x.planned)} · ${x.delivered} delivered` }; }).sort((a, b) => b.value - a.value);
    barChart('transitd', td, { format: (v) => `${v} d`, hint: 'Select to filter by this country', onSelect: (k) => setFilter('country', k), title: 'Transit by destination' },
      [{ label: 'Destination' }, { label: 'Actual (days)', num: true }, { label: 'Planned', num: true }], td.map((r) => [r.label, r.value, r.tip.split(' ·')[0].replace('planned ', '')]));

    const lateKeys = keys.map((k) => list.filter((s) => s.delayDays > 0 && U.monthKey(s.createdAt) === k).length);
    lineChart('delaym', keys, [{ key: 'late', name: 'Delayed shipments', color: 'var(--series-2)', values: lateKeys }], { title: 'Delayed shipments by month' });

    const reasons = reasonRows(list);
    barChart('delayr', reasons, { unit: 'shipments', title: 'Delay reasons' }, [{ label: 'Reason' }, { label: 'Shipments', num: true }, { label: 'Share', num: true }], reasons.map((r) => [r.label, r.value, r.tip.split(' ')[0]]));

    const late = list.filter((s) => s.delayDays > 0);
    const dm = C.MODE_ORDER.map((m) => [C.MODES[m].label, late.filter((s) => s.mode === m)]).filter(([, v]) => v.length);
    const dd = Array.from(groupBy(late, (s) => s.destinationCountry)).sort((a, b) => b[1].length - a[1].length).slice(0, 6);
    const row = ([l, v]) => `<tr><td>${esc(l)}</td><td class="num">${v.length}</td><td class="num">${fmtD(avg(v.map((s) => s.delayDays)))}</td><td class="num">${v.length ? Math.max(...v.map((s) => s.delayDays)) : 0} d</td></tr>`;
    root.querySelector('#b-delaymode').innerHTML = `<div class="table-wrap"><table class="table table--compact rp-table">
      <thead><tr><th>By mode</th><th class="num">Delayed</th><th class="num">Avg delay</th><th class="num">Longest</th></tr></thead><tbody>${dm.map(row).join('') || '<tr><td colspan="4" class="muted">No delays</td></tr>'}</tbody>
      <thead><tr><th>By destination (top 6)</th><th class="num">Delayed</th><th class="num">Avg delay</th><th class="num">Longest</th></tr></thead><tbody>${dd.map(row).join('') || '<tr><td colspan="4" class="muted">No delays</td></tr>'}</tbody></table></div>`;

    const lateDel = delivered.filter((s) => s.delayDays > 0).sort((a, b) => b.actualDeliveryDate - a.actualDeliveryDate).slice(0, 8);
    root.querySelector('#b-late').innerHTML = lateDel.length ? `<div class="table-wrap"><table class="table table--compact rp-table">
      <thead><tr><th>Shipment</th><th>Project</th><th>Delivered</th><th class="num">Late by</th><th>Reason</th></tr></thead>
      <tbody>${lateDel.map((s) => `<tr class="is-clickable" data-ship="${esc(s.shipmentId)}"><td><a class="id-link" href="#/shipments/${encodeURIComponent(s.shipmentId)}">${esc(s.shipmentId)}</a></td>
        <td><span class="rp-clip">${esc(s.projectName)}</span></td><td class="nowrap">${esc(U.fmtDate(s.actualDeliveryDate))}</td><td class="num txt-late">${s.delayDays} d</td><td class="muted">${esc(s.delayReason || '—')}</td></tr>`).join('')}</tbody></table></div>`
      : `<div class="card__body">${App.ui.emptyState({ icon: 'checkCircle', title: 'No late deliveries in this period' })}</div>`;
  }

  /* ================================================================== */
  /* Trade lanes & carriers                                              */
  /* ================================================================== */
  const LANE_SORT = { lane: (x) => `${x.country} ${x.to}`, n: (x) => x.n, otd: (x) => (x.otd === null ? -1 : x.otd), actual: (x) => (x.actual === null ? -1 : x.actual), delay: (x) => x.avgDelay || 0, alerts: (x) => x.open };
  function lanesHtml(list) {
    const fwd = forwarderStats(list);
    return `<section class="card rp-fwd">
        <div class="card__head"><div><h3 class="card__title">${esc(C.brand.forwarderName)} — service performance</h3><div class="card__sub">Measured on the shipments in this report · no cost measures</div></div></div>
        <div class="rp-fwd__grid">
          ${fwd.map((k) => `<div class="rp-kpi${k.tone ? ` rp-kpi--${k.tone}` : ''}"><span>${esc(k.label)}</span><b>${esc(k.value)}</b><small>${esc(k.sub)}</small></div>`).join('')}
        </div>
      </section>
      <div class="dash-grid">
        ${card('lanes', 'Trade lane performance', 'Exit → entry point, by destination · on-time delivery, average transit (planned / actual, days), average delay and open alerts · select a lane to see its shipments', { span: 'span-12', flush: true })}
        ${card('carriers', 'Carrier performance', 'Shipping lines, airlines and road transporters', { span: 'span-12', flush: true })}
        ${card('otdc', 'On-time delivery by carrier', 'Carriers with at least 3 deliveries', { span: 'span-4', toggle: true })}
        ${card('ports', 'Shipments by destination port', 'Ports, airports and border posts of entry', { span: 'span-4', toggle: true })}
        ${card('projects', 'Shipments by project', 'Select a project to filter every report', { span: 'span-4', toggle: true })}
      </div>`;
  }
  function forwarderStats(list) {
    const sm = stats(list);
    const ms = list.flatMap((s) => s.milestones.filter((m) => m.state === 'completed'));
    const msOn = ms.filter((m) => !m.delayDays).length;
    const active = list.filter((s) => !s.isDelivered);
    const fresh = active.filter((s) => Date.now() - s.lastUpdated < 2 * U.MS_DAY).length;
    const docs = docCompletion(list);
    const alerts = alertsIn(list);
    return [
      { label: 'On-time delivery', value: fmtP(sm.otd), sub: `${sm.onTime} of ${sm.delivered} delivered`, tone: tone(sm.otd) },
      { label: 'Average transit', value: fmtD(sm.actual), sub: `planned ${fmtD(sm.planned)}` },
      { label: 'Average delay', value: fmtD(sm.avgDelay), sub: `${sm.late} delayed shipments` },
      { label: 'Milestones on schedule', value: fmtP(pct(msOn, ms.length)), sub: `${U.fmtNum(msOn)} of ${U.fmtNum(ms.length)} recorded on the planned day`, tone: tone(pct(msOn, ms.length)) },
      { label: 'Tracking updated in 48 h', value: fmtP(pct(fresh, active.length)), sub: `${fresh} of ${active.length} active shipments`, tone: tone(pct(fresh, active.length)) },
      { label: 'Document completion', value: fmtP(docs.pct), sub: `${U.fmtNum(docs.received)} of ${U.fmtNum(docs.required)} required` },
      { label: 'Operational exceptions', value: U.fmtNum(alerts.length), sub: `${alerts.filter(L.isUnresolved).length} open · ${list.length ? Math.round((alerts.length / list.length) * 100) / 100 : 0} per shipment` },
    ];
  }
  function lanesDraw(list) {
    const lanes = Array.from(groupBy(list, (s) => laneOf(s).key)).map(([k, v]) => {
      const l = laneOf(v[0]); const x = stats(v);
      return Object.assign({ key: k, open: alertsIn(v).filter(L.isUnresolved).length, carriers: U.uniq(v.map((s) => s.carrierName)), mode: v[0].mode, list: v }, l, x);
    });
    const get = LANE_SORT[st.laneSort] || LANE_SORT.n;
    const sign = st.laneDir === 'asc' ? 1 : -1;
    lanes.sort((a, b) => { const x = get(a); const y = get(b); return (typeof x === 'string' ? x.localeCompare(y) : x - y) * sign || b.n - a.n; });
    const ranked = lanes.filter((l) => l.delivered >= 3 && l.otd !== null);
    const best = ranked.length > 1 ? ranked.reduce((a, b) => (b.otd > a.otd ? b : a)) : null;
    const worst = ranked.length > 1 ? ranked.reduce((a, b) => (b.otd < a.otd ? b : a)) : null;
    const th = (k, l, cls) => sortTh(k, l, st.laneSort, st.laneDir, 'data-lsort', cls);
    root.querySelector('#b-lanes').innerHTML = lanes.length ? `<div class="table-wrap"><table class="table table--compact rp-table rp-lanes">
      <thead><tr>${th('lane', 'Trade lane')}<th>Mode / carriers</th>${th('n', 'Shipments', 'num')}${th('otd', 'On time')}<th class="num" title="Average planned transit">Planned</th>${th('actual', 'Actual', 'num')}${th('delay', 'Avg delay', 'num')}${th('alerts', 'Alerts', 'num')}</tr></thead>
      <tbody>${lanes.map((l) => `<tr class="is-clickable" tabindex="0" data-lane-country="${esc(l.country)}" data-lane-mode="${esc(l.family)}">
        <td><span class="rp-lane"><b>${esc(l.from)}</b>${icon('arrowRight', 'icon-xs')}<b>${esc(l.to)}</b></span><span class="cell-sub">${esc(l.country)}${l === best ? ' · <em class="rp-best">Best on-time</em>' : ''}${l === worst ? ' · <em class="rp-worst">Needs attention</em>' : ''}</span></td>
        <td>${esc(FAMILY_LABEL[l.family])}<span class="cell-sub rp-clip rp-clip--sm" title="${esc(l.carriers.join(', '))}">${esc(l.carriers.join(', '))}</span></td>
        <td class="num">${l.n}<span class="cell-sub">${l.delivered} delivered</span></td><td>${otdCell(l.otd)}</td>
        <td class="num">${fmtD(l.planned)}</td><td class="num ${l.actual !== null && l.planned !== null && l.actual - l.planned > 1 ? 'txt-late' : ''}">${fmtD(l.actual)}</td>
        <td class="num">${fmtD(l.avgDelay)}</td><td class="num">${l.open ? `<span class="need need--bad">${l.open}</span>` : '<span class="muted">0</span>'}</td></tr>`).join('')}</tbody></table></div>`
      : `<div class="card__body">${App.ui.emptyState({ icon: 'globe', title: 'No lanes for these filters' })}</div>`;

    const carriers = Array.from(groupBy(list, (s) => s.carrierName)).map(([k, v]) => {
      const x = stats(v);
      return Object.assign({ name: k, type: carrierType(v[0]), slips: U.sum(v, (s) => s.slips.length), alerts: alertsIn(v).length }, x);
    }).sort((a, b) => b.n - a.n);
    root.querySelector('#b-carriers').innerHTML = `<div class="table-wrap"><table class="table table--compact rp-table">
      <thead><tr><th>Carrier</th><th class="num">Shipments</th><th>On-time delivery</th><th class="num">Transit vs plan</th><th class="num">Schedule changes</th><th class="num">Alerts</th></tr></thead>
      <tbody>${carriers.map((c) => { const d = c.actual !== null && c.planned !== null ? Math.round((c.actual - c.planned) * 10) / 10 : null;
        return `<tr><td><b>${esc(c.name)}</b><span class="cell-sub">${esc(c.type)}</span></td><td class="num">${c.n}</td><td>${otdCell(c.otd)}</td>
        <td class="num ${d > 0.5 ? 'txt-late' : ''}">${d === null ? '—' : `${d > 0 ? '+' : ''}${d} d`}</td><td class="num">${c.slips}</td><td class="num">${c.alerts}</td></tr>`; }).join('')}</tbody></table></div>`;

    const oc = carriers.filter((c) => c.delivered >= 3).map((c) => ({ key: c.name, label: c.name, value: c.otd, tone: tone(c.otd), tip: `${c.onTime} of ${c.delivered} on time · ${toneWord[tone(c.otd)]}` })).sort((a, b) => b.value - a.value);
    barChart('otdc', oc, { max: 100, format: (v) => `${v}%`, title: 'OTD by carrier' }, [{ label: 'Carrier' }, { label: 'OTD', num: true }], oc.map((r) => [r.label, `${r.value}%`]));

    const ports = Array.from(groupBy(list, (s) => `${laneOf(s).to}, ${s.destinationCountry}`)).map(([k, v]) => ({ key: k, label: k, value: v.length, tip: `${v.filter((s) => !s.isDelivered).length} active` })).sort((a, b) => b.value - a.value).slice(0, 12);
    barChart('ports', ports, { unit: 'shipments', title: 'Shipments by destination port' }, [{ label: 'Port / airport / border' }, { label: 'Shipments', num: true }], ports.map((r) => [r.label, r.value]));
    const projects = Array.from(groupBy(list, (s) => s.customerCode)).map(([k, v]) => ({ key: k, label: v[0].projectName, value: v.length, tip: `${v.filter((s) => !s.isDelivered).length} active · ${v[0].destinationCountry}` })).sort((a, b) => b.value - a.value);
    barChart('projects', projects, { unit: 'shipments', hint: 'Select to filter by this project', onSelect: (k) => setFilter('customer', k), title: 'Shipments by project' },
      [{ label: 'Project' }, { label: 'Shipments', num: true }], projects.map((r) => [r.label, r.value]));
  }

  /* ================================================================== */
  /* Page                                                                */
  /* ================================================================== */
  function setFilter(k, v) {
    st[k] = v;
    const sel = root.querySelector(`#rp-filters select[name="${k}"]`);
    if (sel) { sel.value = v; sel.classList.toggle('is-set', !!v); }
    update();
    App.ui.toast('Filter applied to every report.', 'info');
  }

  function destroyCharts() { charts.forEach((c) => c && c.destroy && c.destroy()); charts = []; }

  function update() {
    if (!root || !root.isConnected) return;
    App.router.setQuery(toQuery());
    destroyCharts();
    const list = scoped();
    const sm = stats(list);
    U.qsa('.sd-tab', root).forEach((b) => b.setAttribute('aria-selected', String(b.dataset.rtab === st.tab)));
    root.querySelector('[data-act="clear"]').disabled = isDefault();
    const p = L.resolvePeriod(st.period);
    const scopeBits = [p.label, st.country, st.mode && C.MODES[st.mode].label, st.customer && App.master.customers[st.customer] && App.master.customers[st.customer].project, st.status].filter(Boolean);
    root.querySelector('#rp-scope').textContent = `${plural(list.length, 'shipment')} · ${scopeBits.join(' · ')}`;
    root.querySelector('#rp-print-scope').textContent = `${TABS.find((t) => t.key === st.tab).label} · ${scopeBits.join(' · ')} · generated ${U.fmtDateTime(new Date())}`;
    const panel = root.querySelector('#rp-panel');
    if (!list.length) { panel.innerHTML = `<div class="card">${App.ui.emptyState({ icon: 'chart', title: 'No shipments match these filters', text: 'Widen the date range or clear the filters.', actionHtml: '<button type="button" class="btn btn--primary btn--sm" data-act="clear">Clear filters</button>' })}</div>`; return; }
    if (st.tab === 'exec') { panel.innerHTML = execHtml(list, sm); execDraw(list, sm); }
    if (st.tab === 'delivery') { panel.innerHTML = deliveryHtml(list, sm); deliveryDraw(list); }
    if (st.tab === 'lanes') { panel.innerHTML = lanesHtml(list); lanesDraw(list); }
  }

  /* ---------------- CSV ---------------- */
  function exportCsv() {
    const list = scoped();
    const sm = stats(list);
    const p = L.resolvePeriod(st.period);
    const rows = [[`${C.brand.clientName} — ${TABS.find((t) => t.key === st.tab).label} report`], [`Scope: ${root.querySelector('#rp-scope').textContent}`], [`Generated: ${U.fmtDateTime(new Date())}`], []];
    const section = (title, head, data) => { rows.push([title]); rows.push(head); data.forEach((r) => rows.push(r)); rows.push([]); };
    section('Summary', ['Measure', 'Value'], [
      ['Shipments', sm.n], ['Active', sm.active], ['Delivered', sm.delivered], ['Delivered on time', sm.onTime], ['On-time delivery %', sm.otd === null ? '' : sm.otd],
      ['Delayed shipments', sm.late], ['Average delay (days)', sm.avgDelay === null ? '' : sm.avgDelay], ['On hold', sm.onHold],
      ['Average planned transit (days)', sm.planned === null ? '' : sm.planned], ['Average actual transit (days)', sm.actual === null ? '' : sm.actual],
    ]);
    const keys = monthKeys(st.period);
    const otdM = monthlyOtd(list, keys);
    section('By month', ['Month', 'Booked', 'Delivered', 'On-time delivery %', 'Delayed'], keys.map((k, i) => [U.monthLabel(k, true), list.filter((s) => U.monthKey(s.createdAt) === k).length,
      list.filter((s) => s.actualDeliveryDate && U.monthKey(s.actualDeliveryDate) === k).length, otdM[i] === null ? '' : otdM[i], list.filter((s) => s.delayDays > 0 && U.monthKey(s.createdAt) === k).length]));
    if (st.tab !== 'lanes') {
      section('By destination country', ['Destination', 'Shipments', 'Delivered', 'On-time delivery %', 'Avg planned transit', 'Avg actual transit', 'Delayed'],
        Array.from(groupBy(list, (s) => s.destinationCountry)).map(([k, v]) => { const x = stats(v); return [k, x.n, x.delivered, x.otd === null ? '' : x.otd, x.planned === null ? '' : x.planned, x.actual === null ? '' : x.actual, x.late]; }));
      section('By mode', ['Mode', 'Shipments', 'Delivered', 'On-time delivery %', 'Avg planned transit', 'Avg actual transit', 'Delayed'],
        C.MODE_ORDER.map((m) => { const x = stats(list.filter((s) => s.mode === m)); return [C.MODES[m].label, x.n, x.delivered, x.otd === null ? '' : x.otd, x.planned === null ? '' : x.planned, x.actual === null ? '' : x.actual, x.late]; }));
      section('Delay reasons', ['Reason', 'Delayed shipments'], reasonRows(list).map((r) => [r.label, r.value]));
    } else {
      section('Trade lanes', ['From', 'To', 'Destination', 'Mode', 'Carriers', 'Shipments', 'Delivered', 'On-time delivery %', 'Avg planned transit', 'Avg actual transit', 'Avg delay', 'Open alerts'],
        Array.from(groupBy(list, (s) => laneOf(s).key)).map(([, v]) => { const l = laneOf(v[0]); const x = stats(v); return [l.from, l.to, l.country, FAMILY_LABEL[l.family], U.uniq(v.map((s) => s.carrierName)).join('; '), x.n, x.delivered, x.otd === null ? '' : x.otd, x.planned === null ? '' : x.planned, x.actual === null ? '' : x.actual, x.avgDelay === null ? '' : x.avgDelay, alertsIn(v).filter(L.isUnresolved).length]; }));
      section('Carriers', ['Carrier', 'Type', 'Shipments', 'Delivered', 'On-time delivery %', 'Avg planned transit', 'Avg actual transit', 'Schedule changes', 'Alerts'],
        Array.from(groupBy(list, (s) => s.carrierName)).map(([k, v]) => { const x = stats(v); return [k, carrierType(v[0]), x.n, x.delivered, x.otd === null ? '' : x.otd, x.planned === null ? '' : x.planned, x.actual === null ? '' : x.actual, U.sum(v, (s) => s.slips.length), alertsIn(v).length]; }));
      section('Forwarder performance', ['Indicator', 'Value', 'Basis'], forwarderStats(list).map((k) => [k.label, k.value, k.sub]));
    }
    U.downloadFile(`transrail-report-${st.tab}-${p.key}-${U.fileStamp()}.csv`, U.toCsv(rows));
    App.ui.toast('Report exported to CSV.');
  }

  function render(el, route) {
    root = el;
    st = readState(route.query);
    const projects = Object.values(App.master.customers).map((c) => ({ value: c.code, label: c.project })).sort((a, b) => a.label.localeCompare(b.label));
    el.innerHTML = `
      <div class="page-head"><div><h2 class="page-head__title">Reports &amp; Analytics</h2>
        <div class="page-head__sub" id="rp-scope"></div><div class="rp-print-only" id="rp-print-scope"></div></div>
        <div class="page-head__actions rp-noprint">
          <button type="button" class="btn" data-act="print">${icon('file', 'icon-sm')}Print</button>
          <button type="button" class="btn btn--primary" data-act="export">${icon('download', 'icon-sm')}Export CSV</button>
        </div></div>
      <nav class="sd-tabs rp-tabs" role="tablist" aria-label="Reports">
        ${TABS.map((t) => `<button type="button" role="tab" class="sd-tab" data-rtab="${t.key}" aria-selected="${t.key === st.tab}">${icon(t.icon, 'icon-sm')}<span>${esc(t.label)}</span></button>`).join('')}
      </nav>
      <div class="filterbar rp-noprint" id="rp-filters" role="search" aria-label="Report filters">
        <span class="filterbar__label">${icon('filter', 'icon-sm')}Filters</span>
        <span id="rp-period"></span>
        ${App.ui.selectHtml('country', L.destinationCountries(), st.country, 'All destinations', 'Destination country')}
        ${App.ui.selectHtml('mode', C.MODE_ORDER.map((m) => ({ value: m, label: C.MODES[m].label })), st.mode, 'All modes', 'Transport mode')}
        ${App.ui.selectHtml('customer', projects, st.customer, 'All projects', 'Project')}
        ${App.ui.selectHtml('status', C.STATUSES, st.status, 'All statuses', 'Shipment status')}
        <button type="button" class="btn btn--ghost btn--sm" data-act="clear">${icon('x', 'icon-sm')}Clear filters</button>
      </div>
      <div id="rp-panel" class="rp-panel"></div>`;
    const dr = App.ui.dateRange(st.period, (v) => { st.period = v; update(); });
    el.querySelector('#rp-period').replaceWith(dr);

    el.querySelector('#rp-filters').addEventListener('change', (e) => {
      const s = e.target.closest('select');
      if (!s) return;
      st[s.name] = s.value; s.classList.toggle('is-set', !!s.value); update();
    });
    el.addEventListener('click', (e) => {
      const t = e.target;
      const tab = t.closest('[data-rtab]');
      if (tab) { st.tab = tab.dataset.rtab; update(); return; }
      const tv = t.closest('[data-tview]');
      if (tv) { tableView[tv.dataset.tview] = !tableView[tv.dataset.tview]; update(); return; }
      const ls = t.closest('[data-lsort]');
      if (ls) { const k = ls.dataset.lsort; if (st.laneSort === k) st.laneDir = st.laneDir === 'asc' ? 'desc' : 'asc'; else { st.laneSort = k; st.laneDir = k === 'lane' ? 'asc' : 'desc'; } update(); return; }
      const act = t.closest('[data-act]');
      if (act) {
        if (act.dataset.act === 'export') exportCsv();
        if (act.dataset.act === 'print') window.print();
        if (act.dataset.act === 'clear') {
          Object.assign(st, { period: { preset: '12m' }, country: '', mode: '', customer: '', status: '' });
          dr.setValue(st.period);
          U.qsa('#rp-filters select', el).forEach((x) => { x.value = ''; x.classList.remove('is-set'); });
          update(); App.ui.toast('Report filters cleared.', 'info');
        }
        return;
      }
      if (t.closest('a, button')) return;
      const lane = t.closest('[data-lane-country]');
      if (lane) {
        const modes = { SEA: st.mode && C.MODES[st.mode].family === 'SEA' ? st.mode : '', AIR: 'AIR', ROAD: 'ROAD' };
        App.router.go('/shipments', Object.assign({ view: 'all', country: lane.dataset.laneCountry }, modes[lane.dataset.laneMode] ? { mode: modes[lane.dataset.laneMode] } : {}));
        return;
      }
      const sh = t.closest('tr[data-ship]');
      if (sh) App.router.go(`/shipments/${encodeURIComponent(sh.dataset.ship)}`);
    });
    el.addEventListener('keydown', (e) => {
      const lane = e.target.closest('[data-lane-country]');
      if (lane && e.key === 'Enter') lane.click();
    });
    unsub = App.store.on(() => update());
    update();
  }

  App.pages.reports = {
    nav: 'reports',
    meta() { return { title: 'Reports & Analytics', crumb: 'Management reporting' }; },
    render,
    destroy() { destroyCharts(); if (unsub) unsub(); unsub = null; root = null; App.charts.tooltip.hide(); },
  };
})(window.App);
