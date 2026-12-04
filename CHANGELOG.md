# Changelog — SD Dynamics V.10

Notable changes to SD Dynamics are documented here. Versions follow [Semantic Versioning](https://semver.org/); the format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

[⬇ Download the latest release](https://github.com/veeranki97/SD-Dynamics-V.10/releases/latest) · [📦 All releases](https://github.com/veeranki97/SD-Dynamics-V.10/releases) · [📖 User guide](_system/docs/USER_GUIDE.md)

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
