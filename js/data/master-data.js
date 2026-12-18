/* ==========================================================================
   master-data.js — reference data for Transrail Lighting Limited exports

   Plants, products and markets follow Transrail's published profile:
   tower plants at Deoli, Butibori and Vadodara; conductor and poles plants
   at Silvassa; EPC transmission-line and lighting projects across Africa,
   SAARC, the GCC, Latin America and Europe.
   Ports, airports, border posts, shipping lines and airlines are real.
   Project names are generic descriptions; consignee buyer names, vessel
   names, voyages and road transporters are illustrative.
   ========================================================================== */
window.App = window.App || {};

(function (App) {
  'use strict';

  const FWD = App.config.brand.forwarderShort;

  /** Facilities, ports, airports and border posts.
   *  Plants carry the vehicle registration series (rto) and a short code (lr)
   *  used on lorry receipts. */
  const places = {
    // Transrail manufacturing plants
    DEOLI: { name: 'Transrail Tower Plant, MIDC Growth Centre', short: 'Deoli', label: 'Deoli (Towers)', city: 'Deoli, Wardha', country: 'India', kind: 'plant', rto: 'MH 32', lr: 'WRD' },
    BUTIBORI: { name: 'Transrail Tower Plant & Central Store, MIDC', short: 'Butibori', label: 'Butibori (Towers & Central Store)', city: 'Butibori, Nagpur', country: 'India', kind: 'plant', rto: 'MH 40', lr: 'NGP' },
    VADODARA: { name: 'Transrail Tower Plant, Vadadala', short: 'Vadodara', label: 'Vadodara (Towers)', city: 'Savli, Vadodara', country: 'India', kind: 'plant', rto: 'GJ 06', lr: 'BDQ' },
    SIL_COND: { name: 'Transrail Conductor Plant, Amboli', short: 'Silvassa – Conductors', label: 'Silvassa (Conductors)', city: 'Silvassa', country: 'India', kind: 'plant', rto: 'GJ 15', lr: 'SLV' },
    SIL_POLE: { name: 'Transrail Poles & Lighting Plant, Khardi', short: 'Silvassa – Poles', label: 'Silvassa (Poles & Lighting)', city: 'Silvassa', country: 'India', kind: 'plant', rto: 'GJ 15', lr: 'SLV' },
    // Forwarder container freight stations
    CFS_NSA: { name: `${FWD} CFS, Nhava Sheva`, short: 'Nhava Sheva CFS', city: 'Navi Mumbai', country: 'India', kind: 'cfs' },
    CFS_MUN: { name: `${FWD} CFS, Mundra`, short: 'Mundra CFS', city: 'Mundra', country: 'India', kind: 'cfs' },
    // Seaports (UN/LOCODE)
    INNSA: { name: 'Nhava Sheva (JNPT)', short: 'Nhava Sheva', code: 'INNSA', city: 'Navi Mumbai', country: 'India', kind: 'port' },
    INMUN: { name: 'Mundra Port', short: 'Mundra', code: 'INMUN', city: 'Mundra', country: 'India', kind: 'port' },
    KEMBA: { name: 'Port of Mombasa (Kilindini)', short: 'Mombasa', code: 'KEMBA', city: 'Mombasa', country: 'Kenya', kind: 'port' },
    TZDAR: { name: 'Port of Dar es Salaam', short: 'Dar es Salaam', code: 'TZDAR', city: 'Dar es Salaam', country: 'Tanzania', kind: 'port' },
    MZBEW: { name: 'Port of Beira', short: 'Beira', code: 'MZBEW', city: 'Beira', country: 'Mozambique', kind: 'port' },
    NGAPP: { name: 'Apapa Port, Lagos', short: 'Lagos (Apapa)', code: 'NGAPP', city: 'Lagos', country: 'Nigeria', kind: 'port' },
    CMKBI: { name: 'Port of Kribi', short: 'Kribi', code: 'CMKBI', city: 'Kribi', country: 'Cameroon', kind: 'port' },
    BJCOO: { name: 'Port of Cotonou', short: 'Cotonou', code: 'BJCOO', city: 'Cotonou', country: 'Benin', kind: 'port' },
    BDCGP: { name: 'Chattogram Port', short: 'Chattogram', code: 'BDCGP', city: 'Chattogram', country: 'Bangladesh', kind: 'port' },
    QAHMD: { name: 'Hamad Port', short: 'Hamad Port', code: 'QAHMD', city: 'Doha', country: 'Qatar', kind: 'port' },
    OMSOH: { name: 'Sohar Port', short: 'Sohar', code: 'OMSOH', city: 'Sohar', country: 'Oman', kind: 'port' },
    CLSAI: { name: 'Port of San Antonio', short: 'San Antonio', code: 'CLSAI', city: 'San Antonio', country: 'Chile', kind: 'port' },
    NICIO: { name: 'Port of Corinto', short: 'Corinto', code: 'NICIO', city: 'Corinto', country: 'Nicaragua', kind: 'port' },
    PLGDN: { name: 'Port of Gdańsk (DCT)', short: 'Gdańsk', code: 'PLGDN', city: 'Gdańsk', country: 'Poland', kind: 'port' },
    // Transshipment hubs
    MUPLU: { name: 'Port Louis', short: 'Port Louis', code: 'MUPLU', city: 'Port Louis', country: 'Mauritius', kind: 'port' },
    TGLFW: { name: 'Port of Lomé', short: 'Lomé', code: 'TGLFW', city: 'Lomé', country: 'Togo', kind: 'port' },
    CIABJ: { name: 'Port of Abidjan', short: 'Abidjan', code: 'CIABJ', city: 'Abidjan', country: "Côte d'Ivoire", kind: 'port' },
    LKCMB: { name: 'Port of Colombo', short: 'Colombo', code: 'LKCMB', city: 'Colombo', country: 'Sri Lanka', kind: 'port' },
    KRPUS: { name: 'Port of Busan', short: 'Busan', code: 'KRPUS', city: 'Busan', country: 'South Korea', kind: 'port' },
    PABLB: { name: 'Port of Balboa', short: 'Balboa', code: 'PABLB', city: 'Balboa', country: 'Panama', kind: 'port' },
    // Airports (IATA)
    BOM: { name: 'Mumbai Air Cargo Complex (BOM)', short: 'Mumbai (BOM)', code: 'BOM', city: 'Mumbai', country: 'India', kind: 'airport' },
    NBO: { name: 'Jomo Kenyatta International, Nairobi (NBO)', short: 'Nairobi (NBO)', code: 'NBO', city: 'Nairobi', country: 'Kenya', kind: 'airport' },
    ABV: { name: 'Nnamdi Azikiwe International, Abuja (ABV)', short: 'Abuja (ABV)', code: 'ABV', city: 'Abuja', country: 'Nigeria', kind: 'airport' },
    ADD: { name: 'Addis Ababa Bole International (ADD)', short: 'Addis Ababa (ADD)', code: 'ADD', city: 'Addis Ababa', country: 'Ethiopia', kind: 'airport' },
    DOH: { name: 'Hamad International, Doha (DOH)', short: 'Doha (DOH)', code: 'DOH', city: 'Doha', country: 'Qatar', kind: 'airport' },
    DXB: { name: 'Dubai International (DXB)', short: 'Dubai (DXB)', code: 'DXB', city: 'Dubai', country: 'United Arab Emirates', kind: 'airport' },
    LUN: { name: 'Kenneth Kaunda International, Lusaka (LUN)', short: 'Lusaka (LUN)', code: 'LUN', city: 'Lusaka', country: 'Zambia', kind: 'airport' },
    DAR: { name: 'Julius Nyerere International, Dar es Salaam (DAR)', short: 'Dar es Salaam (DAR)', code: 'DAR', city: 'Dar es Salaam', country: 'Tanzania', kind: 'airport' },
    // Land border posts (India – Bangladesh)
    PETRAPOLE: { name: 'Petrapole Integrated Check Post', short: 'Petrapole ICP', city: 'Petrapole', country: 'India', kind: 'border' },
    BENAPOLE: { name: 'Benapole Customs House', short: 'Benapole', city: 'Benapole', country: 'Bangladesh', kind: 'border' },
  };

  /** Carriers. Shipping lines and airlines are real; vessel names, voyages
   *  and road transporters are illustrative. */
  const carriers = {
    MSC: { name: 'MSC', scac: 'MEDU', boxPrefixes: ['MSCU', 'MEDU'], sealPrefix: 'MS', vessels: ['MSC Valentina R', 'MSC Aurora Bay', 'MSC Serena Coast', 'MSC Lucia Grace'], feeders: ['MSC Kalina', 'MSC Ottavia'] },
    MAERSK: { name: 'Maersk', scac: 'MAEU', boxPrefixes: ['MSKU', 'MRKU'], sealPrefix: 'ML', vessels: ['Maersk Ironwood', 'Maersk Calypso', 'Maersk Tarragon', 'Maersk Brightwater'], feeders: ['Maersk Teesta Link', 'Maersk Karnaphuli'] },
    CMA: { name: 'CMA CGM', scac: 'CMDU', boxPrefixes: ['CMAU', 'TGHU'], sealPrefix: 'CC', vessels: ['CMA CGM Tagore Bay', 'CMA CGM Lyra Coast', 'CMA CGM Orion Star'], feeders: ['CMA CGM Gulf of Guinea', 'CMA CGM Sanaga'] },
    ONE: { name: 'Ocean Network Express', scac: 'ONEY', boxPrefixes: ['ONEU', 'TCLU'], sealPrefix: 'ON', vessels: ['ONE Harmony Bay', 'ONE Sakura Ridge', 'ONE Coral Wind'], feeders: ['ONE Coral Wind', 'ONE Kestrel'] },
    PIL: { name: 'PIL (Pacific International Lines)', scac: 'PABV', boxPrefixes: ['PCIU'], sealPrefix: 'PI', vessels: ['Kota Cahaya', 'Kota Mewah Jaya', 'Kota Semarak'] },
    EK: { name: 'Emirates SkyCargo', iata: 'EK', awbPrefix: '176', air: true },
    QR: { name: 'Qatar Airways Cargo', iata: 'QR', awbPrefix: '157', air: true },
    ET: { name: 'Ethiopian Airlines Cargo', iata: 'ET', awbPrefix: '071', air: true },
    KQ: { name: 'Kenya Airways Cargo', iata: 'KQ', awbPrefix: '706', air: true },
    VHH: { name: 'Vidarbha Heavy Haulers', road: true, lrPrefix: 'VHH' },
    KTS: { name: 'Konkan Trailer Services', road: true, lrPrefix: 'KTS' },
  };

  /** Consignees, one per project or supply contract.
   *  coo        — Certificate of Origin required (null = not required)
   *  inspection — certificate needed before export (null = none)
   *  kv         — line voltage, used in cargo descriptions
   *  poPrefix   — dispatch instruction (DI) or buyer purchase-order series */
  const NONPREF = 'Non-preferential CoO (Chamber of Commerce)';
  const customers = {
    KEN: {
      code: 'KEN', project: 'Kenya 400 kV Transmission Line', projectCode: 'KE-400', kv: '400 kV',
      name: 'Transrail Lighting Ltd – Kenya Branch', site: 'Project store', city: 'Nakuru', country: 'Kenya',
      coo: NONPREF, inspection: { label: 'KEBS PVoC Certificate of Conformity', prefix: 'KEBS-COC-' }, poPrefix: 'KE400/DI/',
    },
    TZA: {
      code: 'TZA', project: 'Tanzania 400 kV Transmission Line', projectCode: 'TZ-400', kv: '400 kV',
      name: 'Transrail Lighting Ltd – Tanzania Branch', site: 'Project store', city: 'Dodoma', country: 'Tanzania',
      coo: NONPREF, inspection: { label: 'TBS PVoC Certificate of Conformity', prefix: 'TBS-COC-' }, poPrefix: 'TZ400/DI/',
    },
    MOZ: {
      code: 'MOZ', project: 'Mozambique 400 kV Transmission Line', projectCode: 'MZ-400', kv: '400 kV',
      name: 'Transrail Lighting Ltd – Mozambique Branch', site: 'Project store', city: 'Chimoio', country: 'Mozambique',
      coo: NONPREF, inspection: null, poPrefix: 'MZ400/DI/',
    },
    NGA: {
      code: 'NGA', project: 'Nigeria 330 kV Transmission Line', projectCode: 'NG-330', kv: '330 kV',
      name: 'Transrail Lighting Ltd – Nigeria Project Office', site: 'Project store', city: 'Abuja', country: 'Nigeria',
      coo: NONPREF, inspection: { label: 'SONCAP Product Certificate', prefix: 'SONCAP-PC-' }, poPrefix: 'NG330/DI/',
    },
    CMR: {
      code: 'CMR', project: 'Cameroon 225 kV Transmission Line', projectCode: 'CM-225', kv: '225 kV',
      name: 'Transrail Lighting Ltd – Cameroon Branch', site: 'Project store', city: 'Yaoundé', country: 'Cameroon',
      coo: NONPREF, inspection: null, poPrefix: 'CM225/DI/',
    },
    NER: {
      code: 'NER', project: 'Niger 330 kV Transmission Line', projectCode: 'NE-330', kv: '330 kV',
      name: 'Transrail Lighting Ltd – Niger Branch', site: 'Project store', city: 'Niamey', country: 'Niger',
      coo: NONPREF, inspection: null, poPrefix: 'NE330/DI/',
    },
    ZMB: {
      code: 'ZMB', project: 'Lusaka Road & Street Lighting', projectCode: 'ZM-LTG', kv: '',
      name: 'Transrail Lighting Ltd – Zambia Branch', site: 'Project store', city: 'Lusaka', country: 'Zambia',
      coo: NONPREF, inspection: null, poPrefix: 'ZMLTG/DI/',
    },
    BGD: {
      code: 'BGD', project: 'Bangladesh 400 kV Transmission Line', projectCode: 'BD-400', kv: '400 kV',
      name: 'Transrail Lighting Ltd – Bangladesh Branch', site: 'Project store', city: 'Jashore', country: 'Bangladesh',
      coo: 'SAFTA', inspection: null, poPrefix: 'BD400/DI/',
    },
    QAT: {
      code: 'QAT', project: 'Qatar Sports & Decorative Lighting', projectCode: 'QA-LTG', kv: '',
      name: 'Transrail Lighting Ltd – Qatar Branch', site: 'Site store', city: 'Doha', country: 'Qatar',
      coo: NONPREF, inspection: null, poPrefix: 'QALTG/DI/',
    },
    OMN: {
      code: 'OMN', project: 'Oman 400 kV Transmission Line', projectCode: 'OM-400', kv: '400 kV',
      name: 'Transrail Lighting Ltd – Oman Branch', site: 'Project store', city: 'Ibri', country: 'Oman',
      coo: NONPREF, inspection: { label: "Pre-dispatch inspection certificate (Employer's Engineer)", prefix: 'PDI/OM/' }, poPrefix: 'OM400/DI/',
    },
    CHL: {
      code: 'CHL', project: 'Conductor Supply – Chile 220 kV', projectCode: 'CL-220', kv: '220 kV',
      name: 'Austral Líneas de Transmisión SpA', site: 'Contractor yard', city: 'Copiapó', country: 'Chile',
      coo: 'India–Chile PTA', inspection: { label: 'Third-party inspection certificate (buyer)', prefix: 'TPI/CL/' }, poPrefix: 'OC-', poDigits: 6,
    },
    NIC: {
      code: 'NIC', project: 'Nicaragua 230 kV Transmission Line', projectCode: 'NI-230', kv: '230 kV',
      name: 'Transrail Lighting Ltd – Nicaragua Branch', site: 'Project store', city: 'Managua', country: 'Nicaragua',
      coo: NONPREF, inspection: { label: "Pre-dispatch inspection certificate (Employer's Engineer)", prefix: 'PDI/NI/' }, poPrefix: 'NI230/DI/',
    },
    POL: {
      code: 'POL', project: 'HTLS Conductor Supply – Poland', projectCode: 'PL-HTLS', kv: '',
      name: 'Baltic Grid Contracting Sp. z o.o.', site: 'Contractor yard', city: 'Gdańsk', country: 'Poland',
      coo: null, inspection: { label: 'Third-party inspection certificate (buyer)', prefix: 'TPI/PL/' }, poPrefix: '4500', poDigits: 6,
    },
  };

  /** Export catalogue. kg / cbm are per package. `{kv}` is replaced by the project voltage. */
  const products = {
    towers: { desc: 'Galvanised lattice tower members – {kv} towers', hs: '7308.20', pkg: 'bundles', kg: 1800, cbm: 1.3 },
    stubs: { desc: 'Tower stubs, cleats & stub-setting templates (HDG)', hs: '7308.20', pkg: 'bundles', kg: 1450, cbm: 1.1 },
    acsr: { desc: 'ACSR conductor on steel drums', hs: '7614.10', pkg: 'drums', kg: 2650, cbm: 3.9 },
    aaac: { desc: 'AAAC conductor on steel drums', hs: '7614.90', pkg: 'drums', kg: 2100, cbm: 3.6 },
    htls: { desc: 'HTLS (high-temperature low-sag) conductor on steel drums', hs: '7614.10', pkg: 'drums', kg: 2300, cbm: 3.9 },
    monopoles: { desc: 'Galvanised steel transmission monopoles (sectional)', hs: '7308.20', pkg: 'sections', kg: 2400, cbm: 6.0 },
    highMasts: { desc: 'High mast lighting poles (30 m) with lantern carriages', hs: '7308.90', pkg: 'sections', kg: 1150, cbm: 4.6 },
    streetPoles: { desc: 'Octagonal galvanised street-lighting poles', hs: '7308.90', pkg: 'bundles', kg: 880, cbm: 2.3 },
    decoPoles: { desc: 'Decorative lighting poles & brackets (powder-coated)', hs: '7308.90', pkg: 'crates', kg: 640, cbm: 2.6 },
    hardware: { desc: 'Conductor hardware fittings & accessories', hs: '7616.99', pkg: 'wooden boxes', kg: 320, cbm: 0.45 },
    insulators: { desc: 'Composite long-rod insulators – {kv}', hs: '8546.90', pkg: 'crates', kg: 410, cbm: 1.6 },
    bolts: { desc: 'Tower bolts, nuts & spring washers (HDG)', hs: '7318.15', pkg: 'wooden boxes', kg: 480, cbm: 0.3 },
    luminaires: { desc: 'LED street-light & flood-light luminaires', hs: '9405.42', pkg: 'pallets', kg: 380, cbm: 1.4 },
    // light, urgent consignments by air
    dampersAir: { desc: 'Spacer dampers & vibration dampers', hs: '7616.99', pkg: 'boxes', kg: 46, cbm: 0.12 },
    boltsAir: { desc: 'Tower bolts & nuts – shortfall supply', hs: '7318.15', pkg: 'boxes', kg: 40, cbm: 0.03 },
    luminairesAir: { desc: 'LED luminaires & drivers', hs: '9405.42', pkg: 'cartons', kg: 22, cbm: 0.09 },
    controlsAir: { desc: 'Lighting control panels & astronomical timers', hs: '8537.10', pkg: 'cartons', kg: 28, cbm: 0.1 },
  };

  /** Trade lanes: consignee + mode + routing. Transit days are planned values.
   *  boxes    — FCL containers per shipment [min, max] (history generator)
   *  viaFrac  — share of the sea transit before the transshipment call
   *  toAirport — days by road from the plant to the airport of departure */
  const lanes = {
    // ---- Sea FCL ----
    'KEN-TWR': { cust: 'KEN', mode: 'FCL', plant: 'DEOLI', pol: 'INNSA', pod: 'KEMBA', via: [], carrier: 'MSC', transit: 14, lastMile: 6, inco: 'CIF', products: ['towers', 'stubs'], ctype: '20GP', boxes: [2, 3], voy: 'W' },
    'KEN-CND': { cust: 'KEN', mode: 'FCL', plant: 'SIL_COND', pol: 'INNSA', pod: 'KEMBA', via: [], carrier: 'PIL', transit: 15, lastMile: 6, inco: 'CIF', products: ['acsr'], ctype: '40GP', boxes: [1, 2], voy: 'W' },
    'TZA-TWR': { cust: 'TZA', mode: 'FCL', plant: 'BUTIBORI', pol: 'INNSA', pod: 'TZDAR', via: [], carrier: 'MSC', transit: 16, lastMile: 8, inco: 'CIF', products: ['towers', 'stubs'], ctype: '20GP', boxes: [2, 3], voy: 'W' },
    'TZA-CND': { cust: 'TZA', mode: 'FCL', plant: 'SIL_COND', pol: 'INNSA', pod: 'TZDAR', via: [], carrier: 'PIL', transit: 16, lastMile: 8, inco: 'CIF', products: ['acsr'], ctype: '40GP', boxes: [1, 2], voy: 'W' },
    'MOZ-TWR': { cust: 'MOZ', mode: 'FCL', plant: 'VADODARA', pol: 'INMUN', pod: 'MZBEW', via: ['MUPLU'], viaFrac: 0.5, carrier: 'MSC', transit: 20, lastMile: 4, inco: 'CIF', products: ['towers'], ctype: '20GP', boxes: [2, 3], voy: 'W' },
    'NGA-TWR': { cust: 'NGA', mode: 'FCL', plant: 'DEOLI', pol: 'INNSA', pod: 'NGAPP', via: ['TGLFW'], viaFrac: 0.85, carrier: 'MSC', transit: 30, lastMile: 9, inco: 'CIF', products: ['towers', 'stubs'], ctype: '20GP', boxes: [2, 3], voy: 'W' },
    'CMR-CND': { cust: 'CMR', mode: 'FCL', plant: 'SIL_COND', pol: 'INNSA', pod: 'CMKBI', via: [], carrier: 'CMA', transit: 25, lastMile: 5, inco: 'CIF', products: ['acsr', 'aaac'], ctype: '40GP', boxes: [1, 2], voy: 'W' },
    'NER-TWR': { cust: 'NER', mode: 'FCL', plant: 'BUTIBORI', pol: 'INNSA', pod: 'BJCOO', via: ['TGLFW'], viaFrac: 0.85, carrier: 'MSC', transit: 30, lastMile: 14, inco: 'CIF', products: ['towers'], ctype: '20GP', boxes: [2, 3], voy: 'W' },
    'ZMB-POL': { cust: 'ZMB', mode: 'FCL', plant: 'SIL_POLE', pol: 'INNSA', pod: 'TZDAR', via: [], carrier: 'MAERSK', transit: 17, lastMile: 12, inco: 'CIF', products: ['highMasts', 'streetPoles'], ctype: '40HC', boxes: [1, 2], voy: 'W' },
    'BGD-CND': { cust: 'BGD', mode: 'FCL', plant: 'SIL_COND', pol: 'INNSA', pod: 'BDCGP', via: ['LKCMB'], viaFrac: 0.3, carrier: 'MAERSK', transit: 15, lastMile: 6, inco: 'CIF', products: ['acsr'], ctype: '40GP', boxes: [1, 2], voy: 'E' },
    'QAT-POL': { cust: 'QAT', mode: 'FCL', plant: 'SIL_POLE', pol: 'INNSA', pod: 'QAHMD', via: [], carrier: 'MAERSK', transit: 5, lastMile: 4, inco: 'CIF', products: ['decoPoles', 'highMasts'], ctype: '40HC', boxes: [1, 2], voy: 'W' },
    'OMN-TWR': { cust: 'OMN', mode: 'FCL', plant: 'VADODARA', pol: 'INMUN', pod: 'OMSOH', via: [], carrier: 'MAERSK', transit: 5, lastMile: 4, inco: 'CFR', products: ['towers', 'stubs'], ctype: '20GP', boxes: [1, 3], voy: 'W' },
    'CHL-CND': { cust: 'CHL', mode: 'FCL', plant: 'SIL_COND', pol: 'INNSA', pod: 'CLSAI', via: ['KRPUS'], viaFrac: 0.42, carrier: 'ONE', transit: 50, lastMile: 5, inco: 'CIF', products: ['aaac'], ctype: '40GP', boxes: [2, 3], voy: 'E' },
    'NIC-TWR': { cust: 'NIC', mode: 'FCL', plant: 'DEOLI', pol: 'INNSA', pod: 'NICIO', via: ['PABLB'], viaFrac: 0.88, carrier: 'CMA', transit: 40, lastMile: 4, inco: 'CIF', products: ['towers'], ctype: '20GP', boxes: [2, 3], voy: 'W' },
    'POL-CND': { cust: 'POL', mode: 'FCL', plant: 'SIL_COND', pol: 'INNSA', pod: 'PLGDN', via: [], carrier: 'MAERSK', transit: 30, lastMile: 3, inco: 'CIF', products: ['htls'], ctype: '40GP', boxes: [1, 2], voy: 'W' },
    // ---- Sea LCL ----
    'KEN-LCL': { cust: 'KEN', mode: 'LCL', plant: 'BUTIBORI', pol: 'INNSA', pod: 'KEMBA', via: [], carrier: 'MSC', transit: 16, lastMile: 6, inco: 'CIF', products: ['hardware', 'insulators', 'bolts'], voy: 'W' },
    'NGA-LCL': { cust: 'NGA', mode: 'LCL', plant: 'BUTIBORI', pol: 'INNSA', pod: 'NGAPP', via: [], carrier: 'CMA', transit: 26, lastMile: 9, inco: 'CIF', products: ['bolts', 'hardware'], voy: 'W' },
    'MOZ-LCL': { cust: 'MOZ', mode: 'LCL', plant: 'BUTIBORI', pol: 'INNSA', pod: 'MZBEW', via: ['MUPLU'], viaFrac: 0.55, carrier: 'MSC', transit: 13, lastMile: 4, inco: 'CIF', products: ['insulators', 'hardware'], voy: 'W' },
    'QAT-LCL': { cust: 'QAT', mode: 'LCL', plant: 'SIL_POLE', pol: 'INNSA', pod: 'QAHMD', via: [], carrier: 'MAERSK', transit: 6, lastMile: 5, inco: 'CIF', products: ['luminaires'], voy: 'W' },
    'OMN-LCL': { cust: 'OMN', mode: 'LCL', plant: 'BUTIBORI', pol: 'INNSA', pod: 'OMSOH', via: [], carrier: 'MAERSK', transit: 6, lastMile: 4, inco: 'CFR', products: ['insulators', 'hardware'], voy: 'W' },
    // ---- Air ----
    'KEN-AIR': { cust: 'KEN', mode: 'AIR', plant: 'SIL_COND', pol: 'BOM', pod: 'NBO', via: [], carrier: 'KQ', transit: 1, lastMile: 2, inco: 'CIP', products: ['dampersAir'], flights: ['KQ 0203'] },
    'TZA-AIR': { cust: 'TZA', mode: 'AIR', plant: 'SIL_COND', pol: 'BOM', pod: 'DAR', via: ['DOH'], carrier: 'QR', transit: 2, lastMile: 2, inco: 'CIP', products: ['dampersAir'], flights: ['QR 0557', 'QR 1349'] },
    'NGA-AIR': { cust: 'NGA', mode: 'AIR', plant: 'BUTIBORI', pol: 'BOM', pod: 'ABV', via: ['ADD'], carrier: 'ET', transit: 1, lastMile: 2, inco: 'CIP', products: ['boltsAir'], flights: ['ET 0641', 'ET 0911'], toAirport: 1 },
    'QAT-AIR': { cust: 'QAT', mode: 'AIR', plant: 'SIL_POLE', pol: 'BOM', pod: 'DOH', via: [], carrier: 'QR', transit: 1, lastMile: 2, inco: 'CIP', products: ['luminairesAir', 'controlsAir'], flights: ['QR 0557'] },
    'ZMB-AIR': { cust: 'ZMB', mode: 'AIR', plant: 'SIL_POLE', pol: 'BOM', pod: 'LUN', via: ['DXB'], carrier: 'EK', transit: 2, lastMile: 2, inco: 'CIP', products: ['luminairesAir', 'controlsAir'], flights: ['EK 0505', 'EK 0713'] },
    // ---- Road (India – Bangladesh) ----
    'BGD-RDT': { cust: 'BGD', mode: 'ROAD', plant: 'DEOLI', exitBorder: 'PETRAPOLE', entryBorder: 'BENAPOLE', carrier: 'VHH', transit: 5, lastMile: 2, inco: 'DAP', products: ['towers', 'stubs'], truck: '40 ft multi-axle trailer' },
    'BGD-RDC': { cust: 'BGD', mode: 'ROAD', plant: 'SIL_COND', exitBorder: 'PETRAPOLE', entryBorder: 'BENAPOLE', carrier: 'KTS', transit: 5, lastMile: 2, inco: 'DAP', products: ['acsr'], truck: '40 ft multi-axle trailer' },
  };

  /** Container specs for validation and display. */
  const containerTypes = {
    '20GP': { label: "20' General Purpose", maxPayload: 28200, capacity: 33 },
    '40GP': { label: "40' General Purpose", maxPayload: 26700, capacity: 67 },
    '40HC': { label: "40' High Cube", maxPayload: 26500, capacity: 76 },
  };

  /** Payload limit for one road trailer (kg). */
  const TRUCK_PAYLOAD = 25000;

  App.master = { places, carriers, customers, products, lanes, containerTypes, TRUCK_PAYLOAD };
})(window.App);
