# Changelog — SD Dynamics V.10

Notable changes to SD Dynamics are documented here. Versions follow [Semantic Versioning](https://semver.org/); the format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

[⬇ Download the latest release](https://github.com/veeranki97/SD-Dynamics-V.10/releases/latest) · [📦 All releases](https://github.com/veeranki97/SD-Dynamics-V.10/releases) · [📖 User guide](_system/docs/USER_GUIDE.md)

---

## [v2.5.11] — 2026-12-23

Smart Title Case fix for all-caps names, universal unsaved-changes guard, single-window updater restart, and automatic tag-version stamping.

### Added

- **Universal Unsaved-Changes Guard (`UnsavedGuardModal.jsx`):** Mac-frosted **Keep editing / Discard & leave / Save draft / Save & leave** dialog wired into **Invoices, Purchase Orders, Work Orders, Receipts/Payments, Purchase Bills**, plus **App sidebar navigation, keyboard shortcuts, and window close (`beforeunload`)**.

### Fixed & Improved

- **Smart Title Case for All-Caps Names (`inputStandards.js`):** Converts pasted/typed all-caps names like `M/s GLOBAL COAL AND MINING PRIVATE LIMITED` → `M/s Global Coal and Mining Private Limited` while preserving real acronyms (`BHEL`, `NTPC`, `LLP`, `AMC`, etc.), and switches multi-line Address `<textarea>` fields to Title Case.
- **Unified Updater Endpoint & Release Check (`store.js`, `SettingsView.jsx`, `ControlPanel.jsx`, `server.js`):** Both Settings and Control Panel now launch the visible PowerShell updater via `cmd /c start`, show **"Updater Started"** instead of prematurely showing `100% — Completed`, and `/api/check-update` checks published GitHub Release tags with a `.zip` asset.
- **Single-Window Updater Restart (`update-windows.ps1`):** Closes stale Edge/Chrome `--app=http://127.0.0.1:<port>` windows before restarting so updates no longer leave an old window open alongside the new one. Also adds `$ProgressPreference = 'SilentlyContinue'` for faster downloads.
- **Automatic Release Version Stamping (`.github/workflows/release-update-zip.yml`):** Stamps the staged `_system/package.json` version to match the Git tag automatically, preventing infinite "update available" loops when tagging a release.

---

## [v2.5.10] — 2026-12-22

Smart invoicing, in-document audit timeline, Windows system tray launcher, automated GitHub Releases, and zero double headers.

### Added

- **5-Tab `Customise Invoice` Modal with Live Preview (`CustomiseInvoiceModal.jsx`):** Upstream-inspired split modal (`Look & paper`, `Client`, `Items & totals`, `Details & tax`, `Terms & footer`) with real-time scaled `InvoicePreview` inside the Invoice Generator.
- **Smart Client & Vendor History Auto-Fill (`clientHistory.js`):** One-click **Auto-fill last client rate** in Invoices and **Auto-fill last PO rates** in Purchase Orders, pulling last-used rate, unit, HSN/SAC, and GST% from past documents.
- **In-Document Activity Timeline (`DocumentActivityTimeline.jsx`):** Collapsible ERPNext-style activity & audit trail embedded inside Invoices and Purchase Orders, backed by `/api/activity-logs` with Client/Vendor and Journal logging added in `store.js`.
- **Windows System Tray Launcher (`installer/SD-Dynamics.exe`):** Background `NotifyIcon` tray app with single-instance protection (reopens app window on double-click), right-click menu (`Open SD Dynamics`, `Open Backups Folder`, `Restart Server`, `Stop & Exit`).
- **Automated GitHub Release Workflow (`.github/workflows/release-update-zip.yml`):** Pushing any `v*` tag automatically builds `_system/dist`, packages `SD-Dynamics-<tag>-update.zip`, and attaches it to the GitHub Release for 1-click in-app updates.

### Fixed & Improved

- **Eliminated Remaining Double Headers:** Added `embedded` mode to `GeneralLedgerView`, `BankFeedView`, and `DataExportView` when rendered inside `FinancialBooksView`, `CashBookView`, and `ReportsView`.
- **Removed Duplicate Sidebar `Services` Entry:** Consolidated `Services` under **Master data → Services** (keeping the legacy `inventory` route alias intact).
- **Executive PDF Keep-Together Guards (`printSettings.js`):** Prevents Totals, Amount in Words, Bank Details / UPI QR, Terms, and Authorised Signatory blocks from splitting awkwardly across page breaks in Sai Durga/Boxed, Tally, and Modern/Minimal/Classic templates.
- **Safer Windows Updater Process Isolation (`update-windows.ps1`):** Stops only the `node.exe` and `SD-Dynamics.exe` instances belonging to this SD Dynamics install folder (never interfering with other local apps) and refreshes `SD-Dynamics.exe` safely.

---

## [v2.5.9] — 2026-12-22

In-app 1-click GitHub Release updater + production UI, isolation, and PDF fixes.

### Added

- **1-Click In-App Auto-Updater (`update-windows.ps1`):** Downloads `SD-Dynamics-vX.X.X-update.zip` from GitHub Releases, backs up `data/` to `Documents\SDDynamics Backups\`, stops the running server cleanly, applies updated code + pre-built `dist/` (never touching `data/` or unchanged `node_modules/`), and automatically restarts `SD-Dynamics.exe`.
- **Accessibility & UI Toggles (`AppearancePanel.jsx`):** High contrast, Bigger buttons & spacing, Reduce motion, and Always show focus ring.

### Fixed

- **Invoices `⋮` ActionMenu Clipping & Scroll:** Scrolling inside the menu no longer closes it; smart viewport positioning opens below or above based on available space with `maxHeight` and `Esc` support.
- **Invoices Horizontal Scrollbar:** Constrained `.invoice-list-scroll` (`max(280px, calc(100vh - 340px))`) so both scrollbars remain visible immediately.
- **Double Headers Eliminated:** Removed duplicate header banners in `Reports → Analytics` and `Financial Books → Cash & Bank` while preserving inline CSV/PDF exports.
- **Hardened Company Isolation:** Added `X-Company-Profile-Id` / `X-Company-Gstin` request headers, disabled stale fetch cache (`cache: 'no-store'`), clears Workbox `api-cache` on company switch, and safely maps legacy `active_profile`-tagged journals by GSTIN / primary company.
- **Round Off Order in Invoice PDFs:** Moved `Round Off` after GST / Cess / TCS / Invoice Discount (right before Grand Total, matching TallyPrime & Zoho Books).

---

## [v2.5.8] — 2026-12-22

Major ERP, accounting integrity, HRMS, macOS UI, performance, and Windows installer release covering all changes since `v2.5.5`.

### Added

- **Native Windows `.exe` Installer & Standalone Launcher (`installer/`):** `SD-Dynamics-Windows-Setup-2.5.8.exe` (Inno Setup 6) with native `SD-Dynamics.exe` launcher (no `.hta` popup, no black CMD window), embedded SD Dynamics icon, desktop & Start Menu shortcuts, Windows Apps & Features uninstaller (`UninstallDisplayIcon`), and bundled `*-windows.ps1` GitHub Release updater scripts. Live `_system/data/` is excluded so upgrades and uninstalls never overwrite business books.
- **Native `.xls` / `.xlsx` / `.csv` Importer (`excelImport.js`):** SheetJS-powered local importer for ICICI/HDFC/SBI/Axis bank statements (skips metadata/footer rows, converts Excel serial dates, extracts UTR/Ref) and multi-sheet GST Portal GSTR-2A / 2B / IMS workbooks (`B2B`, `B2BA`, `CDNR`, `CDNRA`, skipping `-Total` rows and handling Credit Notes).
- **IMS / GSTR-2A → One-Click Draft Purchase Bill:** Filing/IMS badges, Credit Note highlighting, and `+ Draft Bill` action on `portal_only` rows in GST Returns.
- **Bank Feed Auto-Matching & Short-Pay Split:** Duplicate-UTR guard, per-company saved keyword rules, multi-signal invoice/bill/expense scoring, and manual Map modal with **TDS Deducted / Bank Charges / Retention Held** split + live remaining-open/GST-holdback preview.
- **Unified ERPNext-Style Payment Entry (`VoucherEntryView.jsx`):** Receive (Customer), Pay (Vendor), and Internal Transfer modes with Bank/Cash account selection, TDS, bank charges, UTR/Ref, and multi-invoice FIFO allocation (Bank cash posting capped to `netCashAmt` to prevent over-debit/double-credit).
- **Party Groups (Multi-State GSTIN Roll-Up):** Optional `Parent Group` field on clients and consolidated Group Revenue / Paid / Outstanding AR table in Reports.
- **Premium CA Reports Hub (`CaReportsPanel.jsx`):** AP Aging (Vendor Payables), Retention & GST Holdback Tracker (with `GST?` badge), TDS Summary (Form 26AS Receivable & Form 26Q Payable), and Cash Flow Statement — all with **CSV / Excel (`.xlsx`) / PDF** exports (`downloadExcel` & `downloadTablePdf`).
- **Printable Accounting Voucher PDFs (`voucherPdf.js`):** Real-vector A4 PDF vouchers with amount in words, narration, and Prepared / Verified / Authorised signature lines from both General Ledger and Voucher Entry.
- **Unified WhatsApp PDF Share (`whatsappPdfShare.js`):** Shared helper wired into Dashboard, Clients, Invoice Editor, and Payment Reminders (native PDF attachment on mobile/PWA; 1-click download + copy caption + open WhatsApp Web on desktop).
- **HRMS Upgrades:** Multi-company isolation for employees/attendance/leave/payroll, balanced automatic **Payroll → GL journal posting** on month lock, **Bank NEFT salary payout CSV** export, `GL Posted ✓` status badge, and per-row **Payslip** button.
- **Appearance & UI Style Panel (`AppearancePanel.jsx`):** Light / Dark / Auto (System) theme mode, 8 working accent color palettes (`Blue`, `Indigo`, `Emerald`, `Purple`, `Cyan`, `Amber`, `Rose`, `Slate`), Font Size selector (`90% / 100% / 108% / 115%`), Normal / Compact (Tally) density, glass blur strength, and top progress bar toggle — placed side-by-side with Dashboard & App Theme Aesthetics.
- **Popup Blue Progress Bar (`ActionProgressModal.jsx`):** Upstream-style centered modal with animated blue progress bar for Update Software, Backup, Restore, and Move ZIP actions in Control Panel and Settings.
- **Native Backup Folder Picker:** Custom backup location persisted in `meta.backupFolder` with `GET /api/backup-folder`, `POST /api/backup-folder`, and native Windows `FolderBrowserDialog` (`/api/backup-folder/browse`), plus fixed `Open Folder` button.
- **Local AI-Driven Smart Insights & Shortcuts:** Offline `SmartInsightsStrip` on Dashboard (overdue chase, likely GST holdbacks, IMS draft bills, GSTR-1/3B due dates) and Tally/Zoho-style keyboard shortcuts (`Alt+I`, `Alt+V`, `Alt+B`, `Alt+G`, `Alt+R`, `Alt+H`).
- **Global Input Standards (`inputStandards.js`):** Windows spellcheck and smart capitalization rules across inputs.

### Fixed & Improved

- **Company Switching SQLite Isolation (Critical Fix):** Fixed singleton `writeJSON()` SQLite row-key bug in `server.js` where switching profiles inserted a row under the profile ID instead of overwriting `meta/active_profile`. All API reads (`bills`, `clients`, `products`, `expenses`, `recurring`, `receipts`, `purchases`, `workorders`, `purchaseorders`, `journals`, `costcenters`, `budgets`, `activity-logs`, `hrm`) now strictly isolate by active company profile, `dirCache` clears on switch, `businessKey` includes profile ID, and Cash Book opening balance is scoped per company.
- **Receipt Soft-Void & Reversal Vouchers (`RV/FY/###`):** Cancelling/deleting a receipt now preserves audit history via soft-void + linked reversing voucher & GL journal instead of hard-deleting bank cash entries.
- **Duplicate Client GSTIN Prevention & Enhanced Search:** Server returns `409 DUPLICATE_GSTIN` for duplicate client GSTINs; Client search now matches GSTIN, city, phone, email, PAN, code, and sites.
- **PDF Description Wrapping & Vector Quality:** Fixed description text wrapping in `printSettings.js` across templates so HSN columns are never overlapped.
- **macOS Glass UI & Zero Native Popups:** Redesigned `Toast.jsx` (frosted Notification Center banners with hover-to-pause & progress bar) and `ConfirmModal.jsx` (frosted sheet dialogs), replacing all 18 remaining browser-default `alert()` / `confirm()` / `prompt()` calls.
- **Financial Books Declutter & Drill-Down:** Grouped 14 wrapped tabs into 7 clean hubs, removed duplicate `Manual Journal` panel, and made Trial Balance / Balance Sheet rows clickable to open Account Ledger.
- **Brand Icons Fixed:** Replaced legacy `"B"` in `favicon.svg` with **SD** monogram, fixed `<link rel="icon">` paths in `index.html`, and regenerated all 5 PNG app/PWA icons from `sd-dynamics-logo.png`.
- **Startup & Caching Performance:** Lazy-loaded `InvoiceGenerator`, `HrmView`, `DataExportView`, `ActivityLogView`, and `DashboardChartSettings`; added `1y immutable` caching for `/assets/*` and `no-cache` for `index.html`; bumped `dirCache` TTL to 15s; fixed Vite `xlsx.mjs` import warning.
- **Repository Safety:** Updated `.gitignore` to exclude `_system/data/` and `installer/dist-exe/` so private business data and installer binaries are never committed; fixed `update-windows.ps1` path resolution inside `_system-scripts/`.

---

## [v2.5.5] — 2026-12-03

Latest published release. Includes ERP data exchange, accounting integrity, document lifecycle, PDF, and Windows workflow improvements.

### Added

- Bulk sales and purchase CSV templates, line-item exports, and grouped imports; imports skip existing document numbers and retain company ownership information.
- Vector-based PDF generation for invoice-list exports and sharing, plus a dedicated downloadable Purchase Order PDF. The invoice editor's standard PDF export continues to use its rendered preview layout.
- Offline restore scripts for Windows batch and PowerShell workflows, including a pre-restore data snapshot and SQLite re-import startup.
- Desktop shortcut creation for the Windows launcher.
- Missing system General Ledger accounts for UTGST, GST cess, and TCS, with idempotent account seeding for existing installations.

### Improved

- General Ledger posting now handles UTGST, cess, and TCS in their proper tax accounts, checks journals to the paise, rejects negative or materially unbalanced entries, and carries work-order, site, cost-centre, and party dimensions through postings.
- Cancelling or deleting an invoice reverses its active sales-ledger posting. Cancelled and deleted documents are excluded from GST tax tables while cancellation information remains available for document-series reporting.
- Invoice lifecycle safeguards: locked-period checks cover both old and new invoice dates; submitted financial invoices cannot be unlocked by client-supplied status; cancellation retains the document number for audit; quotations and estimates have clearer acceptance and conversion actions.
- Data export/import now covers work orders, journals, purchase orders, cost centres, accounts, and budgets in addition to existing collections. CSV sales and purchase tools are company-filtered.
- Invoice totals use paise-based money rounding to reduce floating-point drift. Counter resets are guarded when bills exist, audited, and support both counter-key formats.
- Print settings and dashboard chart preferences are restored from server metadata when the local app origin changes. SQLite migration now includes the root company profile.
- Windows start/stop workflows better handle PIN-protected health checks, changing ports, port conflicts, and server cleanup.
- Invoice, purchase-bill, and General Ledger PDFs have improved page continuation, wrapping, column spacing, and readable output. Purchase Orders offer separate Download PDF and browser-print actions.
- GSP forwarding uses an explicit host allowlist by default; logout rotates the session signing secret so prior durable sessions are revoked.

See the [v2.5.5 release](https://github.com/veeranki97/SD-Dynamics-V.10/releases/tag/v2.5.5) and [changes since v2.5.4](https://github.com/veeranki97/SD-Dynamics-V.10/compare/v2.5.4...v2.5.5).

## [v2.5.4] — 2026-11-24

### Security and maintenance

- Updated `fast-uri` and `serialize-javascript` in the release-template dependency tree; see the release and dependency-update pull requests for package details.

See the [v2.5.4 release](https://github.com/veeranki97/SD-Dynamics-V.10/releases/tag/v2.5.4).

## [v2.5.3] — 2026-11-02

Includes workflow and usability improvements across HRMS, cash book, and invoicing.

### Added

- HRMS leave requests for CL, SL, and EL, with approval/rejection actions and employee leave-balance updates on approval.
- Overtime-hour entry in attendance and overtime pay in payroll and wage-register calculations.
- Excel-compatible labour-register exports for Forms T, XVII, XXII, XX, XXI, XXIII, and XIII, with optional site filtering and statutory header details.
- Ariba SES follow-up task creation and tracking from an invoice action.

### Improved

- Cash Book summary cards, search, movement-type filters, and clearer Bank Ledger and Day Book views.
- Invoice line-item reordering by drag and drop, amount-in-words output in the selected currency, and estimated gross margin display when item cost data is available.
- HRMS layout and report refinements, product matching, and invoice/client state handling when converting work orders.

See the [v2.5.3 release](https://github.com/veeranki97/SD-Dynamics-V.10/releases/tag/v2.5.3).

## [v2.5.2] — 2026-10-28

### Security and maintenance

- Updated dependency copies in the release tree, including `body-parser`, `fast-uri`, and `serialize-javascript`, to incorporate upstream fixes and maintenance updates.
- Updated `body-parser` to 2.4.0 and `fast-uri` to 3.1.9; these upstream releases include security fixes. Updated `serialize-javascript` to 7.1.4.

See the [v2.5.2 release](https://github.com/veeranki97/SD-Dynamics-V.10/releases/tag/v2.5.2) and the [merged dependency updates](https://github.com/veeranki97/SD-Dynamics-V.10/pulls?q=is%3Apr+is%3Amerged+dependabot).

## [v2.5.1] — 2026-10-24

### Improved

- Polished Dashboard cards and surfaces, with responsive KPI layout and improved spacing and visual hierarchy.
- Improved sidebar navigation styling, active states, and keyboard focus visibility.
- Respected reduced-motion preferences in the updated dashboard styling.

See the [v2.5.1 release](https://github.com/veeranki97/SD-Dynamics-V.10/releases/tag/v2.5.1) and [PR #18](https://github.com/veeranki97/SD-Dynamics-V.10/pull/18).

## [v2.5.0] — 2026-10-23

### Maintenance

- Published the v2.5.0 release. The release notes describe a set of fixes but do not enumerate them; see the [release page](https://github.com/veeranki97/SD-Dynamics-V.10/releases/tag/v2.5.0) for its full changelog.

## [v2.4.9] — 2026-10-19

- Published the v2.4.9 release. See the [release page](https://github.com/veeranki97/SD-Dynamics-V.10/releases/tag/v2.4.9).

## [v2.4.0] — 2026-10-19

### Added and improved

- Added Tesseract asset bundling through the install/build hooks for OCR-related assets.
- Expanded developer test scripts, smoke checks, and release verification tooling.
- Improved release ZIP packaging and cross-platform path validation.
- Clarified the Node.js requirement: version 18 or newer.
- Retained JSON-to-SQLite migration and JSON mirroring support introduced in earlier releases.

## [v2.3.8] — 2026-10-03

### Added and improved

- Added SQLite storage with `better-sqlite3`, automatic JSON migration, and JSON mirroring support.
- Added indexed lookups for common records and a System Health view for SQLite status and record counts.
- Improved Settings loading for large datasets and refreshed invoice, payment tracker, expenses, and sidebar workflows.
- Fixed multiple UI, payment, expense, and data-stability issues.

This entry summarizes the previous changelog's v2.3.8 baseline; the legacy details below are historical and may not describe the current release.

---

## Earlier product history

| Version | Historical milestone |
| --- | --- |
| v2.3.0 | Profile-related groundwork and TDS/TCS improvements. |
| v2.2.0 | HRMS/payroll and cost-centre work. |
| v2.1.0 | Recurring invoicing and audit-log work. |
| v2.0.0 | SD Dynamics ERP release, adding work orders, purchase orders, vendors, cost centres, accounting books, and project-focused invoice styles. |
| v1.x | Upstream Free GST Billing Software history; see the [upstream changelog](https://github.com/IamRamgarhia/Free-GST-Billing-Software/blob/main/CHANGELOG.md). |

## Current feature areas

SD Dynamics is an offline-capable GST invoicing and ERP application for billing, purchasing, project operations, accounting, payroll, and compliance. Available workflows include:

- **Sales and invoicing:** GST tax invoices, quotations, proforma invoices, bills of supply, composition invoices, credit notes, delivery challans, recurring invoices, payment tracking, receipts, client credit, reminders, invoice numbering, and invoice-to-proforma/quotation conversion.
- **GST and statutory compliance:** GST calculations, GSTR-1 and GSTR-3B data, GSTR-2B reconciliation, NIC-format e-way bill JSON, HSN/SAC support, TDS/TCS, and labour-register exports. Validate statutory filings against current government requirements before submission.
- **Purchasing and operations:** vendors, purchase bills and orders, work orders, sites, cost centres, expense tracking, inventory/products, Ariba SES follow-up tasks, and project/service revenue reporting.
- **Accounting:** chart of accounts, General Ledger, journals, Cash Book, Bank Ledger, Day Book, payment reconciliation, trial balance, balance sheet, trading and profit-and-loss reporting, site/work-order/cost-centre reporting, and audit/activity logs.
- **People and reporting:** HRMS attendance, leave, overtime, payroll, wage registers, dashboards, operational reports, budgets, and data export/import.
- **Documents and printing:** configurable invoice templates and print settings, PDF and CSV exports, Tally/Busy exports, purchase-order and purchase-bill documents, and configurable invoice sharing.
- **Data and local operation:** SQLite-backed storage with JSON migration/mirroring, local backups and restore tools, Windows launch/update utilities, optional application PIN lock, and offline use.

### GST and statutory data

GST exports include GSTR-1, GSTR-3B, GSTR-2B reconciliation, and NIC-format e-way bill JSON. HRMS includes the labour-register exports listed under v2.5.3. Exported data is a working aid and should be checked against the applicable statutory portal and current rules before filing.

### Data storage and migrations

SQLite and JSON migration/mirroring support were introduced in v2.3.8. Keep backups before updates, restores, migrations, or manual data operations. Do not edit or delete files in the application data directory while the server is running; use the documented backup and restore workflows.

## Release and version notes

- The latest published version documented here is **v2.5.5**. Check [GitHub Releases](https://github.com/veeranki97/SD-Dynamics-V.10/releases) for newer releases before relying on this document for version-specific guidance.
- See [README installation instructions](README.md#download-and-install) for installing and updating the app.
- Earlier notes and planned-feature lists from the former v2.3.8-era changelog have been condensed because their roadmap status may have changed. Check the current [issues](https://github.com/veeranki97/SD-Dynamics-V.10/issues) for planned work.
- Security issues should be reported using [SECURITY.md](SECURITY.md), not as public issues.

---

**Last updated:** 2026-12-04 · **Latest documented release:** v2.5.5
