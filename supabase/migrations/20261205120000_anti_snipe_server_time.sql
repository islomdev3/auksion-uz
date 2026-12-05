/*
# Anti-snipe va server vaqti

1. Nima qiladi
- Oxirgi 2 daqiqada stavka kelganda auksion tugash vaqtini 2 daqiqaga
  uzaytiradi. Bu `bids` jadvaliga `AFTER INSERT` trigger sifatida qo'yilgan,
  shuning uchun stavka qaysi yo'l bilan yozilmasin (RPC, kelajakdagi funksiya)
  qoida bir xil ishlaydi.
- `place_bid` qayta yaratiladi va undagi eski uzaytirish bloki olib tashlanadi
  — aks holda trigger bilan birga 4 daqiqaga uzayib ketardi. Funksiya endi
  javobda `end_time` va `bid_count` ni ham qaytaradi, shunda sahifa hisoblagichni
  darhol yangilaydi.
- `server_now()` — hisoblagich foydalanuvchi soatiga emas, baza vaqtiga
  tayanishi uchun ochiq (anon + authenticated) funksiya.

2. Xavfsizlik
- Trigger `SECURITY DEFINER` va qat'iy `search_path` bilan ishlaydi.
- `place_bid` huquqlari o'zgarmaydi: PUBLIC va anon uchun yopiq, faqat
  authenticated.
- `server_now()` faqat vaqt qaytaradi, ma'lumot ochmaydi.

3. Izoh
- Qayta ishlatish xavfsiz: `CREATE OR REPLACE`, trigger `DROP IF EXISTS` bilan.
- Ushbu migratsiya qo'llanmasa sayt ishlashda davom etadi: hisoblagich lokal
  soatga tushadi, anti-snipe esa eski `place_bid` ichidagi qoida bilan ishlaydi.
*/

-- ==================== server vaqti ====================

CREATE OR REPLACE FUNCTION public.server_now()
RETURNS timestamptz
LANGUAGE sql
STABLE
AS $$
  SELECT now();
$$;

REVOKE EXECUTE ON FUNCTION public.server_now() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.server_now() TO anon, authenticated;

-- ==================== anti-snipe trigger ====================

CREATE OR REPLACE FUNCTION public.apply_anti_snipe()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Faqat faol va hali tugamagan, oxirgi 2 daqiqasida turgan auksionlar
  -- uzaytiriladi.
  UPDATE public.listings
  SET end_time = end_time + interval '2 minutes'
  WHERE id = NEW.listing_id
    AND status = 'active'
    AND end_time > now()
    AND end_time - now() <= interval '2 minutes';

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_bids_anti_snipe ON public.bids;

CREATE TRIGGER trg_bids_anti_snipe
AFTER INSERT ON public.bids
FOR EACH ROW
EXECUTE FUNCTION public.apply_anti_snipe();

-- ==================== place_bid (uzaytirish triggerda) ====================

CREATE OR REPLACE FUNCTION public.place_bid(p_listing_id uuid, p_amount bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_listing RECORD;
  v_last_bidder_id uuid;
  v_bid_count integer;
  v_end_time timestamptz;
BEGIN
  SELECT * INTO v_listing FROM public.listings WHERE id = p_listing_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'Lot topilmadi'); END IF;
  IF public.is_banned(auth.uid()) THEN RETURN jsonb_build_object('success', false, 'error', 'Bloklangan foydalanuvchi stavka qo''ya olmaydi'); END IF;
  IF v_listing.status != 'active' THEN RETURN jsonb_build_object('success', false, 'error', 'Auksion tugagan'); END IF;
  IF v_listing.end_time <= now() THEN RETURN jsonb_build_object('success', false, 'error', 'Auksion vaqti tugagan'); END IF;
  IF v_listing.seller_id = auth.uid() THEN RETURN jsonb_build_object('success', false, 'error', 'Siz o''z lotlaringizga stavka qo''yolmaysiz'); END IF;
  IF p_amount IS NULL OR p_amount <= 0 THEN RETURN jsonb_build_object('success', false, 'error', 'Stavka noldan katta bo''lishi kerak'); END IF;
  IF v_listing.buy_now_price IS NOT NULL AND p_amount >= v_listing.buy_now_price THEN
    RETURN jsonb_build_object('success', false, 'error', 'Sotib olish narxidan pastroq stavka qo''ying yoki «Hoziroq sotib olish»dan foydalaning');
  END IF;

  SELECT count(*) INTO v_bid_count FROM public.bids WHERE listing_id = p_listing_id;
  IF v_bid_count = 0 THEN
    IF p_amount < GREATEST(v_listing.starting_price, v_listing.current_price) THEN
      RETURN jsonb_build_object('success', false, 'error', 'Stavka boshlang''ich narxdan kam bo''lmasligi kerak');
    END IF;
  ELSE
    IF p_amount < v_listing.current_price + v_listing.min_bid_step THEN
      RETURN jsonb_build_object('success', false, 'error', 'Stavka joriy narxdan kamida minimal qadamga yuqori bo''lishi kerak');
    END IF;
  END IF;

  SELECT bidder_id INTO v_last_bidder_id FROM public.bids WHERE listing_id = p_listing_id ORDER BY created_at DESC, id DESC LIMIT 1;
  IF v_last_bidder_id = auth.uid() THEN
    RETURN jsonb_build_object('success', false, 'error', 'Navbat boshqa ishtirokchida. Siz faqat yangi stavkadan keyin yana stavka qo''ya olasiz');
  END IF;

  INSERT INTO public.bids (listing_id, bidder_id, amount) VALUES (p_listing_id, auth.uid(), p_amount);

  -- Trigger end_time'ni uzaytirgan bo'lishi mumkin; yangi qiymatni o'qiymiz.
  UPDATE public.listings SET current_price = p_amount, winner_id = auth.uid() WHERE id = p_listing_id;
  SELECT end_time INTO v_end_time FROM public.listings WHERE id = p_listing_id;

  INSERT INTO public.notifications (user_id, type, title, content, listing_id)
  VALUES (v_listing.seller_id, 'new_bid', 'Yangi stavka', 'Lotlaringizga yangi stavka qo''yildi: ' || p_amount, p_listing_id);

  RETURN jsonb_build_object(
    'success', true,
    'error', '',
    'end_time', v_end_time,
    'bid_count', v_bid_count + 1
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.place_bid(uuid, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.place_bid(uuid, bigint) TO authenticated;
