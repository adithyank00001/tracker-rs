-- Migration: Create bug_report table for in-app bug reports
-- Stores user-submitted bug reports from the dashboard, linked to auth.users

create table if not exists public.bug_report (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,
  user_email text not null,
  report text not null,
  created_at timestamptz not null default now()
);

-- Enable Row Level Security so reports are tied to their creator
alter table public.bug_report enable row level security;

-- Allow authenticated users to insert their own bug reports
create policy "Users can insert own bug_report"
  on public.bug_report
  for insert
  with check (auth.uid() = user_id);

-- Allow users to view only their own bug reports (for future use)
create policy "Users can view own bug_report"
  on public.bug_report
  for select
  using (auth.uid() = user_id);

-- Optional index to speed up lookups by user_id
create index if not exists bug_report_user_id_idx
  on public.bug_report (user_id);

