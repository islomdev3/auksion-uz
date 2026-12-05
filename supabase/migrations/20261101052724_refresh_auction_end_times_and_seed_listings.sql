/*
# Refresh expired auctions and add sample listings

1. Changes
- Active listings whose end time has already passed get a new end time 2 to 13 days from now, so they appear as live auctions again.
- 15 new sample listings are added across the categories (electronics, vehicles, home, real estate, clothing, jewelry, sports, books), each with one photo.

2. Security
- No table, policy or grant changes. Rows are inserted with the existing schema and RLS rules.

3. Important notes
- Sellers are assigned from existing profiles in round-robin order, so no hardcoded IDs are used.
- Listings are inserted only when a listing with the same title does not already exist, so re-running is safe.
*/

UPDATE listings
SET end_time = now() + make_interval(days => 2 + (abs(hashtext(id::text)) % 12)),
    updated_at = now()
WHERE status = 'active' AND end_time <= now();

WITH sellers AS (
  SELECT id, row_number() OVER (ORDER BY created_at, id) AS rn, count(*) OVER () AS cnt
  FROM profiles
),
data (n, title, slug, description, condition, brand, year, location, starting_price, min_bid_step, buy_now_price, days, image_url) AS (
  VALUES
  (1, 'Samsung Galaxy S24 Ultra 512GB', 'electronics', 'Holati a''lo, qutisi va zaryadlovchisi bilan birga.', 'used', 'Samsung', 2024, 'Toshkent', 6500000::bigint, 100000::bigint, 9000000::bigint, 3, 'https://images.pexels.com/photos/7821755/pexels-photo-7821755.jpeg?auto=compress&cs=tinysrgb&h=650&w=940'),
  (2, 'Antiqa plyonkali fotoapparat', 'electronics', 'Kolleksiya uchun. Ishlaydi, korpusida kichik izlar bor.', 'used', 'Kodak', 1978, 'Samarqand', 1200000::bigint, 50000::bigint, NULL::bigint, 5, 'https://images.pexels.com/photos/593323/pexels-photo-593323.jpeg?auto=compress&cs=tinysrgb&h=650&w=940'),
  (3, 'Smartfonlar to''plami (3 ta, ta''mirga)', 'electronics', 'Uchala telefon ta''mirga muhtoj. Ekran va batareya bo''yicha ma''lumot tavsifda.', 'repair', 'Turli', 2020, 'Farg''ona', 800000::bigint, 50000::bigint, NULL::bigint, 4, 'https://images.pexels.com/photos/6000688/pexels-photo-6000688.jpeg?auto=compress&cs=tinysrgb&h=650&w=940'),
  (4, 'Toyota Camry 2019, 2.5 motor', 'vehicles', 'Bitta egasi, 48 000 km, texnik ko''rikdan o''tgan. Hujjatlari tayyor.', 'used', 'Toyota', 2019, 'Samarqand', 210000000::bigint, 1000000::bigint, 245000000::bigint, 6, 'https://images.pexels.com/photos/37094847/pexels-photo-37094847.jpeg?auto=compress&cs=tinysrgb&h=650&w=940'),
  (5, 'Dodge Charger 2018, V6', 'vehicles', 'Sport salon, yangi shinalar. Auksion uchun ochiq narx.', 'used', 'Dodge', 2018, 'Toshkent', 320000000::bigint, 2000000::bigint, 380000000::bigint, 8, 'https://images.pexels.com/photos/23507111/pexels-photo-23507111.jpeg?auto=compress&cs=tinysrgb&h=650&w=940'),
  (6, 'Klassik oq avtomobil, restavratsiya qilingan', 'vehicles', 'Kolleksiya avtomobili. Kuzovi tiklangan, dvigateli ishlaydi.', 'repair', 'Volga', 1976, 'Buxoro', 85000000::bigint, 1000000::bigint, NULL::bigint, 10, 'https://images.pexels.com/photos/40065019/pexels-photo-40065019.jpeg?auto=compress&cs=tinysrgb&h=650&w=940'),
  (7, 'Zamonaviy yashil baxmal divan', 'home-garden', 'Uch kishilik, yumshoq yostiqlar bilan. Chang yo''q, yaxshi holatda.', 'used', 'Nordic', 2023, 'Toshkent', 3500000::bigint, 100000::bigint, NULL::bigint, 3, 'https://images.pexels.com/photos/4846097/pexels-photo-4846097.jpeg?auto=compress&cs=tinysrgb&h=650&w=940'),
  (8, 'Bej rangli divan to''plami, yangi', 'home-garden', 'Ishlatilmagan, zavod qadoqida. Yetkazib berish kelishiladi.', 'new', 'Hoff', 2025, 'Namangan', 6000000::bigint, 200000::bigint, 8500000::bigint, 5, 'https://images.pexels.com/photos/39828916/pexels-photo-39828916.jpeg?auto=compress&cs=tinysrgb&h=650&w=940'),
  (9, '2 xonali kvartira, Chilonzor tumani', 'real-estate', '4-qavat, 58 m2, ta''mirlangan. Hujjatlari rasmiylashtirilgan.', 'used', '', 2015, 'Toshkent, Chilonzor', 75000000::bigint, 1000000::bigint, NULL::bigint, 12, 'https://images.pexels.com/photos/6585598/pexels-photo-6585598.jpeg?auto=compress&cs=tinysrgb&h=650&w=940'),
  (10, 'Nike sport krossovkalari, 42 razmer', 'clothing', 'Yangi, yorlig''i bilan. Qora-kulrang rang.', 'new', 'Nike', 2025, 'Toshkent', 450000::bigint, 20000::bigint, 600000::bigint, 2, 'https://images.pexels.com/photos/39559877/pexels-photo-39559877.jpeg?auto=compress&cs=tinysrgb&h=650&w=940'),
  (11, 'Oq-yashil kasual poyabzal, 41 razmer', 'clothing', 'Bir marta kiyilgan. Kundalik yurish uchun qulay.', 'used', 'Adidas', 2024, 'Andijon', 300000::bigint, 10000::bigint, NULL::bigint, 4, 'https://images.pexels.com/photos/29521391/pexels-photo-29521391.jpeg?auto=compress&cs=tinysrgb&h=650&w=940'),
  (12, 'Aqlli soat, ko''k ekran', 'jewelry', 'Sport rejimlari, yurak urishi va uyqu nazorati. Zaryadlovchi bilan.', 'used', 'Samsung', 2022, 'Toshkent', 900000::bigint, 50000::bigint, 1200000::bigint, 3, 'https://images.pexels.com/photos/51011/pexels-photo-51011.jpeg?auto=compress&cs=tinysrgb&h=650&w=940'),
  (13, 'Klassik kumush soat, charm kamar', 'jewelry', 'Charm qo''nlari bilan teri kamar. Kolleksiya uchun.', 'used', 'Seiko', 1985, 'Toshkent', 2000000::bigint, 100000::bigint, NULL::bigint, 7, 'https://images.pexels.com/photos/1467188/pexels-photo-1467188.jpeg?auto=compress&cs=tinysrgb&h=650&w=940'),
  (14, 'Trek tog'' velosipedi, 29 dyuym', 'sports', 'Ikki amortizatorli. 2021-yil, yangi tormoz kolodkalari.', 'used', 'Trek', 2021, 'Toshkent', 4000000::bigint, 100000::bigint, 6000000::bigint, 6, 'https://images.pexels.com/photos/36450314/pexels-photo-36450314.jpeg?auto=compress&cs=tinysrgb&h=650&w=940'),
  (15, 'Klassik adabiyot kitoblari, 20 jild', 'books-music', 'Jahon klassikasi, yaxshi saqlangan nashrlar. Bitta to''plam sifatida sotiladi.', 'used', '', 1990, 'Toshkent', 400000::bigint, 10000::bigint, NULL::bigint, 9, 'https://images.pexels.com/photos/1383379/pexels-photo-1383379.jpeg?auto=compress&cs=tinysrgb&h=650&w=940')
),
inserted AS (
  INSERT INTO listings (seller_id, title, description, category_id, condition, brand, year, location, starting_price, min_bid_step, buy_now_price, current_price, end_time, status)
  SELECT s.id, d.title, d.description, c.id, d.condition::listing_condition, d.brand, d.year, d.location, d.starting_price, d.min_bid_step, d.buy_now_price, d.starting_price, now() + make_interval(days => d.days), 'active'
  FROM data d
  JOIN categories c ON c.slug = d.slug
  JOIN sellers s ON s.rn = ((d.n - 1) % s.cnt) + 1
  WHERE NOT EXISTS (SELECT 1 FROM listings l WHERE l.title = d.title)
  RETURNING id, title
)
INSERT INTO listing_images (listing_id, image_url, order_index)
SELECT i.id, d.image_url, 0
FROM inserted i
JOIN data d ON d.title = i.title;
