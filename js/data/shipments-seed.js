/* ==========================================================================
   shipments-seed.js — operational scenarios for the live shipment pipeline

   Dates are authored against BASE_DATE (18 Dec 2026). At load time every
   date is shifted by (today − BASE_DATE) so the portal always shows a
   current pipeline. Text may reference dates as {d:YYYY-MM-DD}
   (→ "18 Dec 2026") or {s:YYYY-MM-DD} (→ "18 Dec"), containers as {c0},
   {c1}…, the forwarder as {fwd} and the client as {client} — these are
   resolved by the builder.

   Each seed describes a shipment by its lane, key planned dates, the last
   completed milestone (`progress`), an optional in-progress milestone,
   schedule slips (each with a delay reason) and document overrides.
   Milestones, documents, containers and history are derived from this by
   builder.js so that every screen reads one consistent dataset.

   Earlier (delivered) shipments are generated deterministically in builder.js.
   ========================================================================== */
window.App = window.App || {};

(function (App) {
  'use strict';

  const BASE_DATE = '2026-12-18';

  /* ---------------------------------------------------------------------
     Active and recently delivered shipments
     --------------------------------------------------------------------- */
  const shipments = [
    // ---------------- Sea FCL ----------------
    {
      key: 'A01', lane: 'CMR-CND', product: 'aaac', pkgs: 16, containers: 2, po: 'CM225/DI/0287',
      dates: { created: '2026-11-14', pickup: '2026-11-21', etd: '2026-11-28', eta: '2026-12-23', delivery: '2026-12-28' },
      progress: 'DEPARTED',
      events: [
        { at: '2026-12-10T09:15', text: 'Carrier update: vessel passed south of Madagascar, on schedule' },
        { at: '2026-12-17T14:30', text: 'Carrier update: vessel rounded the Cape of Good Hope, on schedule for Kribi' },
      ],
    },
    {
      key: 'A02', lane: 'CHL-CND', product: 'aaac', pkgs: 24, containers: 3, po: 'OC-264471',
      dates: { created: '2026-10-28', pickup: '2026-11-09', etd: '2026-11-16', eta: '2027-01-07', delivery: '2027-01-12' },
      via: [{ port: 'KRPUS', arr: '2026-12-07', dep: '2026-12-10' }],
      vessel: 'ONE Harmony Bay', vessel2: 'ONE Coral Wind',
      progress: 'TRANSSHIPMENT', tsDeparted: false,
      slips: [{
        from: 'ARRIVED', days: 9, reason: 'Vessel Schedule Changes', on: '2026-12-09T08:20',
        detail: 'Connecting vessel ONE Sakura Ridge omitted Busan; containers rolled to ONE Coral Wind (ETD Busan {s:2026-12-19})',
      }],
    },
    {
      key: 'A03', lane: 'QAT-POL', product: 'decoPoles', pkgs: 22, containers: 1, po: 'QALTG/DI/0112',
      dates: { created: '2026-11-29', pickup: '2026-12-05', etd: '2026-12-10', eta: '2026-12-15', delivery: '2026-12-21' },
      progress: 'ARRIVED', inProgress: { code: 'IMPORT_CUSTOMS', at: '2026-12-16T10:30' },
      plan: { IMPORT_CUSTOMS: '2026-12-18T17:00', RELEASED: '2026-12-19T11:00' },
      events: [{ at: '2026-12-16T10:30', text: 'Customs declaration filed on Qatar Customs (Al Nadeeb) by the destination agent' }],
    },
    {
      key: 'A04', lane: 'KEN-TWR', product: 'towers', pkgs: 28, containers: 2, po: 'KE400/DI/0386',
      dates: { created: '2026-11-08', pickup: '2026-11-14', etd: '2026-11-20', eta: '2026-12-04', delivery: '2026-12-10' },
      progress: 'ARRIVED', inProgress: { code: 'IMPORT_CUSTOMS', at: '2026-12-05T09:40' },
      plan: { IMPORT_CUSTOMS: '2026-12-06T16:00' },
      slips: [{
        from: 'IMPORT_CUSTOMS', days: 15, reason: 'Customs Clearance', on: '2026-12-06T11:10',
        detail: 'KRA customs hold at Mombasa — HS code on the PVoC Certificate of Conformity does not match the commercial invoice',
      }],
      exception: { type: 'On Hold', since: '2026-12-06T11:10', reason: 'Customs hold at Mombasa — PVoC Certificate of Conformity HS code mismatch' },
      docs: {
        INSP: { status: 'Rejected', remark: 'Rejected by Kenya Revenue Authority: HS 7308.90 on the CoC vs 7308.20 on the commercial invoice. Corrected CoC requested from the PVoC agency.' },
      },
      events: [{ at: '2026-12-08T13:00', text: 'Corrected PVoC Certificate of Conformity requested from the KEBS-appointed inspection agency' }],
    },
    {
      key: 'A05', lane: 'POL-CND', product: 'htls', pkgs: 8, containers: 1, po: '4500718826',
      dates: { created: '2026-12-03', pickup: '2026-12-11', etd: '2026-12-19', eta: '2027-01-18', delivery: '2027-01-22' },
      progress: 'GATE_IN',
      docs: {
        DBL: {
          status: 'Under Review',
          versions: [
            { at: '2026-12-15T17:20', status: 'Rejected', note: 'Consignee EORI number missing; notify party address incomplete' },
            { at: '2026-12-17T10:05', note: 'Added consignee EORI number and corrected notify party' },
          ],
        },
      },
    },
    {
      key: 'A06', lane: 'NGA-TWR', product: 'towers', pkgs: 26, containers: 2, po: 'NG330/DI/0241',
      dates: { created: '2026-11-24', pickup: '2026-12-04', etd: '2026-12-11', eta: '2027-01-11', delivery: '2027-01-20' },
      via: [{ port: 'CIABJ', arr: '2027-01-04', dep: '2027-01-07' }],
      routeChange: { from: 'TGLFW', to: 'CIABJ', on: '2026-12-15T10:05' },
      progress: 'DEPARTED',
      slips: [{
        from: 'DEPARTED', days: 3, reason: 'Port Congestion', on: '2026-12-10T16:45',
        detail: 'Berthing delay at JNPT due to terminal congestion; vessel sailed 3 days late',
      }],
    },
    {
      key: 'A07', lane: 'BGD-CND', product: 'acsr', pkgs: 8, containers: 1, po: 'BD400/DI/0158',
      dates: { created: '2026-11-24', pickup: '2026-12-01', etd: '2026-12-07', eta: '2026-12-24', delivery: '2026-12-30' },
      via: [{ port: 'LKCMB', arr: '2026-12-11', dep: '2026-12-19' }],
      vessel2: 'Maersk Karnaphuli',
      progress: 'TRANSSHIPMENT', tsDeparted: false,
      docs: { COO: 'Missing' },
    },
    {
      key: 'A08', lane: 'TZA-TWR', product: 'towers', pkgs: 24, containers: 2, po: 'TZ400/DI/0472',
      dates: { created: '2026-12-14', pickup: '2026-12-22', etd: '2026-12-29', eta: '2027-01-14', delivery: '2027-01-22' },
      progress: 'BOOKING',
    },
    {
      key: 'A09', lane: 'NIC-TWR', product: 'towers', pkgs: 26, containers: 2, po: 'NI230/DI/0093',
      dates: { created: '2026-12-06', pickup: '2026-12-17', etd: '2026-12-23', eta: '2027-02-01', delivery: '2027-02-05' },
      via: [{ port: 'PABLB', arr: '2027-01-25', dep: '2027-01-28' }],
      progress: 'PICKUP',
      docs: {
        CI: 'Missing',
        INSP: { status: 'Available', at: '2026-12-15T16:30', remark: "Pre-dispatch inspection at Deoli by the Employer's Engineer — accepted" },
      },
    },
    {
      key: 'A10', lane: 'OMN-TWR', product: 'towers', pkgs: 13, containers: 1, po: 'OM400/DI/0207',
      dates: { created: '2026-12-04', pickup: '2026-12-12', etd: '2026-12-20', eta: '2026-12-25', delivery: '2026-12-29' },
      progress: 'EXPORT_CUSTOMS',
      plan: { GATE_IN: '2026-12-18T17:30' },
      docs: { INSP: { status: 'Reviewed', at: '2026-12-11T15:10', remark: "Pre-dispatch inspection at Vadodara by the Employer's Engineer — accepted" } },
    },
    {
      key: 'A11', lane: 'TZA-CND', product: 'acsr', pkgs: 14, containers: 2, po: 'TZ400/DI/0431',
      dates: { created: '2026-11-12', pickup: '2026-11-19', etd: '2026-11-25', eta: '2026-12-11', delivery: '2026-12-19' },
      progress: 'IMPORT_CUSTOMS',
      slips: [{
        from: 'RELEASED', days: 4, reason: 'Documentation', on: '2026-12-17T12:40',
        detail: 'Carrier release on hold — original B/L not yet surrendered at Dar es Salaam (documents under bank collection)',
      }],
    },
    {
      key: 'A12', lane: 'KEN-CND', product: 'acsr', pkgs: 7, containers: 1, po: 'KE400/DI/0402',
      dates: { created: '2026-12-05', pickup: '2026-12-10', etd: '2026-12-16', eta: '2026-12-31', delivery: '2027-01-06' },
      progress: 'DEPARTED',
    },

    // ---------------- Sea LCL ----------------
    {
      key: 'B01', lane: 'NGA-LCL', product: 'bolts', pkgs: 14, po: 'NG330/DI/0236',
      dates: { created: '2026-11-17', pickup: '2026-11-24', etd: '2026-12-02', eta: '2026-12-28', delivery: '2027-01-06' },
      progress: 'DEPARTED',
      events: [{ at: '2026-12-13T11:20', text: 'Carrier update: vessel called Port Louis (Mauritius) for bunkering; on schedule' }],
      docs: { BL: 'Missing' },
    },
    {
      key: 'B02', lane: 'QAT-LCL', product: 'luminaires', pkgs: 9, po: 'QALTG/DI/0105',
      dates: { created: '2026-11-24', pickup: '2026-11-27', etd: '2026-12-02', eta: '2026-12-08', delivery: '2026-12-17' },
      progress: 'OUT_FOR_DELIVERY',
      slips: [{
        from: 'DELIVERED', days: 2, reason: 'Other', on: '2026-12-17T15:20',
        detail: 'Delivery attempt unsuccessful — site store closed for stock-take; re-delivery booked for {s:2026-12-19}',
      }],
      events: [{ at: '2026-12-17T15:20', text: 'Delivery attempt unsuccessful — site store closed for stock-take' }],
    },
    {
      key: 'B03', lane: 'KEN-LCL', product: 'hardware', pkgs: 6, po: 'KE400/DI/0415',
      dates: { created: '2026-12-05', pickup: '2026-12-13', etd: '2026-12-21', eta: '2027-01-06', delivery: '2027-01-12' },
      progress: 'ORIGIN_WH', inProgress: { code: 'EXPORT_CUSTOMS', at: '2026-12-15T16:20' },
      plan: { EXPORT_CUSTOMS: '2026-12-18T18:00' },
      docs: { SB: { status: 'Under Review', at: '2026-12-15T16:20', remark: 'Shipping bill under query — classification of conductor hardware fittings (HS 7616.99) being assessed' } },
      events: [{ at: '2026-12-16T11:40', text: 'Customs query raised on shipping bill — technical catalogue requested by the assessing officer' }],
    },
    {
      key: 'B04', lane: 'MOZ-LCL', product: 'insulators', pkgs: 10, po: 'MZ400/DI/0127',
      dates: { created: '2026-11-18', pickup: '2026-11-25', etd: '2026-12-02', eta: '2026-12-15', delivery: '2026-12-19' },
      via: [{ port: 'MUPLU', arr: '2026-12-09', dep: '2026-12-11' }],
      vessel2: 'MSC Kalina',
      progress: 'TRANSSHIPMENT', tsDeparted: false,
      slips: [{
        from: 'ARRIVED', days: 8, reason: 'Port Congestion', on: '2026-12-11T09:00',
        detail: 'Yard congestion at Port Louis — feeder connection to Beira rolled twice',
      }],
    },
    {
      key: 'B05', lane: 'QAT-LCL', product: 'luminaires', pkgs: 8, po: 'QALTG/DI/0119',
      dates: { created: '2026-12-16', booking: '2026-12-16', pickup: '2026-12-22', etd: '2026-12-30', eta: '2027-01-05', delivery: '2027-01-11' },
      plan: { BOOKING: '2026-12-16T16:10' },
      progress: 'BOOKING',
    },

    // ---------------- Air ----------------
    {
      key: 'C01', lane: 'ZMB-AIR', product: 'luminairesAir', pkgs: 14, po: 'ZMLTG/DI/0088',
      dates: { created: '2026-12-10', pickup: '2026-12-14', etd: '2026-12-15T21:40', eta: '2026-12-16T08:45', delivery: '2026-12-18T15:00' },
      via: [{ port: 'DXB', arr: '2026-12-15T23:55', dep: '2026-12-16T03:10' }],
      progress: 'ARRIVED', inProgress: { code: 'IMPORT_CUSTOMS', at: '2026-12-16T14:30' },
      plan: { IMPORT_CUSTOMS: '2026-12-17T12:00', RELEASED: '2026-12-17T16:00' },
      slips: [{
        from: 'IMPORT_CUSTOMS', days: 3, reason: 'Customs Clearance', on: '2026-12-17T09:05',
        detail: 'Zambia Revenue Authority selected the consignment for physical examination',
      }],
    },
    {
      key: 'C02', lane: 'KEN-AIR', product: 'dampersAir', pkgs: 6, po: 'KE400/DI/0419',
      cargoNote: ' (urgent — stringing gang waiting at site)',
      dates: { created: '2026-12-13', pickup: '2026-12-16', etd: '2026-12-17T13:40', eta: '2026-12-17T18:30', delivery: '2026-12-19T12:00' },
      progress: 'EXPORT_CUSTOMS',
      slips: [{
        from: 'DEPARTED', days: 2, reason: 'Airline Schedule Changes', on: '2026-12-17T07:50',
        detail: 'KQ 0203 of {s:2026-12-17} cancelled (aircraft technical); cargo rebooked on KQ 0203 of {s:2026-12-19}',
      }],
    },
    {
      key: 'C03', lane: 'QAT-AIR', product: 'luminairesAir', pkgs: 12, po: 'QALTG/DI/0117',
      dates: { created: '2026-12-14', pickup: '2026-12-16', etd: '2026-12-17T22:40', eta: '2026-12-18T00:55', delivery: '2026-12-20T13:00' },
      progress: 'ARRIVED',
    },
    {
      key: 'C04', lane: 'NGA-AIR', product: 'boltsAir', pkgs: 8, po: 'NG330/DI/0247',
      dates: { created: '2026-12-15', pickup: '2026-12-18T05:40', etd: '2026-12-19T23:50', eta: '2026-12-20T13:05', delivery: '2026-12-22T14:00' },
      via: [{ port: 'ADD', arr: '2026-12-20T03:55', dep: '2026-12-20T09:40' }],
      actual: { PICKUP: '2026-12-18T05:40' },
      plan: { ORIGIN_AIRPORT: '2026-12-19T07:30', EXPORT_CUSTOMS: '2026-12-19T15:30' },
      progress: 'PICKUP',
      docs: { PL: 'Missing' },
    },
    {
      key: 'C05', lane: 'TZA-AIR', product: 'dampersAir', pkgs: 10, po: 'TZ400/DI/0466',
      dates: { created: '2026-12-11', pickup: '2026-12-15', etd: '2026-12-17T03:15', eta: '2026-12-19T06:30', delivery: '2026-12-21T14:00' },
      via: [{ port: 'DOH', arr: '2026-12-17T05:05', dep: '2026-12-18T23:40' }],
      progress: 'TRANSSHIPMENT', tsDeparted: false,
    },

    // ---------------- Road (India – Bangladesh) ----------------
    {
      key: 'D01', lane: 'BGD-RDT', product: 'towers', pkgs: 13, po: 'BD400/DI/0149', vehicle: 'MH 32 AJ 4521',
      dates: { created: '2026-12-08', pickup: '2026-12-11', etd: '2026-12-11', eta: '2026-12-16', delivery: '2026-12-19' },
      progress: 'BORDER_CROSSED', inProgress: { code: 'IMPORT_CUSTOMS', at: '2026-12-16T18:10' },
      plan: { IMPORT_CUSTOMS: '2026-12-18T16:00', RELEASED: '2026-12-18T18:00' },
      events: [{ at: '2026-12-16T18:30', text: 'Benapole Customs requested the attested SAFTA Certificate of Origin and corrected unit weights on the packing list' }],
    },
    {
      key: 'D02', lane: 'BGD-RDC', product: 'acsr', pkgs: 9, po: 'BD400/DI/0153', vehicle: 'GJ 15 AT 7738',
      dates: { created: '2026-12-02', pickup: '2026-12-08', etd: '2026-12-08', eta: '2026-12-13', delivery: '2026-12-16' },
      plan: { BORDER_ARRIVED: '2026-12-12T18:40' },
      progress: 'BORDER_ARRIVED',
      slips: [{
        from: 'EXPORT_CUSTOMS', days: 6, reason: 'Inland Transportation', on: '2026-12-13T12:00',
        detail: 'Truck queue at Petrapole ICP parking (approx. 1,800 vehicles); export customs slot allotted for {s:2026-12-19}',
      }],
    },
    {
      key: 'D03', lane: 'BGD-RDT', product: 'stubs', pkgs: 15, po: 'BD400/DI/0151', vehicle: 'MH 32 AQ 2290',
      dates: { created: '2026-12-04', pickup: '2026-12-10', etd: '2026-12-10', eta: '2026-12-15', delivery: '2026-12-18T16:00' },
      plan: {
        BORDER_ARRIVED: '2026-12-14T17:10', EXPORT_CUSTOMS: '2026-12-15T10:20', BORDER_CROSSED: '2026-12-15T16:45',
        IMPORT_CUSTOMS: '2026-12-16T13:30', RELEASED: '2026-12-17T11:00', OUT_FOR_DELIVERY: '2026-12-18T05:30',
      },
      actual: { OUT_FOR_DELIVERY: '2026-12-18T05:30' },
      progress: 'OUT_FOR_DELIVERY',
    },
    {
      key: 'D04', lane: 'BGD-RDC', product: 'acsr', pkgs: 8, po: 'BD400/DI/0162',
      dates: { created: '2026-12-15', pickup: '2026-12-21', etd: '2026-12-21', eta: '2026-12-26', delivery: '2026-12-29' },
      progress: 'BOOKING',
    },

    // ---------------- Recently delivered ----------------
    {
      key: 'R01', lane: 'TZA-TWR', product: 'towers', pkgs: 26, containers: 2, po: 'TZ400/DI/0418',
      dates: { created: '2026-10-26', pickup: '2026-11-04', etd: '2026-11-11', eta: '2026-11-27', delivery: '2026-12-07' },
      progress: 'DELIVERED',
      emptyReturn: [true, false],
    },
    {
      key: 'R02', lane: 'KEN-LCL', product: 'insulators', pkgs: 11, po: 'KE400/DI/0371',
      dates: { created: '2026-10-20', pickup: '2026-10-26', etd: '2026-11-02', eta: '2026-11-19', delivery: '2026-11-30' },
      progress: 'DELIVERED',
      slips: [{
        from: 'IMPORT_CUSTOMS', days: 4, reason: 'Customs Clearance', on: '2026-11-22T10:00',
        detail: 'KRA documentary check at Mombasa — additional technical data sheets requested',
      }],
      docs: { POD: { status: 'Reviewed', remark: 'Signed with remarks: 2 crates received with damaged insulator sheds' } },
    },
    {
      key: 'R03', lane: 'BGD-RDT', product: 'towers', pkgs: 12, po: 'BD400/DI/0144', vehicle: 'MH 32 AJ 3817',
      dates: { created: '2026-11-28', pickup: '2026-12-04', etd: '2026-12-04', eta: '2026-12-09', delivery: '2026-12-12' },
      progress: 'DELIVERED',
      docs: { POD: { status: 'Missing', remark: 'Signed POD copy awaited from the transporter' } },
    },
    {
      key: 'R04', lane: 'ZMB-AIR', product: 'luminairesAir', pkgs: 12, po: 'ZMLTG/DI/0081',
      dates: { created: '2026-11-26', pickup: '2026-11-30', etd: '2026-12-01T21:40', eta: '2026-12-02T08:45', delivery: '2026-12-04T15:00' },
      via: [{ port: 'DXB', arr: '2026-12-01T23:55', dep: '2026-12-02T03:10' }],
      progress: 'DELIVERED',
      slips: [{
        from: 'DEPARTED', days: 1, reason: 'Airline Schedule Changes', on: '2026-12-01T19:30',
        detail: 'Offloaded from EK 0505 due to capacity constraints; moved to the next day',
      }],
    },
    {
      key: 'R05', lane: 'BGD-CND', product: 'acsr', pkgs: 8, containers: 1, po: 'BD400/DI/0139',
      dates: { created: '2026-10-21', pickup: '2026-10-29', etd: '2026-11-05', eta: '2026-11-21', delivery: '2026-12-02' },
      via: [{ port: 'LKCMB', arr: '2026-11-09', dep: '2026-11-14' }],
      progress: 'DELIVERED',
    },
  ];

  /* ---------------------------------------------------------------------
     Alerts for the scenarios above (alerts on earlier shipments are generated)
     history: status transitions after creation [status, at, note]
     --------------------------------------------------------------------- */
  const alerts = [
    {
      ship: 'A02', category: 'Shipment Delay', title: 'Transshipment delay', severity: 'High', at: '2026-12-09T08:20', party: 'Carrier – Ocean Network Express',
      description: 'Connecting vessel omitted Busan. 3 × 40GP rolled to ONE Coral Wind, ETD Busan {s:2026-12-19}.',
      reason: 'Carrier schedule change (port omission) on the Asia – West Coast South America service.',
      impact: 'ETA San Antonio moves from {d:2027-01-07} to {d:2027-01-16} (+9 days). Conductor delivery to Austral Líneas de Transmisión slips accordingly.',
      action: 'Confirm the revised delivery date with the buyer; {fwd} ocean desk to confirm loading on ONE Coral Wind.',
      history: [],
    },
    {
      ship: 'A02', category: 'Shipment Delay', title: 'ETA revised', severity: 'Medium', at: '2026-12-09T08:25', party: '{fwd} – Ocean Desk',
      description: 'ETA Port of San Antonio revised from {d:2027-01-07} to {d:2027-01-16}.',
      reason: 'Transshipment connection at Busan missed due to carrier port omission.',
      impact: 'Committed delivery date of {d:2027-01-12} will be missed by 9 days.',
      action: 'Inform the buyer and update the delivery schedule for the Chile contract.',
      history: [['Acknowledged', '2026-12-09T11:02', 'Buyer informed of the revised ETA']],
    },
    {
      ship: 'A03', category: 'Container & Port', title: 'Container approaching demurrage risk', severity: 'High', at: '2026-12-17T07:45', party: 'Destination Agent – Doha',
      description: 'Free time for container {c0} at Hamad Port expires on {d:2026-12-19}. Import clearance is still in progress.',
      reason: 'Customs declaration filed on {s:2026-12-16}; 4 free days from discharge.',
      impact: 'Container will start incurring port storage and demurrage from {s:2026-12-20} if not cleared and picked up.',
      action: 'Expedite the customs assessment and pre-book the delivery truck for {s:2026-12-19}.',
      history: [],
    },
    {
      ship: 'A04', doc: 'INSP', category: 'Customs', title: 'Shipment on customs hold', severity: 'Critical', at: '2026-12-06T11:10', party: '{fwd} – Customs Desk',
      description: 'Kenya Revenue Authority has placed both containers on hold at Mombasa pending a corrected PVoC Certificate of Conformity.',
      reason: 'HS code on the PVoC Certificate of Conformity (7308.90) does not match the commercial invoice (7308.20).',
      impact: 'Tower deliveries to the Kenya project store delayed by an estimated 15 days; containers accruing port storage.',
      action: '{client} quality team to obtain the re-issued CoC from the PVoC agency; {fwd} to re-submit to KRA on receipt.',
      history: [['Acknowledged', '2026-12-06T12:30', 'Escalated to the {client} quality team'], ['In Progress', '2026-12-07T09:00', 'Corrected CoC application in progress']],
    },
    {
      ship: 'A04', doc: 'INSP', category: 'Documentation', title: 'Incorrect document information', severity: 'High', at: '2026-12-06T11:30', party: '{client} – Quality & Documentation',
      description: 'PVoC Certificate of Conformity rejected by Kenya Revenue Authority due to an HS code mismatch with the commercial invoice.',
      reason: 'CoC application was raised with an outdated HS classification.',
      impact: 'Customs release blocked until a corrected CoC is uploaded.',
      action: 'Upload the corrected Certificate of Conformity (Inspection Certificate) to the shipment document checklist.',
      history: [['Acknowledged', '2026-12-06T14:05', '']],
    },
    {
      ship: 'A05', doc: 'DBL', category: 'Documentation', title: 'Incorrect document information', severity: 'Medium', at: '2026-12-15T17:20', party: '{client} – Export Documentation',
      description: 'Draft Bill of Lading v1 rejected: consignee EORI number missing and notify party address incomplete.',
      reason: 'Shipping instructions submitted without the consignee EORI number.',
      impact: 'Final B/L cannot be issued until the draft is approved; vessel ETD {d:2026-12-19}.',
      action: 'Review and approve Draft B/L v2 before the documentation cut-off.',
      history: [['Acknowledged', '2026-12-15T18:00', ''], ['In Progress', '2026-12-17T10:05', 'Draft B/L v2 uploaded for review']],
    },
    {
      ship: 'A06', category: 'Shipment Delay', title: 'Vessel departure delayed', severity: 'High', at: '2026-12-10T16:45', party: 'Carrier – MSC',
      description: 'MSC vessel departure from Nhava Sheva delayed by 3 days due to berthing congestion at JNPT.',
      reason: 'Terminal congestion at JNPT; berthing window moved.',
      impact: 'ETA Lagos (Apapa) revised by +3 days.',
      action: 'Monitor the sailing; update the Nigeria project team on the revised ETA.',
      history: [['Acknowledged', '2026-12-10T17:20', ''], ['Resolved', '2026-12-14T08:00', 'Vessel sailed on {s:2026-12-14}']],
    },
    {
      ship: 'A06', category: 'Other Exception', title: 'Unexpected route change', severity: 'Medium', at: '2026-12-15T10:05', party: 'Carrier – MSC',
      description: 'Transshipment port changed from Lomé to Abidjan by the carrier.',
      reason: 'Network change on the West Africa feeder service.',
      impact: 'No change to ETA Lagos at this stage; feeder connection to be confirmed.',
      action: 'Confirm the feeder vessel from Abidjan and keep the Nigeria project team informed.',
      history: [['Acknowledged', '2026-12-15T11:40', '']],
    },
    {
      ship: 'A07', category: 'Documentation', title: 'Certificate of Origin pending', severity: 'High', at: '2026-12-12T10:30', party: '{client} – Export Documentation',
      description: 'SAFTA Certificate of Origin not yet issued for this shipment.',
      reason: 'Preferential CoO application pending with the issuing authority.',
      impact: 'Without the SAFTA CoO the consignee cannot claim concessional duty at Chattogram (ETA {d:2026-12-24}).',
      action: 'Obtain the SAFTA Certificate of Origin and upload it before vessel arrival.',
      history: [],
    },
    {
      ship: 'A09', category: 'Documentation', title: 'Commercial invoice missing', severity: 'High', at: '2026-12-17T11:15', party: '{client} – Export Documentation',
      description: 'Final commercial invoice not uploaded although cargo was picked up from Deoli on {d:2026-12-17}.',
      reason: 'Invoice awaiting finance sign-off at {client}.',
      impact: 'Shipping bill cannot be filed; risk of missing the vessel cut-off for ETD {d:2026-12-23}.',
      action: 'Upload the final commercial invoice to the shipment documents.',
      history: [],
    },
    {
      ship: 'A10', category: 'Container & Port', title: 'Container not gated in', severity: 'High', at: '2026-12-18T06:10', party: '{fwd} – Origin Ops (Mundra)',
      description: 'Container {c0} has export clearance but is not yet gated in at Mundra. Gate cut-off: {d:2026-12-18}, 18:00.',
      reason: 'Trailer delayed in the queue at Mundra CFS.',
      impact: 'If the cut-off is missed the container rolls to the next sailing (+7 days).',
      action: '{fwd} origin ops to prioritise movement to the terminal before the cut-off.',
      history: [],
    },
    {
      ship: 'A11', category: 'Container & Port', title: 'Cargo not released', severity: 'High', at: '2026-12-17T12:40', party: 'Consignee / Carrier – PIL',
      description: 'Import customs cleared at Dar es Salaam, but the carrier has not released the cargo.',
      reason: 'Original B/L not yet surrendered — shipping documents still under bank collection.',
      impact: 'Delivery to the Tanzania project store moves from {d:2026-12-19} to {d:2026-12-23}; port storage risk.',
      action: '{client} treasury to release the documents; {fwd} Dar es Salaam agent to obtain release on surrender.',
      history: [],
    },
    {
      ship: 'B01', category: 'Other Exception', title: 'Shipment status not updated', severity: 'Low', at: '2026-12-17T08:00', party: 'Carrier – CMA CGM',
      description: 'No carrier tracking update received since {d:2026-12-13}.',
      reason: 'Carrier EDI feed for this vessel has not reported events for 4 days.',
      impact: 'Reduced visibility of the vessel position; ETA confidence lower.',
      action: '{fwd} to request a manual position update from the carrier.',
      history: [],
    },
    {
      ship: 'B01', category: 'Documentation', title: 'Bill of Lading pending', severity: 'Medium', at: '2026-12-09T09:30', party: '{fwd} – Documentation Desk',
      description: 'House Bill of Lading not yet released, 7 days after vessel departure.',
      reason: 'Awaiting master B/L confirmation from the co-loader.',
      impact: 'The Nigeria project office cannot start import formalities in Lagos without the B/L (ETA {d:2026-12-28}).',
      action: 'Release the HBL and upload it to the shipment document checklist.',
      history: [['Acknowledged', '2026-12-09T12:15', 'Follow-up raised with the co-loader']],
    },
    {
      ship: 'B02', category: 'Other Exception', title: 'Delivery unsuccessful', severity: 'Medium', at: '2026-12-17T15:20', party: 'Destination Agent – Doha',
      description: 'Delivery attempt failed: site store closed for stock-take.',
      reason: 'Site store unavailable on the scheduled delivery date.',
      impact: 'Delivery moves from {d:2026-12-17} to {d:2026-12-19}; re-delivery charges may apply.',
      action: 'Re-delivery booked for {s:2026-12-19}; confirm the receiving slot with the site store.',
      history: [['Acknowledged', '2026-12-17T16:00', ''], ['In Progress', '2026-12-17T16:45', 'Re-delivery booked for {s:2026-12-19}']],
    },
    {
      ship: 'B03', category: 'Customs', title: 'Customs clearance pending', severity: 'Medium', at: '2026-12-16T11:40', party: '{fwd} – Customs Desk',
      description: 'Shipping bill under query at Nhava Sheva; the assessing officer has requested the technical catalogue.',
      reason: 'Classification query on HS 7616.99 (conductor hardware fittings).',
      impact: 'Risk of missing the LCL consolidation cut-off for ETD {d:2026-12-21}.',
      action: '{client} to share the technical catalogue; {fwd} to file the reply to the query.',
      history: [],
    },
    {
      ship: 'B04', category: 'Container & Port', title: 'Port congestion', severity: 'Medium', at: '2026-12-11T09:00', party: 'Carrier – MSC',
      description: 'Yard congestion at Port Louis; feeder connection to Beira rolled twice.',
      reason: 'High yard utilisation and vessel bunching at Port Louis.',
      impact: 'ETA Beira revised from {d:2026-12-15} to {d:2026-12-23} (+8 days).',
      action: 'Monitor feeder loading on {s:2026-12-19}; inform the Mozambique project team.',
      history: [],
    },
    {
      ship: 'C01', category: 'Customs', title: 'Cargo under customs examination', severity: 'High', at: '2026-12-17T09:05', party: 'Destination Agent – Lusaka',
      description: 'Zambia Revenue Authority has selected the consignment for physical examination at Lusaka airport.',
      reason: 'Risk-based selection of the commodity (LED luminaires and drivers).',
      impact: 'Delivery to the Lusaka project store delayed from {d:2026-12-18} to {d:2026-12-21}.',
      action: 'Destination agent to attend the examination and share the outcome.',
      history: [],
    },
    {
      ship: 'C02', category: 'Shipment Delay', title: 'Flight cancellation', severity: 'Critical', at: '2026-12-17T07:50', party: 'Airline – Kenya Airways Cargo',
      description: 'KQ 0203 Mumbai–Nairobi of {d:2026-12-17} cancelled; cargo rebooked on KQ 0203 of {d:2026-12-19}.',
      reason: 'Aircraft technical issue.',
      impact: 'Spacer dampers reach the Kenya site 2 days late; the stringing gang is on standby.',
      action: 'Evaluate alternative routing via Addis Ababa or Dubai; confirm the earliest arrival with the site team.',
      history: [['Acknowledged', '2026-12-17T08:30', 'Alternative routing being checked']],
    },
    {
      ship: 'C04', category: 'Documentation', title: 'Packing list missing', severity: 'Medium', at: '2026-12-18T06:00', party: '{client} – Export Documentation',
      description: 'Packing list not uploaded; cargo was picked up from Butibori this morning for the Ethiopian flight on {d:2026-12-19}.',
      reason: 'Packing list not shared by the Butibori dispatch team.',
      impact: 'Air Waybill and shipping bill cannot be finalised without the packing list.',
      action: 'Upload the packing list before airport acceptance.',
      history: [],
    },
    {
      ship: 'D01', doc: 'COO', category: 'Customs', title: 'Customs documentation issue', severity: 'Medium', at: '2026-12-16T18:30', party: '{fwd} – Border Desk (Benapole)',
      description: 'Benapole Customs requested the attested SAFTA Certificate of Origin and corrected unit weights on the packing list.',
      reason: 'Unit weights on the invoice and packing list do not match for 2 line items.',
      impact: 'Import release at Benapole may slip beyond {d:2026-12-18}.',
      action: '{client} to issue a corrected packing list; {fwd} to submit the attested CoO.',
      history: [['Acknowledged', '2026-12-16T19:05', ''], ['In Progress', '2026-12-17T10:20', 'Corrected packing list requested from {client}']],
    },
    {
      ship: 'D02', category: 'Shipment Delay', title: 'Delivery delay', severity: 'High', at: '2026-12-13T12:00', party: 'Transporter – Konkan Trailer Services',
      description: 'Truck held in the Petrapole ICP parking queue; export customs slot allotted for {d:2026-12-19}.',
      reason: 'Border congestion at Petrapole (approx. 1,800 trucks in queue).',
      impact: 'Delivery to the Bangladesh project store moves from {d:2026-12-16} to {d:2026-12-22}.',
      action: '{fwd} border desk to monitor slot allotment and update the site team daily.',
      history: [],
    },
    {
      ship: 'R01', category: 'Container & Port', title: 'Container detention risk', severity: 'Medium', at: '2026-12-15T09:00', party: '{client} – Tanzania Project Store',
      description: 'Empty container {c1} not yet returned to the Dar es Salaam depot; free detention days end {d:2026-12-16}.',
      reason: 'Unloading at the Dodoma project store delayed due to crane availability.',
      impact: 'Detention charges will apply from {s:2026-12-17} until the empty container is returned.',
      action: 'Site store to release the empty container; {fwd} Dar es Salaam agent to arrange the return trip.',
      history: [],
    },
    {
      ship: 'R02', category: 'Other Exception', title: 'Cargo damage reported', severity: 'High', at: '2026-12-04T17:10', party: '{fwd} – Claims Desk',
      description: 'Kenya project store reported 2 crates with damaged composite insulator sheds; POD signed with remarks.',
      reason: 'Suspected handling damage during LCL de-stuffing at the Mombasa CFS.',
      impact: 'Replacement insulators required; insurance survey needed.',
      action: 'Joint survey arranged; {client} to prepare a replacement supply if the damage is confirmed.',
      history: [['Acknowledged', '2026-12-04T18:00', ''], ['In Progress', '2026-12-07T10:30', 'Joint survey scheduled with the destination agent']],
    },
  ];

  App.seed = { BASE_DATE, shipments, alerts };
})(window.App);
