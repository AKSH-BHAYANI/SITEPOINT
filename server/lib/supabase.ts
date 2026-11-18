/**
 * SITEPOINT — Server-Side Supabase Client (Service Role)
 * 
 * CRITICAL SECURITY NOTICE:
 * 1. This file MUST NEVER be imported into frontend /src code.
 * 2. Uses SUPABASE_SERVICE_ROLE_KEY which bypasses Row Level Security (RLS).
 * 3. Use strictly for background administrative tasks, migrations, or server-authoritative operations.
 */

import { createClient, SupabaseClient } from '@supabase/supabase-js';

// Browser environment guard
if (typeof window !== 'undefined') {
  throw new Error('SECURITY VIOLATION: server/lib/supabase.ts must never be executed in a browser context.');
}

const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

const isValidHttpUrl = (str?: string): boolean => {
  if (!str) return false;
  try {
    const parsed = new URL(str);
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && !str.includes('your-project-id');
  } catch {
    return false;
  }
};

export const isServerSupabaseConfigured = Boolean(
  isValidHttpUrl(supabaseUrl) &&
  serviceRoleKey &&
  !serviceRoleKey.includes('your-supabase-service-role-key') &&
  serviceRoleKey.length > 20
);

let cachedServerClient: SupabaseClient | null = null;

/**
 * Returns the privileged server-authoritative Supabase client instance, or null if unconfigured.
 */
export function getServerSupabaseClient(): SupabaseClient | null {
  if (!isServerSupabaseConfigured) {
    return null;
  }

  if (!cachedServerClient && supabaseUrl && serviceRoleKey) {
    cachedServerClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }

  return cachedServerClient;
}

export function getAnonSupabaseClient(): SupabaseClient | null {
  const anonKey = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
  const authKey = anonKey || serviceRoleKey;

  if (!isValidHttpUrl(supabaseUrl) || !supabaseUrl || !authKey || authKey.length <= 20) {
    return null;
  }

  return createClient(supabaseUrl, authKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}
