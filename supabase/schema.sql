-- VideoQue shared queue for phone requests.
-- Run this once in the Supabase SQL editor of your project.
--
-- What it does:
--   * one row per karaoke session, with a secret host key,
--   * one row per requested song, unique per session,
--   * Row Level Security: guests can read the queue and add to an open
--     session; only the host key of that session can change or delete rows.

create table if not exists public.sessions (
  id text primary key,
  host_key text not null,
  open boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.requests (
  id uuid primary key default gen_random_uuid(),
  session_id text not null references public.sessions (id) on delete cascade,
  video_id text not null check (video_id ~ '^[A-Za-z0-9_-]{11}$'),
  title text not null default '' check (char_length(title) <= 300),
  channel_title text not null default '' check (char_length(channel_title) <= 200),
  thumbnail text not null default '' check (char_length(thumbnail) <= 500),
  duration_sec integer not null default 0 check (duration_sec >= 0 and duration_sec < 86400),
  requested_by text not null default '' check (char_length(requested_by) <= 40),
  position bigint not null default 1000000,
  status text not null default 'requested',
  created_at timestamptz not null default now(),
  unique (session_id, video_id)
);

create index if not exists requests_session_order_idx
  on public.requests (session_id, position, created_at);

alter table public.sessions enable row level security;
alter table public.requests enable row level security;

-- Helpers. They read private columns, so they run as the owner.
create or replace function public.host_key_header()
returns text
language sql
stable
as $$
  select coalesce(
    nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-host-key',
    ''
  );
$$;

create or replace function public.session_is_open(p_session text)
returns boolean
language sql
security definer
set search_path = public, pg_temp
as $$
  select coalesce((select s.open from public.sessions s where s.id = p_session), false);
$$;

create or replace function public.is_host(p_session text)
returns boolean
language sql
security definer
set search_path = public, pg_temp
as $$
  select coalesce(
    (select s.host_key = public.host_key_header() from public.sessions s where s.id = p_session),
    false
  );
$$;

-- A phone reads only the open flag, never the host key.
create or replace view public.session_status as
  select id, open from public.sessions;

-- Policies: sessions
drop policy if exists "anyone can start a session" on public.sessions;
create policy "anyone can start a session" on public.sessions
  for insert with check (true);

drop policy if exists "host can change a session" on public.sessions;
create policy "host can change a session" on public.sessions
  for update using (public.is_host(id)) with check (public.is_host(id));

-- No select policy on sessions: the host key stays private.

-- Policies: requests
drop policy if exists "anyone can read the queue" on public.requests;
create policy "anyone can read the queue" on public.requests
  for select using (true);

drop policy if exists "add to an open session" on public.requests;
create policy "add to an open session" on public.requests
  for insert with check (public.session_is_open(session_id));

drop policy if exists "host can update requests" on public.requests;
create policy "host can update requests" on public.requests
  for update using (public.is_host(session_id)) with check (public.is_host(session_id));

drop policy if exists "host can delete requests" on public.requests;
create policy "host can delete requests" on public.requests
  for delete using (public.is_host(session_id));

-- Simple limit: one session cannot take more than 30 requests a minute.
create or replace function public.limit_requests()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if (
    select count(*) from public.requests
    where session_id = new.session_id and created_at > now() - interval '1 minute'
  ) >= 30 then
    raise exception 'Too many requests. Please wait a moment.';
  end if;
  return new;
end;
$$;

drop trigger if exists requests_rate_limit on public.requests;
create trigger requests_rate_limit
  before insert on public.requests
  for each row execute function public.limit_requests();

-- Grants for the public client key. The policies above still apply.
grant usage on schema public to anon, authenticated;
grant select, insert on public.requests to anon, authenticated;
grant update, delete on public.requests to anon, authenticated;
grant insert, update on public.sessions to anon, authenticated;
grant select on public.session_status to anon, authenticated;

-- Realtime: send new requests and deletions to the pages.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'requests'
  ) then
    alter publication supabase_realtime add table public.requests;
  end if;
end $$;
