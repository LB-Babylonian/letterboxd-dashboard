-- The yearly "Top N first-time watches of YYYY" lists, one row per year.
-- Run once in the Supabase SQL editor. Same shape and same access rules as top50_data:
-- anyone can read, only the signed-in admin can write.
create table if not exists public.yearbest_data (
  list_year  integer primary key,
  data       jsonb not null,
  updated_at timestamptz default now()
);

alter table public.yearbest_data enable row level security;

drop policy if exists "anon read" on public.yearbest_data;
drop policy if exists "authenticated write" on public.yearbest_data;
create policy "anon read" on public.yearbest_data
  for select to anon, authenticated using (true);
create policy "authenticated write" on public.yearbest_data
  for all to authenticated using (true) with check (true);
