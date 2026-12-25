-- WC gần đây – Supabase PostgreSQL Schema (Auth sync + Community ready)
-- Run this in Supabase Dashboard → SQL Editor → New query.
-- Optional for future radius queries: enable PostGIS extension via Dashboard → Database → Extensions → postgis.

-- 1. User profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  avatar_url text not null default '',
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

create policy "Profiles are viewable by everyone"
  on public.profiles for select using (true);
create policy "Users can insert own profile"
  on public.profiles for insert with check (auth.uid() = id);
create policy "Users can update own profile"
  on public.profiles for update using (auth.uid() = id);

-- Auto-create profile row on sign-up
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(coalesce(new.email, ''), '@', 1)),
    coalesce(new.raw_user_meta_data->>'avatar_url', '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 2. Synced favorite places (private per user)
create table if not exists public.user_favorites (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  place_key text not null,
  label text not null,
  sub text not null default '',
  lat double precision not null,
  lon double precision not null,
  created_at timestamptz not null default now(),
  unique (user_id, place_key)
);
alter table public.user_favorites enable row level security;

create policy "Users manage own favorites"
  on public.user_favorites for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 3. Synced WC notes & tags (private per user)
create table if not exists public.user_notes (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  note_key text not null,
  label text not null default '',
  text text not null default '',
  tags text[] not null default '{}',
  lat double precision not null,
  lon double precision not null,
  updated_at timestamptz not null default now(),
  unique (user_id, note_key)
);
alter table public.user_notes enable row level security;

create policy "Users manage own notes"
  on public.user_notes for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 4. Community WC reviews (public read, authenticated write)
create table if not exists public.wc_reviews (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  place_key text not null,
  place_name text not null default '',
  lat double precision not null,
  lon double precision not null,
  rating smallint not null check (rating between 1 and 5),
  comment text not null default '' check (char_length(comment) <= 500),
  tags text[] not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists idx_wc_reviews_place on public.wc_reviews (place_key, created_at desc);
alter table public.wc_reviews enable row level security;

create policy "Anyone can read reviews"
  on public.wc_reviews for select using (true);
create policy "Authenticated users can add reviews"
  on public.wc_reviews for insert with check (auth.uid() = user_id);
create policy "Users can edit own reviews"
  on public.wc_reviews for update using (auth.uid() = user_id);
create policy "Users can delete own reviews"
  on public.wc_reviews for delete using (auth.uid() = user_id);

-- 5. Community WC issue reports (broken, closed, no paper, dirty...)
create table if not exists public.wc_reports (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  place_key text not null,
  lat double precision not null,
  lon double precision not null,
  issue_type text not null check (issue_type in ('closed', 'broken', 'dirty', 'no_paper', 'not_exist', 'locked', 'other')),
  note text not null default '' check (char_length(note) <= 300),
  status text not null default 'open' check (status in ('open', 'verified', 'resolved')),
  created_at timestamptz not null default now()
);
create index if not exists idx_wc_reports_place on public.wc_reports (place_key, created_at desc);
alter table public.wc_reports enable row level security;

create policy "Anyone can read reports"
  on public.wc_reports for select using (true);
create policy "Authenticated users can create reports"
  on public.wc_reports for insert with check (auth.uid() = user_id);
create policy "Users can delete own reports"
  on public.wc_reports for delete using (auth.uid() = user_id);

-- 6. Web Push subscriptions for earthquake & tsunami alerts (managed by quake-push Edge Function)
create table if not exists public.push_subscriptions (
  id bigint generated always as identity primary key,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  pref_id text not null default '',
  pref_ja text not null default '',
  min_scale smallint not null default 30 check (min_scale in (10, 20, 30, 40, 45, 50, 55, 60, 70)),
  tsunami_enabled boolean not null default true,
  lang text not null default 'vi',
  last_event_id text not null default '',
  user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_push_subs_pref on public.push_subscriptions (pref_ja, min_scale);
alter table public.push_subscriptions enable row level security;

-- Lock down direct client reads/writes; all access goes through the quake-push Edge Function (service_role)
create policy "No public read on push_subscriptions"
  on public.push_subscriptions for select using (false);

-- 7. Single-row deduplication state for P2PQuake alert poller
create table if not exists public.quake_alert_state (
  id text primary key,
  last_event_id text not null default '',
  updated_at timestamptz not null default now()
);
alter table public.quake_alert_state enable row level security;

create policy "No public access on quake_alert_state"
  on public.quake_alert_state for all using (false);

