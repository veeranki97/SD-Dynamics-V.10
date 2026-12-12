# Contributing to SD Dynamics

Thank you for your interest in contributing to **SD Dynamics** — offline-first GST billing and business ERP for Windows, macOS, and Linux.

We welcome:

- Bug reports and reproducible issues  
- Feature requests (especially accounting, GST, Work Orders, HRMS)  
- Documentation improvements  
- Code contributions (UI, server, GL/PDF, tests, installers)

**Repository:** [https://github.com/veeranki97/SD-Dynamics-V.10](https://github.com/veeranki97/SD-Dynamics-V.10)  
**License:** MIT · **Stack:** React + Vite (frontend) · Node/Express + SQLite (local API) · HTA / scripts for Windows launch  

## Table of contents

- [Code of conduct](#code-of-conduct)
- [Before you start](#before-you-start)
- [Getting started](#getting-started)
- [Development setup](#development-setup)
- [Project layout](#project-layout)
- [Branch naming](#branch-naming)
- [Commit messages](#commit-messages)
- [Rules of the road (important)](#rules-of-the-road-important)
- [Testing and build](#testing-and-build)
- [Pull request process](#pull-request-process)
- [Good first issues](#good-first-issues)
- [Questions](#questions)

## Code of conduct

Be respectful and constructive. Do not submit malicious code, credentials, or real customer data in issues or PRs. Prefer sample/anonymised data when sharing screenshots or exports.

## Before you start

1. Search [existing issues](https://github.com/veeranki97/SD-Dynamics-V.10/issues) and open PRs so you do not duplicate work.  
2. For **financial / GL / GST / payment** changes, describe impact on books and (if relevant) GSTR outward logic.  
3. Prefer **small, surgical PRs** over large rewrites. Do not remove working modules (WO, PO, GL engine, HRMS, vector PDF templates) without discussion.  
4. SD Dynamics is **offline-first**. Do not require a cloud account or external API for core invoicing and ledgers.

## Getting started

1. Fork the repository.  
2. Clone your fork:

```bash
git clone https://github.com/<your-username>/SD-Dynamics-V.10.git
cd SD-Dynamics-V.10
```

3. Add upstream:

```bash
git remote add upstream https://github.com/veeranki97/SD-Dynamics-V.10.git
```

4. Create a branch (see [Branch naming](#branch-naming)).

## Development setup

The application lives primarily under **`_system/`**.

### Prerequisites

- **Node.js** 18+ (LTS recommended)  
- npm (comes with Node)  
- Windows users: optional HTA launcher in the repo root (`SD Dynamics - WINDOWS.hta`)

### Install and run (dev)

```bash
cd _system
npm install
npm run dev
```

Typical local URL: `http://127.0.0.1:<port>` (port may be written to `_system/data/port.txt`).

### Production build

```bash
cd _system
npm run build
```

Serve or start via the project’s server / HTA flow after a successful build.

### Data

- Local data under `_system/data/` (SQLite + optional JSON mirror).  
- **Never commit** real business databases, PIN hashes, SMTP passwords, or backups containing live data.  
- Use a fresh data folder or anonymised exports when testing.

### Optional Windows helpers

- `install.ps1` / desktop shortcut scripts  
- `Start-SD-Dynamics.bat` / stop scripts  
- `diagnostics-windows.ps1` if the server does not respond  

## Project layout (high level)

```
SD-Dynamics-V.10/
├── README.md
├── CHANGELOG.md
├── LICENSE.txt
├── SD Dynamics - WINDOWS.hta      # Windows launcher
├── install.ps1
└── _system/                       # Application root
    ├── package.json
    ├── server.js                  # Express API + SQLite
    ├── src/
    │   ├── components/            # React views (Invoice, WO, GL, Settings, …)
    │   ├── utils/                 # GL recipes, printSettings, revenueFilter, …
    │   ├── store.js
    │   └── App.jsx
    ├── data/                      # Local runtime data (gitignored patterns)
    └── dist/                      # Build output
```

## Branch naming

- `feat/<short-description>` — new capability  
- `fix/<short-description>` — bug fix  
- `docs/<short-description>` — documentation only  
- `refactor/<short-description>` — no intentional behaviour change  
- `chore/<short-description>` — tooling, deps, CI  

Examples:

- `feat/client-statement-signature`  
- `fix/credit-note-gl-direction`  
- `docs/contributing-guide`  

## Commit messages

Prefer [Conventional Commits](https://www.conventionalcommits.org/):

- `feat: add digital signature on client statement PDF`  
- `fix: PO PDF signature image uses module-scope fit helper`  
- `fix(gl): post credit notes with reversed tax-invoice legs`  
- `docs: add CONTRIBUTING.md`  
- `chore: bump vite`  

## Rules of the road (important)

These protect production users and book integrity:

1. **Zero silent feature deletion** — keep GST flows, Work Orders, Purchase Orders, GL engine, vector PDF styles (`saidurga`, `tally`, `boxed`, classic/modern/minimal), HRMS, Ctrl+K, HTA path unless the PR explicitly deprecates with migration notes.  
2. **GL and money** — prefer integer/paise-safe math where the codebase already does; do not swallow ledger failures after a successful document save. Credit notes must not post like tax invoices. Cancel should reverse or clearly void journals.  
3. **Surgical diffs** — avoid full rewrites of `server.js`, `App.jsx`, or `InvoiceGenerator.jsx` unless agreed in an issue.  
4. **PDF** — vector download paths should stay selectable text where intended; do not regress invoice print (HTML iframe) without need.  
5. **Security** — PIN is a screen lock, not full-disk encryption; do not open `0.0.0.0` by default; do not log secrets.  
6. **Upstream ideas** — features inspired by other MIT GST projects are welcome if adapted to SD Dynamics architecture and identity (do not copy branding/UI wholesale).

## Testing and build

Before opening a PR:

```bash
cd _system
npm run build
```

Build must complete with **zero** Vite/esbuild errors.

Suggested manual checks (as relevant to your change):

- [ ] App loads after HTA / `npm run dev`  
- [ ] Create/edit tax invoice; download PDF (at least one template)  
- [ ] Receipt against invoice; Cash Book and GL bank line agree for that receipt  
- [ ] Credit note / cancel path if you touched GL recipes  
- [ ] Client or vendor statement PDF if you touched statement generators  
- [ ] Work Order / PO save if you touched those modules  

Add automated tests when you change critical money or permission logic and the repo already has a pattern for that area.

## Pull request process

1. Sync with upstream `main`:

```bash
git fetch upstream
git rebase upstream/main
```

2. Keep the PR focused; one concern per PR when practical.  
3. Describe **what**, **why**, and **how to verify**.  
4. Attach screenshots or PDF samples for UI/PDF changes.  
5. List files touched and any schema/data migration notes.  
6. Confirm `npm run build` in `_system` succeeds.  
7. Do not commit `node_modules`, `dist` unless the project already tracks a required artifact by design, or live `data/*.sqlite`.

## Good first issues

Useful starter areas:

- UI density / statement PDF layout polish  
- Accessibility and labels  
- Docs and CHANGELOG clarity  
- Non-financial validation and form UX  
- Test coverage for pure utils (e.g. number-to-words, revenue filters)

Label suggestions for maintainers: `good first issue`, `help wanted`, `documentation`, `pdf`, `gl`, `gst`.

## Questions

- Open a [GitHub Discussion](https://github.com/veeranki97/SD-Dynamics-V.10/discussions) if enabled  
- Or open an issue with a clear title and steps to reproduce  

Thanks for helping make SD Dynamics more reliable for Indian GST businesses.
