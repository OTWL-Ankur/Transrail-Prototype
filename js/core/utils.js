/* ==========================================================================
   utils.js — date handling, formatting, DOM and misc helpers
   All displayed dates use DD MMM YYYY (e.g. 18 Dec 2026).
   ========================================================================== */
window.App = window.App || {};

(function (App) {
  'use strict';

  const MS_MIN = 60000;
  const MS_HOUR = 3600000;
  const MS_DAY = 86400000;
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  const pad = (n) => String(n).padStart(2, '0');

  /** Parse 'YYYY-MM-DD', 'YYYY-MM-DDTHH:mm', Date or epoch ms as LOCAL time. */
  function parseDate(v) {
    if (v === null || v === undefined || v === '') return null;
    if (v instanceof Date) return isNaN(v) ? null : new Date(v.getTime());
    if (typeof v === 'number') return new Date(v);
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(v);
    if (m) return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
    const d = new Date(v);
    return isNaN(d) ? null : d;
  }

  function startOfDay(v) { const d = parseDate(v); if (!d) return null; d.setHours(0, 0, 0, 0); return d; }
  function endOfDay(v) { const d = parseDate(v); if (!d) return null; d.setHours(23, 59, 59, 999); return d; }
  function addDays(v, n) { const d = parseDate(v); d.setDate(d.getDate() + n); return d; }
  function addMinutes(v, n) { const d = parseDate(v); return new Date(d.getTime() + n * MS_MIN); }
  function addMonths(v, n) { const d = parseDate(v); d.setMonth(d.getMonth() + n); return d; }
  function startOfMonth(v) { const d = startOfDay(v); d.setDate(1); return d; }

  /** Whole calendar days from a to b (b - a). */
  function diffDays(a, b) {
    const da = startOfDay(a), db = startOfDay(b);
    if (!da || !db) return null;
    return Math.round((db - da) / MS_DAY);
  }

  function fmtDate(v) {
    const d = parseDate(v);
    if (!d) return '—';
    return `${pad(d.getDate())} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  }
  function fmtTime(v) { const d = parseDate(v); return d ? `${pad(d.getHours())}:${pad(d.getMinutes())}` : ''; }
  function fmtDateTime(v) { const d = parseDate(v); return d ? `${fmtDate(d)}, ${fmtTime(d)}` : '—'; }
  function fmtDayLong(v) { const d = parseDate(v); return d ? `${WEEKDAYS[d.getDay()]}, ${fmtDate(d)}` : '—'; }
  function fmtShort(v) { const d = parseDate(v); return d ? `${pad(d.getDate())} ${MONTHS[d.getMonth()]}` : '—'; }

  function toISODate(v) {
    const d = parseDate(v);
    return d ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` : '';
  }
  function toISO(v) {
    const d = parseDate(v);
    return d ? `${toISODate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}` : '';
  }

  function monthKey(v) { const d = parseDate(v); return d ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}` : ''; }
  function monthLabel(key, withYear) {
    const [y, m] = key.split('-').map(Number);
    return withYear ? `${MONTHS[m - 1]} ${y}` : MONTHS[m - 1];
  }
  /** Last n month keys ending with the month of `end` (oldest first). */
  function lastMonths(n, end) {
    const out = [];
    const d = startOfMonth(end || new Date());
    for (let i = n - 1; i >= 0; i--) out.push(monthKey(addMonths(d, -i)));
    return out;
  }

  /** Relative time like "5 min ago", "3 h ago", "2 d ago". */
  function relTime(v, now) {
    const d = parseDate(v);
    if (!d) return '—';
    const ms = (now || new Date()) - d;
    if (ms < 0) {
      const ahead = -ms;
      if (ahead < MS_HOUR) return `in ${Math.max(1, Math.round(ahead / MS_MIN))} min`;
      if (ahead < MS_DAY) return `in ${Math.round(ahead / MS_HOUR)} h`;
      return `in ${Math.round(ahead / MS_DAY)} d`;
    }
    if (ms < MS_MIN) return 'just now';
    if (ms < MS_HOUR) return `${Math.round(ms / MS_MIN)} min ago`;
    if (ms < MS_DAY) return `${Math.round(ms / MS_HOUR)} h ago`;
    const days = Math.round(ms / MS_DAY);
    if (days < 30) return `${days} d ago`;
    return fmtDate(d);
  }

  const nf = new Intl.NumberFormat('en-US');
  function fmtNum(n, digits) {
    if (n === null || n === undefined || isNaN(n)) return '—';
    if (digits !== undefined) return Number(n).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
    return nf.format(n);
  }
  function fmtKg(n) { return n || n === 0 ? `${fmtNum(Math.round(n))} kg` : '—'; }
  function fmtPct(n, digits = 0) { return n === null || isNaN(n) ? '—' : `${Number(n).toFixed(digits)}%`; }
  function plural(n, one, many) { return `${fmtNum(n)} ${n === 1 ? one : (many || one + 's')}`; }

  /** HTML-escape any value before inserting into markup. */
  function esc(v) {
    if (v === null || v === undefined) return '';
    return String(v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  /** FNV-1a 32-bit string hash — deterministic. */
  function hash(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return h >>> 0;
  }
  /** Seeded PRNG (mulberry32) — returns () => [0,1). */
  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function debounce(fn, ms) {
    let t;
    return function (...args) { clearTimeout(t); t = setTimeout(() => fn.apply(this, args), ms); };
  }

  const qs = (sel, root) => (root || document).querySelector(sel);
  const qsa = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  /** Parse "a=1&b=2" to an object (values decoded). */
  function parseQuery(str) {
    const out = {};
    if (!str) return out;
    str.replace(/^\?/, '').split('&').forEach((pair) => {
      if (!pair) return;
      const i = pair.indexOf('=');
      const k = decodeURIComponent(i < 0 ? pair : pair.slice(0, i));
      const v = i < 0 ? '' : decodeURIComponent(pair.slice(i + 1).replace(/\+/g, ' '));
      out[k] = v;
    });
    return out;
  }
  function buildQuery(obj) {
    const parts = Object.keys(obj || {})
      .filter((k) => obj[k] !== '' && obj[k] !== null && obj[k] !== undefined && obj[k] !== false)
      .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(obj[k])}`);
    return parts.length ? `?${parts.join('&')}` : '';
  }

  function groupCount(list, keyFn) {
    const m = new Map();
    list.forEach((x) => { const k = keyFn(x); m.set(k, (m.get(k) || 0) + 1); });
    return m;
  }
  function sum(list, fn) { return list.reduce((a, x) => a + (fn ? fn(x) : x), 0); }
  function uniq(list) { return Array.from(new Set(list)); }

  /* ---------------- Files ---------------- */
  /** Excel-friendly CSV: UTF-8 BOM, CRLF, quoted fields, formula-injection guard. */
  function toCsv(rows) {
    const cell = (v) => {
      let t = v === null || v === undefined ? '' : String(v);
      if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`;
      return /[",\r\n]/.test(t) || t !== t.trim() ? `"${t.replace(/"/g, '""')}"` : t;
    };
    return '\ufeff' + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
  }
  function downloadFile(name, content, mime) {
    const blob = new Blob([content], { type: mime || 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1500);
  }
  /** Copy text; resolves true when copied. Falls back to a hidden textarea. */
  function copyText(text) {
    const fallback = () => {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      ta.remove();
      return ok;
    };
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(() => true, () => fallback());
    }
    return Promise.resolve(fallback());
  }
  /**
   * Minimal single-page A4 PDF (Helvetica). lines: [{ text, size?, bold?, gap? }].
   * Non-ASCII characters are folded to ASCII so the standard fonts can show them.
   */
  function makePdf(lines) {
    const ascii = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[–—]/g, '-').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[·•]/g, '-').replace(/×/g, 'x').replace(/[^\x20-\x7e]/g, '');
    const pdfStr = (t) => ascii(t).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
    let y = 800;
    const ops = [];
    lines.forEach((l) => {
      const size = l.size || 10;
      y -= (l.gap || 0) + size * 1.45;
      if (y < 40) return;
      if (l.rule) { ops.push(`0.8 0.82 0.86 RG 0.6 w 48 ${y + size} m 547 ${y + size} l S`); return; }
      ops.push(`BT /${l.bold ? 'F2' : 'F1'} ${size} Tf ${l.x || 50} ${y.toFixed(1)} Td (${pdfStr(l.text)}) Tj ET`);
    });
    const stream = ops.join('\n');
    const objs = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    ];
    let out = '%PDF-1.4\n';
    const offsets = [];
    objs.forEach((o, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
    const xref = out.length;
    out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
    out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
    return out;
  }
  /** Readable file size from kilobytes. */
  function fmtSize(kb) { return kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(kb))} KB`; }

  /** Date stamp for file names, e.g. 20261218. */
  function fileStamp(d) { const x = parseDate(d || new Date()); return `${x.getFullYear()}${pad(x.getMonth() + 1)}${pad(x.getDate())}`; }

  App.utils = {
    MS_MIN, MS_HOUR, MS_DAY, MONTHS,
    pad, parseDate, startOfDay, endOfDay, addDays, addMinutes, addMonths, startOfMonth, diffDays,
    fmtDate, fmtTime, fmtDateTime, fmtDayLong, fmtShort, toISODate, toISO,
    monthKey, monthLabel, lastMonths, relTime,
    fmtNum, fmtKg, fmtPct, plural, esc, hash, rng, debounce, qs, qsa,
    parseQuery, buildQuery, groupCount, sum, uniq,
    toCsv, downloadFile, copyText, fileStamp, makePdf, fmtSize,
  };
})(window.App);
