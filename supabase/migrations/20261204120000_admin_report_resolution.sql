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
