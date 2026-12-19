-- Director gender for the dashboard's "Female Dir." (replaces the hand-applied dir-fem-nb tag).
--
--   dir_fem         written by scripts/enrich.mjs from TMDB: true when at least one director is a
--                   woman or non-binary, false when all are men, NULL when TMDB does not know.
--   dir_fem_manual  the admin's own answer, set from the dashboard; wins over dir_fem.
--
-- Run in the Supabase SQL editor BEFORE the next enrichment run: the script writes dir_fem, and
-- an upsert naming a column that does not exist fails outright. Then fill existing rows with:
--   npm run enrich -- --genders

alter table public.film_metadata add column if not exists dir_fem boolean;
alter table public.film_metadata add column if not exists dir_fem_manual boolean;
