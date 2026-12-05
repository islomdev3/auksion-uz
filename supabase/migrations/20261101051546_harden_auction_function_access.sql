/*
# Harden auction function access

1. Summary
- Bidding and auction-finalizing functions are no longer callable by anonymous visitors.
- The new-user trigger function is no longer callable through the public API.
- Trigger and auction helper functions now pin their search path so they cannot be hijacked by other schemas.

2. Modified objects
- `place_bid(uuid, bigint)`: EXECUTE revoked from PUBLIC and anon; still available to signed-in users.
- `finalize_auction(uuid)`: EXECUTE revoked from PUBLIC and anon; still available to signed-in users.
- `handle_new_user()`: EXECUTE revoked from PUBLIC, anon, authenticated (it runs as a database trigger only).
- `update_updated_at()`, `place_bid`, `finalize_auction`, `handle_new_user`: search_path set to public.

3. Security
- Only signed-in users can place bids. Function logic itself is unchanged.
- The migration is idempotent and safe to re-run.
*/

ALTER FUNCTION public.update_updated_at() SET search_path = public;
ALTER FUNCTION public.place_bid(uuid, bigint) SET search_path = public;
ALTER FUNCTION public.finalize_auction(uuid) SET search_path = public;
ALTER FUNCTION public.handle_new_user() SET search_path = public;

REVOKE EXECUTE ON FUNCTION public.place_bid(uuid, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.place_bid(uuid, bigint) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.finalize_auction(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finalize_auction(uuid) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
