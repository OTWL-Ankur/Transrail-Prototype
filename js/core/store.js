/* ==========================================================================
   store.js — single source of truth + localStorage persistence

   The dataset is rebuilt from seeds on every load (so dates stay current);
   changes made by the signed-in user are stored as small "overrides" in
   localStorage and re-applied on top. Restoring defaults clears them.
   ========================================================================== */
window.App = window.App || {};

(function (App) {
  'use strict';

  const U = App.utils;
  const C = App.config;
  const listeners = new Set();

  let data = null;
  let index = null;
  let overrides = null;

  function freshOverrides() {
    return { version: App.builder.DATA_VERSION, alerts: {}, docs: {}, extraDocs: [], read: {}, savedAt: null };
  }

  function loadOverrides() {
    try {
      const raw = localStorage.getItem(C.storage.state);
      if (!raw) return freshOverrides();
      const parsed = JSON.parse(raw);
      if (!parsed || parsed.version !== App.builder.DATA_VERSION) return freshOverrides();
      return Object.assign(freshOverrides(), parsed);
    } catch (e) {
      return freshOverrides();
    }
  }

  function save() {
    overrides.savedAt = new Date().toISOString();
    try {
      localStorage.setItem(C.storage.state, JSON.stringify(overrides));
    } catch (e) {
      if (App.ui && App.ui.toast) App.ui.toast('Changes could not be saved in this browser (storage unavailable).', 'error');
    }
  }

  function buildIndex() {
    index = {
      shipment: new Map(data.shipments.map((s) => [s.shipmentId, s])),
      alert: new Map(data.alerts.map((a) => [a.alertId, a])),
      doc: new Map(data.documents.map((d) => [d.docId, d])),
      docsByShipment: new Map(),
      alertsByShipment: new Map(),
    };
    data.documents.forEach((d) => {
      if (!index.docsByShipment.has(d.shipmentId)) index.docsByShipment.set(d.shipmentId, []);
      index.docsByShipment.get(d.shipmentId).push(d);
    });
    data.alerts.forEach((a) => {
      if (!index.alertsByShipment.has(a.shipmentId)) index.alertsByShipment.set(a.shipmentId, []);
      index.alertsByShipment.get(a.shipmentId).push(a);
    });
  }

  function applyOverrides() {
    Object.entries(overrides.alerts || {}).forEach(([id, o]) => {
      const a = index.alert.get(id);
      if (!a || !o || !Array.isArray(o.history)) return;
      o.history.forEach((h) => a.statusHistory.push(Object.assign({}, h, { at: new Date(h.at) })));
      a.status = a.statusHistory[a.statusHistory.length - 1].status;
    });
    (overrides.extraDocs || []).forEach((x) => createExtraDoc(x));
    Object.entries(overrides.docs || {}).forEach(([id, events]) => {
      const d = index.doc.get(id);
      if (!d || !Array.isArray(events)) return;
      events.forEach((ev) => applyDocEvent(d, Object.assign({}, ev, { at: new Date(ev.at) })));
    });
    data.shipments.forEach((s) => s.history.sort((a, b) => b.at - a.at));
  }

  /* ---------- Documents: user actions replayed on top of the built data ---------- */
  const FILES_KEY = () => `${C.storage.state}-files`;
  const sessionFiles = new Map(); // docId#version → object URL (this browser session)
  function loadFiles() { try { return JSON.parse(localStorage.getItem(FILES_KEY())) || {}; } catch (e) { return {}; } }

  function createExtraDoc(x) {
    const s = index.shipment.get(x.shipmentId);
    if (!s || index.doc.has(x.docId)) return null;
    const d = {
      docId: x.docId, shipmentId: s.shipmentId, customerName: s.customerName, type: x.type || 'OTH',
      typeName: C.DOC_TYPE_NAME[x.type || 'OTH'], title: x.title, required: false, requirementNote: 'Added by you',
      dueCode: null, dueMilestone: null, dueBy: null, number: null, status: 'Pending', remarks: '',
      versions: [], reviewedAt: null, reviewedBy: null, extra: true,
    };
    data.documents.push(d);
    index.doc.set(d.docId, d);
    if (!index.docsByShipment.has(s.shipmentId)) index.docsByShipment.set(s.shipmentId, []);
    index.docsByShipment.get(s.shipmentId).push(d);
    s.documents.push(d.docId);
    return d;
  }

  function applyDocEvent(d, ev) {
    const s = index.shipment.get(d.shipmentId);
    const log = (text) => { if (s) s.history.push({ at: ev.at, kind: 'document', text }); };
    if (ev.act === 'upload') {
      const v = d.versions.length + 1;
      d.versions.push({ version: v, fileName: ev.fileName, fileSize: ev.fileSize, mime: ev.mime || '', uploadedAt: ev.at, uploadedBy: ev.by, note: ev.note || '', status: null, uploaded: true });
      d.status = 'Under Review';
      if (ev.number) d.number = ev.number;
      d.remarks = ev.note || `Uploaded by you — awaiting verification by ${C.brand.forwarderShort}`;
      d.reviewedAt = null; d.reviewedBy = null;
      log(`${d.title} uploaded (v${v}) by ${ev.by}`);
    } else if (ev.act === 'review') {
      d.status = 'Reviewed';
      d.reviewedAt = ev.at; d.reviewedBy = ev.by;
      if (ev.note) d.remarks = ev.note;
      log(`${d.title} marked as reviewed by ${ev.by}`);
    } else if (ev.act === 'reject') {
      d.status = 'Rejected';
      const last = d.versions[d.versions.length - 1];
      if (last) { last.status = 'Rejected'; last.note = ev.note; }
      d.remarks = `Correction requested: ${ev.note}`;
      log(`${d.title} returned for correction by ${ev.by} — ${ev.note}`);
    }
  }

  function recordDocEvent(d, ev) {
    const entry = Object.assign({ at: new Date(), by: `${C.brand.user.name} (you)` }, ev);
    applyDocEvent(d, entry);
    const s = index.shipment.get(d.shipmentId);
    if (s) { s.history.sort((a, b) => b.at - a.at); s.lastUpdated = entry.at; }
    if (!overrides.docs[d.docId]) overrides.docs[d.docId] = [];
    overrides.docs[d.docId].push(Object.assign({}, entry, { at: entry.at.toISOString() }));
  }

  /** Close open alerts that asked for this document. */
  function settleDocAlerts(d, note) {
    (index.alertsByShipment.get(d.shipmentId) || [])
      .filter((a) => a.docType === d.type && C.ALERT_UNRESOLVED.includes(a.status))
      .forEach((a) => store.setAlertStatus(a.alertId, 'Resolved', note, true));
  }

  function emit(type, payload) {
    listeners.forEach((fn) => { try { fn(type, payload); } catch (e) { console.error(e); } });
  }

  const store = {
    init() {
      data = App.builder.build();
      buildIndex();
      overrides = loadOverrides();
      applyOverrides();
      return data;
    },

    get data() { return data; },
    get shipments() { return data.shipments; },
    get alerts() { return data.alerts; },
    get documents() { return data.documents; },

    shipment(id) { return index.shipment.get(id) || null; },
    alert(id) { return index.alert.get(id) || null; },
    doc(id) { return index.doc.get(id) || null; },
    docsOf(shipmentId) { return index.docsByShipment.get(shipmentId) || []; },
    alertsOf(shipmentId) { return index.alertsByShipment.get(shipmentId) || []; },

    /** Subscribe to changes. Returns an unsubscribe function. */
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },

    /* ---------- Notifications (read state) ---------- */
    isUnread(a) {
      if (!C.ALERT_UNRESOLVED.includes(a.status)) return false;
      if (overrides.read[a.alertId]) return false;
      return a.status === 'Open' && (Date.now() - a.createdAt.getTime()) < 3 * U.MS_DAY;
    },
    unreadAlerts() { return data.alerts.filter((a) => store.isUnread(a)); },
    markRead(id) {
      if (overrides.read[id]) return;
      overrides.read[id] = true;
      save();
      emit('read', id);
    },
    markAllRead() {
      store.unreadAlerts().forEach((a) => { overrides.read[a.alertId] = true; });
      save();
      emit('read', null);
    },

    /* ---------- Alerts ---------- */
    setAlertStatus(id, status, note, silent) {
      const a = index.alert.get(id);
      if (!a || a.status === status) return false;
      const entry = { status, at: new Date(), by: `${C.brand.user.name} (you)`, note: note || '' };
      a.statusHistory.push(entry);
      a.status = status;
      if (!overrides.alerts[id]) overrides.alerts[id] = { history: [] };
      overrides.alerts[id].history.push(Object.assign({}, entry, { at: entry.at.toISOString() }));
      overrides.read[id] = true;
      if (!silent) { save(); emit('alert', id); }
      return true;
    },

    /* ---------- Documents ---------- */
    /** Upload a new version. file: { name, size (bytes), type, dataUrl?, objectUrl? }. */
    uploadDocument(docId, file, meta) {
      const d = index.doc.get(docId);
      if (!d) return null;
      meta = meta || {};
      recordDocEvent(d, { act: 'upload', fileName: file.name, fileSize: Math.max(1, Math.round(file.size / 1024)), mime: file.type, number: meta.number || '', note: meta.note || '' });
      const key = `${d.docId}#${d.versions.length}`;
      if (file.objectUrl) sessionFiles.set(key, file.objectUrl);
      let kept = true;
      if (file.dataUrl) {
        const files = loadFiles();
        files[key] = file.dataUrl;
        try { localStorage.setItem(FILES_KEY(), JSON.stringify(files)); } catch (e) { kept = false; }
      }
      settleDocAlerts(d, `${d.title} v${d.versions.length} uploaded by ${C.brand.clientShort} — awaiting verification`);
      save();
      emit('doc', d.docId);
      return { doc: d, kept };
    },
    reviewDocument(docId, note) {
      const d = index.doc.get(docId);
      if (!d) return null;
      recordDocEvent(d, { act: 'review', note: note || '' });
      settleDocAlerts(d, `${d.title} reviewed and accepted by ${C.brand.clientShort}`);
      save();
      emit('doc', d.docId);
      return d;
    },
    rejectDocument(docId, note) {
      const d = index.doc.get(docId);
      if (!d) return null;
      recordDocEvent(d, { act: 'reject', note });
      save();
      emit('doc', d.docId);
      return d;
    },
    /** Add a document that is not on the standard checklist. */
    addDocument(shipmentId, title) {
      const s = index.shipment.get(shipmentId);
      if (!s) return null;
      const n = (overrides.extraDocs || []).filter((x) => x.shipmentId === shipmentId).length + 1;
      const x = { docId: `DOC-${String(s.seq).padStart(3, '0')}-X${n}`, shipmentId, type: 'OTH', title };
      overrides.extraDocs = (overrides.extraDocs || []).concat(x);
      return createExtraDoc(x);
    },
    /** URL of an uploaded file version, if this browser holds it. */
    fileUrl(docId, version) {
      const key = `${docId}#${version}`;
      return sessionFiles.get(key) || loadFiles()[key] || null;
    },

    /* ---------- Saved changes ---------- */
    hasChanges() {
      return Object.keys(overrides.alerts).length + Object.keys(overrides.docs).length + Object.keys(overrides.read).length + (overrides.extraDocs || []).length > 0;
    },
    reset() {
      try { localStorage.removeItem(C.storage.state); localStorage.removeItem(FILES_KEY()); } catch (e) { /* ignore */ }
      sessionFiles.clear();
      store.init();
      emit('reset', null);
    },
  };

  App.store = store;
})(window.App);
