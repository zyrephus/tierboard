import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Tiny anon, read-only Supabase client for server-side reads (sitemap, OG images).
 * Returns null when env vars are missing or placeholder so builds never crash.
 */
export function getServerSupabase(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  if (!/^https?:\/\//.test(url)) return null;
  if (/mock|placeholder|example|your[-_]/i.test(url) || /mock|placeholder|your[-_]/i.test(key)) return null;
  try {
    return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  } catch {
    return null;
  }
}
