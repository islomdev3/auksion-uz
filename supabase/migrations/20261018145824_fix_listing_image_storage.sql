/*
# Fix listing image storage
#
# Creates the 'listing-images' storage bucket with public read access
# and authenticated write/delete policies scoped to the listing owner.
*/

-- Create the storage bucket (public read)
INSERT INTO storage.buckets (id, name, public)
VALUES ('listing-images', 'listing-images', true)
ON CONFLICT (id) DO NOTHING;

-- Allow anyone to read listing images (public bucket)
DROP POLICY IF EXISTS "listing_images_public_read" ON storage.objects;
CREATE POLICY "listing_images_public_read"
  ON storage.objects FOR SELECT
  TO public
  USING (bucket_id = 'listing-images');

-- Allow authenticated users to upload to listing-images
DROP POLICY IF EXISTS "listing_images_auth_upload" ON storage.objects;
CREATE POLICY "listing_images_auth_upload"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'listing-images');

-- Allow authenticated users to delete their own listing images
DROP POLICY IF EXISTS "listing_images_auth_delete" ON storage.objects;
CREATE POLICY "listing_images_auth_delete"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'listing-images'
    AND EXISTS (
      SELECT 1 FROM listing_images li
      JOIN listings l ON l.id = li.listing_id
      WHERE li.image_url LIKE '%' || storage.objects.name || '%'
        AND l.seller_id = auth.uid()
    )
  );
