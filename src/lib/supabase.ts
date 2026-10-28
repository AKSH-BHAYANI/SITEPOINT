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
