-- 004: purchasing, inventory, finance, documents
create table vendors (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  name text not null,
  gstin text,
  city text,
  state text,
  contact_name text,
  email text,
  phone text,
  capabilities text[] not null default '{}',
  monthly_capacity int,
  payment_terms text,
  notes text,
  status text not null default 'active' check (status in ('active','on_hold','blocked')),
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create table parts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  sku text not null,
  name text not null,
  description text,
  category text,
  material text,
  uom text not null default 'pcs',
  reorder_level numeric(14,3) not null default 0,
  on_hand numeric(14,3) not null default 0,
  avg_cost numeric(14,4) not null default 0,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  unique (company_id, sku),
  check (on_hand >= 0)
);

create table vendor_parts (
  vendor_id uuid not null references vendors(id) on delete cascade,
  part_id uuid not null references parts(id) on delete cascade,
  vendor_sku text,
  moq numeric(14,3),
  lead_time_days int,
  last_unit_price numeric(14,4),
  primary key (vendor_id, part_id)
);

create table purchase_requests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  number text not null,
  title text not null,
  requester_id uuid not null references users(id),
  project_id uuid references projects(id),
  department_id uuid references departments(id),
  needed_by date,
  justification text,
  status text not null default 'submitted' check (status in ('draft','submitted','sourcing','pending_approval','approved','ordered','rejected','cancelled','closed')),
  approval_request_id uuid references approval_requests(id),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  unique (company_id, number)
);
create table purchase_request_lines (
  id uuid primary key default gen_random_uuid(),
  pr_id uuid not null references purchase_requests(id) on delete cascade,
  part_id uuid references parts(id),
  description text not null,
  qty numeric(14,3) not null check (qty > 0),
  uom text not null default 'pcs',
  est_unit_price numeric(14,4)
);

create table rfqs (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  number text not null,
  pr_id uuid not null references purchase_requests(id),
  delivery_location text not null default 'Manipal, Karnataka',
  due_date date,
  notes text,
  status text not null default 'open' check (status in ('open','evaluating','awarded','cancelled')),
  created_by uuid references users(id),
  created_at timestamptz not null default now(),
  unique (company_id, number)
);

create table quotes (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  rfq_id uuid not null references rfqs(id) on delete cascade,
  vendor_id uuid not null references vendors(id),
  qty numeric(14,3) not null,
  unit_price numeric(14,4) not null,
  freight numeric(14,2) not null default 0,
  packaging numeric(14,2) not null default 0,
  duties numeric(14,2) not null default 0,
  tooling_cost numeric(14,2) not null default 0,
  sample_cost numeric(14,2) not null default 0,
  other_one_time numeric(14,2) not null default 0,
  gst_rate numeric(5,2) not null default 18,
  lead_time_days int,
  monthly_capacity int,
  moq numeric(14,3),
  valid_until date,
  payment_terms text,
  exclusions text,
  notes text,
  status text not null default 'received' check (status in ('received','selected','rejected')),
  created_at timestamptz not null default now(),
  unique (rfq_id, vendor_id)
);

create table purchase_orders (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  number text not null,
  pr_id uuid references purchase_requests(id),
  quote_id uuid references quotes(id),
  vendor_id uuid not null references vendors(id),
  project_id uuid references projects(id),
  legal_entity_name text not null,
  legal_entity_address text,
  legal_entity_gstin text,
  ship_to text,
  status text not null default 'draft' check (status in ('draft','issued','partially_received','received','closed','cancelled')),
  issue_date date,
  expected_date date,
  gst_rate numeric(5,2) not null default 18,
  subtotal numeric(14,2) not null default 0,
  tax numeric(14,2) not null default 0,
  total numeric(14,2) not null default 0,
  payment_terms text,
  issued_by uuid references users(id),
  created_at timestamptz not null default now(),
  unique (company_id, number)
);
create table po_lines (
  id uuid primary key default gen_random_uuid(),
  po_id uuid not null references purchase_orders(id) on delete cascade,
  kind text not null default 'item' check (kind in ('item','charge')),
  part_id uuid references parts(id),
  description text not null,
  qty_ordered numeric(14,3) not null check (qty_ordered > 0),
  qty_received numeric(14,3) not null default 0,
  qty_billed numeric(14,3) not null default 0,
  unit_price numeric(14,4) not null,
  uom text not null default 'pcs',
  check (qty_received <= qty_ordered),
  check (qty_billed <= qty_ordered)
);

create table goods_receipts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  number text not null,
  po_id uuid not null references purchase_orders(id),
  received_on date not null,
  received_by uuid not null references users(id),
  delivery_note text,
  notes text,
  idempotency_key text not null,
  created_at timestamptz not null default now(),
  unique (company_id, number),
  unique (company_id, idempotency_key)
);
create table goods_receipt_lines (
  id uuid primary key default gen_random_uuid(),
  receipt_id uuid not null references goods_receipts(id) on delete cascade,
  po_line_id uuid not null references po_lines(id),
  qty_received numeric(14,3) not null check (qty_received >= 0),
  qty_rejected numeric(14,3) not null default 0
);

create table stock_movements (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  part_id uuid not null references parts(id),
  qty numeric(14,3) not null check (qty <> 0),
  kind text not null check (kind in ('receipt','issue','return','adjustment')),
  unit_cost numeric(14,4) not null default 0,
  project_id uuid references projects(id),
  charge_to_project boolean not null default false,
  ref_type text,
  ref_id uuid,
  note text,
  idempotency_key text not null,
  created_by uuid references users(id),
  created_at timestamptz not null default now(),
  unique (company_id, idempotency_key)
);
create index on stock_movements(part_id, created_at desc);
create index on stock_movements(project_id);

-- Finance
create table invoices (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  number text not null,
  crm_company_id uuid references crm_companies(id),
  project_id uuid references projects(id),
  issue_date date not null,
  due_date date,
  description text,
  subtotal numeric(14,2) not null,
  gst_rate numeric(5,2) not null default 18,
  tax numeric(14,2) not null,
  total numeric(14,2) not null,
  amount_received numeric(14,2) not null default 0,
  status text not null default 'issued' check (status in ('draft','issued','partially_paid','paid','void')),
  created_by uuid references users(id),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  unique (company_id, number),
  check (amount_received <= total)
);
create table invoice_payments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  invoice_id uuid not null references invoices(id),
  amount numeric(14,2) not null check (amount > 0),
  received_on date not null,
  method text,
  reference text,
  idempotency_key text not null,
  created_by uuid references users(id),
  created_at timestamptz not null default now(),
  unique (company_id, idempotency_key)
);

create table vendor_bills (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  vendor_id uuid not null references vendors(id),
  po_id uuid references purchase_orders(id),
  project_id uuid references projects(id),
  bill_number text not null,
  bill_date date not null,
  due_date date,
  subtotal numeric(14,2) not null,
  tax numeric(14,2) not null default 0,
  total numeric(14,2) not null,
  amount_paid numeric(14,2) not null default 0,
  status text not null default 'open' check (status in ('open','partially_paid','paid','void')),
  idempotency_key text not null,
  created_by uuid references users(id),
  created_at timestamptz not null default now(),
  unique (company_id, vendor_id, bill_number),
  unique (company_id, idempotency_key),
  check (amount_paid <= total)
);
create table vendor_bill_lines (
  id uuid primary key default gen_random_uuid(),
  bill_id uuid not null references vendor_bills(id) on delete cascade,
  po_line_id uuid references po_lines(id),
  description text not null,
  qty numeric(14,3) not null,
  unit_price numeric(14,4) not null,
  amount numeric(14,2) not null
);
create table vendor_payments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  bill_id uuid not null references vendor_bills(id),
  amount numeric(14,2) not null check (amount > 0),
  paid_on date not null,
  method text,
  reference text,
  idempotency_key text not null,
  created_by uuid references users(id),
  created_at timestamptz not null default now(),
  unique (company_id, idempotency_key)
);

create table expenses (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  employee_id uuid not null references employees(id),
  project_id uuid references projects(id),
  category text not null,
  description text not null,
  amount numeric(14,2) not null check (amount > 0),
  spent_on date not null,
  status text not null default 'pending' check (status in ('draft','pending','approved','rejected','reimbursed','withdrawn')),
  approval_request_id uuid references approval_requests(id),
  reimbursed_on date,
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

-- Documents
create table folders (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  name text not null,
  parent_id uuid references folders(id) on delete cascade,
  kind text not null check (kind in ('company','department','project','employee','personal')),
  department_id uuid references departments(id),
  project_id uuid references projects(id) on delete cascade,
  employee_id uuid references employees(id) on delete cascade,
  owner_id uuid references users(id),
  created_at timestamptz not null default now()
);

create table documents (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  folder_id uuid not null references folders(id) on delete cascade,
  title text not null,
  description text,
  owner_id uuid not null references users(id),
  status text not null default 'draft' check (status in ('draft','in_review','approved','rejected','archived')),
  approval_request_id uuid references approval_requests(id),
  entity_type text,
  entity_id uuid,
  current_version int not null default 0,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on documents(company_id, folder_id);
create index on documents(entity_type, entity_id);

create table document_versions (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references documents(id) on delete cascade,
  version int not null,
  storage_key text not null,
  filename text not null,
  mime text not null,
  size_bytes bigint not null,
  sha256 text not null,
  note text,
  uploaded_by uuid references users(id),
  uploaded_at timestamptz not null default now(),
  unique (document_id, version)
);

create table document_shares (
  document_id uuid not null references documents(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  primary key (document_id, user_id)
);
