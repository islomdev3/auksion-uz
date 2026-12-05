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
