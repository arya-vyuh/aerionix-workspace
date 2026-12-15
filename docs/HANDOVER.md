# Aerionix Workspace: handover

Status on 14/12/2026: all ten first-release modules are built, and the four required end-to-end workflows pass, plus a hire-to-employee check (34 of 34 test cases) against the production build. Update 15/12/2026: Aerionix-styled UI and selectable themes added; 38 of 38 test cases pass. Expansion modules (Payroll, Sales, Meetings, Knowledge Base, Communication, Advanced Analytics, AI Assistant) are **not built**; see "Not done yet".

Repository: `arya-vyuh/aerionix-workspace` (private). Setup, environment variables, deployment and backup are in the [README](../README.md).

## 1. Structure

```
app/(app)/…        signed-in pages (server components; each checks permission + module)
app/api/…          JSON API (route handlers wrapped by lib/api.ts: auth, CSRF origin check, module gate, errors)
app/login, mfa, signup, invite/[token]   public auth pages
components/        UI kit (ui.tsx) and client components (forms, board, palette, uploads, settings editors)
lib/ctx.ts         request context: user, company, modules, role grants with scopes, team and project sets
lib/catalog.ts     modules, permissions, role templates, default approval policies
lib/approvals.ts   one approval engine for every request type (+ approval-hooks.ts)
lib/services/      domain logic: purchasing, finance, people, work (projects/tasks/CRM), documents, users, dashboard
lib/jobs.ts        background jobs (email, reminders, low stock); scripts/worker.ts runs them
db/migrations/     001_core, 002_people, 003_work, 004_supply_finance_docs (plain SQL, applied once each)
scripts/           migrate, seed, worker, a11y, perf, smoke, screenshots
tests/             workflows A–D, run over HTTP exactly like the UI
docs/              this file, screenshots, test results
```

## 2. Navigation map

Desktop sidebar: Home · My Work · Approvals · People · Projects · Customers · Purchasing · Finance · Documents · Reports, then pinned pages, then Settings (admins) and My profile. Items only appear when the module is on and the person has the permission. Mobile bottom bar: Home · My Work · Approvals · More (More lists every other section, quick actions and sign-out). Ctrl/⌘ K opens global search plus quick actions from anywhere.

## 3. Page inventory (65 pages)

| Area | Pages |
|---|---|
| Home and work | `/` (My work, My team, Company sections by role), `/my-work`, `/tasks`, `/tasks/[id]`, `/approvals`, `/approvals/[id]` |
| People and HR | `/people` (directory), `/people/org`, `/people/new`, `/people/[id]` (profile, leave, private documents, performance, checklists, edit), `/people/leave`, `/people/leave/new`, `/people/leave/[id]`, `/people/attendance`, `/people/hiring`, `/people/hiring/[id]` |
| Projects | `/projects` (list, board, timeline), `/projects/new`, `/projects/[id]` (overview, tasks board, timeline, purchasing, documents, costs, activity) |
| Customers | `/crm` (pipeline), `/crm/leads`, `/crm/companies`, `/crm/companies/[id]`, `/crm/opportunities/new`, `/crm/opportunities/[id]` |
| Purchasing | `/purchasing` (requests), `/purchasing/requests/new`, `/purchasing/requests/[id]` (RFQ, quote comparison, approval, PO), `/purchasing/orders`, `/purchasing/orders/[id]`, `/purchasing/orders/[id]/print`, `/purchasing/receive`, `/purchasing/stock`, `/purchasing/parts`, `/purchasing/parts/new`, `/purchasing/parts/[id]`, `/purchasing/vendors`, `/purchasing/vendors/new`, `/purchasing/vendors/[id]` |
| Finance | `/finance` (figures + definitions), `/finance/invoices`, `/finance/invoices/new`, `/finance/invoices/[id]`, `/finance/bills`, `/finance/bills/[id]`, `/finance/expenses`, `/finance/expenses/new` |
| Documents | `/documents` (list, filters, upload), `/documents/[id]` (versions, preview, download, approval) |
| Reports | `/reports` (project health, spend vs budget, pipeline, outstanding deliveries, headcount, CSV exports) |
| Admin | `/settings` (brand, legal entity, regional defaults), `/settings/modules`, `/settings/users`, `/settings/users/[id]`, `/settings/import`, `/settings/roles`, `/settings/roles/[id]`, `/settings/departments`, `/settings/approvals` (policies, delegations), `/settings/audit`, `/settings/jobs` (jobs, email log, retry), `/settings/integrations`, `/setup` (8-step wizard) |
| Personal | `/me` (personal details, MFA, sessions, delegation), `/more` |

## 4. Wireframes and role dashboards

Screenshots of the running app serve as the wireframes (`docs/screenshots/`):

| | |
|---|---|
| 01 Leadership dashboard (Super Admin) | 07 Finance overview with definitions |
| 02 Department manager dashboard | 08 Permission matrix |
| 03 My Work | 09 Modules (dark theme) |
| 04 Approvals inbox | 10 Leave calendar |
| 05 Purchasing requests | 11 Setup wizard |
| 06 Projects (dark theme) | 12 Mobile home |

Dashboards stack by role on Home: everyone gets **My work** (due today, overdue, waiting on my approval, my pending requests, today's tasks, attendance check-in, my requests); managers also get **My team** (overdue and blocked team tasks, blocked or off-track projects, who is on leave); people with `reports.company` also get **Company** (project health, spend vs budget bars, invoiced vs cash received, open commitments, pipeline). Every number links to the filtered list behind it.

## 5. Admin panel

Settings covers: brand name, colour and legal entity (printed on POs and invoices); currency, date format, time zone and attendance location mode; modules on/off with dependencies and impact shown before turning off; users (invite with one-time link, roles with scopes, disable, sign out everywhere); CSV import with row-level preview; role editor and permission matrix; departments and heads; approval policies (multi-step, thresholds, approver types) and delegations; audit log with filters and CSV; background jobs with retry and the email log; integrations status.

## 6. Data model and migrations

72 tables in four migrations. Every business table carries `company_id`; every query filters on the signed-in company, and references sent by clients are checked against the company (`checkRefs`).

- **Core (001):** companies, users, sessions, company_modules, departments, roles, user_roles (role + scope), pins, saved_filters, approval_policies/steps, approval_requests/steps/events, delegations, audit_log, notifications, jobs, email_outbox, idempotency_keys, sequences.
- **People (002):** employees (public, personal and sensitive fields), contracts, holidays, leave types/balances/requests, job_openings, candidates, interviews, checklists, performance_reviews, shifts (overnight aware), attendance_sessions (unique open check-in per person), breaks, corrections, overtime.
- **Work (003):** crm_companies, crm_contacts, leads, opportunities, crm_activities, projects, project_members, milestones, tasks (subtasks, recurrence, blockers), task_comments, activity.
- **Supply, finance, documents (004):** vendors, parts (on hand can't go below 0), vendor_parts (MOQ, lead time), purchase_requests/lines, rfqs, quotes, purchase_orders, po_lines (received ≤ ordered, billed ≤ ordered), goods_receipts/lines, stock_movements, invoices, invoice_payments, vendor_bills/lines, vendor_payments, expenses, folders, documents, document_versions, document_shares.

Money is `numeric(14,2)`; receipts, stock movements, bills, supplier payments and customer payments have unique idempotency keys, so a retried or double-clicked submit is replayed instead of repeated.

## 7. API endpoints

All under `/api`, JSON, session cookie auth, same-origin check (or header `x-aerionix-client: 1`). Writes that move goods or money accept an `Idempotency-Key` header. A disabled module answers 403 for its endpoints; records outside the caller's scope answer 404.

```
auth: POST login | POST logout | POST mfa | GET/POST/DELETE mfa/setup | GET/DELETE sessions | POST signup | POST accept-invite
me: PATCH me | POST/DELETE me/pins | GET/POST notifications | GET notifications/stream (SSE) | GET search | POST/DELETE saved-filters
approvals: GET/POST approvals/[id]  (approve | reject with reason | resubmit | withdraw)
people: GET/POST employees | GET/PATCH employees/[id] | POST leave | GET leave/[id] | POST attendance | POST attendance/corrections | POST attendance/overtime
        POST candidates | PATCH candidates/[id] | POST candidates/[id]/hire | POST checklist-items
projects: GET/POST projects | GET/PATCH projects/[id] | GET projects/[id]/financials | POST projects/[id]/members | POST projects/[id]/milestones
tasks: POST tasks | GET/PATCH tasks/[id] | POST tasks/[id]/comments
crm: POST crm/companies | POST crm/contacts | POST crm/leads | POST crm/activities | POST crm/opportunities | PATCH crm/opportunities/[id] | POST crm/opportunities/[id]/convert
purchasing: GET/POST purchasing/requests | POST purchasing/requests/[id]/rfq | POST purchasing/rfqs/[id]/quotes | POST purchasing/rfqs/[id]/select
            POST purchasing/requests/[id]/po | POST purchasing/orders/[id]/receipts | POST purchasing/stock
            GET/POST purchasing/vendors | PATCH purchasing/vendors/[id] | POST purchasing/vendors/[id]/parts | GET/POST purchasing/parts | PATCH purchasing/parts/[id]
finance: POST finance/invoices | POST finance/invoices/[id]/payments | POST finance/bills | POST finance/bills/[id]/payments | POST finance/expenses | POST finance/expenses/[id]/reimburse
documents: POST documents (multipart) | POST documents/[id]/versions | GET documents/[id]/download (?v=, ?inline=1) | POST documents/[id]/submit | POST folders
exports: GET export/{employees|projects|purchase-requests|purchase-orders|invoices|audit}
settings: PATCH settings/company | POST settings/modules | POST settings/users | POST settings/users/[id] | POST settings/import | POST settings/roles | PATCH settings/roles/[id]
          POST settings/departments | PUT settings/policies/[kind] | POST settings/delegations | POST settings/holidays | POST settings/jobs/[id] (retry)
```

## 8. Permission matrix

Roles are templates; each assignment adds a scope (company, department, project, team or self) and a person can hold several. Admins can edit roles and create custom ones in Settings.

| Permission | Super Admin | Management | HR Manager | Department Manager | Employee | Procurement | Stores | Finance | Sales |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| Manage company settings, modules and branding (`settings.manage`) | ✓ |  |  |  |  |  |  |  |  |
| Invite and deactivate users, assign roles (`users.manage`) | ✓ |  |  |  |  |  |  |  |  |
| Edit role templates (`roles.manage`) | ✓ |  |  |  |  |  |  |  |  |
| Read the audit log (`audit.read`) | ✓ | ✓ |  |  |  |  |  |  |  |
| View and retry background jobs (`jobs.manage`) | ✓ |  |  |  |  |  |  |  |  |
| Manage subscription and billing (`billing.manage`) | ✓ |  |  |  |  |  |  |  |  |
| View company-wide KPIs and reports (`reports.company`) | ✓ | ✓ |  |  |  |  |  |  |  |
| View employee directory (`employees.read`) | ✓ | ✓ | ✓ | ✓ | ✓ |  |  |  |  |
| Create and edit employee records (`employees.manage`) | ✓ |  | ✓ |  |  |  |  |  |  |
| View and edit sensitive employee fields (salary, bank, PAN, DOB) (`employees.sensitive`) | ✓ |  | ✓ |  |  |  |  |  |  |
| Manage openings, candidates and interviews (`hr.recruit`) | ✓ |  | ✓ |  |  |  |  |  |  |
| View performance records, private employee files and leave reasons (`hr.confidential`) | ✓ |  | ✓ |  |  |  |  |  |  |
| Manage leave types, balances and holidays (`leave.manage`) | ✓ |  | ✓ |  |  |  |  |  |  |
| Manage shifts and view attendance (`attendance.manage`) | ✓ |  | ✓ | ✓ |  |  |  |  |  |
| View projects (`projects.read`) | ✓ | ✓ |  | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Create and edit projects, milestones and members (`projects.manage`) | ✓ |  |  | ✓ |  |  |  |  | ✓ |
| Create and assign tasks in scope (`tasks.manage`) | ✓ |  |  | ✓ | ✓ |  |  |  |  |
| View CRM records (`crm.read`) | ✓ | ✓ |  |  | ✓ |  |  | ✓ | ✓ |
| Create and edit CRM records (`crm.write`) | ✓ |  |  |  |  |  |  |  | ✓ |
| View finance figures (`finance.read`) | ✓ | ✓ |  | ✓ |  |  |  | ✓ |  |
| Create invoices and record customer payments (`finance.write`) | ✓ |  |  |  |  |  |  | ✓ |  |
| Record supplier bills and payments; reimburse expenses (`finance.bills`) | ✓ |  |  |  |  |  |  | ✓ |  |
| View purchasing and stock (`purchasing.read`) | ✓ | ✓ |  | ✓ |  | ✓ | ✓ | ✓ |  |
| Raise purchase requests (`purchasing.request`) | ✓ |  |  |  | ✓ | ✓ |  |  |  |
| Run RFQs, enter quotes, issue purchase orders (`purchasing.buy`) | ✓ |  |  |  |  | ✓ |  |  |  |
| Receive goods against purchase orders (`stores.receive`) | ✓ |  |  |  |  |  | ✓ |  |  |
| Issue and adjust stock (`stores.issue`) | ✓ |  |  |  |  |  | ✓ |  |  |
| View shared documents (`documents.read`) | ✓ | ✓ | ✓ | ✓ | ✓ |  |  |  |  |
| Manage all company folders and documents (`documents.manage`) | ✓ |  |  |  |  |  |  |  |  |
| Default scope | company | company | company | department | self | company | company | company | company |
| Approval limit | none | ₹1,00,00,000 | none | ₹2,00,000 | none | none | none | none | none |

Rules enforced in code on top of the matrix: nobody approves their own request (the step moves to their manager or an admin); private HR files, performance records and leave reasons need `hr.confidential` in scope or being the employee; sensitive employee fields (salary, PAN, bank, DOB) need `employees.sensitive` in scope or being the employee; company-wide invoices need company-scoped `finance.read`; POs are limited to the viewer's projects and purchase requests unless their purchasing scope is company-wide.

## 9. Main flows

- **Purchase to delivery:** engineer raises a PR on a project → procurement runs an RFQ, enters quotes (unit price, freight, packaging, duties, tooling, samples, MOQ, lead time, capacity, exclusions) and the comparison ranks by total delivered cost → selection goes to approval (department head; Management from ₹2,00,000) → procurement issues the PO in the legal entity's name → stores records partial receipts (outstanding stays visible, stock and average cost update once) → project owner and requester are notified → finance records the bill (only up to received quantity) and payments.
- **Leave:** employee submits → manager approves in Approvals → employee notified → balance updated once → team calendar shows the absence without the reason.
- **Customer to project:** opportunity marked won → "Create project" carries over the customer, contact and deal → milestones and tasks assigned → tasks appear in the assignee's My Work and on the board.
- **Hire to employee:** candidate at offer → "Hire" creates the employee record from the candidate (nothing re-entered) with an onboarding checklist → "Send invite" on the profile links a sign-in to that same record.
- **Attendance:** check-in/out with breaks, optional location, overnight shifts; corrections and overtime go through approval.

Finance definitions (shown in the app next to the numbers): invoiced revenue excludes GST; cash received is payments actually recorded; open commitments are (ordered − billed) × PO price; actual cost is bills + approved expenses + stock issued from general stock; forecast = actual + open commitments; cash paid is supplier payments + reimbursements. Commitments drop as bills arrive, so nothing is counted twice.

## 10. Design system

Tokens and components live in `app/globals.css` and `components/ui.tsx`. The look follows aerionix.in: black, warm ivory and gold, Space Grotesk headings, Geist text, Geist Mono uppercase labels, pill buttons, and the Aerionix wordmark in the sidebar and on the sign-in page (shown when the brand name is "Aerionix"; other brand names get a letter mark).

**Themes (added 15/12/2026).** A theme is a palette plus a mode. Palettes: **Aerionix** (default), **Graphite** (neutral, uses the brand colour from Settings), **Midnight** (deep blue and cyan), **High contrast**. Each has a light and a dark mode, and mode can follow the device. An admin sets the company default under Settings > Company (also step 2 of the setup wizard); each person can pick their own from the Theme button in the top bar or under My profile, and "Use company default" clears it. Stored in `companies.default_palette` and `users.palette` / `users.theme` (migration `005_themes.sql`), applied server-side as `data-palette` and `data-theme` on `<html>`, so there is no flash on load. Every palette defines the same tokens, so adding a fifth is one CSS block plus one entry in `PALETTES` (`components/client.tsx`) and the two enum checks. Screenshots: `docs/screenshots/themes/`.

Also in the system: spacing and type scales, badges that always carry text (status is never shown by colour alone), tables with right-aligned numbers, KPI cards, bars, board, timeline, calendar, org chart, empty states with a next step, inline confirmations instead of browser dialogs, form errors tied to fields with `aria-describedby`, skip link, visible focus, 44 px touch targets on mobile, motion disabled under "reduce motion".

## 11. Integrations and what is not connected

| Dependency | State |
|---|---|
| Email (SMTP) | Implemented with nodemailer. Not configured in this environment, so emails are logged as "skipped". Not yet tested against a real mail server |
| File storage | Local disk, AES-256-GCM encrypted. S3 driver not implemented; selecting it shows "not configured" |
| Sign-in | Built-in email + password (scrypt), TOTP MFA, idle expiry, revocation. No SSO |
| Accounting, payroll, GST filing | Not connected. Use CSV exports |
| Real-time | Notifications stream over SSE (server checks every 5 s) |

## 12. Test results

Run on 14/12/2026 against the production build (`next build && next start`), fresh demo seed. Full output: `docs/test-results/all-workflows.tap`.

| Workflow | Cases | Result |
|---|---|---|
| A. Purchase to delivery | 11 | pass |
| B. Employee leave | 6 | pass |
| C. Customer to project | 5 | pass |
| D. Access control (URLs, API, search, downloads, exports, cross-company, module disable) | 5 | pass |
| E. Hire to employee, then invite the same record (extra) | 2 | pass |
| F. Themes (personal choice, company default, admin only) | 3 | 3 pass |
| Total incl. suite wrappers (rerun 15/12/2026) | 38 | 38 pass, 0 fail |

Also: `tsc --noEmit` clean; `next build` clean with no warnings; a role smoke test renders 40 pages as five roles with no server errors (forbidden pages return 404 or a "no access" state).

## 13. Accessibility

Automated: axe-core 4.14 with WCAG 2.0, 2.1 and 2.2 A/AA rules on 23 key pages, in all four palettes in light and dark on desktop (1366×900) and the Aerionix palette in light and dark on mobile (390×844), rerun 15/12/2026: **224 page checks, 0 violations** (`docs/test-results/a11y.json`). Issues found and fixed during the audit: brand-button contrast in dark mode, calendar grid semantics, a mislabelled toolbar.

Not yet done: manual screen-reader passes (NVDA, VoiceOver) and a manual keyboard walkthrough of every flow. Automated tools catch roughly a third of WCAG issues, so treat this as necessary but not sufficient.

## 14. Dashboard performance (target under 2 s)

Dataset: the Aerionix demo company inflated with `scripts/perf-data.ts` to 211 employees, 63 projects, 6,011 tasks, 800 purchase orders, 5,000 notifications and 5,000 activity entries. Server: `next start` and PostgreSQL 16 on the same 4-vCPU Intel Xeon 2.3 GHz container with 15 GB RAM. Browser: headless Chrome via Playwright, 1366×900. Home page `/`, 10 measured loads after one warm-up, median (p95 for full load).

| Network and device | Role | TTFB | DOM ready | Full load (p95) | Server data time |
|---|---|---|---|---|---|
| Localhost, desktop CPU, cache on | Leadership | 29 ms | 52 ms | 57 ms (81) | 13 ms |
| | Department manager | 16 ms | 33 ms | 37 ms (51) | 6 ms |
| | Employee | 19 ms | 42 ms | 46 ms (62) | 5 ms |
| 9 Mbps / 60 ms RTT + 4× CPU slowdown, cache off | Leadership | 62 ms | 224 ms | 412 ms (476) | 12 ms |
| | Department manager | 62 ms | 226 ms | 421 ms (426) | 6 ms |
| | Employee | 62 ms | 200 ms | 398 ms (425) | 5 ms |

All profiles are well under 2 s. Caveats: database and app share one machine with no other load; real mobile radios add variable latency beyond the emulated 60 ms.

## 15. Not done yet

- Expansion modules (Payroll, Sales, Meetings, Knowledge Base, Communication, Advanced Analytics, AI Assistant): not started.
- S3 storage driver, SSO, and testing SMTP against a real provider.
- Field-level encryption of salary/PAN/bank columns at rest (they are access-controlled and redacted, and disk/database encryption is expected from the host).
- Shared rate-limit store for multi-instance deployments.
- Setup wizard timing with a real first-time admin (target under 30 minutes) has not been measured.
- Employee directory: the Employee role sees only their own record by default. To open the company directory to everyone, change the Employee role's `employees.read` scope to company in Settings; field redaction still applies.

## 16. Delivery checklist

- [x] Foundation: auth, MFA, sessions, roles with scopes, audit log, approvals engine, jobs, notifications
- [x] Ten first-release modules with list, detail and create flows
- [x] Global search, quick actions, saved filters, pins, light/dark, mobile navigation
- [x] Setup wizard, CSV import with preview, demo data separated and labelled
- [x] Workflows A–D (plus E, hire to employee) passing against the production build
- [x] Accessibility audit with 0 automated violations
- [x] Dashboard performance measured, under 2 s
- [x] README: setup, environment, deployment, backup and restore
- [ ] Configure SMTP, set `DATA_ENCRYPTION_KEY`, choose hosting and run the first production deploy (needs your accounts)
- [ ] Manual screen-reader and keyboard review
- [ ] Expansion modules
