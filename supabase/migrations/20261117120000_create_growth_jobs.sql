create table public.growth_jobs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  module text not null default 'growth' check (module = 'growth'),
  record_type text not null default 'job' check (record_type = 'job'),
  external_id text not null,
  name text not null,
  status text not null check (status in ('running', 'review', 'approved', 'archived', 'failed')),
  source_repo text not null default 'distronow-native',
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, external_id)
);
create index growth_jobs_project_created_idx on public.growth_jobs(project_id, created_at desc);
-- All access passes through project-authorized server routes.
alter table public.growth_jobs enable row level security;
revoke all on table public.growth_jobs from anon, authenticated;
grant all on table public.growth_jobs to service_role;
