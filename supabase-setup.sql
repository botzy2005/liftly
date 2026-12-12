-- Liftly database setup. Paste all of this into Supabase: SQL Editor -> New query -> Run.
-- Safe to run more than once.

-- 1) Each person's Liftly data, stored as small JSON chunks (one row per month of food, weigh-ins, etc.).
create table if not exists public.liftly_docs (
  user_id    uuid        not null references auth.users (id) on delete cascade,
  key        text        not null check (char_length(key) between 1 and 64),
  json       text        not null check (octet_length(json) <= 2000000),
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);

-- 2) A log of AI requests, used for the per-person daily limit.
create table if not exists public.liftly_ai_usage (
  id         bigint generated always as identity primary key,
  user_id    uuid        not null references auth.users (id) on delete cascade,
  kind       text        not null default 'coach' check (kind in ('coach', 'food', 'photo', 'meal')),
  created_at timestamptz not null default now()
);
create index if not exists liftly_ai_usage_user_day on public.liftly_ai_usage (user_id, created_at);

-- 3) Row-level security: everyone can only ever see and change their own rows.
alter table public.liftly_docs     enable row level security;
alter table public.liftly_ai_usage enable row level security;

drop policy if exists "own docs read"   on public.liftly_docs;
drop policy if exists "own docs insert" on public.liftly_docs;
drop policy if exists "own docs update" on public.liftly_docs;
drop policy if exists "own docs delete" on public.liftly_docs;
create policy "own docs read"   on public.liftly_docs for select using (auth.uid() = user_id);
create policy "own docs insert" on public.liftly_docs for insert with check (auth.uid() = user_id);
create policy "own docs update" on public.liftly_docs for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own docs delete" on public.liftly_docs for delete using (auth.uid() = user_id);

-- Usage rows: people may add and count their own, but never edit or delete them (so the daily limit holds).
drop policy if exists "own usage read"   on public.liftly_ai_usage;
drop policy if exists "own usage insert" on public.liftly_ai_usage;
create policy "own usage read"   on public.liftly_ai_usage for select using (auth.uid() = user_id);
create policy "own usage insert" on public.liftly_ai_usage for insert with check (auth.uid() = user_id and created_at >= now() - interval '1 minute');

-- 3b) Table permissions for the API roles. New Supabase projects no longer grant these automatically,
-- and without them every request fails with "permission denied" even though the policies above are correct.
-- Signed-out visitors (anon) get nothing; signed-in people get only what the policies allow on their own rows.
revoke all on public.liftly_docs     from anon;
revoke all on public.liftly_ai_usage from anon;
grant select, insert, update, delete on public.liftly_docs     to authenticated;
grant select, insert                 on public.liftly_ai_usage to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- 4) Live updates between a person's phone and PC.
do $$ begin
  alter publication supabase_realtime add table public.liftly_docs;
exception when duplicate_object then null; end $$;

-- 5) Keep older projects up to date: allow the "meal" AI request type (natural-language food logging).
alter table public.liftly_ai_usage drop constraint if exists liftly_ai_usage_kind_check;
alter table public.liftly_ai_usage add constraint liftly_ai_usage_kind_check check (kind in ('coach', 'food', 'photo', 'meal'));
