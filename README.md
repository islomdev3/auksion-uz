# Auksion UZ — Online Auction Platform

O'zbekistondagi onlayn auksion platformasi. Foydalanuvchilar istalgan narsasini auksionga qo'yadi, boshqalar narx taklif qiladi (stavka qo'yadi), vaqt tugagach eng yuqori narx bergan kishi g'olib bo'ladi.

## Texnologiyalar

- **Frontend & Backend:** vite+react so'ngi version (App Router) + JavaScript + Tailwind CSS
- **Ma'lumotlar bazasi:** PostgreSQL (Supabase orqali)
- **Autentifikatsiya:** Supabase Auth (email + parol)
- **UI komponentlar:** shadcn/ui + Radix UI
- **Ikonal:** Lucide React

## Asosiy funksiyalar

1. **Ro'yxatdan o'tish va kirish** — email + parol bilan
2. **Lot yaratish** — sarlavha, tavsif, kategoriya, holati, 1-8 rasm, boshlang'ich narx, minimal stavka qadami, "hoziroq sotib olish" narxi, tugash vaqti, joylashuv
3. **Bosh sahifa** — faol auksionlar, kategoriyalar bo'yicha navigatsiya, qidiruv, filtrlar (kategoriya, narx, holat, joylashuv), saralash
4. **Lot sahifasi** — rasm galereyasi, jonli taymer, stavkalar tarixi, stavka qo'yish, sotuvchi profili va reytingi
5. **Stavka tizimi** — race condition himoyasi (tranzaksiyalar bilan), anti-snayping (oxirgi 2 daqiqada stavka bo'lsa, +2 daqiqa)
6. **Auksion yakunlash** — avtomatik g'olib aniqlash, bildirishnomalar
7. **Xabarlashuv** — sotuvchi va xaridor o'rtasida chat
8. **Baholash** — savdo tugagach 1-5 yulduz va izoh bilan baholash
9. **Mening faoliyatim** — lotlarim, stavkalarim, yutganlarim, kuzatuvdagilarim
10. **Admin panel** — foydalanuvchilar, lotlar, kategoriyalar va shikoyatlarni boshqarish
11. **Shikoyat qilish** — lotga shikoyat berish
12. **Tillar** — o'zbek (lotin) va rus, til almashtirgich bilan
13. **Valyuta** — so'm (UZS)

## O'rnatish

```bash
# Bog'liqliklarni o'rnatish
npm install

# Ishlab chiqish rejimida ishga tushirish
npm run dev

# Build qilish
npm run build

# Production rejimida ishga tushirish
npm start
```

## Ma'lumotlar bazasi

Ma'lumotlar bazasi Supabase da joylashgan. Migratsiyalar `supabase/migrations/` papkasida saqlangan.

### Jadvallar

| Joylashuv | Tavsif |
|---|---|
| `profiles` | Foydalanuvchi profillari (auth.users bilan bog'langan) |
| `categories` | Auksion kategoriyalari (13 ta boshlang'ich) |
| `listings` | Auksion lotlari |
| `listing_images` | Lot rasmlari |
| `bids` | Stavkalar tarixi |
| `watchlist` | Kuzatuvdagilar ro'yxati |
| `messages` | Xabarlar (chat) |
| `notifications` | Bildirishnomalar |
| `ratings` | Baholar (1-5 yulduz) |
| `reports` | Shikoyatlar |

### Xavfsizlik

- **RLS (Row Level Security)** barcha tablitsalarda yoqilgan
- Stavkalar `place_bid()` funksiyasi orqali race condition dan himoyalangan
- Anti-snayping: oxirgi 2 daqiqada stavka bo'lsa, vaqtni +2 daqiqa uzaytirish
- Rasm yuklashda fayl turi va hajmi tekshiriladi
- Server tomonida validatsiya

## Kategoriyalar

Elektronika, Avtomobillar va ehtiyot qismlar, Ko'chmas mulk, Kiyim va poyabzal, Uy-ro'zg'or va mebel, Bolalar buyumlari, Sport va dam olish, Antiqa va kolleksiya, San'at va hunarmandchilik, Kitoblar va musiqa, Zargarlik buyumlari va soatlar, Qishloq xo'jaligi va asbob-uskunalar, Boshqa

## Litsenziya

Barcha huquqlar himoyalangan.