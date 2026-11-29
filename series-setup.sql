-- Run once in Supabase > SQL Editor, as the project owner, BEFORE uploading the new index.html / ugec-series.js.
-- Creates the table for the teaching-series episodes.
-- Read: any logged-in account that has a row in ugec_profiles (students and supervisor).
-- Insert / update / delete: supervisor only (ugec_profiles.role = 'mentor'). Anonymous users get nothing.
begin;
create table if not exists public.ugec_series_episodes (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(title) between 1 and 200),
  file_id text not null check (file_id ~ '^[A-Za-z0-9_-]{10,}$'),
  position integer not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);
alter table public.ugec_series_episodes enable row level security;
revoke all on public.ugec_series_episodes from public, anon, authenticated;
grant select, insert, update, delete on public.ugec_series_episodes to authenticated;

drop policy if exists ugec_series_read on public.ugec_series_episodes;
create policy ugec_series_read on public.ugec_series_episodes
  for select to authenticated
  using (exists (select 1 from public.ugec_profiles p where p.user_id = (select auth.uid())));

drop policy if exists ugec_series_mentor_insert on public.ugec_series_episodes;
create policy ugec_series_mentor_insert on public.ugec_series_episodes
  for insert to authenticated
  with check (exists (select 1 from public.ugec_profiles p where p.user_id = (select auth.uid()) and p.role = 'mentor'));

drop policy if exists ugec_series_mentor_update on public.ugec_series_episodes;
create policy ugec_series_mentor_update on public.ugec_series_episodes
  for update to authenticated
  using (exists (select 1 from public.ugec_profiles p where p.user_id = (select auth.uid()) and p.role = 'mentor'))
  with check (exists (select 1 from public.ugec_profiles p where p.user_id = (select auth.uid()) and p.role = 'mentor'));

drop policy if exists ugec_series_mentor_delete on public.ugec_series_episodes;
create policy ugec_series_mentor_delete on public.ugec_series_episodes
  for delete to authenticated
  using (exists (select 1 from public.ugec_profiles p where p.user_id = (select auth.uid()) and p.role = 'mentor'));

-- Starting episodes (only when the table is empty).
insert into public.ugec_series_episodes (title, file_id, position)
select v.title, v.file_id, v.position from (values
  ('الحلقة 1', '1XhuEyZIRHHTg9z1sTCW9OIBiOktp22tl', 1),
  ('الحلقة 2: INSIDE 220 kV GIS', '1iuqO2XTOK8Y246QMrNlKxxe5pK4oi2Xo', 2)
) as v(title, file_id, position)
where not exists (select 1 from public.ugec_series_episodes);
commit;
