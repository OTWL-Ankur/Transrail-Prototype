/* ==========================================================================
   charts.js — lightweight SVG/HTML charts (no external libraries)

   • hbars    : ranked/ordered horizontal bars, one hue, value at the tip,
                every bar is a button (drill-down) with hover/focus tooltip
   • line     : multi-series line chart with crosshair + all-series tooltip,
                legend, selective end labels, keyboard navigation
   • segbar   : thin part-to-whole bar + list rows (name, count, share)
   • table    : table-view twin for any chart
   Colours come from CSS tokens (validated default categorical order).
   ========================================================================== */
window.App = window.App || {};

(function (App) {
  'use strict';

  const U = App.utils;
  const esc = U.esc;
  const SVGNS = 'http://www.w3.org/2000/svg';

  /* ---------------- Tooltip (DOM-built, text only) ---------------- */
  const tooltip = {
    el() { return document.getElementById('chart-tooltip'); },
    /** rows: [{ value, name, color, box }] */
    show(head, rows, x, y, hint) {
      const el = tooltip.el();
      if (!el) return;
      el.textContent = '';
      if (head) { const h = document.createElement('div'); h.className = 'tt__head'; h.textContent = head; el.appendChild(h); }
      rows.forEach((r) => {
        const row = document.createElement('div'); row.className = 'tt__row';
        const key = document.createElement('span'); key.className = r.box ? 'tt__key tt__key--box' : 'tt__key'; key.style.background = r.color || 'var(--series-1)';
        const v = document.createElement('span'); v.className = 'tt__val'; v.textContent = r.value;
        const n = document.createElement('span'); n.className = 'tt__name'; n.textContent = r.name;
        row.append(key, v, n); el.appendChild(row);
      });
      if (hint) { const t = document.createElement('div'); t.className = 'tt__hint'; t.textContent = hint; el.appendChild(t); }
      el.hidden = false;
      const pad = 14;
      const w = el.offsetWidth; const hgt = el.offsetHeight;
      let left = x + pad; let top = y + pad;
      if (left + w > window.innerWidth - 8) left = x - w - pad;
      if (top + hgt > window.innerHeight - 8) top = y - hgt - pad;
      el.style.left = `${Math.max(8, left)}px`;
      el.style.top = `${Math.max(8, top)}px`;
    },
    hide() { const el = tooltip.el(); if (el) el.hidden = true; },
  };

  function niceScale(max, count) {
    count = count || 4;
    if (!max || max <= 0) return { max: count, step: 1, ticks: Array.from({ length: count + 1 }, (_, i) => i) };
    const raw = max / count;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const n = raw / mag;
    let step = (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * mag;
    step = Math.max(1, Math.round(step));
    const top = Math.ceil(max / step) * step;
    const ticks = [];
    for (let v = 0; v <= top + 1e-9; v += step) ticks.push(v);
    return { max: top, step, ticks };
  }

  function centerOf(el) {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top };
  }

  /* ---------------- Horizontal bars ---------------- */
  /**
   * rows: [{ key, label, value, exception }]
   * opts: { onSelect(key), unit, total, hint, groupLabel }
   */
  function hbars(container, rows, opts) {
    opts = opts || {};
    const total = opts.total !== undefined ? opts.total : U.sum(rows, (r) => r.value);
    // opts.max fixes the scale (e.g. 100 for percentages); opts.format formats the value label.
    const scale = opts.max ? { max: opts.max } : niceScale(Math.max(1, ...rows.map((r) => r.value)), 4);
    const pct = (v) => (total ? Math.round((v / total) * 100) : 0);
    const fmt = (v) => (opts.format ? opts.format(v) : U.fmtNum(v));
    const row = (r) => {
      const w = scale.max ? Math.min(100, (r.value / scale.max) * 100) : 0;
      return `<button type="button" class="hbar${r.value === 0 ? ' is-zero' : ''}${r.tone ? ` hbar--${r.tone}` : ''}" data-key="${esc(r.key)}"
          aria-label="${esc(`${r.label}: ${fmt(r.value)} ${opts.unit || ''}${r.tip ? ` (${r.tip})` : opts.format ? '' : ` (${pct(r.value)}%)`}. ${opts.hint || ''}`)}">
          <span class="hbar__label" title="${esc(r.label)}">${esc(r.label)}</span>
          <span class="hbar__track"><span class="hbar__fill" style="width:${w}%"></span><span class="hbar__val">${esc(fmt(r.value))}</span></span>
        </button>`;
    };
    const normal = rows.filter((r) => !r.exception);
    const exc = rows.filter((r) => r.exception);
    const root = document.createElement('div');
    root.className = 'hbars';
    root.innerHTML = `${normal.map(row).join('')}
        ${exc.length ? `<div class="hbars__group-label">${esc(opts.groupLabel || 'Exceptions')}</div>${exc.map(row).join('')}` : ''}`;
    container.replaceChildren(root);
    const byKey = new Map(rows.map((r) => [String(r.key), r]));
    const show = (btn, x, y) => {
      const r = byKey.get(btn.dataset.key);
      tooltip.show(r.label, [{ value: `${fmt(r.value)} ${opts.unit || ''}`.trim(), name: r.tip || `${pct(r.value)}% of ${U.fmtNum(total)}`, box: true }], x, y, opts.hint);
    };
    root.addEventListener('pointermove', (e) => { const b = e.target.closest('.hbar'); if (b) show(b, e.clientX, e.clientY); else tooltip.hide(); });
    root.addEventListener('pointerleave', tooltip.hide);
    root.addEventListener('focusin', (e) => { const b = e.target.closest('.hbar'); if (b) { const c = centerOf(b.querySelector('.hbar__fill') || b); show(b, c.x, c.y); } });
    root.addEventListener('focusout', tooltip.hide);
    root.addEventListener('click', (e) => { const b = e.target.closest('.hbar'); if (b && opts.onSelect) { tooltip.hide(); opts.onSelect(b.dataset.key); } });
  }

  /* ---------------- Line chart ---------------- */
  /**
   * data: { labels[], fullLabels[], series:[{ key, name, color, values[] }] }
   * opts: { height, unit, onSelect(index) }
   * returns { destroy }
   */
  function line(container, data, opts) {
    opts = opts || {};
    const height = opts.height || 240;
    let ro = null;
    let hoverIdx = null;

    function draw() {
      const width = Math.max(260, container.clientWidth);
      const m = { top: 14, right: 44, bottom: 28, left: 34 };
      const w = width - m.left - m.right;
      const h = height - m.top - m.bottom;
      const n = data.labels.length;
      const all = data.series.flatMap((s) => s.values).filter((v) => v !== null && v !== undefined);
      const scale = opts.max ? niceScale(opts.max, 4) : niceScale(Math.max(1, ...all), 4);
      const sfx = opts.suffix || '';
      const has = (v) => v !== null && v !== undefined;
      const x = (i) => m.left + (n === 1 ? w / 2 : (i * w) / (n - 1));
      const y = (v) => m.top + h - (v / scale.max) * h;

      const svg = document.createElementNS(SVGNS, 'svg');
      svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
      svg.setAttribute('height', height);
      svg.setAttribute('tabindex', '0');
      svg.setAttribute('role', 'img');
      svg.setAttribute('aria-label', `${opts.title || 'Line chart'}. ${data.series.map((s) => `${s.name}: latest ${s.values[s.values.length - 1]}`).join('; ')}. Use left and right arrow keys to read each month.`);

      let html = '<g class="grid">';
      scale.ticks.forEach((t) => {
        if (t === 0) return;
        html += `<line x1="${m.left}" x2="${m.left + w}" y1="${y(t)}" y2="${y(t)}"></line>`;
      });
      html += '</g>';
      html += `<line class="baseline" x1="${m.left}" x2="${m.left + w}" y1="${y(0)}" y2="${y(0)}"></line>`;
      html += '<g class="tick">';
      scale.ticks.forEach((t) => { html += `<text x="${m.left - 8}" y="${y(t) + 4}" text-anchor="end">${t}${sfx}</text>`; });
      const every = w / n < 46 ? 2 : 1;
      data.labels.forEach((l, i) => {
        if (i % every !== 0 && i !== n - 1) return;
        html += `<text x="${x(i)}" y="${height - 8}" text-anchor="middle">${esc(l)}</text>`;
      });
      html += '</g>';
      data.series.forEach((s) => {
        let pen = 'M';
        const d = s.values.map((v, i) => {
          if (!has(v)) { pen = 'M'; return ''; } // gap: month without data
          const seg = `${pen}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
          pen = 'L';
          return seg;
        }).filter(Boolean).join(' ');
        const lone = s.values.map((v, i) => (has(v) && !has(s.values[i - 1]) && !has(s.values[i + 1]) ? `<circle class="end-dot" cx="${x(i)}" cy="${y(v)}" r="3" style="fill:${s.color}"></circle>` : '')).join('');
        html += `<g class="series"><path d="${d}" style="stroke:${s.color}"></path>${lone}</g>`;
      });
      // end dots + selective end labels (skip when they would collide)
      const ends = data.series.filter((s) => has(s.values[n - 1])).map((s) => ({ s, v: s.values[n - 1], y: y(s.values[n - 1]) })).sort((a, b) => a.y - b.y);
      const collide = ends.some((e, i) => i > 0 && Math.abs(e.y - ends[i - 1].y) < 13);
      ends.forEach((e) => {
        html += `<circle class="end-dot" cx="${x(n - 1)}" cy="${e.y}" r="4" style="fill:${e.s.color}"></circle>`;
        if (!collide) html += `<text class="end-label" x="${x(n - 1) + 9}" y="${e.y + 4}">${e.v}${sfx}</text>`;
      });
      html += `<g class="hover" style="display:none"><line class="crosshair" y1="${m.top}" y2="${m.top + h}"></line>${data.series.map((s) => `<circle class="hover-dot" r="4.5" style="fill:${s.color}"></circle>`).join('')}</g>`;
      html += `<rect class="hit" x="${m.left - 10}" y="${m.top}" width="${w + 20}" height="${h + 10}"></rect>`;
      svg.innerHTML = html;

      const hoverG = svg.querySelector('.hover');
      const cross = hoverG.querySelector('.crosshair');
      const dots = hoverG.querySelectorAll('.hover-dot');

      function showAt(i, clientX, clientY) {
        hoverIdx = i;
        hoverG.style.display = '';
        cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i));
        data.series.forEach((s, k) => {
          const v = s.values[i];
          dots[k].style.display = has(v) ? '' : 'none';
          if (has(v)) { dots[k].setAttribute('cx', x(i)); dots[k].setAttribute('cy', y(v)); }
        });
        const rows = data.series.map((s) => ({ value: has(s.values[i]) ? `${U.fmtNum(s.values[i])}${sfx}` : 'No data', name: s.name, color: s.color }));
        let cx = clientX; let cy = clientY;
        if (cx === undefined) {
          const r = svg.getBoundingClientRect();
          const k = r.width / width;
          cx = r.left + x(i) * k; cy = r.top + m.top * k;
        }
        tooltip.show(data.fullLabels ? data.fullLabels[i] : data.labels[i], rows, cx, cy, opts.hint);
      }
      function hide() { hoverIdx = null; hoverG.style.display = 'none'; tooltip.hide(); }
      function idxFromEvent(e) {
        const r = svg.getBoundingClientRect();
        const px = ((e.clientX - r.left) / r.width) * width;
        return Math.max(0, Math.min(n - 1, Math.round(((px - m.left) / w) * (n - 1))));
      }
      svg.addEventListener('pointermove', (e) => showAt(idxFromEvent(e), e.clientX, e.clientY));
      svg.addEventListener('pointerleave', hide);
      svg.addEventListener('focus', () => showAt(hoverIdx === null ? n - 1 : hoverIdx));
      svg.addEventListener('blur', hide);
      svg.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight') { e.preventDefault(); showAt(Math.min(n - 1, (hoverIdx === null ? n - 1 : hoverIdx + 1))); }
        if (e.key === 'ArrowLeft') { e.preventDefault(); showAt(Math.max(0, (hoverIdx === null ? n - 1 : hoverIdx - 1))); }
      });
      container.textContent = '';
      container.appendChild(svg);
    }

    draw();
    if (window.ResizeObserver) {
      let lastW = container.clientWidth;
      ro = new ResizeObserver(U.debounce(() => {
        if (!container.isConnected) return;
        if (Math.abs(container.clientWidth - lastW) > 4) { lastW = container.clientWidth; draw(); }
      }, 120));
      ro.observe(container);
    }
    return { destroy() { if (ro) ro.disconnect(); tooltip.hide(); }, redraw: draw };
  }

  /** Legend markup: lines for line charts, boxes for bars/areas. */
  function legend(series, kind) {
    return `<div class="legend" aria-hidden="true">${series.map((s) => `<span class="legend__item"><span class="${kind === 'box' ? 'legend__box' : 'legend__line'}" style="background:${s.color}"></span>${esc(s.name)}</span>`).join('')}</div>`;
  }

  /* ---------------- Segmented bar + list ---------------- */
  /**
   * parts: [{ key, label, value, color, icon, sub }]
   * opts: { onSelect(key), unit, hint }
   */
  function segbar(container, parts, opts) {
    opts = opts || {};
    const total = U.sum(parts, (p) => p.value);
    const pct = (v) => (total ? Math.round((v / total) * 100) : 0);
    const root = document.createElement('div');
    root.innerHTML = `
      <div class="segbar" role="img" aria-label="${esc(parts.map((p) => `${p.label} ${p.value} (${pct(p.value)}%)`).join(', '))}">
        ${parts.filter((p) => p.value > 0).map((p) => `<span class="segbar__part" data-key="${esc(p.key)}" style="flex-grow:${p.value};background:${p.color}"></span>`).join('')}
      </div>
      <div class="seglist">
        ${parts.map((p) => `<button type="button" class="segrow" data-key="${esc(p.key)}" aria-label="${esc(`${p.label}: ${p.value} ${opts.unit || ''}, ${pct(p.value)}%. ${opts.hint || ''}`)}">
            <span class="segrow__swatch" style="background:${p.color}"></span>
            <span class="segrow__icon">${App.icon(p.icon, 'icon-sm')}</span>
            <span><span class="segrow__name">${esc(p.label)}</span><span class="segrow__sub" style="display:block">${esc(p.sub || '')}</span></span>
            <span class="segrow__val">${U.fmtNum(p.value)}</span>
            <span class="segrow__pct">${pct(p.value)}%</span>
          </button>`).join('')}
      </div>`;
    container.replaceChildren(root);
    const byKey = new Map(parts.map((p) => [String(p.key), p]));
    const bar = root.querySelector('.segbar');
    bar.addEventListener('pointermove', (e) => {
      const el = e.target.closest('.segbar__part');
      if (!el) return tooltip.hide();
      const p = byKey.get(el.dataset.key);
      tooltip.show(p.label, [{ value: `${U.fmtNum(p.value)} ${opts.unit || ''}`.trim(), name: `${pct(p.value)}% of total`, color: p.color, box: true }], e.clientX, e.clientY);
    });
    bar.addEventListener('pointerleave', tooltip.hide);
    root.addEventListener('click', (e) => {
      const r = e.target.closest('.segrow, .segbar__part');
      if (r && opts.onSelect) { tooltip.hide(); opts.onSelect(r.dataset.key); }
    });
  }

  /* ---------------- Table view ---------------- */
  /** columns: [{ label, num }] ; rows: [[cell, cell…]] (already formatted text) */
  function table(columns, rows, caption) {
    return `<div class="table-wrap"><table class="chart-table">
      ${caption ? `<caption class="sr-only">${esc(caption)}</caption>` : ''}
      <thead><tr>${columns.map((c) => `<th scope="col" class="${c.num ? 'num' : ''}">${esc(c.label)}</th>`).join('')}</tr></thead>
      <tbody>${rows.map((r) => `<tr>${r.map((cell, i) => `<td class="${columns[i].num ? 'num' : ''}">${esc(cell)}</td>`).join('')}</tr>`).join('')}</tbody>
    </table></div>`;
  }

  App.charts = { tooltip, niceScale, hbars, line, legend, segbar, table };
})(window.App);
