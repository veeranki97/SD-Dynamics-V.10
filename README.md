<div align="center">

# SD Dynamics V.10

### Open-source GST billing, project operations, accounting, and HRMS for Indian businesses

**Offline-first · Local data · MIT licensed · Built for real-world service and project teams**

[![License: MIT](https://img.shields.io/badge/License-MIT-16a34a?style=flat-square)](LICENSE.txt)
[![Platform](https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux-2563eb?style=flat-square)](#installation)
[![Latest release](https://img.shields.io/github/v/release/veeranki97/SD-Dynamics-V.10?label=latest%20release&color=f97316&style=flat-square)]([https://github.com/veeranki97/SD-Dynamics-V.10/releases/latest](https://github.com/veeranki97/SD-Dynamics-V.10/releases/download/v2.5.16/SD-Dynamics-Windows-Setup-2.5.15.exe))
[![Stars](https://img.shields.io/github/stars/veeranki97/SD-Dynamics-V.10?style=flat-square&color=eab308)](https://github.com/veeranki97/SD-Dynamics-V.10)
[![Issues](https://img.shields.io/github/issues/veeranki97/SD-Dynamics-V.10?style=flat-square&color=8b5cf6)](https://github.com/veeranki97/SD-Dynamics-V.10/issues)

<br />

<a href="https://github.com/veeranki97/SD-Dynamics-V.10/releases/latest"><img src="https://img.shields.io/badge/%E2%AC%87%EF%B8%8F%20Download%20latest%20release-16a34a?style=for-the-badge&labelColor=15803d" alt="Download the latest release" /></a>
&nbsp;
<a href="CONTRIBUTING.md"><img src="https://img.shields.io/badge/%F0%9F%A4%9D%20Contribute-2563eb?style=for-the-badge&labelColor=1d4ed8" alt="Contribute to the project" /></a>
&nbsp;
<a href="https://github.com/veeranki97/SD-Dynamics-V.10/issues"><img src="https://img.shields.io/badge/%F0%9F%92%AC%20Share%20an%20idea-7c3aed?style=for-the-badge&labelColor=6d28d9" alt="Share an idea" /></a>

<br />
<br />

> Create GST-compliant invoices, manage work orders and purchase orders, keep books, and run payroll and labour registers — without a mandatory cloud account.

</div>

---

## Contents

- [Why SD Dynamics?](#why-sd-dynamics)
- [What you can do](#what-you-can-do)
- [Latest release](#latest-release)
- [Installation](#installation)
- [Data and security](#data-and-security)
- [Documentation](#documentation)
- [Tech stack](#tech-stack)
- [Roadmap](#roadmap)
- [Contributing](#contributing)

## Why SD Dynamics?

Many billing tools stop at invoices. Service, contracting, O&M, and multi-site businesses also need job costing, advances, ledgers, payroll, and labour compliance in one dependable workspace.

SD Dynamics is designed to keep that workflow together while remaining local-first and transparent:

| | SD Dynamics | Typical billing-only apps |
| --- | :---: | :---: |
| GST invoices and GSTR exports | ✅ | ✅ |
| Work Orders, budgets, and PI → Tax Invoice | ✅ | ❌ / limited |
| Purchase Orders and subcontract tracking | ✅ | ❌ / limited |
| Chart of Accounts and General Ledger | ✅ | Basic or none |
| Cash Book from bank and cash journals | ✅ | Varies |
| HRMS, attendance, PF/ESI, payslips, and registers | ✅ | ❌ |
| Offline-first, no forced cloud account | ✅ | Often cloud-only |
| License cost | **Free (MIT)** | Subscription / license |

**Built for:** solar O&M, civil and facilities contractors, engineering teams, and other Indian SMEs that need clean GST documents and practical operational control.

## What you can do

### 🧾 Invoices and GST

- Tax Invoice, Proforma / Estimate, Bill of Supply, Credit Note, and Delivery Challan
- CGST + SGST or IGST, mixed tax rates, discounts, round-off, and multi-currency
- Branded PDF templates, UPI QR, amount in words, and print-ready layouts
- GSTR-1 / GSTR-3B style exports, GSTR-2B import and matching helpers
- E-way bill JSON and TDS / TCS reporting fields

> SD Dynamics prepares calculations and export files. Review them with your CA before filing on the GST portal.

### 🏗️ Projects and operations

- Work Orders with budgets, invoice links, advance handling, and PI → Tax Invoice conversion
- Purchase Orders, vendor tracking, print/PDF output, and job links
- Clients, vendors, products, purchases, expenses, receipts, and payments
- Sites and cost centres where configured
- Tasks and SES follow-ups for operational chasing

### 📚 Books and cash

- Indian SME-oriented Chart of Accounts
- General Ledger posting paths for invoices, receipts, expenses, and more
- Trial Balance, P&L, and Balance Sheet style views
- Cash Book and Day Book from bank and cash journal lines
- Period lock and backup discipline for month-end

### 👥 HRMS and statutory workflows

- Employees, attendance, payroll, payslips, PF / ESI, and overtime
- CL / SL / EL leave requests, approvals, and balance updates
- EPFO ECR, ESIC, attendance, and wage exports
- Excel-compatible labour registers: Form T, XVII, XXII, XX, XXI, XXIII, and XIII

### 💾 Local-first storage

- SQLite primary store with JSON mirror / migration support
- Local backup, restore, and trash recovery window
- PWA shell for offline use after installation
- Optional integrations enabled only when you choose them

## Latest release

### v2.5.15

| Area | Highlights |
| --- | --- |
| **P0 Books & Data Safety** | Atomic SQLite `IMMEDIATE` transactions on bill saves/reversals, exact integer-paise balance check on `/api/journals`, duplicate `invoiceNumber` collision guard across different bill IDs, and server-side Viewer read-only (`403`) guard |
| **P0 Backups & Encryption** | Non-destructive `GET /api/backups/:date/verify` + UI **Verify** button, plus optional **AES-256-GCM password-encrypted backup export** (`.sdbak.enc`) & decrypt-verify endpoints |
| **Quotation Revisions** | Automatic `R0` / `R1` / `R2` revision tracking on Quotations / Estimates / Proformas (base number unchanged) across server snapshots, PDF, on-screen Preview, and invoice list badges |
| **P1 Compliance** | Fixed SQLite + company-scoped HRMS registers (Form T, XVII, XX–XXIII, ECR, ESIC), added statutory 24-hour IRN / e-Way Bill cancellation window checks, and Indian state-wise PT + Full-and-Final settlement (incl. Gratuity 15/26 rule) |
| **P2 ERP & Updater** | Added PO–GRN–Bill 3-way match helper, 30/60/90-day cash-flow forecast engine, silent no-CMD updater with sliding blue progress modal, and aligned all app/installer/PDF version stamps to `v2.5.15` |

### v2.5.11

| Area | Highlights |
| --- | --- |
| **Desktop Installer & Tray** | Native Windows `.exe` installer (`SD-Dynamics-Windows-Setup.exe`) + silent System Tray launcher (`SD-Dynamics.exe`) with right-click Open / Backups / Restart / Exit |
| **1-Click Auto-Updater** | Automated GitHub Release ZIPs (via GitHub Actions on `v*` tags), "You're up to date!" check, visible PowerShell progress window, pre-update backup, and single-window restart |
| **Smart Invoicing** | 5-tab **Customise Invoice** modal with live preview, smart client/vendor last-rate auto-fill, executive PDF keep-together pagination, and non-invoice due-date logic |
| **Accounting & TDS** | Unified Payment Entry (Customer Receive / Vendor Pay / Internal Transfer) with **TDS Receivable / Payable & Bank Charges** split, soft-void receipt reversals (`RV/FY/###`), and Bank Feed `.xls`/`.xlsx`/`.csv` matching |
| **Data Safety & UX** | Universal **Unsaved Changes** guard (`Keep editing / Discard / Save draft / Save & leave`), smart Title Case for all-caps GST names, macOS frosted glass UI, and consolidated Master Data → Services |

See the [full release notes](https://github.com/veeranki97/SD-Dynamics-V.10/releases/latest) or [CHANGELOG.md](CHANGELOG.md).

## Installation

### Windows — `.exe` Installer (Recommended)

1. Download **`SD-Dynamics-Windows-Setup-x.x.x.exe`** from the [latest GitHub Release](https://github.com/veeranki97/SD-Dynamics-V.10/releases/latest).
2. Double-click the setup file *(if Windows SmartScreen appears, click **More info → Run anyway** — the installer is unsigned open source)*.
3. Keep the default install folder (`%LOCALAPPDATA%\Programs\SD Dynamics`) — **no Administrator rights required**.
4. Tick **Create a desktop shortcut** and click **Install → Finish**.
5. Launch **SD Dynamics** from the **Desktop icon**:
   - The app opens in a clean standalone window (no black command window).
   - A small **SD icon sits in your Windows System Tray** (bottom-right near the clock). Right-click it anytime to **Open SD Dynamics**, **Open Backups Folder**, **Restart Server**, or **Stop & Exit**.
6. **Updating later:** Open **Settings → App Updates** or **Control Panel → Update Now**. SD Dynamics backs up your live `data/` folder automatically before applying the latest GitHub Release update — your books are never overwritten.

> **Prerequisite:** [Node.js LTS](https://nodejs.org/) (v18+) must be installed once on the PC.

![SD Dynamics Dashboard](_system/docs/screenshots/dashboard.png)

*Tip: Add more `.png` screenshots inside `_system/docs/screenshots/` (for example `installer-step.png`, `tray-icon.png`) and link them here whenever you capture fresh installer shots.*

### Windows — Manual ZIP / HTA Launcher (Fallback)

1. Download the release ZIP from [GitHub Releases](https://github.com/veeranki97/SD-Dynamics-V.10/releases/latest).
2. **Right-click → Extract All** — do not run the app from inside the ZIP.
3. Launch **`SD Dynamics - WINDOWS.hta`** or **`SD-Dynamics.exe`**.

The default local URL is **http://localhost:47371** (or see `_system/data/port.txt`).

### From source

Requires **Node.js 18+**. From `_system/`:

```bash
npm install
npm start
```

Use the project package scripts for a production build when packaging a release.

## Data and security

| Topic | Practice |
| --- | --- |
| **Storage** | Application data directory with SQLite and mirrored files under `_system/data` as configured |
| **Cloud** | Not required; exports and optional backups remain under your control |
| **PIN / app lock** | Screen lock only — not full-disk encryption |
| **Network** | Intended for local use; do not expose it publicly without authentication |
| **Updates** | Prefer release ZIPs / installer and back up before major upgrades |

For vulnerability reports, see [SECURITY.md](SECURITY.md). Private disclosure is preferred.

## Documentation

- [Contributor guide](CONTRIBUTING.md)
- [Changelog](CHANGELOG.md)
- [Security policy](SECURITY.md)
- [In-app User Guide](https://github.com/veeranki97/SD-Dynamics-V.10/tree/main/_system/docs)
- [Issues and feature ideas](https://github.com/veeranki97/SD-Dynamics-V.10/issues)

## Tech stack

| Layer | Technology |
| --- | --- |
| UI | React, Vite |
| API | Node.js, Express |
| Database | better-sqlite3 with JSON dual-write paths |
| Documents | jsPDF, html2canvas, and print pipelines |
| Offline | PWA service worker |

## Roadmap

Priority themes — not promised delivery dates:

1. **Books reliability:** one clean GL post per payment/invoice; Cash Book always matches Bank.
2. **GST accuracy:** Table 6 / ITC set-off, 2B matching, and higher-quality export JSON.
3. **Job costing:** WO dossier covering billed vs PO vs cost vs margin.
4. **HRMS depth:** registers filled from real attendance and payroll data.
5. **Privacy UX:** clearer offline and network-use controls.

## Contributing

Contributions are welcome — especially improvements that make accounting, GST, HRMS, and project workflows safer and easier for small businesses.

1. Read [CONTRIBUTING.md](CONTRIBUTING.md).
2. Fork the repository and create a focused feature branch.
3. Keep changes surgical; preserve the Work Order, GL, and HRMS workflows.
4. Test invoice save, payment → Cash Book, and `npm run build` where applicable.
5. Open a pull request with a concise summary and test checklist.

Have an idea but not ready to code? [Open an issue](https://github.com/veeranki97/SD-Dynamics-V.10/issues) with the problem, proposed outcome, and any screenshots or examples.

## License

[MIT License](LICENSE.txt) — use, modify, and distribute freely.

<div align="center">

---

### Help build a better local-first business platform

[⬇️ Download](https://github.com/veeranki97/SD-Dynamics-V.10/releases/latest) · [⭐ Star the repository](https://github.com/veeranki97/SD-Dynamics-V.10) · [🤝 Contribute](CONTRIBUTING.md) · [💬 Open an issue](https://github.com/veeranki97/SD-Dynamics-V.10/issues)

**SD Dynamics V.10** · GST + Work Orders + Ledgers + HRMS · Made for Indian SMEs

</div>
