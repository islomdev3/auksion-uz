/*
# Enforce alternating bidder turns

1. Summary
- A bidder may place only one consecutive bid on an active auction.
- The same bidder can bid again only after another user has placed a newer bid.
- The rule is enforced inside the locked database function, so it cannot be bypassed by direct API calls or by refreshing the page.

2. Modified objects
- `place_bid(uuid, bigint)`: checks the newest bid for the listing and rejects a bid when it was placed by the current user.
- No tables, columns, or existing bid records are changed.

3. Security
- The existing row lock remains in place before the turn check, preventing two simultaneous requests from bypassing the rule.
- Function execution remains available only to authenticated users.
- The function keeps a fixed `search_path`.

4. Important notes
- The seller is still prevented from bidding on their own listing.
- Buy-now remains available as a separate auction-ending action and is not changed by this migration.
*/

CREATE OR REPLACE FUNCTION public.place_bid(
  p_listing_id uuid,
  p_amount bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_listing RECORD;
  v_last_bidder_id uuid;
  v_new_end_time timestamptz;
  v_time_remaining interval;
BEGIN
  SELECT * INTO v_listing
  FROM public.listings
  WHERE id = p_listing_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Lot topilmadi');
  END IF;

  IF v_listing.status != 'active' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Auksion tugagan');
  END IF;

  IF v_listing.end_time <= now() THEN
    RETURN jsonb_build_object('success', false, 'error', 'Auksion vaqti tugagan');
  END IF;

  IF v_listing.seller_id = auth.uid() THEN
    RETURN jsonb_build_object('success', false, 'error', 'Siz o''z lotlaringizga stavka qo''yolmaysiz');
  END IF;

  SELECT bidder_id INTO v_last_bidder_id
  FROM public.bids
  WHERE listing_id = p_listing_id
  ORDER BY created_at DESC, id DESC
  LIMIT 1;

  IF v_last_bidder_id = auth.uid() THEN
    RETURN jsonb_build_object('success', false, 'error', 'Navbat boshqa ishtirokchida. Siz faqat yangi stavkadan keyin yana stavka qo''ya olasiz');
  END IF;

  IF p_amount < v_listing.current_price + v_listing.min_bid_step THEN
    IF v_listing.current_price = v_listing.starting_price AND v_listing.current_price = 0 THEN
      IF p_amount < v_listing.starting_price THEN
        RETURN jsonb_build_object('success', false, 'error', 'Stavka boshlang''ich narxdan kam bo''lmasligi kerak');
      END IF;
    ELSE
      RETURN jsonb_build_object('success', false, 'error', 'Stavka joriy narxdan kamida minimal qadamga yuqori bo''lishi kerak');
    END IF;
  END IF;

  INSERT INTO public.bids (listing_id, bidder_id, amount)
  VALUES (p_listing_id, auth.uid(), p_amount);

  UPDATE public.listings
  SET current_price = p_amount,
      winner_id = auth.uid()
  WHERE id = p_listing_id;

  v_time_remaining := v_listing.end_time - now();
  IF v_time_remaining < interval '2 minutes' THEN
    v_new_end_time := v_listing.end_time + interval '2 minutes';
    UPDATE public.listings SET end_time = v_new_end_time WHERE id = p_listing_id;
  END IF;

  INSERT INTO public.notifications (user_id, type, title, content, listing_id)
  VALUES (
    v_listing.seller_id,
    'new_bid',
    'Yangi stavka',
    'Lotlaringizga yangi stavka qo''yildi: ' || p_amount,
    p_listing_id
  );

  RETURN jsonb_build_object('success', true, 'error', '');
END;
$$;

REVOKE EXECUTE ON FUNCTION public.place_bid(uuid, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.place_bid(uuid, bigint) TO authenticated;