-- Lot kartochkasida stavkalar soni har doim 0 ko'rinardi: ListingCard
-- `listing.bid_count`ni o'qiydi, lekin bazada bunday ustun yo'q edi.
-- Ustun + trigger qo'shamiz va mavjud stavkalar bo'yicha to'ldiramiz.

ALTER TABLE public.listings
ADD COLUMN IF NOT EXISTS bid_count integer NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION public.sync_listing_bid_count()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.listings
    SET bid_count = COALESCE(bid_count, 0) + 1
    WHERE id = NEW.listing_id;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE public.listings
    SET bid_count = GREATEST(COALESCE(bid_count, 0) - 1, 0)
    WHERE id = OLD.listing_id;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS bids_sync_count ON public.bids;
CREATE TRIGGER bids_sync_count
AFTER INSERT OR DELETE ON public.bids
FOR EACH ROW EXECUTE FUNCTION public.sync_listing_bid_count();

UPDATE public.listings l
SET bid_count = COALESCE((SELECT count(*) FROM public.bids b WHERE b.listing_id = l.id), 0);
