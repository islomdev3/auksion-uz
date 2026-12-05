/*
# Profile avatars and English category names

1. Summary
- Users can upload a profile picture that appears on their profile page and across the site.
- Categories gain an English display name so the catalog can be shown in English.

2. New objects
- Public storage bucket `avatars` for profile pictures.
- `categories.name_en` text column, populated for all existing categories.

3. Security
- Anyone can read avatar images (they are public profile pictures).
- Signed-in users can upload, replace and delete only files inside their own folder named after their user id.
- No existing table privileges are widened.

4. Important notes
- Existing listing images and data are not modified.
- The migration is idempotent and safe to re-run.
*/

INSERT INTO storage.buckets (id, name, public)
VALUES ('avatars', 'avatars', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "avatars_public_read" ON storage.objects;
CREATE POLICY "avatars_public_read" ON storage.objects FOR SELECT
TO public
USING (bucket_id = 'avatars');

DROP POLICY IF EXISTS "avatars_owner_insert" ON storage.objects;
CREATE POLICY "avatars_owner_insert" ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "avatars_owner_update" ON storage.objects;
CREATE POLICY "avatars_owner_update" ON storage.objects FOR UPDATE
TO authenticated
USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text)
WITH CHECK (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "avatars_owner_delete" ON storage.objects;
CREATE POLICY "avatars_owner_delete" ON storage.objects FOR DELETE
TO authenticated
USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);

ALTER TABLE public.categories ADD COLUMN IF NOT EXISTS name_en text;

UPDATE public.categories SET name_en = CASE slug
  WHEN 'electronics' THEN 'Electronics'
  WHEN 'vehicles' THEN 'Vehicles and spare parts'
  WHEN 'real-estate' THEN 'Real estate'
  WHEN 'clothing' THEN 'Clothing and shoes'
  WHEN 'home-garden' THEN 'Home and furniture'
  WHEN 'kids' THEN 'Kids'' products'
  WHEN 'sports' THEN 'Sports and leisure'
  WHEN 'antiques' THEN 'Antiques and collectibles'
  WHEN 'art' THEN 'Art and crafts'
  WHEN 'books-music' THEN 'Books and music'
  WHEN 'jewelry' THEN 'Jewelry and watches'
  WHEN 'agriculture' THEN 'Agriculture and tools'
  WHEN 'other' THEN 'Other'
  ELSE name_uz
END
WHERE name_en IS NULL;
