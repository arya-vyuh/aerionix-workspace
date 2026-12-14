-- 002_people: employees, HR, leave, attendance
create table employees (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  user_id uuid unique references users(id),
  employee_code text,
  name text not null,
  work_email text,
  phone text,
  title text,
  department_id uuid references departments(id),
  manager_id uuid references employees(id),
  employment_status text not null default 'active' check (employment_status in ('onboarding','active','on_leave','notice','exited')),
  employment_type text not null default 'full_time' check (employment_type in ('full_time','part_time','contract','intern')),
  start_date date,
  end_date date,
  location text,
  skills text[] not null default '{}',
  bio text,
  -- personal (self-editable)
  personal_email text,
  personal_phone text,
  address text,
  emergency_contact text,
  -- sensitive (employees.sensitive.*)
  date_of_birth date,
  pan text,
  bank_account text,
  ifsc text,
  annual_ctc numeric(14,2),
  candidate_id uuid,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, employee_code)
);
create index on employees(company_id, department_id);
create index on employees(manager_id);

create table contracts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  employee_id uuid not null references employees(id) on delete cascade,
  contract_type text not null,
  start_date date not null,
  end_date date,
  notice_days int,
  terms text,
  created_at timestamptz not null default now()
);

create table holidays (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  date date not null,
  name text not null,
  optional boolean not null default false,
  unique (company_id, date, name)
);

create table leave_types (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  name text not null,
  annual_quota numeric(5,1) not null default 0,
  paid boolean not null default true,
  unique (company_id, name)
);

create table leave_balances (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  employee_id uuid not null references employees(id) on delete cascade,
  leave_type_id uuid not null references leave_types(id) on delete cascade,
  year int not null,
  entitled numeric(5,1) not null default 0,
  used numeric(5,1) not null default 0,
  unique (employee_id, leave_type_id, year)
);

create table leave_requests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  employee_id uuid not null references employees(id) on delete cascade,
  leave_type_id uuid not null references leave_types(id),
  start_date date not null,
  end_date date not null,
  half_day boolean not null default false,
  days numeric(5,1) not null,
  reason text, -- private: employee, approvers, HR confidential only
  status text not null default 'pending' check (status in ('draft','pending','approved','rejected','withdrawn','cancelled')),
  approval_request_id uuid references approval_requests(id),
  balance_applied boolean not null default false,
  created_at timestamptz not null default now(),
  check (end_date >= start_date)
);
create index on leave_requests(company_id, start_date);

create table job_openings (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  title text not null,
  department_id uuid references departments(id),
  hiring_manager_id uuid references users(id),
  status text not null default 'open' check (status in ('draft','open','on_hold','closed')),
  openings int not null default 1,
  description text,
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create table candidates (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  opening_id uuid references job_openings(id),
  name text not null,
  email text,
  phone text,
  source text,
  stage text not null default 'applied' check (stage in ('applied','screening','interview','offer','hired','rejected','withdrawn')),
  expected_ctc numeric(14,2),
  offered_title text,
  offered_start_date date,
  notes text,
  employee_id uuid references employees(id),
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create table interviews (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  candidate_id uuid not null references candidates(id) on delete cascade,
  scheduled_at timestamptz not null,
  interviewer_id uuid references users(id),
  mode text default 'onsite',
  status text not null default 'scheduled' check (status in ('scheduled','completed','cancelled')),
  feedback text,
  recommendation text check (recommendation in ('strong_yes','yes','no','strong_no'))
);

create table checklists (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  employee_id uuid not null references employees(id) on delete cascade,
  kind text not null check (kind in ('onboarding','offboarding')),
  title text not null,
  created_at timestamptz not null default now()
);
create table checklist_items (
  id uuid primary key default gen_random_uuid(),
  checklist_id uuid not null references checklists(id) on delete cascade,
  title text not null,
  owner_id uuid references users(id),
  due_date date,
  done_at timestamptz,
  done_by uuid references users(id),
  position int not null default 0
);

create table performance_reviews (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  employee_id uuid not null references employees(id) on delete cascade,
  reviewer_id uuid references users(id),
  period text not null,
  goals text,
  summary text,
  outcome text,
  created_at timestamptz not null default now()
);

-- Attendance
create table shifts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  name text not null,
  start_time time not null,
  end_time time not null,
  break_minutes int not null default 60,
  overnight boolean generated always as (end_time <= start_time) stored,
  unique (company_id, name)
);
alter table employees add column shift_id uuid references shifts(id);

create table attendance_sessions (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  employee_id uuid not null references employees(id) on delete cascade,
  work_date date not null,
  check_in_at timestamptz not null,
  check_out_at timestamptz,
  check_in_location jsonb,
  check_out_location jsonb,
  source text not null default 'web',
  corrected boolean not null default false,
  created_at timestamptz not null default now(),
  check (check_out_at is null or check_out_at > check_in_at)
);
-- one open check-in per employee
create unique index attendance_one_open on attendance_sessions(employee_id) where check_out_at is null;
create index on attendance_sessions(company_id, work_date);

create table attendance_breaks (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references attendance_sessions(id) on delete cascade,
  start_at timestamptz not null,
  end_at timestamptz
);
create unique index attendance_one_open_break on attendance_breaks(session_id) where end_at is null;

create table attendance_corrections (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  employee_id uuid not null references employees(id) on delete cascade,
  session_id uuid references attendance_sessions(id),
  work_date date not null,
  requested_check_in timestamptz not null,
  requested_check_out timestamptz not null,
  reason text not null,
  status text not null default 'pending',
  approval_request_id uuid references approval_requests(id),
  created_at timestamptz not null default now()
);

create table overtime_requests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  employee_id uuid not null references employees(id) on delete cascade,
  work_date date not null,
  minutes int not null check (minutes > 0),
  reason text not null,
  status text not null default 'pending',
  approval_request_id uuid references approval_requests(id),
  created_at timestamptz not null default now()
);
