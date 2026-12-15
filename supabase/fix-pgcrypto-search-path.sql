-- Fix existing installations where pgcrypto lives in the `extensions` schema.
-- The functions are SECURITY DEFINER, so keep public first and add only the
-- trusted schema where Supabase installs pgcrypto.
alter function public._auth(text, text) set search_path = public, extensions;
alter function public.admin_upsert_employees(jsonb) set search_path = public, extensions;
alter function public.admin_reset_pin(uuid) set search_path = public, extensions;
