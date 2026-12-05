-- Qo'llanmagan migratsiyalar (Supabase Dashboard -> SQL Editor -> New query -> Run).
-- Har bir bo'lim o'zgarishsiz nusxalangan; qayta ishga tushirish xavfsiz.

begin;

-- ==================== supabase/migrations/20261203180000_site_audit_security_fixes.sql ====================
/*
# Full-site audit fixes (security and auction correctness)

Safe to re-run. Policies are dropped before being recreated.
*/

-- Helpers
CREATE OR REPLACE FUNCTION public.is_admin(p_uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_uid AND is_admin = true);
$$;

CREATE OR REPLACE FUNCTION public.is_banned(p_uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_uid AND is_banned = true);
$$;

REVOKE EXECUTE ON FUNCTION public.is_admin(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin(uuid) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.is_banned(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_banned(uuid) TO authenticated;

-- Profile privacy
DROP POLICY IF EXISTS "profiles_select_all" ON public.profiles;
DROP POLICY IF EXISTS "profiles_select_own_or_admin" ON public.profiles;
CREATE POLICY "profiles_select_own_or_admin" ON public.profiles FOR SELECT
  TO authenticated
  USING (auth.uid() = id OR public.is_admin(auth.uid()));

REVOKE UPDATE (phone) ON public.profiles FROM authenticated;

CREATE OR REPLACE FUNCTION public.sync_verified_phone()
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth AS $$
DECLARE v_uid uuid := auth.uid(); v_phone text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Avval tizimga kiring'; END IF;
  SELECT phone INTO v_phone FROM auth.users WHERE id = v_uid;
  IF v_phone IS NULL OR v_phone = '' THEN RAISE EXCEPTION 'Telefon raqam tasdiqlanmagan'; END IF;
  UPDATE public.profiles SET phone = v_phone WHERE id = v_uid;
  RETURN v_phone;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.sync_verified_phone() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sync_verified_phone() TO authenticated;

CREATE OR REPLACE FUNCTION public.get_seller_phone(p_listing_id uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_listing RECORD; v_phone text;
BEGIN
  IF auth.uid() IS NULL THEN RETURN NULL; END IF;
  SELECT seller_id, winner_id, status INTO v_listing FROM public.listings WHERE id = p_listing_id;
  IF NOT FOUND OR v_listing.status <> 'sold' OR v_listing.winner_id IS NULL THEN RETURN NULL; END IF;
  IF auth.uid() <> v_listing.seller_id AND auth.uid() <> v_listing.winner_id THEN RETURN NULL; END IF;
  SELECT phone INTO v_phone FROM public.profiles WHERE id = v_listing.seller_id;
  RETURN COALESCE(v_phone, '');
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_seller_phone(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_seller_phone(uuid) TO authenticated;

-- Listings
REVOKE UPDATE ON public.listings FROM authenticated;
REVOKE UPDATE ON public.listings FROM anon;

DROP POLICY IF EXISTS "listings_insert_own" ON public.listings;
CREATE POLICY "listings_insert_own" ON public.listings FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = seller_id
    AND status = 'active'
    AND winner_id IS NULL
    AND bid_count = 0
    AND current_price = starting_price
    AND end_time > now()
    AND NOT public.is_banned(auth.uid())
  );

DROP POLICY IF EXISTS "listings_delete_own" ON public.listings;
CREATE POLICY "listings_delete_own" ON public.listings FOR DELETE
  TO authenticated
  USING (
    auth.uid() = seller_id
    AND NOT EXISTS (SELECT 1 FROM public.bids b WHERE b.listing_id = listings.id)
  );

-- Messages
REVOKE UPDATE ON public.messages FROM authenticated;
GRANT UPDATE (read_at) ON public.messages TO authenticated;

DROP POLICY IF EXISTS "messages_insert_own" ON public.messages;
CREATE POLICY "messages_insert_own" ON public.messages FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = sender_id
    AND NOT public.is_banned(auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.listings l
      WHERE l.id = messages.listing_id
        AND l.status = 'sold'
        AND l.winner_id IS NOT NULL
        AND ((l.seller_id = auth.uid() AND l.winner_id = messages.receiver_id)
          OR (l.winner_id = auth.uid() AND l.seller_id = messages.receiver_id))
    )
  );

DROP POLICY IF EXISTS "messages_update_own" ON public.messages;
CREATE POLICY "messages_update_own" ON public.messages FOR UPDATE
  TO authenticated
  USING (auth.uid() = receiver_id)
  WITH CHECK (auth.uid() = receiver_id);

-- Notifications
REVOKE UPDATE ON public.notifications FROM authenticated;
GRANT UPDATE (is_read) ON public.notifications TO authenticated;
DROP POLICY IF EXISTS "notifications_insert_own" ON public.notifications;

-- Ratings
REVOKE UPDATE ON public.ratings FROM authenticated;

DROP POLICY IF EXISTS "ratings_insert_own" ON public.ratings;
CREATE POLICY "ratings_insert_own" ON public.ratings FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = rater_id
    AND NOT public.is_banned(auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.listings l
      WHERE l.id = ratings.listing_id
        AND l.status = 'sold'
        AND l.winner_id IS NOT NULL
        AND ((l.seller_id = auth.uid() AND l.winner_id = ratings.ratee_id)
          OR (l.winner_id = auth.uid() AND l.seller_id = ratings.ratee_id))
    )
  );

-- place_bid
CREATE OR REPLACE FUNCTION public.place_bid(p_listing_id uuid, p_amount bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_listing RECORD; v_last_bidder_id uuid; v_bid_count integer; v_new_end_time timestamptz; v_time_remaining interval;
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
  UPDATE public.listings SET current_price = p_amount, winner_id = auth.uid() WHERE id = p_listing_id;

  v_time_remaining := v_listing.end_time - now();
  IF v_time_remaining < interval '2 minutes' THEN
    v_new_end_time := v_listing.end_time + interval '2 minutes';
    UPDATE public.listings SET end_time = v_new_end_time WHERE id = p_listing_id;
  END IF;

  INSERT INTO public.notifications (user_id, type, title, content, listing_id)
  VALUES (v_listing.seller_id, 'new_bid', 'Yangi stavka', 'Lotlaringizga yangi stavka qo''yildi: ' || p_amount, p_listing_id);

  RETURN jsonb_build_object('success', true, 'error', '');
END;
$$;

REVOKE EXECUTE ON FUNCTION public.place_bid(uuid, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.place_bid(uuid, bigint) TO authenticated;

-- buy_now
CREATE OR REPLACE FUNCTION public.buy_now(p_listing_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_listing RECORD; v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'Avval tizimga kiring'); END IF;
  IF public.is_banned(v_uid) THEN RETURN jsonb_build_object('success', false, 'error', 'Bloklangan foydalanuvchi sotib ola olmaydi'); END IF;

  SELECT * INTO v_listing FROM public.listings WHERE id = p_listing_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'Lot topilmadi'); END IF;
  IF v_listing.status <> 'active' THEN RETURN jsonb_build_object('success', false, 'error', 'Auksion faol emas'); END IF;
  IF v_listing.buy_now_price IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'Sotib olish narxi belgilanmagan'); END IF;
  IF v_listing.seller_id = v_uid THEN RETURN jsonb_build_object('success', false, 'error', 'Siz o''z lotingizni sotib ololmaysiz'); END IF;
  IF v_listing.end_time <= now() THEN RETURN jsonb_build_object('success', false, 'error', 'Auksion tugagan'); END IF;
  IF v_listing.current_price >= v_listing.buy_now_price THEN RETURN jsonb_build_object('success', false, 'error', 'Joriy stavka sotib olish narxiga yetgan'); END IF;

  INSERT INTO public.bids (listing_id, bidder_id, amount) VALUES (p_listing_id, v_uid, v_listing.buy_now_price);
  UPDATE public.listings SET current_price = v_listing.buy_now_price, winner_id = v_uid, status = 'sold', end_time = now() WHERE id = p_listing_id;

  INSERT INTO public.notifications (user_id, type, title, content, listing_id)
  VALUES
    (v_listing.seller_id, 'sold', 'Lotingiz sotildi!', '''' || v_listing.title || ''' loti «Hoziroq sotib olish» orqali sotildi.', p_listing_id),
    (v_uid, 'won', 'Tabriklaymiz! Siz lotni sotib oldingiz!', '''' || v_listing.title || ''' lotini sotib oldingiz.', p_listing_id);

  RETURN jsonb_build_object('success', true, 'amount', v_listing.buy_now_price);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.buy_now(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.buy_now(uuid) TO authenticated;

-- Server-side ended-auction sweep
CREATE OR REPLACE FUNCTION public.finalize_expired_auctions(p_limit integer DEFAULT 20)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_row RECORD; v_count integer := 0;
BEGIN
  IF p_limit IS NULL OR p_limit < 1 THEN p_limit := 20; END IF;
  IF p_limit > 100 THEN p_limit := 100; END IF;
  FOR v_row IN
    SELECT id FROM public.listings WHERE status = 'active' AND end_time <= now()
    ORDER BY end_time ASC LIMIT p_limit FOR UPDATE SKIP LOCKED
  LOOP
    PERFORM public.finalize_auction(v_row.id);
    v_count := v_count + 1;
  END LOOP;
  RETURN v_count;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.finalize_expired_auctions(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.finalize_expired_auctions(integer) TO anon, authenticated;

-- Admin guards
CREATE OR REPLACE FUNCTION public.admin_set_user_banned(p_user_id uuid, p_banned boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_admin(auth.uid()) THEN RAISE EXCEPTION 'Admin huquqi kerak'; END IF;
  IF p_user_id = auth.uid() THEN RAISE EXCEPTION 'O''zingizni bloklay olmaysiz'; END IF;
  IF public.is_admin(p_user_id) THEN RAISE EXCEPTION 'Adminni bloklash mumkin emas'; END IF;
  UPDATE public.profiles SET is_banned = p_banned WHERE id = p_user_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_set_user_banned(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_user_banned(uuid, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_cancel_listing(p_listing_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_admin(auth.uid()) THEN RAISE EXCEPTION 'Admin huquqi kerak'; END IF;
  UPDATE public.listings SET status = 'cancelled' WHERE id = p_listing_id AND status = 'active';
  IF NOT FOUND THEN RAISE EXCEPTION 'Faqat faol lotni bekor qilish mumkin'; END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_cancel_listing(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_cancel_listing(uuid) TO authenticated;

-- ==================== supabase/migrations/20261204120000_admin_report_resolution.sql ====================
/*
# Admin report resolution

1. Summary
- One admin action closes a report and applies moderation in the same transaction:
  resolve only, dismiss, cancel the listing, ban the seller, or warn the seller.
- The reporter is notified of the outcome (including when the report is dismissed),
  and the seller is notified when warned or banned.

2. New function
- `admin_resolve_report(p_report_id uuid, p_action text)` — SECURITY DEFINER,
  admin-only, fixed `search_path`. Returns jsonb `{success, action}` or raises.

3. Notes
- Client-side INSERT into `notifications` only allows the caller's own rows, so
  cross-user notifications for the reporter and seller must be created inside a
  SECURITY DEFINER function like this one.
- `p_action` accepts: `none` (resolve only), `dismiss`, `cancel_listing`,
  `ban_seller`, `warn_seller`.
- Cancelling keeps bids; banning blocks new bids and listing creation.
- Re-running the migration is safe.
*/

CREATE OR REPLACE FUNCTION public.admin_resolve_report(
  p_report_id uuid,
  p_action text DEFAULT 'none'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_action text := COALESCE(NULLIF(p_action, ''), 'none');
  v_report RECORD;
  v_listing RECORD;
  v_title text;
  v_result text;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = auth.uid() AND is_admin = true
  ) THEN
    RAISE EXCEPTION 'Admin huquqi kerak';
  END IF;

  IF v_action NOT IN ('none', 'dismiss', 'cancel_listing', 'ban_seller', 'warn_seller') THEN
    RAISE EXCEPTION 'Noto''g''ri amal: %', v_action;
  END IF;

  SELECT * INTO v_report FROM public.reports WHERE id = p_report_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Shikoyat topilmadi';
  END IF;

  IF v_report.listing_id IS NOT NULL THEN
    SELECT * INTO v_listing FROM public.listings WHERE id = v_report.listing_id FOR UPDATE;
    v_title := v_listing.title;
  END IF;

  IF v_action = 'dismiss' THEN
    v_result := 'Shikoyatingiz rad etildi: lot va sotuvchi o''zgarmaydi.';
  ELSIF v_action = 'cancel_listing' THEN
    IF v_listing.id IS NULL THEN
      RAISE EXCEPTION 'Bu shikoyatda lot yo''q';
    END IF;
    UPDATE public.listings SET status = 'cancelled' WHERE id = v_listing.id;
    v_result := 'Shikoyatingiz asosli deb topildi: lot bekor qilindi.';
  ELSIF v_action = 'ban_seller' THEN
    IF v_listing.seller_id IS NULL THEN
      RAISE EXCEPTION 'Sotuvchi topilmadi';
    END IF;
    IF v_listing.seller_id = auth.uid() THEN
      RAISE EXCEPTION 'O''zingizni bloklay olmaysiz';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.profiles WHERE id = v_listing.seller_id AND is_admin = true
    ) THEN
      RAISE EXCEPTION 'Adminni bloklash mumkin emas';
    END IF;
    UPDATE public.profiles SET is_banned = true WHERE id = v_listing.seller_id;
    v_result := 'Shikoyatingiz asosli deb topildi: sotuvchi bloklandi.';
  ELSIF v_action = 'warn_seller' THEN
    IF v_listing.seller_id IS NULL THEN
      RAISE EXCEPTION 'Sotuvchi topilmadi';
    END IF;
    INSERT INTO public.notifications (user_id, type, title, content, listing_id)
    VALUES (
      v_listing.seller_id,
      'warning',
      'Ogohlantirish',
      'Shikoyat asosida ogohlantirish: «' || COALESCE(v_title, 'lot') || '». Iltimos, qoidalarga rioya qiling.',
      v_report.listing_id
    );
    v_result := 'Shikoyatingiz asosli deb topildi: sotuvchiga ogohlantirish yuborildi.';
  ELSE
    v_result := 'Shikoyatingiz ko''rib chiqildi.';
  END IF;

  -- Sotuvchi bloklangan bo'lsa, unga ham sababini bildiramiz.
  IF v_action = 'ban_seller' THEN
    INSERT INTO public.notifications (user_id, type, title, content, listing_id)
    VALUES (
      v_listing.seller_id,
      'warning',
      'Hisobingiz bloklandi',
      'Shikoyat asosida hisobingiz bloklandi. «' || COALESCE(v_title, 'lot') || '».',
      v_report.listing_id
    );
  END IF;

  UPDATE public.reports
  SET status = (CASE WHEN v_action = 'dismiss' THEN 'dismissed' ELSE 'resolved' END)::public.report_status
  WHERE id = p_report_id;

  -- Shikoyatchiga natija (o'z shikoyati bo'lsa ham, boshqa admin bo'lsa ham).
  IF v_report.reporter_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, type, title, content, listing_id)
    VALUES (
      v_report.reporter_id,
      'report_resolved',
      'Shikoyatingiz ko''rib chiqildi',
      v_result,
      v_report.listing_id
    );
  END IF;

  RETURN jsonb_build_object('success', true, 'action', v_action);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_resolve_report(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_resolve_report(uuid, text) TO authenticated;

-- PostgREST sxemani darhol yangilashi uchun.
NOTIFY pgrst, 'reload schema';

-- ==================== supabase/migrations/20261205100000_realtime_publication.sql ====================
/*
# Realtime nashriyoti

1. Nima qiladi
- `bids`, `listings`, `notifications` va `messages` jadvallarini
  `supabase_realtime` nashriyotiga qo'shadi. Busiz `postgres_changes`
  obunalari hech qanday hodisa olmaydi va lot sahifasi faqat zaxira
  yangilanish (poll) bilan ishlaydi.

2. Xavfsizlik
- Nashriyot RLS'ni chetlab o'tmaydi: har bir obunachi faqat o'zi o'qiy
  oladigan qatorlar hodisalarini oladi.

3. Izoh
- Qayta ishga tushirish xavfsiz: jadval allaqachon nashriyotda bo'lsa,
  hech narsa o'zgarmaydi.
*/

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['bids', 'listings', 'notifications', 'messages']
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = tbl
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
    END IF;
  END LOOP;
END $$;

-- UPDATE/DELETE hodisalarida eski qator ham to'liq kelsin (lot holati
-- o'zgarganda obunachilar farqni to'g'ri ko'radi).
ALTER TABLE public.bids REPLICA IDENTITY FULL;
ALTER TABLE public.listings REPLICA IDENTITY FULL;

-- ==================== supabase/migrations/20261205120000_anti_snipe_server_time.sql ====================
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

commit;
