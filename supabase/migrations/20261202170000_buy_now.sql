-- "Hoziroq sotib olish" uchun atomar funksiya.
-- Muammo: mijoz tomonida place_bid chaqirilib, keyin listings.end_time'ni
-- yangilashga urinardi. RLS oddiy foydalanuvchiga listings'ni yangilashga
-- ruxsat bermaydi, shu sababli lot "active" holatida qolib ketardi (g'olib
-- belgilangan bo'lsa ham). Endi hammasi bitta SECURITY DEFINER funksiyada.

CREATE OR REPLACE FUNCTION public.buy_now(p_listing_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_listing RECORD;
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Avval tizimga kiring');
  END IF;

  SELECT * INTO v_listing
  FROM public.listings
  WHERE id = p_listing_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Lot topilmadi');
  END IF;

  IF v_listing.status <> 'active' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Auksion faol emas');
  END IF;

  IF v_listing.buy_now_price IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Sotib olish narxi belgilanmagan');
  END IF;

  IF v_listing.seller_id = v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'Siz o''z lotingizni sotib ololmaysiz');
  END IF;

  IF v_listing.end_time <= now() THEN
    RETURN jsonb_build_object('success', false, 'error', 'Auksion tugagan');
  END IF;

  INSERT INTO public.bids (listing_id, bidder_id, amount)
  VALUES (p_listing_id, v_uid, v_listing.buy_now_price);

  UPDATE public.listings
  SET current_price = v_listing.buy_now_price,
      winner_id = v_uid,
      status = 'sold',
      end_time = now()
  WHERE id = p_listing_id;

  RETURN jsonb_build_object('success', true, 'amount', v_listing.buy_now_price);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.buy_now(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.buy_now(uuid) TO authenticated;
