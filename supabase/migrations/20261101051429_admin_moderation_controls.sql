/*
# Admin moderation controls

1. Summary
- Lets admins ban/unban users, cancel listings, and resolve or dismiss reports.
- Users can no longer change their own admin flag or ban status directly.

2. Modified objects
- `profiles`: authenticated users may only update display columns (full_name, phone, city, region, avatar_url). `is_admin` and `is_banned` are no longer writable by regular users.
- `reports`: authenticated users may update only the `status` column (admins only, enforced by existing policy).

3. New functions (admin only, enforced inside the function)
- `admin_set_user_banned(p_user_id, p_banned)`
- `admin_cancel_listing(p_listing_id)`

4. Security
- Both functions are SECURITY DEFINER with a search_path, check the caller is an admin, and are executable only by authenticated users.

5. Notes
- Column-level grants replace the table-level UPDATE grant so a user cannot promote themselves to admin.
- The migration is idempotent and can be re-run safely.
*/

REVOKE UPDATE ON profiles FROM authenticated;
GRANT UPDATE (full_name, phone, city, region, avatar_url) ON profiles TO authenticated;

REVOKE UPDATE ON reports FROM authenticated;
GRANT UPDATE (status) ON reports TO authenticated;

CREATE OR REPLACE FUNCTION admin_set_user_banned(p_user_id uuid, p_banned boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true) THEN
    RAISE EXCEPTION 'Admin huquqi kerak';
  END IF;
  IF p_user_id = auth.uid() THEN
    RAISE EXCEPTION 'O''zingizni bloklay olmaysiz';
  END IF;
  UPDATE profiles SET is_banned = p_banned WHERE id = p_user_id;
END;
$$;

CREATE OR REPLACE FUNCTION admin_cancel_listing(p_listing_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true) THEN
    RAISE EXCEPTION 'Admin huquqi kerak';
  END IF;
  UPDATE listings SET status = 'cancelled' WHERE id = p_listing_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION admin_set_user_banned(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION admin_set_user_banned(uuid, boolean) TO authenticated;

REVOKE EXECUTE ON FUNCTION admin_cancel_listing(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION admin_cancel_listing(uuid) TO authenticated;
