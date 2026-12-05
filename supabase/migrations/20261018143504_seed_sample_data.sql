/*
# Seed sample listings and demo profiles
*/

ALTER TABLE profiles DROP CONSTRAINT IF EXISTS profiles_id_fkey;

INSERT INTO profiles (id, full_name, phone, city, region, rating_avg, rating_count) VALUES
  ('a1b2c3d4-e5f6-7890-abcd-ef1234567890', 'Akmal Karimov', '+998901234567', 'Toshkent', 'Toshkent shahri', 4.8, 12),
  ('b2c3d4e5-f6a7-8901-bcde-f12345678901', 'Dilnoza Yusupova', '+998911234567', 'Samarqand', 'Samarqand', 4.5, 8),
  ('c3d4e5f6-a7b8-9012-cdef-123456789012', 'Bekzod Aliyev', '+998931234567', 'Andijon', 'Andijon', 4.9, 15)
ON CONFLICT (id) DO NOTHING;

INSERT INTO listings (id, seller_id, title, description, category_id, condition, brand, year, location, starting_price, min_bid_step, buy_now_price, current_price, end_time, status) VALUES
  (
    'd4e5f6a7-b8c9-0123-def0-234567890123',
    'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
    'iPhone 14 Pro 256GB Deep Purple',
    'Yangi, blokdan chiqmagan. Barcha aksessuarlar mavjud. 1 yil kafolat. Toshkent shahrida yetkazib berish bepul.',
    (SELECT id FROM categories WHERE slug='electronics'), 'new', 'Apple', 2023, 'Toshkent shahri',
    8000000, 50000, 12000000, 8500000,
    NOW() + INTERVAL '3 days', 'active'
  ),
  (
    'e5f6a7b8-c9d0-1234-ef01-345678901234',
    'b2c3d4e5-f6a7-8901-bcde-f12345678901',
    'Chevrolet Cobalt 2022 - 35 000 km',
    'Chevrolet Cobalt 2022 yili, 1.5L AT. 35 000 km yurgan. Holati yangidek. 1 egadan. Samarqandda.',
    (SELECT id FROM categories WHERE slug='vehicles'), 'used', 'Chevrolet', 2022, 'Samarqand',
    95000000, 500000, NULL, 97000000,
    NOW() + INTERVAL '5 days', 'active'
  ),
  (
    'f6a7b8c9-d0e1-2345-f012-456789012345',
    'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
    '3-xonali kvartira, Yunusobod tumani',
    '3 xonali kvartira, 72 m.kv. Yunusobod tumani, 7-qavat. Remont qilingan. Mebel bilan.',
    (SELECT id FROM categories WHERE slug='real-estate'), 'used', NULL, 2015, 'Toshkent shahri',
    550000000, 5000000, NULL, 560000000,
    NOW() + INTERVAL '7 days', 'active'
  ),
  (
    'a7b8c9d0-e1f2-3456-0123-567890123456',
    'c3d4e5f6-a7b8-9012-cdef-123456789012',
    'Charm kurtka - erkaklar, XL',
    'Haqiqiy charm kurtka. Yangi, kiyilmagan. Original. Hajmi XL.',
    (SELECT id FROM categories WHERE slug='clothing'), 'new', NULL, NULL, 'Andijon',
    350000, 10000, 600000, 380000,
    NOW() + INTERVAL '2 days', 'active'
  ),
  (
    'b8c9d0e1-f2a3-4567-1234-678901234567',
    'b2c3d4e5-f6a7-8901-bcde-f12345678901',
    'Vintage soat - kolleksiya',
    'Antikvar soat, 1960-yillar. Ishlaydigan holatda. Kolleksioner uchun.',
    (SELECT id FROM categories WHERE slug='jewelry'), 'used', NULL, 1960, 'Samarqand',
    1200000, 50000, 2500000, 1350000,
    NOW() + INTERVAL '1 day 2 hours', 'active'
  ),
  (
    'c9d0e1f2-a3b4-5678-2345-789012345678',
    'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
    'MacBook Pro M2 13" 16GB 512GB',
    'MacBook Pro M2 chipi. 16GB RAM, 512GB SSD. Holati yangidek. 6 oy ishlatilgan.',
    (SELECT id FROM categories WHERE slug='electronics'), 'used', 'Apple', 2023, 'Toshkent shahri',
    15000000, 100000, 22000000, 15500000,
    NOW() + INTERVAL '4 days', 'active'
  ),
  (
    'd0e1f2a3-b4c5-6789-3456-890123456789',
    'c3d4e5f6-a7b8-9012-cdef-123456789012',
    'Antikvaza - 19-asr keramika',
    '19-asr keramik vazasi. Holati yaxshi. Kolleksion qiymatga ega.',
    (SELECT id FROM categories WHERE slug='antiques'), 'used', NULL, 1880, 'Andijon',
    800000, 20000, 1500000, 850000,
    NOW() + INTERVAL '6 days', 'active'
  ),
  (
    'e1f2a3b4-c5d6-7890-4567-901234567890',
    'b2c3d4e5-f6a7-8901-bcde-f12345678901',
    'MTB velosiped - 29 dyuym',
    'Mountain bike, 29 dyuym gildiraklar. 21 tezlik. Yangi shinalar. Samarqand.',
    (SELECT id FROM categories WHERE slug='sports'), 'used', NULL, 2021, 'Samarqand',
    2500000, 50000, 4000000, 2600000,
    NOW() + INTERVAL '3 days 5 hours', 'active'
  )
ON CONFLICT (id) DO NOTHING;

INSERT INTO listing_images (listing_id, image_url, order_index) VALUES
  ('d4e5f6a7-b8c9-0123-def0-234567890123', 'https://images.pexels.com/photos/8154659/pexels-photo-8154659.jpeg?auto=compress&cs=tinysrgb&h=650&w=940', 0),
  ('d4e5f6a7-b8c9-0123-def0-234567890123', 'https://images.pexels.com/photos/7742500/pexels-photo-7742500.jpeg?auto=compress&cs=tinysrgb&h=650&w=940', 1),
  ('e5f6a7b8-c9d0-1234-ef01-345678901234', 'https://images.pexels.com/photos/7144207/pexels-photo-7144207.jpeg?auto=compress&cs=tinysrgb&h=650&w=940', 0),
  ('f6a7b8c9-d0e1-2345-f012-456789012345', 'https://images.pexels.com/photos/7587828/pexels-photo-7587828.jpeg?auto=compress&cs=tinysrgb&h=650&w=940', 0),
  ('f6a7b8c9-d0e1-2345-f012-456789012345', 'https://images.pexels.com/photos/6585598/pexels-photo-6585598.jpeg?auto=compress&cs=tinysrgb&h=650&w=940', 1),
  ('a7b8c9d0-e1f2-3456-0123-567890123456', 'https://images.pexels.com/photos/7679798/pexels-photo-7679798.jpeg?auto=compress&cs=tinysrgb&h=650&w=940', 0),
  ('b8c9d0e1-f2a3-4567-1234-678901234567', 'https://images.pexels.com/photos/10785958/pexels-photo-10785958.jpeg?auto=compress&cs=tinysrgb&h=650&w=940', 0),
  ('b8c9d0e1-f2a3-4567-1234-678901234567', 'https://images.pexels.com/photos/8706581/pexels-photo-8706581.jpeg?auto=compress&cs=tinysrgb&h=650&w=940', 1),
  ('c9d0e1f2-a3b4-5678-2345-789012345678', 'https://images.pexels.com/photos/8533587/pexels-photo-8533587.jpeg?auto=compress&cs=tinysrgb&h=650&w=940', 0),
  ('d0e1f2a3-b4c5-6789-3456-890123456789', 'https://images.pexels.com/photos/13882911/pexels-photo-13882911.jpeg?auto=compress&cs=tinysrgb&h=650&w=940', 0),
  ('d0e1f2a3-b4c5-6789-3456-890123456789', 'https://images.pexels.com/photos/16470625/pexels-photo-16470625.jpeg?auto=compress&cs=tinysrgb&h=650&w=940', 1),
  ('e1f2a3b4-c5d6-7890-4567-901234567890', 'https://images.pexels.com/photos/9748609/pexels-photo-9748609.jpeg?auto=compress&cs=tinysrgb&h=650&w=940', 0)
ON CONFLICT DO NOTHING;

INSERT INTO bids (listing_id, bidder_id, amount) VALUES
  ('d4e5f6a7-b8c9-0123-def0-234567890123', 'b2c3d4e5-f6a7-8901-bcde-f12345678901', 8500000),
  ('e5f6a7b8-c9d0-1234-ef01-345678901234', 'a1b2c3d4-e5f6-7890-abcd-ef1234567890', 97000000),
  ('f6a7b8c9-d0e1-2345-f012-456789012345', 'c3d4e5f6-a7b8-9012-cdef-123456789012', 560000000),
  ('a7b8c9d0-e1f2-3456-0123-567890123456', 'a1b2c3d4-e5f6-7890-abcd-ef1234567890', 380000),
  ('b8c9d0e1-f2a3-4567-1234-678901234567', 'a1b2c3d4-e5f6-7890-abcd-ef1234567890', 1350000),
  ('c9d0e1f2-a3b4-5678-2345-789012345678', 'c3d4e5f6-a7b8-9012-cdef-123456789012', 15500000),
  ('d0e1f2a3-b4c5-6789-3456-890123456789', 'b2c3d4e5-f6a7-8901-bcde-f12345678901', 850000),
  ('e1f2a3b4-c5d6-7890-4567-901234567890', 'a1b2c3d4-e5f6-7890-abcd-ef1234567890', 2600000)
ON CONFLICT DO NOTHING;
