# Contributing to SD Dynamics V.10

Thank you for your interest in contributing to **SD Dynamics V.10**!

SD Dynamics is an open-source, offline-first GST billing and business ERP application built for Indian SMEs, contractors, service providers and project-based businesses.

We welcome contributions from developers, beginners, testers, accountants, designers and documentation writers.

You do not need to be an experienced developer to contribute. Improving documentation, reporting bugs, testing features and suggesting improvements are equally valuable.

- **Repository:** https://github.com/veeranki97/SD-Dynamics-V.10
- **License:** MIT
- **Frontend:** React + Vite
- **Backend:** Node.js + Express
- **Database:** SQLite
- **Application directory:** `_system/`

---

## 1. Ways to Contribute

There are several ways to help improve SD Dynamics.

| Contribution | Examples |
|---|---|
| Bug reports | Invoice errors, incorrect layouts, unexpected behaviour |
| Feature requests | New reports, workflow improvements, business features |
| Testing | Test invoices, ledgers, payroll and installation |
| Documentation | Installation guides, screenshots and tutorials |
| UI/UX | Accessibility, responsive layouts and usability |
| Frontend development | React components, forms and tables |
| Backend development | API reliability, validation and database improvements |
| Accounting knowledge | GST workflows, ledger validation and financial reporting |

You can contribute without writing code.

## 2. For Beginners – Start Here

If this is your first open-source contribution, follow these steps.

### Step 1: Create a GitHub account

Create a free account at:

https://github.com/signup

### Step 2: Explore the application

Visit the repository:

https://github.com/veeranki97/SD-Dynamics-V.10

Read the README and explore the available features.

You can start by:
- Reviewing the installation instructions.
- Trying the latest published release.
- Exploring the application screenshots.
- Checking existing bug reports and feature requests.

### Step 3: Find something to work on

Visit:

https://github.com/veeranki97/SD-Dynamics-V.10/issues

Look for issues marked:

- `good first issue` – suitable for beginners.
- `help wanted` – contributions are welcome.
- `documentation` – guides and documentation improvements.
- `bug` – existing problems that need investigation.

If you find an issue you want to work on, leave a comment explaining your proposed approach.

Wait for maintainer confirmation before starting larger or potentially sensitive changes.

### Step 4: Fork the repository

1. Open the SD Dynamics GitHub repository.
2. Click **Fork** in the upper-right corner.
3. Create a fork under your GitHub account.

Your fork will be available at:

`https://github.com/YOUR-USERNAME/SD-Dynamics-V.10`

### Step 5: Download your fork

Install Git from:

https://git-scm.com/downloads

Open a terminal and run:

```bash
git clone https://github.com/YOUR-USERNAME/SD-Dynamics-V.10.git

cd SD-Dynamics-V.10
```

Replace `YOUR-USERNAME` with your GitHub username.

### Step 6: Connect the original repository

```bash
git remote add upstream https://github.com/veeranki97/SD-Dynamics-V.10.git

git remote -v
```

This allows you to keep your fork synchronised with the original project.

### Step 7: Create a separate working branch

Never make your contribution directly on the `main` branch.

```bash
git checkout -b docs/improve-installation-guide
```

Use a meaningful branch name for your task.

### Step 8: Make your changes

Keep your changes focused on the issue you selected.

Before submitting:
- Review your changed files.
- Check for accidental unrelated modifications.
- Never include private business data or credentials.
- Test the affected functionality.

### Step 9: Push your changes

```bash
git add .

git commit -m "docs: improve installation guide"

git push origin docs/improve-installation-guide
```

### Step 10: Open a Pull Request

1. Open your fork on GitHub.
2. Select **Compare & pull request**.
3. Set the base repository to `veeranki97/SD-Dynamics-V.10`.
4. Set the base branch to `main`.
5. Describe your changes and testing.
6. Submit your pull request.

The maintainer will review your contribution and may request improvements before merging.

---

## 3. Development Environment

The application source code is primarily located inside `_system/`.

### Prerequisites

Install the following:

- Node.js 18 or later (LTS recommended).
- npm.
- Git.
- A code editor such as Visual Studio Code.

Downloads:

- Node.js: https://nodejs.org/
- Git: https://git-scm.com/
- Visual Studio Code: https://code.visualstudio.com/

### Install dependencies

From the repository root:

```bash
cd _system

npm install
```

### Start the development server

```bash
npm run dev
```

Open the local URL displayed in your terminal.

### Build the application

```bash
npm run build
```

A successful production build should complete without Vite or esbuild errors.

Check the actual package scripts before using commands for tests or other tasks.

---

## 4. Understanding the Project Structure

The following is a simplified guide to the application.

```text
SD-Dynamics-V.10/
│
├── README.md
├── CONTRIBUTING.md
├── CHANGELOG.md
├── LICENSE.txt
├── SECURITY.md
├── install.ps1
│
├── SD Dynamics - WINDOWS.hta
│
└── _system/
    │
    ├── package.json
    ├── server.js
    │
    ├── src/
    │   ├── components/
    │   │   ├── InvoiceGenerator.jsx
    │   │   ├── GeneralLedgerView.jsx
    │   │   ├── WorkOrdersView.jsx
    │   │   └── ...
    │   │
    │   ├── utils/
    │   ├── App.jsx
    │   └── store.js
    │
    ├── data/
    └── dist/
```

Important:

- `src/components/` contains application screens and UI components.
- `src/utils/` contains reusable utility functions.
- `server.js` handles the local application server and API.
- `store.js` participates in application state and data handling.
- `data/` contains runtime application data.
- `dist/` contains generated production build output.

This structure is an orientation guide, not an exhaustive file inventory.

---

## 5. Contribution Rules – Protecting Existing Functionality

SD Dynamics contains interconnected business and accounting workflows. Contributions must preserve existing functionality.

### 5.1 No silent feature removal

Do not remove or disable existing features without prior discussion and maintainer approval.

This includes:

- GST invoices and tax calculations.
- Proforma invoices and credit notes.
- Work Orders and Project Dossiers.
- Purchase Orders and Purchase Bills.
- General Ledger and accounting postings.
- Cash Book and Day Book.
- Trial Balance and financial reports.
- HRMS, attendance and payroll.
- Statutory labour registers.
- Existing PDF templates and printing workflows.
- Backup, restore and offline functionality.

### 5.2 Keep changes surgical

Prefer small, focused modifications.

Avoid:
- Rewriting complete application modules for minor improvements.
- Replacing existing business logic unnecessarily.
- Removing existing functions because they appear unused without investigation.
- Changing unrelated files.
- Introducing duplicate implementations.
- Modifying database structures without documenting migration requirements.

### 5.3 Accounting and GST changes require additional care

Financial functionality must be treated as critical.

When modifying accounting or GST logic:

1. Explain the existing behaviour.
2. Describe the proposed change.
3. Verify debit and credit impacts.
4. Test relevant document creation and cancellation paths.
5. Check the impact on connected reports.
6. Include sample test cases.

Never silently change GST calculations, ledger posting rules, tax treatment or financial totals.

### 5.4 Preserve the offline-first design

Core invoicing and accounting functionality must not require an external cloud account or mandatory third-party API.

Optional integrations should remain optional.

### 5.5 Protect user data

Never commit:

- Real customer or vendor databases.
- Bank statements containing personal information.
- SMTP passwords or API keys.
- PIN hashes.
- Production backups.
- Private business documents.
- Personal or confidential financial information.

Use fictional or anonymised test data.

---

## 6. Coding Standards

Please follow these guidelines:

- Use clear and meaningful variable and function names.
- Reuse existing utilities where appropriate.
- Avoid unnecessary dependencies.
- Keep React components consistent with existing project conventions.
- Handle errors explicitly.
- Validate user inputs.
- Avoid exposing sensitive information in logs.
- Preserve existing UI behaviour unless the issue specifically requests a UI change.
- Keep accessibility and responsive behaviour in mind.

Do not introduce broad formatting changes into files unrelated to your contribution.

---

## 7. Testing Requirements

Before submitting a pull request, run:

```bash
cd _system

npm run build
```

Test the functionality relevant to your contribution.

### Suggested manual checks

- [ ] Application starts successfully.
- [ ] Existing records load correctly.
- [ ] Create and edit operations work.
- [ ] Invoice calculations remain correct.
- [ ] PDF downloads and printing work where relevant.
- [ ] Payment and receipt workflows work where relevant.
- [ ] General Ledger and Cash Book remain consistent where relevant.
- [ ] Work Order and Purchase Order workflows remain functional where relevant.
- [ ] No unrelated features have regressed.
- [ ] No real business data or secrets are included.

If you cannot run a particular test, state that clearly in your pull request.

Never claim a test passed unless you actually performed it.

---

## 8. Branch Naming Convention

Use descriptive branch names.

| Type | Format | Example |
|---|---|---|
| Feature | `feat/description` | `feat/client-statement-export` |
| Bug fix | `fix/description` | `fix/invoice-pdf-layout` |
| Documentation | `docs/description` | `docs/installation-guide` |
| Refactoring | `refactor/description` | `refactor/report-utilities` |
| Maintenance | `chore/description` | `chore/update-dependencies` |
| Tests | `test/description` | `test/gst-calculations` |

---

## 9. Commit Message Convention

Use clear commit messages.

Recommended format:

```text
type: short description
```

Examples:

```text
feat: add client statement export

fix: correct invoice PDF pagination

fix(gl): validate credit note journal entries

docs: improve installation instructions

test: add revenue filter unit tests

chore: update development dependencies
```

---

## 10. Pull Request Guidelines

A good pull request should explain:

1. What problem does it solve?
2. Why is this change required?
3. Which files have been modified?
4. What existing behaviour is affected?
5. How was the change tested?
6. Are database changes or migrations involved?

### Pull Request Checklist

- [ ] My changes address an existing issue or agreed feature.
- [ ] I have not removed existing functionality.
- [ ] I have not modified unrelated modules.
- [ ] I have tested the affected functionality.
- [ ] The production build succeeds, or any failure is documented.
- [ ] I have included screenshots for relevant UI changes.
- [ ] I have included sample PDF output for relevant PDF changes.
- [ ] I have not committed confidential data or credentials.
- [ ] I have documented any migration or compatibility impact.

Keep pull requests focused. If you have several unrelated improvements, submit separate pull requests.

---

## 11. Good First Contributions

New contributors are especially welcome in these areas:

| Area | Suggested task | Difficulty |
|---|---|---|
| Documentation | Improve installation guide | Beginner |
| Documentation | Add feature screenshots | Beginner |
| UI/UX | Improve empty-state messages | Beginner |
| Accessibility | Add missing labels and keyboard support | Beginner |
| Testing | Add tests for utility functions | Beginner–Intermediate |
| Reports | Improve report readability | Intermediate |
| PDF | Add PDF regression tests | Intermediate |
| GST | Add validation test cases | Intermediate |
| HRMS | Improve register documentation | Intermediate |
| Performance | Investigate slow table rendering | Advanced |

Check existing issues before starting. If a task is not listed, open an issue to discuss it.

---

## 12. Reporting Bugs

Use the GitHub Issues page:

https://github.com/veeranki97/SD-Dynamics-V.10/issues

A useful bug report includes:

- A clear title.
- Application version.
- Operating system.
- Module affected.
- Steps to reproduce.
- Expected result.
- Actual result.
- Screenshots or sample files where safe.
- Whether the issue occurs consistently.

Do not attach real customer records, private financial data or passwords.

---

## 13. Suggesting Features

Feature suggestions are welcome.

Please explain:

- What problem does the feature solve?
- Which users would benefit?
- How should it work?
- Does it affect existing accounting or business workflows?
- Is it required for offline operation?

For major features, discuss the proposal before implementing it.

---

## 14. Security Vulnerabilities

Please do not publish sensitive security vulnerabilities as public issues.

Follow the responsible disclosure instructions in:

https://github.com/veeranki97/SD-Dynamics-V.10/blob/main/SECURITY.md

Never include passwords, access tokens or confidential production data in a report.

---

## 15. Community and Communication

We appreciate respectful and constructive communication.

- Be patient with first-time contributors.
- Explain technical feedback clearly.
- Discuss major architectural changes before implementation.
- Respect different levels of experience.
- Do not submit copied or unlicensed code.
- Follow the project's MIT licensing terms.

For questions, bug reports and feature discussions:

- GitHub Issues: https://github.com/veeranki97/SD-Dynamics-V.10/issues
- GitHub Discussions: https://github.com/veeranki97/SD-Dynamics-V.10/discussions

If GitHub Discussions are not enabled, use GitHub Issues for project questions.

---

## 16. Recognition

Contributors help make SD Dynamics more reliable and useful for businesses.

With permission, we welcome recognising contributors in project release notes and contributor documentation.

Every useful contribution matters — whether it is a code improvement, a bug report, a test case, a translation or a better installation guide.

---

## Thank You!

Thank you for helping improve **SD Dynamics V.10**.

Our goal is to build a reliable, professional, open-source business ERP that helps Indian SMEs and project-based businesses manage billing, operations, accounting and workforce administration.

**Build together. Improve continuously. Keep business software accessible.**

Repository: https://github.com/veeranki97/SD-Dynamics-V.10

License: MIT
