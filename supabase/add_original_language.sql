-- Adds the film's original language (ISO 639-1, e.g. 'fr', 'ko') to film_metadata.
-- The Overview's Foreign card ranks foreign films by it.
--
-- Run this in the Supabase SQL editor BEFORE the next `npm run enrich`: the script now writes
-- original_language, and an upsert naming a column that does not exist fails outright.
--
-- Existing rows get NULL. Backfill them with:
--   npm run enrich -- --force
-- Until then the Foreign card falls back to production country and says so.

alter table public.film_metadata add column if not exists original_language text;
