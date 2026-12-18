# Transrail Export Logistics — Shipment Portal

A client portal for **Transrail Lighting Limited**, run by its freight forwarder. Transrail's logistics team uses it to follow export shipments from the plants to overseas project sites. The portal covers tracking milestones, documents, exceptions and reports.

> **Build stage 6 of 7**: sign-in, Dashboard, Shipments, Shipment details, Documents, Alerts and Reports.
> Stage 7 is end-to-end QA and polish. These show the same records with the same filters, so every link works. Each is replaced by its full module in a later stage (see [Build stages](#build-stages)).

## Launch

Open `index.html` in a current browser: Chrome, Edge, Firefox or Safari.

- Opening it straight from disk (`file://`) works. There is no build step, no server and no internet connection needed.
- Optionally, serve the folder with any static server, e.g. `npx serve .`.

### Sign in

The portal always opens on the **sign-in screen**. The user ID and password are pre-filled, so clicking **Sign in** opens the Dashboard. Any non-empty user ID and password are accepted.

- The sign-in lasts for the browser tab. Refreshing keeps you signed in; a new tab or browser session starts at sign-in again.
- **Sign out** is in the account menu (top right). It returns to the sign-in screen.
- **Forgot password?** shows the reset message and a *Send reset link* confirmation.
- The eye icon shows or hides the password.

## What works so far

**Branding**
- Transrail logo and colours: blue `#213f99` and orange `#f4811f`, taken from transrail.in.
- The forwarder's name appears in the sidebar and on the sign-in screen.

**Header**
- Page title, global search, today's date, notifications and the account menu.
- **Global search** by shipment ID, project, consignee, container, DI/PO number, invoice, B/L, AWB or booking reference:
  - Results appear as you type; ↑/↓ to move, Enter to open.
  - Press `/` to focus the search box.
- **Notifications**: the bell shows the unread count, and each notification opens its alert. *Mark all as read* is available.
- **Account menu**: user details, *Restore default data* and *Sign out*.

**Sidebar**
- Dashboard, Shipments, Documents, Alerts & Exceptions, Reports & Analytics, each with a live count.
- It can be collapsed. On phones it becomes a slide-out menu.

**Dashboard**
- **Filters** apply to everything below them:
  - date range: presets or a custom range
  - transport mode
  - destination country
  - shipment status
- **Seven KPI cards**: Total Active, In Transit, At Port, Delivered This Month, Delayed, Documents Pending and Open Alerts.
  - Each one opens the matching filtered list and keeps the dashboard's filters.
  - On wide screens (1760 px and up) they sit in one row.
  - On laptop screens they form two full rows: four shipment-status cards above three attention cards.
- **Shipment trends**: total, delivered and delayed per month, over 3, 6 or 12 months.
- **Mode distribution**: Sea FCL, Sea LCL, Air and Road.
- **Status overview** across all 11 statuses. Clicking a bar opens those shipments.
- **Top 5 operational alerts** and **recent shipment activity** (by project). Rows are clickable.
- Every chart has a hover tooltip and a table view (the grid icon).

**Shipments list** (sidebar → Shipments)
- Opens on **Active** shipments. **Delivered** and **All** are one click away, and each shows its count under the other filters.
- **Search** across shipment ID, project, consignee, DI/PO, invoice, container and seal numbers, B/L, AWB, booking reference, vehicle and LR number, cargo and places. Several words narrow the result, e.g. `kenya tower`.
- **Filters:**
  - date range, applied to any activity, booking date, ETD, ETA or delivery date (*Next 7 / 30 days* appear for ETD and ETA)
  - status, mode, origin plant, destination country and project
  - **Delayed** (behind plan, or delivered late) and **Documents pending**
  - **Clear filters**
- **Columns:** Shipment ID, Project / Consignee, DI / PO No., Commercial Invoice, Mode, Origin, Destination, Transport Ref. (container / AWB / vehicle), ETD, ETA, Status, Alerts, Last Updated and Actions.
  - The table shows as many columns as fit the screen; the rest step aside in a fixed order. **Columns** lists them and can show, hide or show all.
- **Sorting:** click a column header to sort; click again to reverse.
- **Paging:** 10, 25, 50 or 100 rows per page.
- **Export CSV:** every row of the current result (all pages), 35 fields, opens directly in Excel.
- **Row actions:** **View**, plus a menu to open documents or alerts for that shipment, copy the container / AWB / vehicle reference, or download a one-shipment summary CSV.
- **Alert indicator:** shows the number of open alerts, coloured by the highest severity, and opens them.
- Clicking a row opens the shipment.
- Filters are kept in the address, so **Back** returns to the same filtered list, and dashboard cards and charts land here pre-filtered.
- On phones every shipment becomes a card.

**Shipment details** (click any shipment)
- **Header:** shipment ID, status, delay, project and consignee.
  - Buttons for documents, alerts, copying the reference and downloading a summary CSV.
  - A route strip showing where the cargo is now.
  - Key facts: current location, ETD, ETA, delivery, transport reference and last update.
  - A banner when the shipment is on hold or delayed.
- **Overview:** general information, cargo information, and a documents & open-alerts summary.
  - Alongside them, the **Shipment stages** timeline: "N of M stages recorded" with a progress bar.
  - Each stage shows **Recorded**, **In progress**, **Overdue** (with days overdue), **Delayed** or **Not yet recorded**, plus its date and location.
- **Tracking:** the full timeline, with planned, estimated or actual date and the delay for every stage.
- **Dates:** pickup, planned and actual ETD, planned, revised and actual ETA, and planned, estimated and actual delivery.
  - Shows ETA changes and every schedule change with its reason.
- **Cargo & Containers:**
  - sea: each container's number, type, seal, status, weights, CBM, location and last update
  - air: AWB, airline, flights and chargeable weight
  - road: vehicle, transporter, LR and borders
- **Route:** a visual route (origin → port of loading → transshipment → port of discharge → final destination), plus vessel, voyage, flight, carrier, B/L numbers and current location.
- **History:** the activity log, grouped by day, filterable by milestones, schedule changes, documents, alerts and updates.
- The open tab is kept in the address (`?tab=dates`), so Back and shared links reopen the same tab.

**Documents** (sidebar → Documents) — organised by shipment
- **Summary tiles:** Needed now, Requests from the forwarder, Waiting for your review, and Checklist completion. Each opens the matching list.
- **By shipment** (Needs action / Active / Delivered / All): each shipment shows its checklist progress and what is needed — *to upload*, *to review* or *with Ocean Transworld*. Click a shipment to open its documents.
- **All documents:** every individual file, with search, type and status filters, preview and download.

**A shipment's documents page**
- **Requests from Ocean Transworld:** document alerts and documents needed now, one card per document.
  - Each card shows the reason, the due date and the linked alerts.
  - Action buttons: *Upload now*, *Upload corrected file* or *Review document*.
- **Document checklist** (All / Needs action / On file):
  - **Your documents** (invoice, packing list, inspection, insurance, origin): upload or replace, view, download.
  - **From Ocean Transworld** (shipping bill, B/L, AWB, LR, customs, delivery order, POD): view, download, *Mark reviewed*, or *Request correction* with a note.
  - Documents not needed for this shipment are listed separately.
- **Upload:** choose the document (or *Other document*), drop a PDF, JPG or PNG (up to 10 MB), and optionally add a number and note.
  - The document becomes *Under Review*, and related forwarder alerts are resolved.
  - The upload appears in the shipment history.
- **Preview:** the actual uploaded file, or a formatted copy of the document, with details, requirement, remarks and full version history. Every version can be downloaded as a PDF.
- Uploads, reviews and correction requests are saved in this browser. Files up to 1.2 MB are kept for preview; larger files keep their details only.

**Alerts & Exceptions** (sidebar → Alerts & Exceptions)
- **Summary tiles:** Critical open, Not yet acknowledged, In progress, and Resolved in the last 7 days. Each filters the list.
- **Views:** Open (Open, Acknowledged and In Progress), Resolved, Closed and All, each with a count.
- **Search and filters:** severity, category, alert type, status, project and date raised. Filters from the dashboard and from a shipment carry over.
- **Table:** Alert ID, Alert type & description, Severity, Shipment, **Project**, Alert date, Status / Responsible party and Actions.
  - Critical open alerts are marked in red.
  - New alerts carry a *New* tag.
  - One click moves an alert to its next status (*Acknowledge*, *Start*, *Resolve*, *Close* or *Reopen*).
  - Sortable columns and CSV export.
- **Alert details:**
  - A status tracker: Open → Acknowledged → In Progress → Resolved → Closed.
  - Action buttons: Acknowledge, Mark in progress, Mark resolved, Close alert and Reopen alert, each with an optional note.
  - Description, reason, potential operational impact and required action.
  - The related shipment, with links to its tracking and documents, plus the shipment document the alert concerns.
  - Other alerts on the same shipment, and the full status history.
- Status changes are saved in this browser and update the dashboard, the notification bell, the sidebar count and the shipment pages straight away.

**Reports & Analytics** (sidebar → Reports & Analytics)
- **Filters**, shared by all three tabs: date range (default *Last 12 months*), destination, mode, project and shipment status. Also *Clear filters*, *Export CSV* (the current tab, in sections) and *Print* (report only, A4 landscape).
- **Executive Performance:**
  - Headline figures: shipments, on-time delivery (against a 90% target), average transit, delayed shipments, open exceptions and document completion.
  - Auto-written **key insights**.
  - Monthly volume (booked and delivered), shipments by mode, on-time trend, top delay reasons, shipments by destination, and a shipment summary by mode.
- **Delivery & Transit:**
  - On-time delivery by month and by destination (green, amber or red against the target).
  - Planned vs actual transit by mode and by destination.
  - Delayed shipments by month, the delay reason breakdown (all 8 reasons), delays by mode and destination, and the latest late deliveries.
- **Trade Lanes & Carriers:**
  - **Ocean Transworld service performance**: on-time delivery, average transit, average delay, milestones on schedule, tracking updated within 48 h, document completion and operational exceptions.
  - A sortable **trade-lane** table (exit → entry point, destination, mode, carriers, on-time %, planned and actual transit, average delay, open alerts), with the best and weakest lanes flagged. Select a lane to open its shipments.
  - A **carrier** table, on-time by carrier, and shipments by destination port and by project.
- **Interactive:** charts show tooltips and have a table view; selecting a destination, mode or project bar filters every report.
- **Definitions:**
  - *On-time delivery* = delivered on or before the planned delivery date ÷ all delivered.
  - *Transit time* = departure to arrival at the port, airport or border, in days.

## Definitions used by the KPIs

| KPI | Counts |
|---|---|
| Total Active | Shipments not yet delivered |
| In Transit | Active shipments at sea, in the air, on the road or at transshipment |
| At Port | Active shipments at the origin or destination port, airport or border post, including those in customs clearance |
| Delivered This Month | Shipments delivered since the 1st of the current month |
| Delayed | Active shipments running behind their planned ETA or delivery date (includes shipments on hold) |
| Documents Pending | Outstanding documents (Pending, Missing or Rejected) needed for the shipment's current or next milestone, plus any already Missing or Rejected |
| Open Alerts | Alerts with status Open, Acknowledged or In Progress |

A delayed or on-hold shipment shows **Delayed** or **On Hold** as its status. It still counts in In Transit or At Port according to where it physically is.

## Shipment data

The records follow Transrail's published business profile.

**Origins**
- Tower plants at Deoli (Wardha), Butibori (Nagpur, which also holds the central store) and Vadodara.
- Conductor plant and Poles & Lighting plant at Silvassa.

**Cargo**
- Galvanised lattice tower members and stubs.
- ACSR, AAAC and HTLS conductor on drums.
- High masts, street and decorative poles, and LED luminaires.
- Hardware fittings, composite insulators and tower bolts.

**Destinations: transmission-line and lighting projects**
- Africa: Kenya, Tanzania, Mozambique, Nigeria, Cameroon, Niger and Zambia.
- Asia: Bangladesh, by sea and by road via Petrapole–Benapole.
- Middle East: Qatar and Oman.
- Latin America: Chile and Nicaragua.
- Europe: Poland.

**Documents and references**
- Destination-specific documents: KEBS/TBS PVoC certificates, SONCAP, SAFTA and India–Chile PTA certificates of origin, and pre-dispatch inspection certificates.
- Transrail export invoice series `TLL/EXP/<FY>/nnnn`.
- Dispatch instruction (DI) references per project.

| File | Contents |
|---|---|
| `js/core/config.js` | Client, forwarder and user names; statuses, modes, document types, alert categories |
| `js/data/master-data.js` | Plants, ports, airports, border posts, carriers, consignees and projects, products and trade lanes |
| `js/data/shipments-seed.js` | The 31 hand-written shipments (current pipeline and recent deliveries) and their 24 alerts |
| `js/data/builder.js` | Turns the seeds into full records (milestones, containers, documents, history, alerts). It also generates about 13 months of delivered shipments. |

**Before live use**
- Ports, airports, border posts, shipping lines and airlines are real.
- Project names are generic descriptions.
- The buyer names (Chile, Poland), vessel names, voyages and road transporters are placeholders to be replaced by live data when the portal is connected to the forwarder's systems.

**Dates always look current.** The records are written as of 18 Dec 2026, and each load moves every date forward by the days since then. Shipment IDs, invoice numbers and other references follow the shifted dates.

**Changes made in the portal** (for example notifications marked as read) are saved in the browser's localStorage. Nothing is sent anywhere.

**To change names**, edit `brand` in `js/core/config.js`. That covers the forwarder name and code, the client names, the signed-in user and the logo files.

## Restore default data

Use **Restore default data** in the account menu. It clears the changes saved in this browser. Alternatively, clear this site's localStorage in the browser.

## File structure

```
index.html              entry point; loads the CSS and scripts in order
assets/img/             Transrail logo (white wordmark) and square mark
css/
  base.css              design tokens (Transrail colours, type, spacing), reset, utilities
  layout.css            header, sidebar, account menu, responsive shell
  components.css        buttons, badges, forms, cards, KPI tiles, tables, popovers, modal, toasts
  charts.css            chart, tooltip and legend styles
  pages.css             page layouts (dashboard grid)
  login.css             sign-in screen
  detail.css            shipment details, stage timeline and document pages
js/
  core/                 utils, config, auth (session), store (data + saved changes), logic (filters, KPIs), router
  data/                 master data, shipment seeds, data builder
  components/           icons, UI helpers, charts (line, bars, segmented bar, table view)
  shell/shell.js        header, sidebar, search, notifications, account menu
  pages/login.js        sign-in screen
  pages/dashboard.js    Dashboard
  pages/shipments.js    Shipments list
  pages/shipment-detail.js Shipment details (overview, stage timeline, dates, cargo, route, history)
  pages/documents.js    Documents: shipment list, shipment documents, upload / preview / review dialogs
  pages/alerts.js       Alerts list and alert details with status actions
  pages/reports.js      Reports: executive, delivery & transit, trade lanes & carriers
  app.js                start-up: sign-in, then shell and routes
```

## Build stages

1. Sign-in, foundation, data layer and Dashboard ✓
2. Shipment listing: search, filters, sorting, pagination, CSV export ✓
3. Shipment details: overview, stage timeline, dates, containers and cargo, route, history ✓
4. Documents (by shipment): requests, checklist, upload/replace, preview, download, review, corrections, version history ✓
5. Alerts & exceptions: listing (with project), details, status actions with history ✓
6. **Reports & analytics: executive performance, delivery & transit, trade lanes & carriers; CSV export and print** ✓ ← current
7. End-to-end QA, responsive polish and the final README

## Limitations

- **No backend:** records are generated in the browser, and changes are stored only in that browser.
- **Front-end sign-in only:** any non-empty user ID and password are accepted. User and role management are out of scope.
- **Scope:** Dashboard, Shipments, Tracking, Documents, Alerts and Reports only. Booking, quotations, costs, invoices, payments, chat and user or company settings are out of scope.
