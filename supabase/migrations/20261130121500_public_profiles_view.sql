/*
# Public seller profiles

1. Changes
- Adds the `public_profiles` view with only non-sensitive profile columns
  (no phone number) and grants SELECT to `anon` and `authenticated`.

2. Why
- `profiles` is readable only by signed-in users, so visitors could not see a
  seller's name, rating or history on a listing page or a profile page.
- The phone number must stay private, so instead of opening the base table the
  app reads seller cards from this view. Phone numbers are only fetched for the
  winner and the seller after an auction has ended.

3. Notes
- The view runs with the owner's rights (default), so it bypasses the table RLS
  while exposing only the columns listed here.
- Safe to re-run.
*/

CREATE OR REPLACE VIEW public.public_profiles AS
SELECT
  id,
  full_name,
  avatar_url,
  city,
  region,
  rating_avg,
  rating_count,
  is_admin,
  created_at
FROM public.profiles;

GRANT SELECT ON public.public_profiles TO anon, authenticated;
