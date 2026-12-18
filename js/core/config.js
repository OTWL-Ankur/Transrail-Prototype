/* ==========================================================================
   config.js — brand, reference lists and display metadata
   Change the portal / company names here; everything else reads from this.
   ========================================================================== */
window.App = window.App || {};

(function (App) {
  'use strict';

  const brand = {
    // Client (exporter) — the portal is branded for the client
    clientName: 'Transrail Lighting Limited',
    clientShort: 'Transrail',
    clientLegal: 'Transrail Lighting Ltd.',
    clientOffice: 'Fortune 2000, Bandra Kurla Complex, Mumbai 400 051',
    logo: 'assets/img/transrail-logo-white.png', // white wordmark, used on dark backgrounds
    mark: 'assets/img/transrail-mark.png',       // square icon, used when the sidebar is collapsed
    portalName: 'Transrail Export Logistics',
    portalTagline: 'Export Shipment Portal',
    // Freight forwarder operating the portal (change to your own company details)
    forwarderName: 'Ocean Transworld Logistics Pvt. Ltd.',
    forwarderShort: 'Ocean Transworld',
    forwarderCode: 'OTL', // prefix for house B/L, house AWB and forwarder job references
    // Signed-in portal account
    user: { id: 'transrail.exports', name: 'Export Logistics', role: 'Transrail Lighting Ltd.', initials: 'EL' },
  };

  /** Browser storage keys */
  const storage = {
    state: 'trl-portal-state-v1',
    ui: 'trl-portal-ui-v1',
    session: 'trl-portal-session',
  };

  /** Operational statuses in workflow order, then exception statuses. */
  const STATUSES = [
    'Booking Confirmed', 'Cargo Picked Up', 'At Origin', 'In Transit', 'At Transshipment',
    'Arrived at Destination', 'Customs Clearance', 'Out for Delivery', 'Delivered',
    'Delayed', 'On Hold',
  ];
  const EXCEPTION_STATUSES = ['Delayed', 'On Hold'];
  const STATUS_TONE = {
    'Booking Confirmed': 'slate',
    'Cargo Picked Up': 'indigo',
    'At Origin': 'cyan',
    'In Transit': 'blue',
    'At Transshipment': 'violet',
    'Arrived at Destination': 'teal',
    'Customs Clearance': 'amber',
    'Out for Delivery': 'blue',
    'Delivered': 'green',
    'Delayed': 'red',
    'On Hold': 'orange',
  };

  /** Status groups used by KPI cards and drill-downs. */
  const STATUS_GROUPS = {
    'in-transit': { label: 'In Transit (incl. transshipment)', stages: ['In Transit', 'At Transshipment'] },
    'at-port': { label: 'At Port / Airport / Border', stages: ['At Origin', 'Arrived at Destination', 'Customs Clearance'] },
  };

  const MODES = {
    FCL: { code: 'FCL', label: 'Sea FCL', long: 'Sea Freight – FCL', icon: 'container', family: 'SEA' },
    LCL: { code: 'LCL', label: 'Sea LCL', long: 'Sea Freight – LCL', icon: 'boxes', family: 'SEA' },
    AIR: { code: 'AIR', label: 'Air', long: 'Air Freight', icon: 'plane', family: 'AIR' },
    ROAD: { code: 'ROAD', label: 'Road', long: 'Road Freight', icon: 'truck', family: 'ROAD' },
  };
  const MODE_ORDER = ['FCL', 'LCL', 'AIR', 'ROAD'];
  /** Chart colour follows the entity (fixed order, validated default palette). */
  const MODE_COLOR = { FCL: 'var(--series-1)', LCL: 'var(--series-2)', AIR: 'var(--series-3)', ROAD: 'var(--series-4)' };

  const DOC_TYPES = [
    { code: 'CI', name: 'Commercial Invoice' },
    { code: 'PL', name: 'Packing List' },
    { code: 'SB', name: 'Shipping Bill / Export Declaration' },
    { code: 'INSP', name: 'Inspection Certificate' },
    { code: 'INS', name: 'Insurance Certificate' },
    { code: 'DBL', name: 'Draft Bill of Lading' },
    { code: 'BL', name: 'Bill of Lading' },
    { code: 'AWB', name: 'Air Waybill' },
    { code: 'COO', name: 'Certificate of Origin' },
    { code: 'OTH', name: 'Other Documents' },
    { code: 'CCD', name: 'Customs Clearance Documents' },
    { code: 'DO', name: 'Delivery Order' },
    { code: 'POD', name: 'Proof of Delivery' },
  ];
  const DOC_TYPE_NAME = Object.fromEntries(DOC_TYPES.map((d) => [d.code, d.name]));

  const DOC_STATUSES = ['Available', 'Pending', 'Missing', 'Under Review', 'Reviewed', 'Rejected', 'Not Required'];
  const DOC_STATUS_TONE = {
    'Available': 'green', 'Reviewed': 'teal', 'Under Review': 'blue',
    'Pending': 'amber', 'Missing': 'red', 'Rejected': 'red', 'Not Required': 'slate',
  };
  /** Buckets used for completion: on file vs outstanding. */
  const DOC_RECEIVED = ['Available', 'Reviewed', 'Under Review'];
  const DOC_OUTSTANDING = ['Pending', 'Missing', 'Rejected'];

  const ALERT_CATEGORIES = ['Shipment Delay', 'Documentation', 'Customs', 'Container & Port', 'Other Exception'];
  const SEVERITIES = ['Critical', 'High', 'Medium', 'Low'];
  const SEVERITY_RANK = { Critical: 0, High: 1, Medium: 2, Low: 3 };
  const ALERT_STATUSES = ['Open', 'Acknowledged', 'In Progress', 'Resolved', 'Closed'];
  const ALERT_UNRESOLVED = ['Open', 'Acknowledged', 'In Progress'];
  const ALERT_STATUS_TONE = {
    'Open': 'red', 'Acknowledged': 'amber', 'In Progress': 'blue', 'Resolved': 'green', 'Closed': 'slate',
  };

  const DELAY_REASONS = [
    'Vessel Schedule Changes', 'Port Congestion', 'Customs Clearance', 'Weather',
    'Documentation', 'Airline Schedule Changes', 'Inland Transportation', 'Other',
  ];

  App.config = {
    brand, storage,
    STATUSES, EXCEPTION_STATUSES, STATUS_TONE, STATUS_GROUPS,
    MODES, MODE_ORDER, MODE_COLOR,
    DOC_TYPES, DOC_TYPE_NAME, DOC_STATUSES, DOC_STATUS_TONE, DOC_RECEIVED, DOC_OUTSTANDING,
    ALERT_CATEGORIES, SEVERITIES, SEVERITY_RANK, ALERT_STATUSES, ALERT_UNRESOLVED, ALERT_STATUS_TONE,
    DELAY_REASONS,
  };
})(window.App);
