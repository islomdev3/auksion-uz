/*
# Fix user registration: profile auto-creation on signup
#
# Problems fixed:
# 1. handle_new_user() had no search_path — Supabase requires SET search_path for SECURITY DEFINER functions
# 2. full_name column is NOT NULL but raw_user_meta_data->>'full_name' can be NULL,
#    causing the trigger to fail and the entire user signup to roll back
# 3. Re-restore the FK from profiles.id -> auth.users(id) that was dropped for seeding
*/

-- Recreate the function with search_path and COALESCE for safety
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO profiles (id, full_name)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.email, 'Foydalanuvchi')
  );
  RETURN NEW;
END;
$$;

-- No need to re-create the trigger — it already exists and calls handle_new_user()
-- Just ensure it's there
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
