/*
# Notify the bidder whose bid was outbid (trigger, not a function rewrite)

1. Changes
- Adds `notify_outbid_bidder()` and an `AFTER INSERT` trigger on `public.bids`.
- When a new bid is stored, the bidder who held the previous highest bid
  receives an `outbid` notification.
- `place_bid` itself is left untouched, so the turn order, minimum step,
  anti-sniping and permission rules stay exactly as they are.

2. Security
- The trigger function is `SECURITY DEFINER` with a fixed `search_path` so it can
  write a notification for another user (the notifications RLS policy only lets
  a user write their own rows).
- EXECUTE is revoked from PUBLIC/anon/authenticated: it is a trigger only, like
  `handle_new_user`.

3. Notes
- No notification when there was no previous bidder, when the same user bids
  twice (blocked by `place_bid` anyway) or when the previous bidder is the
  seller; those guards keep the bell correct even if a future function or a
  script writes to `bids` directly.
- The seller is notified separately by `place_bid` (`new_bid`); the two writes
  never target the same person, so a single bid produces one notification per
  recipient.
- `20261130124000_restrict_bid_inserts.sql` removes the client insert policy on
  `bids`, so `place_bid` becomes the only writer.
- Safe to re-run: the function is replaced and the trigger is dropped first.
*/

CREATE OR REPLACE FUNCTION public.notify_outbid_bidder()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prev_bidder uuid;
  v_title text;
  v_seller_id uuid;
BEGIN
  SELECT l.title, l.seller_id INTO v_title, v_seller_id
  FROM public.listings l
  WHERE l.id = NEW.listing_id;

  SELECT b.bidder_id INTO v_prev_bidder
  FROM public.bids b
  WHERE b.listing_id = NEW.listing_id
    AND b.id <> NEW.id
  ORDER BY b.created_at DESC, b.id DESC
  LIMIT 1;

  -- Birinchi stavka, o'z-o'zini "oshib ketdi" deb xabar qilish yoki sotuvchiga
  -- xabar yuborishning hojati yo'q.
  IF v_prev_bidder IS NULL OR v_prev_bidder IN (NEW.bidder_id, v_seller_id) THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.notifications (user_id, type, title, content, listing_id)
  VALUES (
    v_prev_bidder,
    'outbid',
    'Stavkangiz oshib ketdi',
    '"' || coalesce(v_title, 'Lot') || '" lotida stavkangiz oshib ketdi. Yangi narx: ' || NEW.amount,
    NEW.listing_id
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_outbid_bidder ON public.bids;
CREATE TRIGGER trg_notify_outbid_bidder
  AFTER INSERT ON public.bids
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_outbid_bidder();

REVOKE EXECUTE ON FUNCTION public.notify_outbid_bidder() FROM PUBLIC, anon, authenticated;
