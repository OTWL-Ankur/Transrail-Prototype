/* ==========================================================================
   pages/documents.js — Module 3: Document management (shipment-wise)

   #/documents            every shipment with its document checklist progress
                          (tab "All documents" lists individual files)
   #/documents/:id        one shipment: requests from the forwarder, the
                          checklist (your documents / from the forwarder),
                          upload, preview, download, review, version history

   Documents uploaded or reviewed here are saved in this browser (store.js).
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
  const FWD = () => C.brand.forwarderShort;
  const CLIENT = () => C.brand.clientShort;

  /** Documents the client (exporter) provides; everything else comes from the forwarder. */
  const CLIENT_TYPES = ['CI', 'PL', 'INSP', 'COO', 'INS'];
  const MAX_MB = 10;
  const KEEP_BYTES = 1.2 * 1024 * 1024; // files up to this size are kept in the browser for preview
  const PAGE = 25;

  const isClientDoc = (d) => CLIENT_TYPES.includes(d.type) || !!d.extra;
  const hasFile = (d) => d.versions.length > 0;
  /** Forwarder documents on live shipments that the client has not reviewed yet. */
  const toReview = (d) => {
    if (isClientDoc(d) || d.required === false || !['Available', 'Under Review'].includes(d.status) || d.reviewedAt) return false;
    const s = App.store.shipment(d.shipmentId);
    return !!s && !s.isDelivered;
  };
  const isOut = (d) => ['Pending', 'Missing', 'Rejected'].includes(d.status) && (d.required || d.extra);
  const TONE = { Available: 'ok', Reviewed: 'ok', 'Under Review': 'info', Pending: 'wait', Missing: 'bad', Rejected: 'bad', 'Not Required': 'off' };
  const SEV_RANK = (sev) => C.SEVERITY_RANK[sev] === undefined ? 9 : C.SEVERITY_RANK[sev];
  const dt = (v) => (v ? U.fmtDateTime(v) : '—');
  const plural = (n, w, ws) => `${n} ${n === 1 ? w : (ws || `${w}s`)}`;
  const ship = (id) => App.store.shipment(id);

  /* ================================================================== */
  /* Requests & summaries                                                */
  /* ================================================================== */

  /** What is being asked about this shipment's documents, and by whom. */
  function requestsFor(s) {
    const docs = App.store.docsOf(s.shipmentId);
    const due = new Set(L.docSummary(s).dueNow.map((d) => d.docId));
    const out = [];
    App.store.alertsOf(s.shipmentId).filter((a) => a.docType && L.isUnresolved(a)).sort(L.alertSort).forEach((a) => {
      const d = docs.find((x) => x.type === a.docType && !x.extra);
      if (!d) return;
      const same = out.find((r) => r.doc === d);
      if (same) { same.alerts.push(a); return; } // one card per document, most severe request first
      out.push(makeRequest(d, a, due));
    });
    docs.filter((d) => (due.has(d.docId) || (d.extra && isOut(d))) && !out.some((r) => r.doc === d)).forEach((d) => out.push(makeRequest(d, null, due)));
    docs.filter((d) => toReview(d) && !out.some((r) => r.doc === d)).forEach((d) => out.push(makeRequest(d, null, due)));
    return out.sort((a, b) => (a.who === b.who ? 0 : a.who === 'you' ? -1 : 1) || SEV_RANK(a.severity) - SEV_RANK(b.severity) || (a.dueBy || 0) - (b.dueBy || 0));
  }
  function makeRequest(d, a, due) {
    const client = isClientDoc(d);
    let action = 'none';
    if (client) action = 'upload';
    else if (toReview(d)) action = 'review';
    const who = action === 'none' ? 'forwarder' : 'you';
    let title;
    let message;
    if (a) { title = a.title; message = a.requiredAction || a.description; }
    else if (action === 'review') { title = `Review ${d.title}`; message = `${FWD()} has shared the ${d.title.toLowerCase()}. Check it and mark it as reviewed, or request a correction.`; }
    else if (d.status === 'Rejected') { title = `${d.title} returned for correction`; message = d.remarks || 'Upload a corrected version.'; }
    else if (d.status === 'Missing') { title = `${d.title} missing`; message = d.remarks || `Needed for ${d.dueMilestone}.`; }
    else if (client) { title = `Upload ${d.title}`; message = `Needed for ${(d.dueMilestone || 'the next milestone').toLowerCase()}${d.requirementNote && d.required ? ` · ${d.requirementNote}` : ''}.`; }
    else { title = `${d.title} to be issued`; message = `${FWD()} will upload this document for ${(d.dueMilestone || 'the next milestone').toLowerCase()}.`; }
    const severity = a ? a.severity : (d.status === 'Missing' || d.status === 'Rejected') ? 'High' : action === 'review' ? 'Low' : 'Medium';
    return { doc: d, alert: a, alerts: a ? [a] : [], action, who, title, message, severity, dueBy: d.dueBy, due: due.has(d.docId) };
  }

  function summaryFor(s) {
    const docs = App.store.docsOf(s.shipmentId);
    const ds = L.docSummary(s);
    const req = requestsFor(s);
    const versions = [];
    docs.forEach((d) => d.versions.forEach((v) => versions.push({ d, v })));
    versions.sort((a, b) => b.v.uploadedAt - a.v.uploadedAt);
    return {
      ds,
      upload: req.filter((r) => r.action === 'upload').length,
      review: req.filter((r) => r.action === 'review').length,
      fwd: req.filter((r) => r.who === 'forwarder').length,
      requests: req.filter((r) => r.alert).length,
      latest: versions[0] || null,
      needs: req.some((r) => r.who === 'you') || ds.dueNow.length > 0,
    };
  }

  /* ================================================================== */
  /* Document rendering: preview paper, PDF, download                   */
  /* ================================================================== */

  const ISSUER = (d) => (isClientDoc(d)
    ? { name: C.brand.clientName, line: C.brand.clientOffice }
    : { name: C.brand.forwarderName, line: 'Freight forwarder & customs broker · Nhava Sheva / Mundra' });
  const STATEMENT = {
    CI: 'We certify that this invoice shows the actual goods described and that all particulars are true and correct.',
    PL: 'Packing as per export standard for sea / air / road transport. Marks: TRANSRAIL / project code / package no.',
    SB: 'Shipping bill filed on ICEGATE. Let Export Order granted by the proper officer of Customs.',
    INSP: 'The goods inspected were found to conform to the applicable standards and the purchase specification.',
    INS: 'Insured against all risks under Institute Cargo Clauses (A), warehouse to warehouse.',
    DBL: 'DRAFT — for checking only. Please confirm or request corrections before the documentation cut-off.',
    BL: 'Shipped on board in apparent good order and condition. Freight payable as per agreement.',
    AWB: 'Not negotiable. Goods accepted for carriage subject to the conditions of contract.',
    COO: 'It is hereby certified that the goods described above originate in India.',
    OTH: 'Goods received in good condition for carriage by road, subject to the conditions overleaf.',
    CCD: 'Import declaration assessed and cleared by destination customs.',
    DO: 'Please deliver the cargo described above to the consignee or their agent.',
    POD: 'Received the above goods in good order and condition, unless remarked below.',
  };

  function docFields(d, s, v) {
    const c = s.containerDetails;
    const via = s.mode === 'AIR' ? s.flightNumber : s.mode === 'ROAD' ? (s.roadDetails && s.roadDetails.vehicleNo) : `${s.vesselName} / ${s.voyageNumber}`;
    const rows = [
      ['Document no.', d.number || (v ? v.fileName.replace(/\.[a-z0-9]+$/i, '') : '—')],
      ['Date', v ? U.fmtDate(v.uploadedAt) : '—'],
      ['Shipment', s.shipmentId],
      ['Commercial invoice', s.commercialInvoiceNumber],
      ['Exporter', `${C.brand.clientName}, Mumbai, India`],
      ['Consignee', `${s.customerName}, ${s.destinationCity}, ${s.destinationCountry}`],
      ['Project / DI', `${s.projectName} · ${s.purchaseOrderNumber}`],
      ['Incoterms', s.incoterms],
      [s.mode === 'AIR' ? 'Airport of departure' : s.mode === 'ROAD' ? 'Exit border' : 'Port of loading', s.originPort],
      [s.mode === 'AIR' ? 'Airport of arrival' : s.mode === 'ROAD' ? 'Entry border' : 'Port of discharge', s.destinationPort],
      [s.mode === 'AIR' ? 'Flight' : s.mode === 'ROAD' ? 'Vehicle' : 'Vessel / voyage', via],
      [s.mode === 'AIR' ? 'Air waybill' : s.mode === 'ROAD' ? 'Lorry receipt' : 'B/L number', s.airwayBillNumber || (s.roadDetails && s.roadDetails.lrNumber) || s.houseBillOfLading],
    ];
    if (c.length) rows.push(['Containers / seals', c.map((x) => `${x.number} (${x.seal})`).join(', ')]);
    if (d.type === 'COO' || d.type === 'INSP') rows.push(['Certificate', d.requirementNote || '—']);
    if (d.type === 'POD' && s.actualDeliveryDate) rows.push(['Delivered', U.fmtDateTime(s.actualDeliveryDate)]);
    return rows;
  }

  function paperHtml(d, s, v) {
    const iss = ISSUER(d);
    return `<div class="paper${d.type === 'DBL' ? ' paper--draft' : ''}">
      <div class="paper__head">
        <div><div class="paper__issuer">${esc(iss.name)}</div><div class="paper__line">${esc(iss.line)}</div></div>
        <div class="paper__title">${esc(d.title)}</div>
      </div>
      <div class="paper__grid">${docFields(d, s, v).map(([k, x]) => `<div><span>${esc(k)}</span><b>${esc(x || '—')}</b></div>`).join('')}</div>
      <table class="paper__goods"><thead><tr><th>Description of goods</th><th>HS code</th><th>Packages</th><th>Gross wt</th><th>Net wt</th><th>CBM</th></tr></thead>
        <tbody><tr><td>${esc(s.cargoDescription)}</td><td>${esc(s.hsCode)}</td><td>${U.fmtNum(s.packageCount)} ${esc(s.packageType)}</td><td>${U.fmtNum(s.grossWeight)} kg</td><td>${U.fmtNum(s.netWeight)} kg</td><td>${U.fmtNum(s.cbm, 2)}</td></tr></tbody></table>
      <p class="paper__statement">${esc(STATEMENT[d.type] || STATEMENT.OTH)}</p>
      <div class="paper__foot"><span>For ${esc(iss.name)}</span><span class="paper__sign">Authorised signatory</span></div>
      ${v && v.status === 'Rejected' ? `<div class="paper__stamp">Returned for correction</div>` : ''}
    </div>`;
  }

  function pdfFor(d, s, v) {
    const iss = ISSUER(d);
    const lines = [
      { text: iss.name, size: 13, bold: true }, { text: iss.line, size: 8.5 },
      { text: d.title.toUpperCase(), size: 15, bold: true, gap: 14 }, { rule: true, size: 4 },
    ];
    docFields(d, s, v).forEach(([k, x]) => lines.push({ text: `${k}:  ${x || '-'}`, size: 9.5, gap: 1 }));
    lines.push({ rule: true, size: 4, gap: 6 }, { text: 'Description of goods', bold: true, size: 10, gap: 6 },
      { text: s.cargoDescription, size: 9.5 }, { text: `HS ${s.hsCode}  -  ${s.packageCount} ${s.packageType}  -  Gross ${s.grossWeight} kg  -  Net ${s.netWeight} kg  -  ${s.cbm} CBM`, size: 9.5 },
      { text: STATEMENT[d.type] || STATEMENT.OTH, size: 9, gap: 14 },
      { text: `For ${iss.name}`, size: 9.5, gap: 30 }, { text: 'Authorised signatory', size: 9, bold: true, gap: 18 });
    if (v && v.status === 'Rejected') lines.push({ text: 'RETURNED FOR CORRECTION', bold: true, size: 12, gap: 20 });
    if (d.type === 'DBL') lines.push({ text: 'DRAFT - NOT A NEGOTIABLE DOCUMENT', bold: true, size: 12, gap: 20 });
    return U.makePdf(lines);
  }

  function downloadDoc(d, v) {
    const s = ship(d.shipmentId);
    v = v || d.versions[d.versions.length - 1];
    if (!v) { App.ui.toast(`${d.title} has not been uploaded yet.`, 'info'); return; }
    const url = App.store.fileUrl(d.docId, v.version);
    if (url) {
      const a = document.createElement('a');
      a.href = url; a.download = v.fileName; document.body.appendChild(a); a.click(); a.remove();
    } else {
      U.downloadFile(v.fileName.replace(/\.(jpe?g|png)$/i, '.pdf'), pdfFor(d, s, v), 'application/pdf');
    }
    App.ui.toast(`Downloading ${v.fileName}`);
  }

  /* ================================================================== */
  /* Dialogs                                                             */
  /* ================================================================== */

  function previewBody(d, s, v) {
    const url = v ? App.store.fileUrl(d.docId, v.version) : null;
    if (url && /^image\//.test(v.mime || '') || (url && /\.(png|jpe?g)$/i.test(v.fileName))) return `<img class="doc-file-img" src="${esc(url)}" alt="${esc(v.fileName)}">`;
    if (url) return `<iframe class="doc-file-pdf" src="${esc(url)}" title="${esc(v.fileName)}"></iframe>`;
    if (!v) return `<div class="doc-empty">${icon('upload', 'icon-lg')}<b>Not uploaded yet</b><span>${esc(isClientDoc(d) ? 'Upload the file to share it with ' + FWD() + '.' : FWD() + ' will upload this document.')}</span></div>`;
    return paperHtml(d, s, v);
  }

  function openPreview(docId, versionNo) {
    const d = App.store.doc(docId);
    if (!d) return;
    const s = ship(d.shipmentId);
    let v = versionNo ? d.versions.find((x) => x.version === Number(versionNo)) : d.versions[d.versions.length - 1];
    const vers = d.versions.slice().reverse();
    const canReview = toReview(d);
    const canReject = !isClientDoc(d) && hasFile(d) && d.status !== 'Rejected';
    const body = `<div class="doc-viewer">
        <div class="doc-viewer__file" id="dv-file">${previewBody(d, s, v)}</div>
        <aside class="doc-viewer__side">
          <div class="doc-viewer__status">${App.ui.docStatusBadge(d.status)}${d.reviewedAt ? `<span>Reviewed ${esc(U.fmtShort(d.reviewedAt))} by ${esc(d.reviewedBy)}</span>` : ''}</div>
          <dl class="doc-meta">
            <div><dt>Document type</dt><dd>${esc(d.typeName)}</dd></div>
            <div><dt>Document no.</dt><dd class="mono">${esc(d.number || '—')}</dd></div>
            <div><dt>Shipment</dt><dd><a href="#/shipments/${encodeURIComponent(s.shipmentId)}" data-modal-close>${esc(s.shipmentId)}</a></dd></div>
            <div><dt>Version</dt><dd>${v ? `v${v.version} of ${d.versions.length}` : '—'}</dd></div>
            <div><dt>Uploaded</dt><dd>${v ? `${esc(dt(v.uploadedAt))}<small>${esc(v.uploadedBy)}</small>` : '—'}</dd></div>
            <div><dt>Needed for</dt><dd>${esc(d.dueMilestone || '—')}${d.dueBy && !hasFile(d) ? `<small>by ${esc(U.fmtDate(d.dueBy))}</small>` : ''}</dd></div>
            ${d.requirementNote ? `<div><dt>Requirement</dt><dd>${esc(d.requirementNote)}</dd></div>` : ''}
            ${d.remarks ? `<div><dt>Remarks</dt><dd class="${d.status === 'Rejected' || d.status === 'Missing' ? 'txt-late' : ''}">${esc(d.remarks)}</dd></div>` : ''}
          </dl>
          <div class="doc-versions">
            <div class="doc-versions__head">Version history</div>
            ${vers.length ? vers.map((x) => `<div class="doc-version${v && x.version === v.version ? ' is-current' : ''}">
                <button type="button" class="doc-version__main" data-ver="${x.version}" title="Show version ${x.version}">
                  <b>v${x.version}</b><span>${esc(U.fmtDate(x.uploadedAt))} · ${esc(U.fmtSize(x.fileSize))}${x.status === 'Rejected' ? ' · <em>returned</em>' : ''}</span>
                  <small>${esc(x.uploadedBy)}${x.note ? ` — ${esc(x.note)}` : ''}</small>
                </button>
                <button type="button" class="btn btn--sm btn--icon" data-dl-ver="${x.version}" aria-label="Download version ${x.version}" title="Download">${icon('download', 'icon-sm')}</button>
              </div>`).join('') : '<p class="muted">No versions yet.</p>'}
          </div>
        </aside>
      </div>`;
    const footer = `${canReject ? `<button type="button" class="btn" data-dv="reject">${icon('xCircle', 'icon-sm')}Request correction</button>` : ''}
      ${isClientDoc(d) ? `<button type="button" class="btn" data-dv="upload">${icon('upload', 'icon-sm')}${hasFile(d) ? 'Upload new version' : 'Upload'}</button>` : ''}
      ${canReview ? `<button type="button" class="btn btn--primary" data-dv="review">${icon('check', 'icon-sm')}Mark as reviewed</button>` : ''}
      ${hasFile(d) ? `<button type="button" class="btn${canReview ? '' : ' btn--primary'}" data-dv="download">${icon('download', 'icon-sm')}Download</button>` : ''}`;
    const m = App.ui.openModal({ title: d.title, sub: `${s.shipmentId} · ${s.projectName}`, size: 'xl', body, footer });
    m.el.addEventListener('click', (e) => {
      const ver = e.target.closest('[data-ver]');
      if (ver) {
        v = d.versions.find((x) => x.version === Number(ver.dataset.ver));
        m.el.querySelector('#dv-file').innerHTML = previewBody(d, s, v);
        U.qsa('.doc-version', m.el).forEach((r) => r.classList.toggle('is-current', r.querySelector('[data-ver]').dataset.ver === ver.dataset.ver));
        return;
      }
      const dl = e.target.closest('[data-dl-ver]');
      if (dl) { downloadDoc(d, d.versions.find((x) => x.version === Number(dl.dataset.dlVer))); return; }
      const b = e.target.closest('[data-dv]');
      if (!b) return;
      if (b.dataset.dv === 'download') downloadDoc(d, v);
      if (b.dataset.dv === 'upload') { m.close(); openUpload(s.shipmentId, d.docId); }
      if (b.dataset.dv === 'review') { App.store.reviewDocument(d.docId); m.close(); App.ui.toast(`${d.title} marked as reviewed.`); }
      if (b.dataset.dv === 'reject') { m.close(); openReject(d.docId); }
    });
  }

  function openReject(docId) {
    const d = App.store.doc(docId);
    const m = App.ui.openModal({
      title: 'Request a correction', sub: `${d.title} · ${d.shipmentId}`, size: 'sm',
      body: `<form id="rej-form" novalidate>
          <label class="field"><span class="field__label">What needs to be corrected?</span>
            <textarea class="input doc-textarea" name="note" rows="4" required placeholder="e.g. Consignee address should read …" data-autofocus></textarea></label>
          <p class="doc-hint">${esc(FWD())} will see this note and upload a corrected version.</p>
          <div class="doc-error hidden" id="rej-err"></div></form>`,
      footer: `<button type="button" class="btn" data-modal-close>Cancel</button><button type="submit" form="rej-form" class="btn btn--primary">Send request</button>`,
    });
    m.el.querySelector('#rej-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const note = e.target.note.value.trim();
      if (note.length < 5) { const er = m.el.querySelector('#rej-err'); er.textContent = 'Describe the correction in a few words.'; er.classList.remove('hidden'); return; }
      App.store.rejectDocument(d.docId, note);
      m.close();
      App.ui.toast(`Correction requested for ${d.title}.`);
    });
  }

  function openUpload(shipmentId, presetDocId) {
    const s = ship(shipmentId);
    const docs = App.store.docsOf(shipmentId).filter((d) => isClientDoc(d) && d.required !== false || d.extra);
    const preset = presetDocId || (docs.find((d) => isOut(d)) || docs[0] || {}).docId || '__new';
    const options = docs.map((d) => `<option value="${esc(d.docId)}"${d.docId === preset ? ' selected' : ''}>${esc(d.title)} — ${esc(d.status)}${hasFile(d) ? ` (v${d.versions.length})` : ''}</option>`).join('');
    const m = App.ui.openModal({
      title: 'Upload document', sub: `${s.shipmentId} · ${s.projectName}`, size: 'md',
      body: `<form id="up-form" class="up-form" novalidate>
          <label class="field"><span class="field__label">Document</span>
            <select class="select" name="doc">${options}<option value="__new"${preset === '__new' ? ' selected' : ''}>Other document (not on the checklist)…</option></select></label>
          <label class="field hidden" id="up-title"><span class="field__label">Document name</span><input class="input" name="title" maxlength="80" placeholder="e.g. Test certificate – galvanising"></label>
          <label class="dropzone" id="up-drop">
            <input type="file" name="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" class="dropzone__input">
            <span class="dropzone__icon">${icon('upload', 'icon-lg')}</span>
            <span class="dropzone__text"><b>Choose a file</b> or drag it here</span>
            <span class="dropzone__hint">PDF, JPG or PNG · up to ${MAX_MB} MB</span>
            <span class="dropzone__file hidden" id="up-file"></span>
          </label>
          <div class="up-row">
            <label class="field"><span class="field__label">Document number <em>(optional)</em></span><input class="input" name="number" maxlength="40"></label>
          </div>
          <label class="field"><span class="field__label">Note for ${esc(FWD())} <em>(optional)</em></span><input class="input" name="note" maxlength="140" placeholder="e.g. Corrected HS code on page 2"></label>
          <div class="doc-error hidden" id="up-err" role="alert"></div>
        </form>`,
      footer: `<button type="button" class="btn" data-modal-close>Cancel</button><button type="submit" form="up-form" class="btn btn--primary" id="up-submit">${icon('upload', 'icon-sm')}Upload</button>`,
    });
    const form = m.el.querySelector('#up-form');
    const err = m.el.querySelector('#up-err');
    const drop = m.el.querySelector('#up-drop');
    const fileLabel = m.el.querySelector('#up-file');
    let file = null;
    const syncDoc = () => {
      const id = form.doc.value;
      m.el.querySelector('#up-title').classList.toggle('hidden', id !== '__new');
      const d = App.store.doc(id);
      form.number.value = d && d.number ? d.number : '';
    };
    const showErr = (t) => { err.textContent = t; err.classList.toggle('hidden', !t); };
    const pick = (f) => {
      if (!f) return;
      const okType = /\.(pdf|jpe?g|png)$/i.test(f.name);
      if (!okType) { file = null; showErr('Choose a PDF, JPG or PNG file.'); return; }
      if (f.size > MAX_MB * 1024 * 1024) { file = null; showErr(`The file is larger than ${MAX_MB} MB.`); return; }
      file = f;
      showErr('');
      drop.classList.add('has-file');
      fileLabel.classList.remove('hidden');
      fileLabel.innerHTML = `${icon('file', 'icon-sm')}<span>${esc(f.name)}</span><small>${esc(U.fmtSize(f.size / 1024))}</small>`;
    };
    syncDoc();
    form.doc.addEventListener('change', syncDoc);
    form.file.addEventListener('change', () => pick(form.file.files[0]));
    ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('is-over'); }));
    ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('is-over'); }));
    drop.addEventListener('drop', (e) => pick(e.dataTransfer.files[0]));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!file) { showErr('Choose the file to upload.'); return; }
      let docId = form.doc.value;
      if (docId === '__new') {
        const title = form.title.value.trim();
        if (title.length < 3) { showErr('Enter a name for the document.'); form.title.focus(); return; }
        docId = App.store.addDocument(shipmentId, title).docId;
      }
      const btn = m.el.querySelector('#up-submit');
      btn.disabled = true;
      const finish = (dataUrl) => {
        const res = App.store.uploadDocument(docId, { name: file.name, size: file.size, type: file.type, objectUrl: URL.createObjectURL(file), dataUrl }, { number: form.number.value.trim(), note: form.note.value.trim() });
        m.close();
        const d = res.doc;
        App.ui.toast(`${d.title} v${d.versions.length} uploaded. ${FWD()} will verify it.`);
        if (dataUrl && !res.kept) App.ui.toast('The file is too large to keep for preview after this session; its details are saved.', 'info');
      };
      if (file.size <= KEEP_BYTES) {
        const r = new FileReader();
        r.onload = () => finish(r.result);
        r.onerror = () => finish(null);
        r.readAsDataURL(file);
      } else finish(null);
    });
  }

  /* ================================================================== */
  /* Shipment documents page                                             */
  /* ================================================================== */

  function rowActions(d) {
    const b = [];
    if (hasFile(d)) {
      b.push(`<button type="button" class="btn btn--sm" data-view="${esc(d.docId)}">${icon('eye', 'icon-sm')}View</button>`);
      b.push(`<button type="button" class="btn btn--sm btn--icon" data-dl="${esc(d.docId)}" aria-label="Download ${esc(d.title)}" title="Download">${icon('download', 'icon-sm')}</button>`);
    }
    if (isClientDoc(d)) b.push(`<button type="button" class="btn btn--sm${isOut(d) ? ' btn--primary' : ''}" data-up="${esc(d.docId)}">${icon('upload', 'icon-sm')}${hasFile(d) ? 'Replace' : 'Upload'}</button>`);
    else if (toReview(d)) b.push(`<button type="button" class="btn btn--sm btn--primary" data-review="${esc(d.docId)}">${icon('check', 'icon-sm')}Mark reviewed</button>`);
    else if (!hasFile(d)) b.push(`<span class="doc-waiting">${icon('clock', 'icon-xs')}${esc(FWD())} to upload</span>`);
    return b.join('');
  }

  function docRow(d) {
    const v = d.versions[d.versions.length - 1];
    const tone = TONE[d.status] || 'wait';
    let meta;
    if (v) meta = `v${v.version} · ${esc(dt(v.uploadedAt))} · ${esc(v.uploadedBy)} · ${esc(U.fmtSize(v.fileSize))}`;
    else if (d.dueBy) meta = `Not uploaded yet · needed for ${esc((d.dueMilestone || '').toLowerCase())} (${esc(U.fmtDate(d.dueBy))})`;
    else meta = 'Not uploaded yet';
    return `<div class="doc-row doc-row--${tone}">
      <span class="doc-ico">${icon('file', 'icon-sm')}</span>
      <div class="doc-row__main">
        <div class="doc-row__title">${hasFile(d) ? `<button type="button" class="doc-name" data-view="${esc(d.docId)}">${esc(d.title)}</button>` : `<span class="doc-name doc-name--plain">${esc(d.title)}</span>`}
          ${d.number ? `<span class="doc-no mono">${esc(d.number)}</span>` : ''}</div>
        <div class="doc-row__meta">${meta}</div>
        ${d.remarks && d.status !== 'Not Required' ? `<div class="doc-row__remark${tone === 'bad' ? ' is-bad' : ''}">${esc(d.remarks)}</div>` : ''}
      </div>
      <div class="doc-row__status">${App.ui.docStatusBadge(d.status)}</div>
      <div class="doc-row__actions">${rowActions(d)}</div>
    </div>`;
  }

  function requestCard(r) {
    const d = r.doc;
    const btn = r.action === 'upload' ? `<button type="button" class="btn btn--sm btn--primary" data-up="${esc(d.docId)}">${icon('upload', 'icon-sm')}${hasFile(d) ? 'Upload corrected file' : 'Upload now'}</button>`
      : r.action === 'review' ? `<button type="button" class="btn btn--sm btn--primary" data-view="${esc(d.docId)}">${icon('eye', 'icon-sm')}Review document</button>`
        : `<span class="doc-waiting">${icon('clock', 'icon-xs')}With ${esc(FWD())}</span>`;
    return `<div class="req req--${esc(r.severity.toLowerCase())}">
      <span class="req__icon">${icon(r.action === 'review' ? 'eye' : r.action === 'upload' ? 'upload' : 'clock', 'icon-sm')}</span>
      <div class="req__main">
        <div class="req__title">${esc(r.title)} ${App.ui.severityBadge(r.severity)}</div>
        <div class="req__msg">${esc(r.message)}</div>
        <div class="req__meta">
          <span>${icon('file', 'icon-xs')}${esc(d.title)} · ${App.ui.docStatusBadge(d.status)}</span>
          ${r.alert ? `<span>Raised by ${esc(FWD())} · ${esc(U.fmtShort(r.alert.createdAt))}</span>` : ''}
          ${d.dueBy && !hasFile(d) ? `<span class="${d.dueBy < new Date() ? 'txt-late' : ''}">Needed by ${esc(U.fmtDate(d.dueBy))}</span>` : ''}
          ${r.alerts.map((a) => `<a href="#/alerts/${encodeURIComponent(a.alertId)}" title="${esc(a.title)}">${esc(a.alertId)} · ${esc(a.status)}</a>`).join('')}
        </div>
      </div>
      <div class="req__action">${btn}</div>
    </div>`;
  }

  const shipPage = { root: null, filter: 'all', unsub: null };

  function renderShipment(el, route) {
    const s = ship(route.params.id);
    shipPage.root = el;
    if (!s) {
      el.innerHTML = `<div class="card">${App.ui.emptyState({ icon: 'search', title: `Shipment ${route.params.id} was not found`, actionHtml: '<a class="btn btn--primary" href="#/documents">All documents</a>' })}</div>`;
      return;
    }
    shipPage.filter = ['all', 'action', 'file'].includes(route.query.show) ? route.query.show : 'all';
    const draw = () => {
      if (!el.isConnected) return;
      const docs = App.store.docsOf(s.shipmentId);
      const ds = L.docSummary(s);
      const req = requestsFor(s);
      const mine = req.filter((r) => r.who === 'you');
      const fwd = req.filter((r) => r.who === 'forwarder');
      const reqIds = new Set(req.map((r) => r.doc.docId));
      const applicable = docs.filter((d) => d.status !== 'Not Required');
      const needsAction = (d) => reqIds.has(d.docId) || d.status === 'Missing' || d.status === 'Rejected';
      const pass = (d) => shipPage.filter === 'all' || (shipPage.filter === 'action' ? needsAction(d) : hasFile(d));
      const yours = applicable.filter((d) => isClientDoc(d) && pass(d));
      const theirs = applicable.filter((d) => !isClientDoc(d) && pass(d));
      const notReq = docs.filter((d) => d.status === 'Not Required');
      const counts = { all: applicable.length, action: applicable.filter(needsAction).length, file: applicable.filter(hasFile).length };
      const id = encodeURIComponent(s.shipmentId);
      el.innerHTML = `
        <div class="sd-crumbs"><a href="#/documents">${icon('arrowLeft', 'icon-xs')}Documents</a><span>/</span><span>${esc(s.shipmentId)}</span></div>
        <section class="card dsh">
          <div class="dsh__main">
            <span class="sd-hero__mode">${icon(C.MODES[s.mode].icon)}</span>
            <div class="dsh__title">
              <h2>${esc(s.shipmentId)} ${App.ui.statusBadge(s.currentStatus)}</h2>
              <p><strong>${esc(s.projectName)}</strong> · ${esc(s.customerName)}</p>
              <p class="dsh__facts"><span>${icon('pin', 'icon-xs')}${esc(s.route[0].short)} → ${esc(s.route[s.route.length - 1].short)}</span>
                <span>ETD ${esc(U.fmtDate(s.actualETD || s.estimatedETD || s.plannedETD))}</span>
                <span>ETA ${esc(U.fmtDate(s.actualArrivalDate || s.revisedETA || s.plannedETA))}</span>
                <span>Now: ${esc(s.currentMilestone.name)}</span></p>
            </div>
          </div>
          <div class="dsh__progress">
            <div class="dsh__pct"><b>${ds.completion}%</b><span>${ds.received} of ${ds.required} required documents on file</span></div>
            <div class="stages__bar"><span style="width:${ds.completion}%"></span></div>
            <div class="dsh__counts"><span class="${ds.dueNow.length ? 'txt-late' : ''}">${plural(ds.dueNow.length, 'needed now', 'needed now')}</span><span>${ds.missing} missing</span><span>${ds.rejected} rejected</span><span>${ds.underReview} under review</span></div>
          </div>
          <div class="dsh__actions">
            <button type="button" class="btn btn--primary" data-up="">${icon('upload', 'icon-sm')}Upload document</button>
            <a class="btn" href="#/shipments/${id}">${icon('ship', 'icon-sm')}Shipment details</a>
          </div>
        </section>

        <section class="card req-card">
          <div class="card__head"><div><h3 class="card__title">Requests from ${esc(FWD())}</h3>
            <div class="card__sub">${req.length ? `${plural(mine.length, 'item')} need${mine.length === 1 ? 's' : ''} your action${fwd.length ? ` · ${fwd.length} with ${esc(FWD())}` : ''}` : 'Nothing is pending for this shipment'}</div></div></div>
          ${req.length ? `<div class="req-list">${mine.concat(fwd).map(requestCard).join('')}</div>`
            : `<div class="card__body"><div class="sd-ok">${icon('checkCircle', 'icon')}<span>All documents needed so far are on file. You will see new requests here.</span></div></div>`}
        </section>

        <section class="card">
          <div class="card__head"><div><h3 class="card__title">Document checklist</h3><div class="card__sub">${esc(s.shipmentType)} · ${plural(applicable.length, 'document')} for this shipment</div></div>
            <div class="card__actions"><div class="segmented" role="group" aria-label="Show documents">
              ${[['all', 'All'], ['action', 'Needs action'], ['file', 'On file']].map(([k, l]) => `<button type="button" data-show="${k}" aria-pressed="${shipPage.filter === k}">${l} <span class="seg-count">${counts[k]}</span></button>`).join('')}
            </div></div></div>
          <div class="doc-group"><div class="doc-group__head">${icon('upload', 'icon-sm')}<b>Your documents</b><span>Uploaded by ${esc(CLIENT())}</span></div>
            ${yours.length ? yours.map(docRow).join('') : '<p class="doc-group__empty">No documents in this view.</p>'}</div>
          <div class="doc-group"><div class="doc-group__head">${icon('inbox', 'icon-sm')}<b>From ${esc(FWD())}</b><span>Issued or collected by your forwarder — view, download and review</span></div>
            ${theirs.length ? theirs.map(docRow).join('') : '<p class="doc-group__empty">No documents in this view.</p>'}</div>
          ${notReq.length ? `<details class="doc-notreq"><summary>Not required for this shipment (${notReq.length})</summary>
            ${notReq.map((d) => `<div class="doc-notreq__row"><span>${esc(d.title)}</span><span class="muted">${esc(d.requirementNote || d.remarks || '')}</span></div>`).join('')}</details>` : ''}
        </section>`;
    };
    draw();
    el.addEventListener('click', (e) => {
      const t = e.target;
      const up = t.closest('[data-up]');
      if (up) { openUpload(s.shipmentId, up.dataset.up || null); return; }
      const vw = t.closest('[data-view]');
      if (vw) { openPreview(vw.dataset.view); return; }
      const dl = t.closest('[data-dl]');
      if (dl) { downloadDoc(App.store.doc(dl.dataset.dl)); return; }
      const rv = t.closest('[data-review]');
      if (rv) { const d = App.store.reviewDocument(rv.dataset.review); App.ui.toast(`${d.title} marked as reviewed.`); return; }
      const sh = t.closest('[data-show]');
      if (sh) { shipPage.filter = sh.dataset.show; App.router.setQuery(sh.dataset.show === 'all' ? {} : { show: sh.dataset.show }); draw(); }
    });
    shipPage.unsub = App.store.on(() => draw());
  }

  /* ================================================================== */
  /* Documents list page                                                 */
  /* ================================================================== */

  const list = { root: null, st: null, unsub: null };
  const VIEWS = [['action', 'Needs action'], ['active', 'Active'], ['delivered', 'Delivered'], ['all', 'All']];

  function readList(q) {
    return {
      tab: q.tab === 'files' ? 'files' : 'shipments',
      view: VIEWS.some(([k]) => k === q.view) ? q.view : 'action',
      q: q.q || '', customer: q.customer || '', mode: C.MODES[q.mode] ? q.mode : '',
      type: q.type || '', status: q.status && C.DOC_STATUSES.includes(q.status) ? q.status : '',
      page: Math.max(1, parseInt(q.page, 10) || 1),
      scope: { period: q.period ? { preset: q.period, from: q.from, to: q.to } : null, country: q.country || '', shipStatus: q.shipStatus || '' },
    };
  }
  function listQuery(st) {
    const q = {};
    if (st.tab === 'files') q.tab = 'files';
    if (st.view !== 'action') q.view = st.view;
    ['q', 'customer', 'mode', 'type', 'status'].forEach((k) => { if (st[k]) q[k] = st[k]; });
    if (st.page > 1) q.page = String(st.page);
    if (st.scope.period) { q.period = st.scope.period.preset; if (st.scope.period.preset === 'custom') { q.from = st.scope.period.from; q.to = st.scope.period.to; } }
    if (st.scope.country) q.country = st.scope.country;
    if (st.scope.shipStatus) q.shipStatus = st.scope.shipStatus;
    return q;
  }
  const scoped = (st) => L.filterShipments(App.store.shipments, {
    period: st.scope.period || undefined, country: st.scope.country, status: st.scope.shipStatus, customer: st.customer, mode: st.mode, q: st.tab === 'shipments' ? st.q : '',
  });
  const hasScope = (st) => !!(st.scope.period || st.scope.country || st.scope.shipStatus);

  function pagerHtml(total, page) {
    const pages = Math.max(1, Math.ceil(total / PAGE));
    const from = total ? (page - 1) * PAGE + 1 : 0;
    return `<span class="pager__info">Showing <b>${from}–${Math.min(total, page * PAGE)}</b> of <b>${total}</b></span>
      <nav class="pager__nav" aria-label="Pagination">
        <button type="button" class="btn btn--sm" data-page="${page - 1}" ${page <= 1 ? 'disabled' : ''}>${icon('chevronLeft', 'icon-sm')}<span class="pager__word">Previous</span></button>
        <span class="pager__info">Page ${page} of ${pages}</span>
        <button type="button" class="btn btn--sm" data-page="${page + 1}" ${page >= pages ? 'disabled' : ''}><span class="pager__word">Next</span>${icon('chevronRight', 'icon-sm')}</button>
      </nav>`;
  }

  function renderList(el, route) {
    if (route.query.shipment) { const id = route.query.shipment; setTimeout(() => App.router.go(`/documents/${encodeURIComponent(id)}`, null, true), 0); return; }
    list.root = el;
    list.st = readList(route.query);
    const st = list.st;
    const projects = Object.values(App.master.customers).map((c) => ({ value: c.code, label: c.project })).sort((a, b) => a.label.localeCompare(b.label));
    el.innerHTML = `
      <div class="page-head"><div><h2 class="page-head__title">Documents</h2>
        <div class="page-head__sub">Shipping documents for every ${esc(CLIENT())} export shipment — open a shipment to upload, view and review its documents</div></div></div>
      <div class="doc-stats" id="doc-stats"></div>
      <div class="list-toolbar">
        <div class="segmented doc-tabs" role="group" aria-label="List">
          <button type="button" data-tabk="shipments" aria-pressed="${st.tab === 'shipments'}">${icon('ship', 'icon-sm')} By shipment</button>
          <button type="button" data-tabk="files" aria-pressed="${st.tab === 'files'}">${icon('file', 'icon-sm')} All documents</button>
        </div>
        <div class="list-search">${icon('search', 'icon')}<input id="doc-q" type="search" autocomplete="off" value="${esc(st.q)}" aria-label="Search"></div>
      </div>
      <div class="filterbar" id="doc-filters"></div>
      <div class="applied hidden" id="doc-scope"></div>
      <section class="card ship-card"><div class="card__head"><div><h3 class="card__title" id="doc-count"></h3><div class="card__sub" id="doc-sub"></div></div></div>
        <div class="table-wrap" id="doc-wrap"></div><div class="card__foot pager" id="doc-pager"></div></section>`;

    const drawFilters = () => {
      const f = el.querySelector('#doc-filters');
      el.querySelector('#doc-q').placeholder = st.tab === 'shipments' ? 'Search shipment, project, container, DI/PO…' : 'Search document name, number, shipment…';
      f.innerHTML = `<span class="filterbar__label">${icon('filter', 'icon-sm')}Filters</span>
        ${st.tab === 'shipments' ? `<div class="segmented view-seg" role="group" aria-label="Shipments to show">${VIEWS.map(([k, l]) => `<button type="button" data-view="${k}" aria-pressed="${st.view === k}">${l} <span class="seg-count" data-vc="${k}"></span></button>`).join('')}</div>`
          : `${App.ui.selectHtml('type', C.DOC_TYPES.map((x) => ({ value: x.code, label: x.name })), st.type, 'All document types', 'Document type')}
             ${App.ui.selectHtml('status', C.DOC_STATUSES.filter((x) => x !== 'Not Required'), st.status, 'All statuses', 'Document status')}`}
        ${App.ui.selectHtml('customer', projects, st.customer, 'All projects', 'Project')}
        ${App.ui.selectHtml('mode', C.MODE_ORDER.map((m) => ({ value: m, label: C.MODES[m].label })), st.mode, 'All modes', 'Transport mode')}
        <button type="button" class="btn btn--ghost btn--sm" data-act="clear">${icon('x', 'icon-sm')}Clear filters</button>`;
    };

    const update = () => {
      if (!el.isConnected) return;
      App.router.setQuery(listQuery(st));
      const base = scoped(st);
      const sums = new Map(base.map((s) => [s.shipmentId, summaryFor(s)]));
      // stats (always over the scoped shipments)
      const dueNow = U.sum(base, (s) => sums.get(s.shipmentId).ds.dueNow.length);
      const dueShips = base.filter((s) => sums.get(s.shipmentId).ds.dueNow.length).length;
      const reqs = U.sum(base, (s) => sums.get(s.shipmentId).requests);
      const rev = U.sum(base, (s) => sums.get(s.shipmentId).review);
      const act = base.filter((s) => !s.isDelivered);
      const req = U.sum(act, (s) => sums.get(s.shipmentId).ds.required);
      const rec = U.sum(act, (s) => sums.get(s.shipmentId).ds.received);
      el.querySelector('#doc-stats').innerHTML = [
        ['action', 'file', 'Needed now', dueNow, `across ${plural(dueShips, 'shipment')}`, dueNow ? 'bad' : 'ok'],
        ['action', 'bell', `Requests from ${FWD()}`, reqs, 'open document requests', reqs ? 'warn' : 'ok'],
        ['action', 'eye', 'Waiting for your review', rev, `documents shared by ${FWD()}`, rev ? 'info' : 'ok'],
        ['active', 'checkCircle', 'Checklist completion', `${req ? Math.round((rec / req) * 100) : 100}%`, `${U.fmtNum(rec)} of ${U.fmtNum(req)} on file · active shipments`, 'ok'],
      ].map(([v, ic, l, n, sub, tone]) => `<button type="button" class="doc-stat doc-stat--${tone}" data-stat="${v}"><span class="doc-stat__icon">${icon(ic, 'icon-sm')}</span>
          <span class="doc-stat__label">${esc(l)}</span><b>${esc(String(n))}</b><small>${esc(sub)}</small></button>`).join('');

      // scope from the dashboard
      const sc = el.querySelector('#doc-scope');
      sc.classList.toggle('hidden', !hasScope(st));
      sc.innerHTML = hasScope(st) ? `<span class="applied__label">From the dashboard:</span>${[
        st.scope.period ? ['period', L.resolvePeriod(st.scope.period).label] : null,
        st.scope.country ? ['country', st.scope.country] : null,
        st.scope.shipStatus ? ['shipStatus', st.scope.shipStatus] : null,
      ].filter(Boolean).map(([k, l]) => `<span class="chip chip--removable">${esc(l)}<button type="button" data-unscope="${k}" aria-label="Remove ${esc(l)}">${icon('x', 'icon-xs')}</button></span>`).join('')}` : '';
      el.querySelector('[data-act="clear"]').disabled = !(st.q || st.customer || st.mode || st.type || st.status || hasScope(st));

      const wrap = el.querySelector('#doc-wrap');
      if (st.tab === 'shipments') {
        const inView = (s, v) => (v === 'action' ? sums.get(s.shipmentId).needs : v === 'active' ? !s.isDelivered : v === 'delivered' ? s.isDelivered : true);
        VIEWS.forEach(([k]) => { const c = el.querySelector(`[data-vc="${k}"]`); if (c) c.textContent = base.filter((s) => inView(s, k)).length; });
        const rows = base.filter((s) => inView(s, st.view)).sort((a, b) => {
          const x = sums.get(a.shipmentId); const y = sums.get(b.shipmentId);
          return (y.upload + y.review + y.ds.dueNow.length > 0) - (x.upload + x.review + x.ds.dueNow.length > 0) || b.lastUpdated - a.lastUpdated;
        });
        const pages = Math.max(1, Math.ceil(rows.length / PAGE));
        if (st.page > pages) st.page = pages;
        el.querySelector('#doc-count').textContent = plural(rows.length, 'shipment');
        el.querySelector('#doc-sub').textContent = st.view === 'action' ? 'Shipments with documents to upload, review or follow up' : 'Open a shipment to see its full document checklist';
        wrap.innerHTML = rows.length ? `<table class="table doc-ship-table"><thead><tr><th>Shipment</th><th>Project / Consignee</th><th>Shipment status</th><th>Documents on file</th><th>Action needed</th><th>Latest document</th><th></th></tr></thead>
          <tbody>${rows.slice((st.page - 1) * PAGE, st.page * PAGE).map((s) => {
            const x = sums.get(s.shipmentId);
            const chips = [];
            if (x.upload) chips.push(`<span class="need need--bad">${icon('upload', 'icon-xs')}${x.upload} to upload</span>`);
            if (x.review) chips.push(`<span class="need need--info">${icon('eye', 'icon-xs')}${x.review} to review</span>`);
            if (x.fwd) chips.push(`<span class="need need--wait">${icon('clock', 'icon-xs')}${x.fwd} with ${esc(FWD())}</span>`);
            if (!chips.length) chips.push(`<span class="need need--ok">${icon('check', 'icon-xs')}Up to date</span>`);
            return `<tr class="is-clickable" tabindex="0" data-href="#/documents/${encodeURIComponent(s.shipmentId)}">
              <td><span class="ship-id">${icon(C.MODES[s.mode].icon, 'icon-sm muted')}<a class="id-link" href="#/documents/${encodeURIComponent(s.shipmentId)}" tabindex="-1">${esc(s.shipmentId)}</a></span><span class="cell-sub">${esc(s.modeLabel)} · ${esc(U.fmtShort(s.createdAt))}</span></td>
              <td><span class="cell-main">${esc(s.projectName)}</span><span class="cell-sub cell-clip">${esc(s.customerName)}</span></td>
              <td>${App.ui.statusBadge(s.currentStatus, { sm: true })}</td>
              <td><div class="mini-bar"><span style="width:${x.ds.completion}%"></span></div><span class="cell-sub">${x.ds.received} of ${x.ds.required} · ${x.ds.completion}%</span></td>
              <td><div class="need-list">${chips.join('')}</div></td>
              <td>${x.latest ? `${esc(x.latest.d.title)}<span class="cell-sub">${esc(U.relTime(x.latest.v.uploadedAt))}</span>` : '<span class="muted">—</span>'}</td>
              <td class="c-actions"><a class="btn btn--sm" href="#/documents/${encodeURIComponent(s.shipmentId)}">Open${icon('chevronRight', 'icon-sm')}</a></td></tr>`;
          }).join('')}</tbody></table>`
          : App.ui.emptyState({ icon: 'checkCircle', title: st.view === 'action' ? 'Nothing needs your action' : 'No shipments match', text: st.view === 'action' ? 'All documents needed so far are on file.' : 'Try another view or clear the filters.' });
        el.querySelector('#doc-pager').innerHTML = pagerHtml(rows.length, st.page);
      } else {
        const tokens = st.q.toLowerCase().split(/\s+/).filter(Boolean);
        const files = [];
        base.forEach((s) => App.store.docsOf(s.shipmentId).forEach((d) => {
          if (d.status === 'Not Required') return;
          if (st.type && d.type !== st.type) return;
          if (st.status && d.status !== st.status) return;
          if (tokens.length) {
            const hay = `${d.title} ${d.typeName} ${d.number || ''} ${s.shipmentId} ${s.projectName} ${d.versions.map((v) => v.fileName).join(' ')}`.toLowerCase();
            if (!tokens.every((t) => hay.includes(t))) return;
          }
          files.push({ d, s });
        }));
        files.sort((a, b) => ((b.d.versions[b.d.versions.length - 1] || {}).uploadedAt || 0) - ((a.d.versions[a.d.versions.length - 1] || {}).uploadedAt || 0));
        const pages = Math.max(1, Math.ceil(files.length / PAGE));
        if (st.page > pages) st.page = pages;
        el.querySelector('#doc-count').textContent = plural(files.length, 'document');
        el.querySelector('#doc-sub').textContent = 'Latest upload first · select a document to preview it';
        wrap.innerHTML = files.length ? `<table class="table table--compact doc-file-table"><thead><tr><th>Document</th><th>Type</th><th>Shipment</th><th>Project</th><th>Document no.</th><th>Uploaded</th><th>Status</th><th>Version</th><th></th></tr></thead>
          <tbody>${files.slice((st.page - 1) * PAGE, st.page * PAGE).map(({ d, s }) => {
            const v = d.versions[d.versions.length - 1];
            return `<tr class="${v ? 'is-clickable' : ''}" ${v ? `tabindex="0" data-open="${esc(d.docId)}"` : ''}>
              <td><strong>${esc(d.title)}</strong>${v ? `<span class="cell-sub">${esc(v.fileName)}</span>` : ''}</td>
              <td class="muted">${esc(d.typeName)}</td>
              <td><a class="id-link" href="#/documents/${encodeURIComponent(s.shipmentId)}">${esc(s.shipmentId)}</a></td>
              <td><span class="cell-main">${esc(s.projectName)}</span></td>
              <td class="mono">${esc(d.number || '—')}</td>
              <td class="nowrap">${v ? esc(U.fmtDate(v.uploadedAt)) : '—'}</td>
              <td>${App.ui.docStatusBadge(d.status)}</td>
              <td>${v ? `v${v.version}` : '—'}</td>
              <td class="c-actions nowrap">${v ? `<button type="button" class="btn btn--sm" data-open="${esc(d.docId)}">View</button> <button type="button" class="btn btn--sm btn--icon" data-dl="${esc(d.docId)}" aria-label="Download" title="Download">${icon('download', 'icon-sm')}</button>`
                : isClientDoc(d) ? `<button type="button" class="btn btn--sm" data-upl="${esc(d.docId)}">Upload</button>` : ''}</td></tr>`;
          }).join('')}</tbody></table>`
          : App.ui.emptyState({ icon: 'search', title: 'No documents match', text: 'Try another search or clear the filters.' });
        el.querySelector('#doc-pager').innerHTML = pagerHtml(files.length, st.page);
      }
    };

    drawFilters();
    const q = el.querySelector('#doc-q');
    q.addEventListener('input', U.debounce(() => { st.q = q.value.trim(); st.page = 1; update(); }, 180));
    el.addEventListener('change', (e) => {
      const s = e.target.closest('#doc-filters select');
      if (!s) return;
      st[s.name] = s.value; s.classList.toggle('is-set', !!s.value); st.page = 1; update();
    });
    el.addEventListener('click', (e) => {
      const t = e.target;
      const tb = t.closest('[data-tabk]');
      if (tb) { st.tab = tb.dataset.tabk; st.page = 1; U.qsa('[data-tabk]', el).forEach((b) => b.setAttribute('aria-pressed', String(b === tb))); drawFilters(); update(); return; }
      const v = t.closest('[data-view]');
      if (v) { st.view = v.dataset.view; st.page = 1; U.qsa('[data-view]', el).forEach((b) => b.setAttribute('aria-pressed', String(b === v))); update(); return; }
      const stat = t.closest('[data-stat]');
      if (stat) {
        st.tab = 'shipments'; st.view = stat.dataset.stat; st.page = 1;
        U.qsa('[data-tabk]', el).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tabk === 'shipments')));
        drawFilters(); update(); return;
      }
      if (t.closest('[data-act="clear"]')) {
        Object.assign(st, { q: '', customer: '', mode: '', type: '', status: '', page: 1, scope: { period: null, country: '', shipStatus: '' } });
        q.value = ''; drawFilters(); update(); App.ui.toast('Document filters cleared.', 'info'); return;
      }
      const un = t.closest('[data-unscope]');
      if (un) { st.scope[un.dataset.unscope] = un.dataset.unscope === 'period' ? null : ''; st.page = 1; update(); return; }
      const pg = t.closest('[data-page]');
      if (pg && !pg.disabled) { st.page = Number(pg.dataset.page); update(); el.querySelector('.ship-card').scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
      const dl = t.closest('[data-dl]');
      if (dl) { downloadDoc(App.store.doc(dl.dataset.dl)); return; }
      const upl = t.closest('[data-upl]');
      if (upl) { const d = App.store.doc(upl.dataset.upl); openUpload(d.shipmentId, d.docId); return; }
      const op = t.closest('[data-open]');
      if (op && !t.closest('a')) { openPreview(op.dataset.open); return; }
      if (t.closest('a, button, select, input')) return;
      const tr = t.closest('tr[data-href]');
      if (tr) location.hash = tr.dataset.href;
    });
    el.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      const tr = e.target.closest('tr[data-href], tr[data-open]');
      if (!tr || e.target !== tr) return;
      if (tr.dataset.href) location.hash = tr.dataset.href; else openPreview(tr.dataset.open);
    });
    list.unsub = App.store.on(() => update());
    update();
  }

  App.docTools = { openUpload, openPreview, downloadDoc, requestsFor, summaryFor };

  App.pages.documents = {
    nav: 'documents',
    meta() { return { title: 'Documents', crumb: 'Document management' }; },
    render: renderList,
    destroy() { if (list.unsub) list.unsub(); list.unsub = null; App.ui.closeAllPopovers(); },
  };
  App.pages.shipmentDocuments = {
    nav: 'documents',
    meta(m) {
      const s = ship(m.params.id);
      return { title: `${m.params.id} · Documents`, crumb: s ? `Documents › ${s.projectName}` : 'Documents' };
    },
    render: renderShipment,
    destroy() { if (shipPage.unsub) shipPage.unsub(); shipPage.unsub = null; },
  };
})(window.App);
