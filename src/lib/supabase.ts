/**
 * SITEPOINT — Browser-Safe Supabase Client
 * 
 * SECURITY RULES:
 * 1. ONLY uses client-safe public environment variables (VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY).
 * 2. NEVER import or access SUPABASE_SERVICE_ROLE_KEY here.
 * 3. Gracefully handles unconfigured states so the application shell remains operational
 *    even before local/production credentials are provided.
 */

import { createClient, SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

const isValidHttpUrl = (str?: string): boolean => {
  if (!str) return false;
  try {
    const parsed = new URL(str);
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && !str.includes('your-project-id');
  } catch {
    return false;
  }
};

// Check if credentials are valid HTTP URLs and non-placeholder tokens
export const isSupabaseConfigured = Boolean(
  isValidHttpUrl(supabaseUrl) &&
  supabaseAnonKey &&
  !supabaseAnonKey.includes('your-supabase-public-anon-key') &&
  supabaseAnonKey.length > 20
);

let cachedClient: SupabaseClient | null = null;

/**
 * Returns the browser-safe Supabase client instance, or null if environment variables
 * are not yet configured.
 */
export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured) {
    return null;
  }

  if (!cachedClient && supabaseUrl && supabaseAnonKey) {
    cachedClient = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }

  return cachedClient;
}

/**
 * Safely acquires a valid, non-expired JWT access token.
 * If the current session is close to expiry or expired, it proactively refreshes the session.
 */
export async function getValidAuthToken(): Promise<string | null> {
  const client = getSupabaseClient();
  if (!client) return null;

  try {
    const { data: { session }, error } = await client.auth.getSession();
    if (error || !session) {
      // Attempt proactive session refresh if refresh token exists
      const { data: refreshed, error: refreshErr } = await client.auth.refreshSession();
      if (refreshErr || !refreshed.session) return null;
      return refreshed.session.access_token;
    }

    // Proactively refresh if token expires in less than 60 seconds
    const expiresAt = session.expires_at ? session.expires_at * 1000 : 0;
    const now = Date.now();
    if (expiresAt > 0 && expiresAt - now < 60000) {
      const { data: refreshed, error: refreshErr } = await client.auth.refreshSession();
      if (!refreshErr && refreshed.session) {
        return refreshed.session.access_token;
      }
    }

    return session.access_token || null;
  } catch (err) {
    console.warn('[SITEPOINT_AUTH] Failed to acquire valid auth token:', err);
    return null;
  }
}
