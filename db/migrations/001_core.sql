-- 001_core: tenancy, identity, roles, approvals, audit, notifications, jobs
create extension if not exists pgcrypto;

create table companies (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  brand_name text not null,
  legal_name text not null,
  legal_address text,
  gstin text,
  pan text,
  brand_color text not null default '#4f46e5',
  logo_url text,
  currency text not null default 'INR',
  date_format text not null default 'DD/MM/YYYY',
  timezone text not null default 'Asia/Kolkata',
  attendance_location_mode text not null default 'off' check (attendance_location_mode in ('off','optional','required')),
  setup_step int not null default 0,
  setup_completed_at timestamptz,
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create table users (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  email text not null,
  name text not null,
  password_hash text,
  mfa_secret text,
  mfa_enabled boolean not null default false,
  status text not null default 'active' check (status in ('invited','active','disabled')),
  invite_token_hash text,
  invite_expires_at timestamptz,
  theme text not null default 'system',
  last_login_at timestamptz,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  unique (email)
);
create index on users(company_id);

create table sessions (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  user_id uuid not null references users(id) on delete cascade,
  company_id uuid not null references companies(id) on delete cascade,
  mfa_passed boolean not null default false,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  ip text,
  user_agent text
);
create index on sessions(user_id);

create table company_modules (
  company_id uuid not null references companies(id) on delete cascade,
  module text not null,
  enabled boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid references users(id),
  primary key (company_id, module)
);

create table company_settings (
  company_id uuid not null references companies(id) on delete cascade,
  key text not null,
  value jsonb not null,
  primary key (company_id, key)
);

create table departments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  name text not null,
  code text,
  parent_id uuid references departments(id),
  head_user_id uuid references users(id),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  unique (company_id, name)
);

create table roles (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  key text not null,
  name text not null,
  description text,
  permissions text[] not null default '{}',
  approval_limit numeric(14,2),
  is_system boolean not null default false,
  created_at timestamptz not null default now(),
  unique (company_id, key)
);

create table user_roles (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  role_id uuid not null references roles(id) on delete cascade,
  scope_type text not null default 'company' check (scope_type in ('company','department','project','team','self')),
  scope_id uuid,
  created_at timestamptz not null default now(),
  unique (user_id, role_id, scope_type, scope_id)
);
create index on user_roles(user_id);

create table pins (
  user_id uuid not null references users(id) on delete cascade,
  path text not null,
  label text not null,
  position int not null default 0,
  primary key (user_id, path)
);

create table saved_filters (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  resource text not null,
  name text not null,
  query text not null,
  created_at timestamptz not null default now()
);

-- Approvals: one engine for leave, expense, purchase, document, attendance
create table approval_policies (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  kind text not null,
  name text not null,
  active boolean not null default true,
  unique (company_id, kind)
);

create table approval_policy_steps (
  id uuid primary key default gen_random_uuid(),
  policy_id uuid not null references approval_policies(id) on delete cascade,
  step_no int not null,
  name text not null,
  min_amount numeric(14,2) not null default 0,
  approver_type text not null check (approver_type in ('manager','department_head','project_owner','role','user')),
  approver_role_key text,
  approver_user_id uuid references users(id),
  unique (policy_id, step_no)
);

create table approval_requests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  kind text not null,
  entity_type text not null,
  entity_id uuid not null,
  title text not null,
  amount numeric(14,2),
  requester_id uuid not null references users(id),
  status text not null default 'pending' check (status in ('pending','approved','rejected','withdrawn')),
  current_step int,
  round int not null default 1,
  link text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  decided_at timestamptz
);
create index on approval_requests(company_id, status);
create index on approval_requests(entity_type, entity_id);

create table approval_steps (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references approval_requests(id) on delete cascade,
  round int not null default 1,
  step_no int not null,
  name text not null,
  approver_id uuid not null references users(id),
  delegate_id uuid references users(id),
  status text not null default 'waiting' check (status in ('waiting','pending','approved','rejected','skipped','cancelled')),
  acted_by uuid references users(id),
  acted_at timestamptz,
  comment text
);
create index on approval_steps(approver_id, status);
create index on approval_steps(delegate_id, status);

create table approval_events (
  id bigserial primary key,
  request_id uuid not null references approval_requests(id) on delete cascade,
  actor_id uuid references users(id),
  action text not null,
  comment text,
  at timestamptz not null default now()
);

create table delegations (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  from_user_id uuid not null references users(id),
  to_user_id uuid not null references users(id),
  starts_on date not null,
  ends_on date not null,
  note text,
  created_at timestamptz not null default now(),
  check (from_user_id <> to_user_id)
);

create table audit_log (
  id bigserial primary key,
  company_id uuid references companies(id) on delete cascade,
  actor_id uuid references users(id),
  at timestamptz not null default now(),
  entity_type text not null,
  entity_id text,
  action text not null,
  changes jsonb,
  ip text
);
create index on audit_log(company_id, at desc);
create index on audit_log(entity_type, entity_id);

create table notifications (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  kind text not null,
  title text not null,
  body text,
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index on notifications(user_id, read_at, created_at desc);

create table jobs (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references companies(id) on delete cascade,
  kind text not null,
  payload jsonb not null default '{}',
  status text not null default 'queued' check (status in ('queued','running','done','failed')),
  attempts int not null default 0,
  max_attempts int not null default 3,
  run_at timestamptz not null default now(),
  last_error text,
  dedupe_key text unique,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index on jobs(status, run_at);

create table email_outbox (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references companies(id) on delete cascade,
  to_email text not null,
  subject text not null,
  body text not null,
  status text not null default 'queued' check (status in ('queued','sent','failed','skipped')),
  error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

create table idempotency_keys (
  company_id uuid not null references companies(id) on delete cascade,
  key text not null,
  user_id uuid not null references users(id),
  scope text not null,
  response jsonb,
  created_at timestamptz not null default now(),
  primary key (company_id, scope, key)
);

create table sequences (
  company_id uuid not null references companies(id) on delete cascade,
  name text not null,
  value int not null default 0,
  primary key (company_id, name)
);
