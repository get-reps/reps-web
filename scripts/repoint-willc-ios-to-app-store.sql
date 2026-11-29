-- getreps.io/r/willc — send iPhones to the App Store with Apple's ct=willc tag
-- Crew task c3d22724-2c6b-4207-8c1b-7af265486d47 · prepared 2026-11-29 · NOT YET RUN.
--
-- WHAT THIS IS
-- Destinations live in public.links in the reps-app Supabase project (api/resolve.ts is
-- a generic resolver). Running this file IS the live step; do not run it as part of
-- merging this branch. It updates ONE row (slug = 'willc') and only its destination.ios.
--
-- WHY
-- willc's ios destination is the AppsFlyer OneLink below, which drops Apple's ct=, so
-- Apple never counts Will Cook's downloads. Every other creator row sends iOS straight
-- to the App Store with pt and ct. (Source: read-only check c07bd641 — a claim, which
-- step 1 re-verifies below.)
--
-- OLD VALUE (destination.ios, before this change):
--   https://repsapp.onelink.me/1zdF?pid=organic_social&c=willc_qr
-- NEW VALUE:
--   https://apps.apple.com/app/id6759216018?pt=128464401&ct=willc&mt=8
-- destination.android and destination.fallback are NOT touched (jsonb_set on one key).
-- apps.apple.com is already in ALLOWED_HOSTS (api/resolve.ts), so no reps-web deploy is
-- needed.
--
-- ROLLBACK (exact statement, run after this file has committed):
--   update public.links
--      set destination = jsonb_set(destination, '{ios}',
--            to_jsonb('https://repsapp.onelink.me/1zdF?pid=organic_social&c=willc_qr'::text))
--    where slug = 'willc';
--
-- PREREQUISITE THAT IS NOT SQL
-- Apple reports nothing for ct=willc until an App Store Connect campaign named exactly
-- `willc` exists (Apps -> REPS -> Analytics -> Acquisition -> Campaigns). The redirect
-- works immediately either way; the counter does not.
--
-- HOW TO RUN IT SAFELY
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f scripts/repoint-willc-ios-to-app-store.sql
-- The assertion in step 3 raises on any mismatch, aborting the transaction before COMMIT.
-- (In the Supabase SQL editor, run steps 1-3 as one block, read the output, then COMMIT.)

begin;

-- 1. Before. Expect exactly ONE row, with ios = the OneLink above. If the ios value is
--    anything else, STOP: the row has changed since this was prepared.
select slug, destination, channel, variant, is_archived
from public.links
where slug = 'willc';

-- 2. The update. Touches only destination.ios on the one willc row.
update public.links
set destination = jsonb_set(
  destination,
  '{ios}',
  to_jsonb('https://apps.apple.com/app/id6759216018?pt=128464401&ct=willc&mt=8'::text)
)
where slug = 'willc'
  and destination ->> 'ios' = 'https://repsapp.onelink.me/1zdF?pid=organic_social&c=willc_qr';

-- 3. Assert the result; any mismatch raises and aborts the transaction.
do $assert$
declare
  d jsonb;
begin
  select destination into d from public.links where slug = 'willc';
  if d is null then
    raise exception 'willc row is missing';
  end if;
  if d ->> 'ios' is distinct from
     'https://apps.apple.com/app/id6759216018?pt=128464401&ct=willc&mt=8' then
    raise exception
      'willc.ios not updated (row changed since prepared, or update matched nothing). found %',
      coalesce(d ->> 'ios', '<null>');
  end if;
  raise notice 'OK: willc.ios now points at the App Store with pt and ct=willc.';
end
$assert$;

-- After.
select slug, destination ->> 'ios' as ios, destination ->> 'android' as android,
       destination ->> 'fallback' as fallback, channel, variant, is_archived
from public.links
where slug = 'willc';

commit;

-- 4. After committing, check from outside (HEAD — a GET writes a link_scans row):
--      curl -sI -A "<iPhone UA>" https://www.getreps.io/r/willc
--    Expect 302 -> https://apps.apple.com/app/id6759216018?pt=128464401&ct=willc&mt=8
--    A 302 to the bare homepage means the host was refused by the allowlist.
