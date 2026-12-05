/*
# Bid inserts only through place_bid

1. Changes
- Drops the `bids_insert_own` policy on `public.bids`.

2. Why
- The policy let any signed-in user insert a bid row straight through the REST
  API, skipping every rule that `place_bid` enforces: minimum step, alternating
  turns, the seller cannot bid on their own listing, the auction must be active
  and not past its end time, and the 2-minute anti-sniping extension.
- It also allowed fake `outbid` notifications, because the `bids` trigger fires
  for any inserted row.

3. Behaviour after this migration
- `place_bid` is `SECURITY DEFINER` and runs as the table owner, so it still
  inserts bids; the migration/seed scripts run as the owner as well.
- Reading bids is unchanged (`bids_select_all` stays for anon and authenticated).
- `bids` has no UPDATE or DELETE policy, so bid rows stay immutable for clients.

4. Notes
- The client only reads from `bids` (listing page, activity page, bid counts);
  every write goes through `place_bid`, so nothing in the app depends on the
  dropped policy.
- Safe to re-run.
*/

DROP POLICY IF EXISTS "bids_insert_own" ON public.bids;
