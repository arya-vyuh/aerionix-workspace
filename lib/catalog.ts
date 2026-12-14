// Static catalog: modules, permissions and role templates.

export type ModuleKey =
  | "people" | "hr" | "attendance" | "projects" | "crm" | "finance" | "documents" | "purchasing";

export const MODULES: { key: ModuleKey; name: string; description: string; dependsOn: ModuleKey[] }[] = [
  { key: "people", name: "Employee Management", description: "Directory, profiles, org chart, contracts.", dependsOn: [] },
  { key: "hr", name: "HR", description: "Recruitment, onboarding, leave, holidays, performance.", dependsOn: ["people"] },
  { key: "attendance", name: "Attendance", description: "Check-in, breaks, shifts, overtime, corrections.", dependsOn: ["people"] },
  { key: "projects", name: "Projects & Tasks", description: "Projects, milestones, boards, timelines, tasks.", dependsOn: [] },
  { key: "crm", name: "CRM", description: "Companies, contacts, leads, opportunities.", dependsOn: [] },
  { key: "finance", name: "Finance", description: "Invoices, payments, bills, expenses, budgets.", dependsOn: [] },
  { key: "documents", name: "Documents", description: "Folders, versions, approvals, private files.", dependsOn: [] },
  { key: "purchasing", name: "Purchasing & Inventory", description: "Vendors, parts, RFQs, POs, receipts, stock.", dependsOn: [] },
];

/** What else stops working when a module is disabled (shown before disabling). */
export const MODULE_IMPACT: Record<ModuleKey, string[]> = {
  people: ["HR and Attendance depend on employee records and will also be hidden.", "Leave approvals stop accepting new requests."],
  hr: ["Leave requests and approvals are blocked.", "Recruitment pipeline is hidden."],
  attendance: ["Check-in and attendance approvals are blocked."],
  projects: ["Project links on purchase requests, expenses and invoices stay visible as read-only text.", "My Work stops showing tasks."],
  crm: ["Won opportunities can no longer create projects.", "Customer pipeline disappears from the leadership dashboard."],
  finance: ["Bills, invoices and expenses are blocked. Purchase orders still work but no bills can be recorded."],
  documents: ["Files attached to projects and employees become unreachable until re-enabled."],
  purchasing: ["Purchase requests, POs, receipts and stock movements are blocked.", "Outstanding commitments disappear from dashboards."],
};

export const PERMISSIONS: Record<string, string> = {
  "settings.manage": "Manage company settings, modules and branding",
  "users.manage": "Invite and deactivate users, assign roles",
  "roles.manage": "Edit role templates",
  "audit.read": "Read the audit log",
  "jobs.manage": "View and retry background jobs",
  "billing.manage": "Manage subscription and billing",
  "reports.company": "View company-wide KPIs and reports",
  "employees.read": "View employee directory",
  "employees.manage": "Create and edit employee records",
  "employees.sensitive": "View and edit sensitive employee fields (salary, bank, PAN, DOB)",
  "hr.recruit": "Manage openings, candidates and interviews",
  "hr.confidential": "View performance records, private employee files and leave reasons",
  "leave.manage": "Manage leave types, balances and holidays",
  "attendance.manage": "Manage shifts and view attendance",
  "projects.read": "View projects",
  "projects.manage": "Create and edit projects, milestones and members",
  "tasks.manage": "Create and assign tasks in scope",
  "crm.read": "View CRM records",
  "crm.write": "Create and edit CRM records",
  "finance.read": "View finance figures",
  "finance.write": "Create invoices and record customer payments",
  "finance.bills": "Record supplier bills and payments; reimburse expenses",
  "purchasing.read": "View purchasing and stock",
  "purchasing.request": "Raise purchase requests",
  "purchasing.buy": "Run RFQs, enter quotes, issue purchase orders",
  "stores.receive": "Receive goods against purchase orders",
  "stores.issue": "Issue and adjust stock",
  "documents.read": "View shared documents",
  "documents.manage": "Manage all company folders and documents",
};
export const ALL_PERMISSIONS = Object.keys(PERMISSIONS);

/** Which module a permission belongs to (permission is void if module disabled). */
export const PERMISSION_MODULE: Record<string, ModuleKey | undefined> = {
  "employees.read": "people", "employees.manage": "people", "employees.sensitive": "people",
  "hr.recruit": "hr", "hr.confidential": "hr", "leave.manage": "hr",
  "attendance.manage": "attendance",
  "projects.read": "projects", "projects.manage": "projects", "tasks.manage": "projects",
  "crm.read": "crm", "crm.write": "crm",
  "finance.read": "finance", "finance.write": "finance", "finance.bills": "finance",
  "purchasing.read": "purchasing", "purchasing.request": "purchasing", "purchasing.buy": "purchasing",
  "stores.receive": "purchasing", "stores.issue": "purchasing",
  "documents.read": "documents", "documents.manage": "documents",
};

export type RoleTemplate = { key: string; name: string; description: string; permissions: string[]; approvalLimit?: number | null; defaultScope: "company" | "department" | "self" | "team" };

export const ROLE_TEMPLATES: RoleTemplate[] = [
  { key: "super_admin", name: "Super Admin", description: "Company settings, users, roles, modules, billing, security and audit.", permissions: ALL_PERMISSIONS, approvalLimit: null, defaultScope: "company" },
  { key: "management", name: "Management", description: "Company KPIs, financial reports and approvals within authority.", permissions: ["reports.company", "employees.read", "projects.read", "crm.read", "finance.read", "purchasing.read", "documents.read", "audit.read"], approvalLimit: 10000000, defaultScope: "company" },
  { key: "hr_manager", name: "HR Manager", description: "Employees, hiring, attendance, leave and authorised confidential records.", permissions: ["employees.read", "employees.manage", "employees.sensitive", "hr.recruit", "hr.confidential", "leave.manage", "attendance.manage", "documents.read"], defaultScope: "company" },
  { key: "dept_manager", name: "Department Manager", description: "Assigned teams, projects, budgets and approvals.", permissions: ["employees.read", "attendance.manage", "projects.read", "projects.manage", "tasks.manage", "finance.read", "purchasing.read", "documents.read"], approvalLimit: 200000, defaultScope: "department" },
  { key: "employee", name: "Employee", description: "Own work, attendance, requests, profile and shared documents.", permissions: ["employees.read", "projects.read", "tasks.manage", "purchasing.request", "documents.read", "crm.read"], defaultScope: "self" },
  { key: "procurement", name: "Procurement", description: "Buyer: RFQs, quotes and issuing approved POs.", permissions: ["purchasing.read", "purchasing.request", "purchasing.buy", "projects.read"], defaultScope: "company" },
  { key: "stores", name: "Stores", description: "Receive goods, issue and adjust stock.", permissions: ["purchasing.read", "stores.receive", "stores.issue", "projects.read"], defaultScope: "company" },
  { key: "finance", name: "Finance", description: "Invoices, payments, supplier bills and expense reimbursement.", permissions: ["finance.read", "finance.write", "finance.bills", "purchasing.read", "projects.read", "crm.read"], defaultScope: "company" },
  { key: "sales", name: "Sales", description: "CRM pipeline and converting won deals to projects.", permissions: ["crm.read", "crm.write", "projects.read", "projects.manage"], defaultScope: "company" },
];

export const APPROVAL_KINDS = ["leave", "expense", "purchase", "document", "attendance"] as const;
export type ApprovalKind = (typeof APPROVAL_KINDS)[number];
export const APPROVAL_KIND_MODULE: Record<ApprovalKind, ModuleKey> = {
  leave: "hr", expense: "finance", purchase: "purchasing", document: "documents", attendance: "attendance",
};

/** Default multi-step policies with thresholds (INR). */
export const DEFAULT_POLICIES: Record<ApprovalKind, { name: string; min_amount: number; approver_type: string; approver_role_key?: string }[]> = {
  leave: [{ name: "Reporting manager", min_amount: 0, approver_type: "manager" }],
  expense: [
    { name: "Reporting manager", min_amount: 0, approver_type: "manager" },
    { name: "Finance review", min_amount: 25000, approver_type: "role", approver_role_key: "finance" },
  ],
  purchase: [
    { name: "Department manager", min_amount: 0, approver_type: "department_head" },
    { name: "Management", min_amount: 200000, approver_type: "role", approver_role_key: "management" },
  ],
  document: [{ name: "Department head", min_amount: 0, approver_type: "department_head" }],
  attendance: [{ name: "Reporting manager", min_amount: 0, approver_type: "manager" }],
};
