/*
# Create Auction Site Schema

## Overview
Creates the complete database schema for a general-purpose online auction platform.
Users can list items for auction, place bids, message each other, rate transactions,
and admins can manage the platform.

## New Tables

1. **profiles** — Extended user info linked to auth.users
   - id (uuid, PK, references auth.users)
   - full_name, phone, city, region, avatar_url
   - rating_avg, rating_count — aggregated seller/buyer ratings
   - is_banned, is_admin — moderation flags
   - created_at

2. **categories** — Auction categories (manages by admin)
   - id, name_uz, name_ru, slug, icon, parent_id (self-ref for subcategories)
   - sort_order, created_at

3. **listings** — Auction listings
   - id, seller_id, title, description, category_id
   - condition (enum: new, used, repair)
   - brand, year, location (region)
   - starting_price, min_bid_step, buy_now_price (nullable), current_price
   - end_time, status (enum: active, sold, unsold, cancelled)
   - winner_id (nullable), created_at, updated_at

4. **listing_images** — Images for listings (1-8 per listing)
   - id, listing_id, image_url, order_index

5. **bids** — Bid history
   - id, listing_id, bidder_id, amount, created_at

6. **watchlist** — Users' watched listings
   - id, user_id, listing_id, created_at

7. **messages** — Chat between buyer and seller
   - id, listing_id, sender_id, receiver_id, content, read_at, created_at

8. **notifications** — In-app notifications
   - id, user_id, type, title, content, listing_id (nullable), is_read, created_at

9. **ratings** — Post-transaction ratings (1-5 stars)
   - id, listing_id, rater_id, ratee_id, stars, comment, created_at

10. **reports** — Complaints about listings
    - id, reporter_id, listing_id, reason, description, status (enum: pending, resolved, dismissed), created_at

## Security
- RLS enabled on ALL tables
- Owner-scoped policies using auth.uid()
- Public read access to listings, categories, bids (anyone can browse)
- Write access restricted to authenticated owners
- Admin access via is_admin flag check

## Indexes
- listings: category_id, status, end_time, seller_id, current_price
- bids: listing_id, bidder_id
- messages: listing_id, receiver_id
- notifications: user_id, is_read
- watchlist: user_id, listing_id
- reports: status, listing_id
*/

-- ============================================
-- ENUMS
-- ============================================
DO $$ BEGIN
  CREATE TYPE listing_condition AS ENUM ('new', 'used', 'repair');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE listing_status AS ENUM ('active', 'sold', 'unsold', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE report_status AS ENUM ('pending', 'resolved', 'dismissed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ============================================
-- PROFILES
-- ============================================
CREATE TABLE IF NOT EXISTS profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL DEFAULT '',
  phone text DEFAULT '',
  city text DEFAULT '',
  region text DEFAULT '',
  avatar_url text DEFAULT '',
  rating_avg numeric(3,2) DEFAULT 0,
  rating_count integer DEFAULT 0,
  is_banned boolean DEFAULT false,
  is_admin boolean DEFAULT false,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "profiles_select_all" ON profiles;
CREATE POLICY "profiles_select_all" ON profiles FOR SELECT
  TO authenticated USING (true);

DROP POLICY IF EXISTS "profiles_insert_own" ON profiles;
CREATE POLICY "profiles_insert_own" ON profiles FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "profiles_update_own" ON profiles;
CREATE POLICY "profiles_update_own" ON profiles FOR UPDATE
  TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

-- ============================================
-- CATEGORIES
-- ============================================
CREATE TABLE IF NOT EXISTS categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name_uz text NOT NULL,
  name_ru text NOT NULL,
  slug text UNIQUE NOT NULL,
  icon text DEFAULT '',
  parent_id uuid REFERENCES categories(id) ON DELETE SET NULL,
  sort_order integer DEFAULT 0,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE categories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "categories_select_all" ON categories;
CREATE POLICY "categories_select_all" ON categories FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "categories_insert_admin" ON categories;
CREATE POLICY "categories_insert_admin" ON categories FOR INSERT
  TO authenticated WITH CHECK (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

DROP POLICY IF EXISTS "categories_update_admin" ON categories;
CREATE POLICY "categories_update_admin" ON categories FOR UPDATE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  ) WITH CHECK (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

DROP POLICY IF EXISTS "categories_delete_admin" ON categories;
CREATE POLICY "categories_delete_admin" ON categories FOR DELETE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

-- ============================================
-- LISTINGS
-- ============================================
CREATE TABLE IF NOT EXISTS listings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id uuid NOT NULL DEFAULT auth.uid() REFERENCES profiles(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text DEFAULT '',
  category_id uuid REFERENCES categories(id) ON DELETE SET NULL,
  condition listing_condition NOT NULL DEFAULT 'used',
  brand text DEFAULT '',
  year integer,
  location text DEFAULT '',
  starting_price bigint NOT NULL DEFAULT 0,
  min_bid_step bigint NOT NULL DEFAULT 1000,
  buy_now_price bigint,
  current_price bigint NOT NULL DEFAULT 0,
  end_time timestamptz NOT NULL,
  status listing_status NOT NULL DEFAULT 'active',
  winner_id uuid REFERENCES profiles(id) ON DELETE SET NULL,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE listings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "listings_select_all" ON listings;
CREATE POLICY "listings_select_all" ON listings FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "listings_insert_own" ON listings;
CREATE POLICY "listings_insert_own" ON listings FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = seller_id);

DROP POLICY IF EXISTS "listings_update_own" ON listings;
CREATE POLICY "listings_update_own" ON listings FOR UPDATE
  TO authenticated USING (auth.uid() = seller_id) WITH CHECK (auth.uid() = seller_id);

DROP POLICY IF EXISTS "listings_delete_own" ON listings;
CREATE POLICY "listings_delete_own" ON listings FOR DELETE
  TO authenticated USING (auth.uid() = seller_id);

CREATE INDEX IF NOT EXISTS idx_listings_category ON listings(category_id);
CREATE INDEX IF NOT EXISTS idx_listings_status ON listings(status);
CREATE INDEX IF NOT EXISTS idx_listings_end_time ON listings(end_time);
CREATE INDEX IF NOT EXISTS idx_listings_seller ON listings(seller_id);
CREATE INDEX IF NOT EXISTS idx_listings_current_price ON listings(current_price);
CREATE INDEX IF NOT EXISTS idx_listings_title_search ON listings USING gin (to_tsvector('simple', title));

-- ============================================
-- LISTING IMAGES
-- ============================================
CREATE TABLE IF NOT EXISTS listing_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  image_url text NOT NULL,
  order_index integer DEFAULT 0,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE listing_images ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "listing_images_select_all" ON listing_images;
CREATE POLICY "listing_images_select_all" ON listing_images FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "listing_images_insert_own" ON listing_images;
CREATE POLICY "listing_images_insert_own" ON listing_images FOR INSERT
  TO authenticated WITH CHECK (
    EXISTS (SELECT 1 FROM listings WHERE id = listing_id AND seller_id = auth.uid())
  );

DROP POLICY IF EXISTS "listing_images_delete_own" ON listing_images;
CREATE POLICY "listing_images_delete_own" ON listing_images FOR DELETE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM listings WHERE id = listing_id AND seller_id = auth.uid())
  );

CREATE INDEX IF NOT EXISTS idx_listing_images_listing ON listing_images(listing_id);

-- ============================================
-- BIDS
-- ============================================
CREATE TABLE IF NOT EXISTS bids (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  bidder_id uuid NOT NULL DEFAULT auth.uid() REFERENCES profiles(id) ON DELETE CASCADE,
  amount bigint NOT NULL,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE bids ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "bids_select_all" ON bids;
CREATE POLICY "bids_select_all" ON bids FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "bids_insert_own" ON bids;
CREATE POLICY "bids_insert_own" ON bids FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = bidder_id);

CREATE INDEX IF NOT EXISTS idx_bids_listing ON bids(listing_id);
CREATE INDEX IF NOT EXISTS idx_bids_bidder ON bids(bidder_id);

-- ============================================
-- WATCHLIST
-- ============================================
CREATE TABLE IF NOT EXISTS watchlist (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES profiles(id) ON DELETE CASCADE,
  listing_id uuid NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  created_at timestamptz DEFAULT now(),
  UNIQUE(user_id, listing_id)
);

ALTER TABLE watchlist ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "watchlist_select_own" ON watchlist;
CREATE POLICY "watchlist_select_own" ON watchlist FOR SELECT
  TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "watchlist_insert_own" ON watchlist;
CREATE POLICY "watchlist_insert_own" ON watchlist FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "watchlist_delete_own" ON watchlist;
CREATE POLICY "watchlist_delete_own" ON watchlist FOR DELETE
  TO authenticated USING (auth.uid() = user_id);

CREATE INDEX IF NOT EXISTS idx_watchlist_user ON watchlist(user_id);
CREATE INDEX IF NOT EXISTS idx_watchlist_listing ON watchlist(listing_id);

-- ============================================
-- MESSAGES
-- ============================================
CREATE TABLE IF NOT EXISTS messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL DEFAULT auth.uid() REFERENCES profiles(id) ON DELETE CASCADE,
  receiver_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  content text NOT NULL,
  read_at timestamptz,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "messages_select_participant" ON messages;
CREATE POLICY "messages_select_participant" ON messages FOR SELECT
  TO authenticated USING (auth.uid() = sender_id OR auth.uid() = receiver_id);

DROP POLICY IF EXISTS "messages_insert_own" ON messages;
CREATE POLICY "messages_insert_own" ON messages FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = sender_id);

DROP POLICY IF EXISTS "messages_update_own" ON messages;
CREATE POLICY "messages_update_own" ON messages FOR UPDATE
  TO authenticated USING (auth.uid() = receiver_id) WITH CHECK (auth.uid() = receiver_id);

CREATE INDEX IF NOT EXISTS idx_messages_listing ON messages(listing_id);
CREATE INDEX IF NOT EXISTS idx_messages_receiver ON messages(receiver_id, read_at);

-- ============================================
-- NOTIFICATIONS
-- ============================================
CREATE TABLE IF NOT EXISTS notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES profiles(id) ON DELETE CASCADE,
  type text NOT NULL DEFAULT 'general',
  title text NOT NULL,
  content text DEFAULT '',
  listing_id uuid REFERENCES listings(id) ON DELETE CASCADE,
  is_read boolean DEFAULT false,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "notifications_select_own" ON notifications;
CREATE POLICY "notifications_select_own" ON notifications FOR SELECT
  TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "notifications_insert_own" ON notifications;
CREATE POLICY "notifications_insert_own" ON notifications FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "notifications_update_own" ON notifications;
CREATE POLICY "notifications_update_own" ON notifications FOR UPDATE
  TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "notifications_delete_own" ON notifications;
CREATE POLICY "notifications_delete_own" ON notifications FOR DELETE
  TO authenticated USING (auth.uid() = user_id);

CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read);

-- ============================================
-- RATINGS
-- ============================================
CREATE TABLE IF NOT EXISTS ratings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  rater_id uuid NOT NULL DEFAULT auth.uid() REFERENCES profiles(id) ON DELETE CASCADE,
  ratee_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  stars integer NOT NULL CHECK (stars >= 1 AND stars <= 5),
  comment text DEFAULT '',
  created_at timestamptz DEFAULT now(),
  UNIQUE(listing_id, rater_id)
);

ALTER TABLE ratings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ratings_select_all" ON ratings;
CREATE POLICY "ratings_select_all" ON ratings FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "ratings_insert_own" ON ratings;
CREATE POLICY "ratings_insert_own" ON ratings FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = rater_id);

DROP POLICY IF EXISTS "ratings_update_own" ON ratings;
CREATE POLICY "ratings_update_own" ON ratings FOR UPDATE
  TO authenticated USING (auth.uid() = rater_id) WITH CHECK (auth.uid() = rater_id);

CREATE INDEX IF NOT EXISTS idx_ratings_listing ON ratings(listing_id);
CREATE INDEX IF NOT EXISTS idx_ratings_ratee ON ratings(ratee_id);

-- ============================================
-- REPORTS
-- ============================================
CREATE TABLE IF NOT EXISTS reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid NOT NULL DEFAULT auth.uid() REFERENCES profiles(id) ON DELETE CASCADE,
  listing_id uuid NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  reason text NOT NULL,
  description text DEFAULT '',
  status report_status NOT NULL DEFAULT 'pending',
  created_at timestamptz DEFAULT now()
);

ALTER TABLE reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "reports_select_own_or_admin" ON reports;
CREATE POLICY "reports_select_own_or_admin" ON reports FOR SELECT
  TO authenticated USING (
    auth.uid() = reporter_id
    OR EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

DROP POLICY IF EXISTS "reports_insert_own" ON reports;
CREATE POLICY "reports_insert_own" ON reports FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = reporter_id);

DROP POLICY IF EXISTS "reports_update_admin" ON reports;
CREATE POLICY "reports_update_admin" ON reports FOR UPDATE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  ) WITH CHECK (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

CREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status);
CREATE INDEX IF NOT EXISTS idx_reports_listing ON reports(listing_id);

-- ============================================
-- UPDATED_AT TRIGGER FOR LISTINGS
-- ============================================
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_listings_updated_at ON listings;
CREATE TRIGGER trigger_listings_updated_at
  BEFORE UPDATE ON listings
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- ============================================
-- AUTO-CREATE PROFILE ON SIGNUP
-- ============================================
CREATE OR REPLACE FUNCTION handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO profiles (id, full_name) VALUES (NEW.id, NEW.raw_user_meta_data->>'full_name');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION handle_new_user();

-- ============================================
-- PLACE BID FUNCTION (race condition protection)
-- ============================================
CREATE OR REPLACE FUNCTION place_bid(
  p_listing_id uuid,
  p_amount bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_listing RECORD;
  v_new_end_time timestamptz;
  v_time_remaining interval;
BEGIN
  -- Lock the listing row for update (prevents race condition)
  SELECT * INTO v_listing
  FROM listings
  WHERE id = p_listing_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Lot topilmadi');
  END IF;

  -- Check listing is active
  IF v_listing.status != 'active' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Auksion tugagan');
  END IF;

  -- Check auction hasn't ended
  IF v_listing.end_time <= now() THEN
    RETURN jsonb_build_object('success', false, 'error', 'Auksion vaqti tugagan');
  END IF;

  -- Check user is not the seller
  IF v_listing.seller_id = auth.uid() THEN
    RETURN jsonb_build_object('success', false, 'error', 'Siz o''z lotlaringizga stavka qo''yolmaysiz');
  END IF;

  -- Check bid amount is high enough
  IF p_amount < v_listing.current_price + v_listing.min_bid_step THEN
    IF v_listing.current_price = v_listing.starting_price AND v_listing.current_price = 0 THEN
      -- First bid must be at least starting_price
      IF p_amount < v_listing.starting_price THEN
        RETURN jsonb_build_object('success', false, 'error', 'Stavka boshlang''ich narxdan kam bo''lmasligi kerak');
      END IF;
    ELSE
      RETURN jsonb_build_object('success', false, 'error', 'Stavka joriy narxdan kamida minimal qadamga yuqori bo''lishi kerak');
    END IF;
  END IF;

  -- Insert the bid
  INSERT INTO bids (listing_id, bidder_id, amount)
  VALUES (p_listing_id, auth.uid(), p_amount);

  -- Update listing current price
  UPDATE listings
  SET current_price = p_amount,
      winner_id = auth.uid()
  WHERE id = p_listing_id;

  -- Anti-sniping: if less than 2 minutes remain, extend by 2 minutes
  v_time_remaining := v_listing.end_time - now();
  IF v_time_remaining < interval '2 minutes' THEN
    v_new_end_time := v_listing.end_time + interval '2 minutes';
    UPDATE listings SET end_time = v_new_end_time WHERE id = p_listing_id;
  END IF;

  -- Create notification for seller
  INSERT INTO notifications (user_id, type, title, content, listing_id)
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

-- ============================================
-- FINALIZE AUCTION FUNCTION
-- ============================================
CREATE OR REPLACE FUNCTION finalize_auction(p_listing_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_listing RECORD;
  v_winner_id uuid;
BEGIN
  SELECT * INTO v_listing
  FROM listings
  WHERE id = p_listing_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Lot topilmadi');
  END IF;

  IF v_listing.status != 'active' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Auksion allaqachon yakunlangan');
  END IF;

  IF v_listing.end_time > now() THEN
    RETURN jsonb_build_object('success', false, 'error', 'Auksion hali tugamagan');
  END IF;

  -- Determine winner (the highest bidder)
  SELECT bidder_id INTO v_winner_id
  FROM bids
  WHERE listing_id = p_listing_id
  ORDER BY amount DESC, created_at ASC
  LIMIT 1;

  IF v_winner_id IS NOT NULL THEN
    UPDATE listings
    SET status = 'sold', winner_id = v_winner_id
    WHERE id = p_listing_id;

    -- Notify winner
    INSERT INTO notifications (user_id, type, title, content, listing_id)
    VALUES (v_winner_id, 'won', 'Tabriklaymiz! Siz g''alaba qozondingiz!',
            'Siz ''' || v_listing.title || ''' lotida g''alaba qozondingiz.', p_listing_id);

    -- Notify seller
    INSERT INTO notifications (user_id, type, title, content, listing_id)
    VALUES (v_listing.seller_id, 'sold', 'Lotingiz sotildi!',
            '''' || v_listing.title || ''' lotingiz sotildi.', p_listing_id);
  ELSE
    UPDATE listings
    SET status = 'unsold', winner_id = NULL
    WHERE id = p_listing_id;

    -- Notify seller
    INSERT INTO notifications (user_id, type, title, content, listing_id)
    VALUES (v_listing.seller_id, 'unsold', 'Lot sotilmadi',
            '''' || v_listing.title || ''' loti sotilmadi. Qayta joylashtirishingiz mumkin.', p_listing_id);
  END IF;

  RETURN jsonb_build_object('success', true, 'error', '');
END;
$$;

-- ============================================
-- GRANT EXECUTE ON FUNCTIONS
-- ============================================
GRANT EXECUTE ON FUNCTION place_bid TO authenticated;
GRANT EXECUTE ON FUNCTION finalize_auction TO authenticated;

-- ============================================
-- SEED CATEGORIES
-- ============================================
INSERT INTO categories (name_uz, name_ru, slug, icon, sort_order) VALUES
  ('Elektronika', 'Электроника', 'electronics', 'Smartphone', 1),
  ('Avtomobillar va ehtiyot qismlar', 'Автомобили и запчасти', 'vehicles', 'Car', 2),
  ('Ko''chmas mulk', 'Недвижимость', 'real-estate', 'Building', 3),
  ('Kiyim va poyabzal', 'Одежда и обувь', 'clothing', 'Shirt', 4),
  ('Uy-ro''zg''or va mebel', 'Дом и мебель', 'home-garden', 'Sofa', 5),
  ('Bolalar buyumlari', 'Детские товары', 'kids', 'Baby', 6),
  ('Sport va dam olish', 'Спорт и отдых', 'sports', 'Dumbbell', 7),
  ('Antiqa va kolleksiya', 'Антиквариат и коллекции', 'antiques', 'Crown', 8),
  ('San''at va hunarmandchilik', 'Искусство и ремесло', 'art', 'Palette', 9),
  ('Kitoblar va musiqa', 'Книги и музыка', 'books-music', 'BookOpen', 10),
  ('Zargarlik buyumlari va soatlar', 'Ювелирные изделия и часы', 'jewelry', 'Watch', 11),
  ('Qishloq xo''jaligi va asbob-uskunalar', 'Сельское хозяйство и инструменты', 'agriculture', 'Wheat', 12),
  ('Boshqa', 'Другое', 'other', 'Package', 13)
ON CONFLICT (slug) DO NOTHING;
