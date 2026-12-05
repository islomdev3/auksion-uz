-- 2026-11-30 pending migrations, apply in this order (single transaction).
-- Paste this file into Supabase Dashboard -> SQL Editor -> New query -> Run.
-- Every statement is safe to re-run.
begin;

-- ==================== supabase/migrations/20261130120000_listing_questions_and_category_specs.sql ====================
/*
# Listing questions, category specs and a correct Camry photo

1. Changes
- Adds `listings.attributes` (jsonb) so category-specific specs (mileage, fuel,
  transmission for vehicles; area, rooms for real estate) can be stored without
  inventing columns for every category.
- Adds `listing_questions`: a public question/answer thread on every listing.
  The seller (or an admin) can answer; answers are public so buyers can judge
  the seller before bidding.
- Fixes the demo listing "Toyota Camry 2019, 2.5 motor": its photo was a
  Mercedes S-class. It now has three photos that actually show a Toyota Camry.
- Adds `notify_listing_question()`: a new question notifies the seller, a new
  answer notifies the asker (both through the notifications bell).

2. Security
- RLS on `listing_questions`: everyone may read, a signed-in user may only ask
  as themselves, only the listing seller or an admin may answer, and only the
  asker or an admin may delete.
- Nothing is exposed that was not public before: questions are public content.

3. Notes
- Safe to re-run: the Camry photos are matched by URL before inserting.
- The app still works if this migration is not applied: it falls back to
  creating listings without `attributes` and reports a friendly error on the
  question form.
*/

ALTER TABLE public.listings ADD COLUMN IF NOT EXISTS attributes jsonb;

CREATE TABLE IF NOT EXISTS public.listing_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL REFERENCES public.listings(id) ON DELETE CASCADE,
  seller_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  asker_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  question text NOT NULL,
  answer text,
  answered_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  answered_at timestamptz,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE public.listing_questions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "listing_questions_select_all" ON public.listing_questions;
CREATE POLICY "listing_questions_select_all" ON public.listing_questions FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "listing_questions_insert_own" ON public.listing_questions;
CREATE POLICY "listing_questions_insert_own" ON public.listing_questions FOR INSERT
  TO authenticated WITH CHECK (
    asker_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.listings l
      WHERE l.id = listing_id AND l.seller_id = seller_id
    )
  );

DROP POLICY IF EXISTS "listing_questions_answer_seller" ON public.listing_questions;
CREATE POLICY "listing_questions_answer_seller" ON public.listing_questions FOR UPDATE
  TO authenticated USING (
    seller_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND is_admin = true)
  ) WITH CHECK (
    seller_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND is_admin = true)
  );

DROP POLICY IF EXISTS "listing_questions_delete_own" ON public.listing_questions;
CREATE POLICY "listing_questions_delete_own" ON public.listing_questions FOR DELETE
  TO authenticated USING (
    asker_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND is_admin = true)
  );

CREATE INDEX IF NOT EXISTS idx_listing_questions_listing ON public.listing_questions(listing_id);
CREATE INDEX IF NOT EXISTS idx_listing_questions_seller ON public.listing_questions(seller_id);

-- Fix the mismatched demo photo: "Toyota Camry 2019" used to show a Mercedes.
DELETE FROM public.listing_images
WHERE listing_id IN (
  SELECT id FROM public.listings WHERE title = 'Toyota Camry 2019, 2.5 motor'
);

INSERT INTO public.listing_images (listing_id, image_url, order_index)
SELECT l.id, v.url, v.idx
FROM public.listings l
CROSS JOIN (VALUES
  (0, 'https://images.pexels.com/photos/11285174/pexels-photo-11285174.jpeg?auto=compress&cs=tinysrgb&h=650&w=940'),
  (1, 'https://images.pexels.com/photos/28688908/pexels-photo-28688908.jpeg?auto=compress&cs=tinysrgb&h=650&w=940'),
  (2, 'https://images.pexels.com/photos/14542673/pexels-photo-14542673.jpeg?auto=compress&cs=tinysrgb&h=650&w=940')
) AS v(idx, url)
WHERE l.title = 'Toyota Camry 2019, 2.5 motor'
  AND NOT EXISTS (
    SELECT 1 FROM public.listing_images li
    WHERE li.listing_id = l.id AND li.image_url = v.url
  );

-- ============================================
-- Question / answer notifications
-- ============================================
-- A new question notifies the seller; an answer notifies the asker.
-- SECURITY DEFINER is required because notifications RLS only lets a user
-- insert their own rows, while these rows belong to the other party.

CREATE OR REPLACE FUNCTION public.notify_listing_question()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_title text;
BEGIN
  SELECT l.title INTO v_title
  FROM public.listings l
  WHERE l.id = NEW.listing_id;

  IF TG_OP = 'INSERT' THEN
    IF NEW.seller_id = NEW.asker_id THEN
      RETURN NEW;
    END IF;

    INSERT INTO public.notifications (user_id, type, title, content, listing_id)
    VALUES (
      NEW.seller_id,
      'question',
      'Yangi savol',
      '"' || coalesce(v_title, 'Lot') || '" lotingizga savol berildi: ' || left(NEW.question, 140),
      NEW.listing_id
    );

    RETURN NEW;
  END IF;

  -- UPDATE: faqat birinchi javob xabar qilinadi. Javobni tahrirlash yoki
  -- savolni qayta saqlash takroriy xabar yubormaydi.
  IF NEW.answer IS NULL OR OLD.answer IS NOT NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.asker_id = coalesce(NEW.answered_by, NEW.seller_id) THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.notifications (user_id, type, title, content, listing_id)
  VALUES (
    NEW.asker_id,
    'answer',
    'Savolingizga javob berildi',
    '"' || coalesce(v_title, 'Lot') || '" lotidagi savolingizga javob: ' || left(NEW.answer, 140),
    NEW.listing_id
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_listing_question ON public.listing_questions;
CREATE TRIGGER trg_notify_listing_question
  AFTER INSERT OR UPDATE ON public.listing_questions
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_listing_question();

REVOKE EXECUTE ON FUNCTION public.notify_listing_question() FROM PUBLIC, anon, authenticated;

-- ==================== supabase/migrations/20261130121500_public_profiles_view.sql ====================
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

-- ==================== supabase/migrations/20261130123000_notify_outbid_bidder.sql ====================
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

-- ==================== supabase/migrations/20261130124000_restrict_bid_inserts.sql ====================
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

commit;
