<div align="center">

# SD Dynamics ERP

### Open-source, offline-first business management for Indian businesses

**GST billing · Accounting · Work Orders · Procurement · HRMS · Payroll**

[![License: MIT](https://img.shields.io/badge/License-MIT-16a34a?style=flat-square)](LICENSE.txt)
[![Latest release](https://img.shields.io/github/v/release/veeranki97/sd-dynamics-erp?label=latest%20release&color=2563eb&style=flat-square)](https://github.com/veeranki97/sd-dynamics-erp/releases/latest)
[![GitHub stars](https://img.shields.io/github/stars/veeranki97/sd-dynamics-erp?style=flat-square&color=eab308)](https://github.com/veeranki97/sd-dynamics-erp/stargazers)
[![Open issues](https://img.shields.io/github/issues/veeranki97/sd-dynamics-erp?style=flat-square&color=8b5cf6)](https://github.com/veeranki97/sd-dynamics-erp/issues)
[![Last commit](https://img.shields.io/github/last-commit/veeranki97/sd-dynamics-erp?style=flat-square)](https://github.com/veeranki97/sd-dynamics-erp/commits/main)

<br/>

<a href="https://github.com/veeranki97/sd-dynamics-erp/releases/latest"><img src="https://img.shields.io/badge/⬇%20Download%20for%20Windows-16a34a?style=for-the-badge&labelColor=15803d" alt="Download the latest Windows release" /></a>
&nbsp;
<a href="CONTRIBUTING.md"><img src="https://img.shields.io/badge/Contribute-2563eb?style=for-the-badge&labelColor=1d4ed8" alt="Contribute" /></a>
&nbsp;
<a href="https://github.com/veeranki97/sd-dynamics-erp/issues/new/choose"><img src="https://img.shields.io/badge/Report%20a%20bug%20or%20idea-7c3aed?style=for-the-badge&labelColor=6d28d9" alt="Report a bug or idea" /></a>

<br/><br/>

> Bring everyday business operations into one local-first workspace: prepare GST documents, manage work and purchase orders, track accounts, and run attendance and payroll workflows — with your business data kept under your control.

</div>

---

## What is SD Dynamics ERP?

**SD Dynamics ERP** is an open-source business management application focused on the practical needs of Indian small businesses, contractors, service providers, engineering teams and project-based organisations.

It connects commercial documents and operational workflows with accounting, cash and bank records, and HRMS processes. The project is designed around local data storage and does not require a mandatory cloud account to run its core local workflows.

The goal is not simply to add more features. The goal is to make everyday business records more connected, traceable and dependable — and to improve the software through reproducible bug reports, automated tests and community contributions.

**Useful for:** solar and electrical contractors, EPC and O&M teams, civil and facilities contractors, service businesses, consultants and Indian SMEs.

## Quick links

- **[Download the latest release](https://github.com/veeranki97/sd-dynamics-erp/releases/latest)** — Windows installer and release notes
- [Report a bug](https://github.com/veeranki97/sd-dynamics-erp/issues/new?template=bug_report.md)
- [Request a feature](https://github.com/veeranki97/sd-dynamics-erp/issues/new?template=feature_request.md)
- [Read the contribution guide](CONTRIBUTING.md)
- [Read the security policy](SECURITY.md)
- [View the changelog](CHANGELOG.md)
- [Browse the user documentation](_system/docs)

## Product capabilities

### 🧾 GST invoicing and business documents

- Tax invoices, proforma invoices / estimates, quotations (with R0/R1 revision tracking), bills of supply, credit notes and delivery challans.
- CGST, SGST and IGST calculations, mixed tax rates, discounts and round-off.
- Unified 5-tab Customise Invoice panel with auto-scrolling live preview, vector PDF output, UPI QR and amount in words.
- GSTR-1 / GSTR-3B-oriented reports and exports, plus GSTR-2B import and matching helpers.
- E-way bill / e-invoice JSON exports and TDS / TCS reporting fields.
- Official Letters & BDV Test Reports module with tracked reference numbers and universal inline table builder.

> SD Dynamics provides calculation and preparation tools. Users remain responsible for reviewing documents, tax treatment and portal submissions with their qualified tax professional. Do not treat generated exports as proof of filing or statutory approval.

### 🏗️ Work orders and project operations

- Work Orders with budgets, linked invoices, override audit logging and advance handling.
- Proforma / quotation-to-tax-invoice conversion tracking.
- Purchase Orders, vendor tracking, 3-way PO–GRN–Bill matching and project links.
- Client, vendor, product/service, purchase and expense records with multi-business isolation.
- Receipts (vector PDF receipts & vouchers), payments, tasks and SES follow-ups.
- Site and cost-centre workflows across core modules.

### 📚 Accounting, cash and banking

- Indian SME-oriented Chart of Accounts.
- General Ledger posting paths for invoices, receipts, expenses and other transactions.
- Trial Balance, Profit & Loss and Balance Sheet views.
- Cash Book and Day Book views based on bank and cash journal entries.
- Payment entry workflows for customer receipts, vendor payments and internal transfers.
- Smart Bank Statement import (`.xls`, `.xlsx`, `.csv`) with Indian narration rules, TDS/short-pay detection and duplicate-UTR protection.
- Period locks and backup workflows to support period-end discipline.

### 👥 HRMS, payroll and labour records

- Employee records, attendance, leave and payroll workflows.
- Payslips, overtime and PF / ESI / state-wise Professional Tax / Gratuity / Full & Final helpers.
- Leave categories including CL, SL and EL, with request and approval workflows.
- EPFO ECR, ESIC, attendance and wage exports.
- Excel-compatible labour registers, including Form T, Form XVII and related register formats.

### 🔐 Local-first data, updates and recovery

- SQLite WAL primary database with fast slim-list + gzip API for 2,000+ invoices, plus JSON mirror support.
- Local backup, restore, unlocked "Move to another PC" ZIP export, and password-encrypted `.sdbak.enc` (AES-256-GCM) backup export.
- Automatic sync of browser appearance/rules/settings into backups so restores carry your full workspace.
- Online GitHub update **and** offline **Update from File (ZIP)** with safety backups and in-app restart screen.
- Optional same-Wi-Fi mobile access via QR code (localhost-only by default).
- PWA shell support for offline use after the application has been loaded and installed.

**Important:** Local-first does not automatically mean encrypted storage or safe network exposure. The application PIN is a screen lock, not full-disk encryption. Review the [Security policy](SECURITY.md) and keep independent backups.

## Screenshots

![SD Dynamics ERP dashboard](_system/docs/screenshots/dashboard.png)
![SD Dynamics ERP Accounting and HRMS](_system/docs/screenshots/accounting-hrms.png)


## Latest release

[![Latest release](https://img.shields.io/github/v/release/veeranki97/sd-dynamics-erp?label=Latest%20stable%20release&style=for-the-badge)](https://github.com/veeranki97/sd-dynamics-erp/releases/latest)

See [all releases and full release notes](https://github.com/veeranki97/sd-dynamics-erp/releases).

### Current release: **v2.5.17**

- Windows installer: `SD-Dynamics-Windows-Setup-2.5.17.exe`
- In-app / offline update package: `SD-Dynamics-v2.5.17-update.zip`

## Installation

### Windows — recommended installer

1. Open the [latest GitHub Release](https://github.com/veeranki97/sd-dynamics-erp/releases/latest).
2. Expand **Assets** and download `SD-Dynamics-Windows-Setup-2.5.17.exe`. Do not download the automatically generated **Source code** archives as an installer.
3. Run the setup file and follow the installation wizard. *(If Node.js LTS is not installed yet, the setup wizard will alert you and open `nodejs.org`.)*
4. If Windows SmartScreen displays a warning, verify that you downloaded the file from this repository's official Releases page. The installer may be unsigned; do not bypass a warning if the publisher or file source is unexpected.
5. Keep your existing business-data backup before upgrading an installation that contains live records.

The default install location is:

```text
%LOCALAPPDATA%\Programs\SD Dynamics
```

The installer creates a desktop shortcut and a system-tray launcher with options to open the application, access backups, restart the server and exit.

**Runtime prerequisite:** Node.js LTS (v18 or later).

### Run from source

**Requirements:** Node.js 18 or later and npm.

From the `_system/` directory:

```bash
npm install
npm start
```

Before contributing, run the relevant tests and production build; see [Contributing](CONTRIBUTING.md).

The default local address is:

```text
http://localhost:47371
```

The configured port may differ; check `data/port.txt` (or lock a permanent port in **Control Panel**).

## Data, privacy and security

| Topic | Current project approach |
|---|---|
| Core storage | SQLite primary store with configured JSON mirror / migration paths |
| Cloud account | Not mandatory for core local workflows |
| Backups | Local backup and restore workflows; password-encrypted `.sdbak.enc` (AES-256-GCM) export available |
| Application PIN | Screen lock only; not full-disk encryption |
| Network use | Localhost-only (`127.0.0.1`) by default; optional Wi-Fi LAN mode for trusted private networks |
| Tax compliance | Review calculations and exports with a qualified professional before statutory use |

- Back up business data before upgrades, migrations or major configuration changes.
- Store backup copies separately from the computer running the application.
- Test restore procedures periodically; a backup is useful only if it can be restored.
- Never publish database files, customer information, credentials, API keys or private business documents in issues or pull requests.
- Report suspected vulnerabilities privately using the instructions in [SECURITY.md](SECURITY.md).

## Quality and reliability

SD Dynamics is an actively developed open-source project. **It is not represented as bug-free or independently certified.** Accounting and statutory workflows require careful testing against real-world scenarios before production use.

The project prioritises:

- Correct and balanced accounting entries.
- Reliable save, edit, reversal and recovery behaviour.
- Consistent figures across source documents, ledgers and reports.
- GST calculation and export regression coverage.
- PDF and print output that remains readable with long descriptions and multipage data.
- Safe database migrations, backups and restores.
- Regression tests for fixes so resolved defects do not return.

When reporting a defect, include the application version, operating system, exact steps to reproduce, expected result, actual result and relevant redacted screenshots or logs. Never attach real customer or financial data.

## Technology stack

| Layer | Technology |
|---|---|
| Front end | React, Vite |
| Server | Node.js, Express |
| Database | SQLite via better-sqlite3, with JSON mirror / migration paths |
| Documents | jsPDF, html2canvas and browser print pipelines |
| Offline support | PWA service worker |
| Tests and tooling | Node-based unit tests, smoke tests and Playwright tooling |

## Roadmap

1. **Accounting reliability:** strengthen GL posting, reversals, reconciliation and report consistency.
2. **GST workflows:** improve return preparation, ITC matching and export validation.
3. **Project costing:** make Work Order budgets, procurement, actual costs, billing and margin easier to reconcile.
4. **PDF quality:** maintain consistent previews and exported documents across invoice and accounting reports.
5. **HRMS depth:** improve the link between attendance, payroll and statutory registers.
6. **Data safety:** keep improving backup verification, restore confidence and privacy controls.
7. **Contributor experience:** expand automated regression tests, issue templates and developer documentation.

See [open issues](https://github.com/veeranki97/sd-dynamics-erp/issues) for current work and proposed improvements.

## Contributing

Contributions are welcome — especially bug fixes, tests, documentation, accessibility improvements and careful enhancements to accounting, GST, project and HRMS workflows.

1. Read [CONTRIBUTING.md](CONTRIBUTING.md).
2. Check existing issues and discussions before starting substantial work.
3. Fork the repository and create a focused branch.
4. Explain the problem and expected behaviour before changing code.
5. Keep patches surgical. Preserve existing business rules, data structures and working workflows unless a change is explicitly required.
6. Add or update regression tests for bug fixes.
7. Run `npm run test:unit` and `npm run build` from `_system/`.
8. Open a pull request with a clear summary, screenshots where useful, test results and any migration impact.

### Ways to help without writing code

- Reproduce reported bugs using safe test data.
- Test Windows installation and upgrade workflows.
- Verify invoice, ledger and report PDFs with long and multipage data.
- Review user documentation for unclear steps.
- Suggest improvements with a real business use case.
- Help validate accounting and GST scenarios with appropriately qualified review.

## Community and support

- [GitHub Discussions](https://github.com/veeranki97/sd-dynamics-erp/discussions) — questions and community conversations.
- [Bug reports and feature requests](https://github.com/veeranki97/sd-dynamics-erp/issues) — track reproducible problems and proposals.
- [Pull requests](https://github.com/veeranki97/sd-dynamics-erp/pulls) — review and contribute code.
- [Security policy](SECURITY.md) — report vulnerabilities privately.

## License

SD Dynamics ERP is distributed under the [MIT License](LICENSE.txt).

<p>Credits &amp; Lineage</p>

<p>Originally inspired by <a href="https://github.com">Free GST Billing Software</a> by IamRamgarhia, and extensively re-engineered into a full-suite local ERP with double-entry Accounting, Work Orders, Purchase Orders, 3-way matching, GSTR-2B reconciliation, and HRMS/Payroll.</p>


<div align="center">

### Help make business software more dependable.

**Test a workflow. Report a reproducible bug. Improve a fix.**

[⬇ Download](https://github.com/veeranki97/sd-dynamics-erp/releases/latest) · [⭐ Star the project](https://github.com/veeranki97/sd-dynamics-erp) · [🤝 Contribute](CONTRIBUTING.md) · [💬 Discuss](https://github.com/veeranki97/sd-dynamics-erp/discussions)

**SD Dynamics ERP** · Open source · Local-first · Built for Indian businesses

</div>
