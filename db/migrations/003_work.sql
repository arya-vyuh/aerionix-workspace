-- 003_work: CRM, projects, tasks, activity
create table crm_companies (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  name text not null,
  industry text,
  website text,
  city text,
  gstin text,
  owner_id uuid references users(id),
  notes text,
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);
create table crm_contacts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  crm_company_id uuid references crm_companies(id),
  name text not null,
  title text,
  email text,
  phone text,
  owner_id uuid references users(id),
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);
create table leads (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  name text not null,
  organisation text,
  email text,
  phone text,
  source text,
  status text not null default 'new' check (status in ('new','contacted','qualified','disqualified','converted')),
  owner_id uuid references users(id),
  follow_up_on date,
  opportunity_id uuid,
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);
create table opportunities (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  name text not null,
  crm_company_id uuid references crm_companies(id),
  contact_id uuid references crm_contacts(id),
  stage text not null default 'qualification' check (stage in ('qualification','proposal','negotiation','won','lost')),
  amount numeric(14,2) not null default 0,
  probability int not null default 20,
  expected_close date,
  owner_id uuid references users(id),
  follow_up_on date,
  lost_reason text,
  won_at timestamptz,
  project_id uuid,
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);
create table crm_activities (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  crm_company_id uuid references crm_companies(id),
  contact_id uuid references crm_contacts(id),
  opportunity_id uuid references opportunities(id),
  lead_id uuid references leads(id),
  kind text not null check (kind in ('call','email','meeting','note')),
  summary text not null,
  occurred_at timestamptz not null default now(),
  author_id uuid references users(id)
);

create table projects (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  code text not null,
  name text not null,
  description text,
  owner_id uuid references users(id),
  department_id uuid references departments(id),
  crm_company_id uuid references crm_companies(id),
  contact_id uuid references crm_contacts(id),
  opportunity_id uuid references opportunities(id),
  status text not null default 'active' check (status in ('planned','active','blocked','on_hold','completed','cancelled')),
  health text not null default 'on_track' check (health in ('on_track','at_risk','off_track')),
  start_date date,
  due_date date,
  budget numeric(14,2) not null default 0,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  unique (company_id, code)
);
alter table opportunities add constraint opp_project_fk foreign key (project_id) references projects(id);

create table project_members (
  project_id uuid not null references projects(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  role text not null default 'member',
  primary key (project_id, user_id)
);

create table milestones (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  project_id uuid not null references projects(id) on delete cascade,
  name text not null,
  due_date date,
  owner_id uuid references users(id),
  status text not null default 'open' check (status in ('open','done','missed')),
  created_at timestamptz not null default now()
);

create table tasks (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  project_id uuid references projects(id) on delete cascade,
  milestone_id uuid references milestones(id) on delete set null,
  parent_id uuid references tasks(id) on delete cascade,
  title text not null,
  description text,
  status text not null default 'todo' check (status in ('todo','in_progress','blocked','done')),
  priority text not null default 'medium' check (priority in ('low','medium','high','urgent')),
  assignee_id uuid references users(id),
  creator_id uuid references users(id),
  due_date date,
  blocker text,
  recurrence text check (recurrence in ('daily','weekly','monthly')),
  recurrence_source_id uuid references tasks(id),
  position double precision not null default 0,
  completed_at timestamptz,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on tasks(assignee_id, status);
create index on tasks(project_id, status);

create table task_comments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references tasks(id) on delete cascade,
  author_id uuid not null references users(id),
  body text not null,
  created_at timestamptz not null default now()
);

create table activity (
  id bigserial primary key,
  company_id uuid not null references companies(id) on delete cascade,
  project_id uuid references projects(id) on delete cascade,
  entity_type text not null,
  entity_id uuid,
  actor_id uuid references users(id),
  summary text not null,
  link text,
  at timestamptz not null default now()
);
create index on activity(project_id, at desc);
