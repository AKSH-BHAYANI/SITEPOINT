/**
 * SITEPOINT — Browser-Safe Supabase Client
 * 
 * SECURITY RULES:
 * 1. ONLY uses client-safe public environment variables (VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY)
 *    or public /api/auth/config endpoint.
 * 2. NEVER import or access SUPABASE_SERVICE_ROLE_KEY here.
 * 3. Gracefully handles unconfigured states so the application shell remains operational
 *    even before local/production credentials are provided.
 */

import { createClient, SupabaseClient } from '@supabase/supabase-js';

let configuredUrl: string | undefined =
  typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env.VITE_SUPABASE_URL : undefined;
let configuredAnonKey: string | undefined =
  typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env.VITE_SUPABASE_ANON_KEY : undefined;

export const isValidHttpUrl = (str?: string): boolean => {
  if (!str) return false;
  try {
    const parsed = new URL(str);
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && !str.includes('your-project-id');
  } catch {
    return false;
  }
};

const checkIsConfigured = (url?: string, anonKey?: string): boolean => {
  return Boolean(
    isValidHttpUrl(url) &&
    anonKey &&
    !anonKey.includes('your-supabase-public-anon-key') &&
    anonKey.length > 20
  );
};

// Mutable configuration flag that updates when runtime config is discovered
export let isSupabaseConfigured = checkIsConfigured(configuredUrl, configuredAnonKey);

let cachedClient: SupabaseClient | null = null;
let configPromise: Promise<boolean> | null = null;

/**
 * Initializes or re-initializes the Supabase client with explicit public credentials.
 */
export function initSupabaseClient(url: string, anonKey: string): SupabaseClient | null {
  if (!checkIsConfigured(url, anonKey)) {
    return null;
  }

  if (cachedClient && configuredUrl === url && configuredAnonKey === anonKey) {
    isSupabaseConfigured = true;
    return cachedClient;
  }

  configuredUrl = url;
  configuredAnonKey = anonKey;
  isSupabaseConfigured = true;

  cachedClient = createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });

  return cachedClient;
}

/**
 * Ensures the Supabase client is configured, dynamically fetching public configuration
 * from /api/auth/config if build-time VITE_ variables were not present.
 */
export async function ensureSupabaseConfigured(): Promise<boolean> {
  if (isSupabaseConfigured && cachedClient) {
    return true;
  }

  if (checkIsConfigured(configuredUrl, configuredAnonKey)) {
    initSupabaseClient(configuredUrl!, configuredAnonKey!);
    return true;
  }

  // De-duplicate concurrent discovery requests
  if (configPromise) {
    return await configPromise;
  }

  configPromise = (async () => {
    try {
      if (typeof window !== 'undefined') {
        const res = await fetch('/api/auth/config');
        if (res.ok) {
          const data = await res.json();
          if (data.supabaseUrl && data.supabaseAnonKey) {
            const client = initSupabaseClient(data.supabaseUrl, data.supabaseAnonKey);
            return Boolean(client);
          }
        }
      }
    } catch (err) {
      console.warn('[SITEPOINT_AUTH] Could not fetch public auth configuration:', err);
    } finally {
      configPromise = null;
    }
    return false;
  })();

  return await configPromise;
}

/**
 * Returns the browser-safe Supabase client instance, or null if unconfigured.
 */
export function getSupabaseClient(): SupabaseClient | null {
  if (cachedClient) {
    return cachedClient;
  }

  if (checkIsConfigured(configuredUrl, configuredAnonKey)) {
    return initSupabaseClient(configuredUrl!, configuredAnonKey!);
  }

  return null;
}

let demoModeActive = false;

/**
 * Enables or disables isolated client-side demo authentication token mode.
 * When active, getValidAuthToken() returns a local placeholder token handled
 * exclusively by the in-memory demo fetch interceptor — never Supabase.
 */
export function setDemoModeActive(active: boolean): void {
  demoModeActive = active;
}

export function isDemoModeActive(): boolean {
  return demoModeActive;
}

/**
 * Safely acquires a valid, non-expired JWT access token.
 * If the current session is close to expiry or expired, it proactively refreshes the session.
 * Never returns an expired token.
 */
export async function getValidAuthToken(): Promise<string | null> {
  if (demoModeActive) {
    return 'sitepoint-demo-token';
  }

  let client = getSupabaseClient();
  if (!client) {
    await ensureSupabaseConfigured();
    client = getSupabaseClient();
    if (!client) return null;
  }

  try {
    const { data: { session }, error } = await client.auth.getSession();
    
    // If no active session, attempt session refresh (may recover from valid refresh token in storage)
    if (error || !session) {
      const { data: refreshed, error: refreshErr } = await client.auth.refreshSession();
      if (refreshErr || !refreshed.session) return null;
      return refreshed.session.access_token;
    }

    const expiresAt = session.expires_at ? session.expires_at * 1000 : 0;
    const now = Date.now();

    // If token is expired or close to expiry (within 60 seconds), proactively refresh
    if (expiresAt > 0 && expiresAt - now < 60000) {
      const { data: refreshed, error: refreshErr } = await client.auth.refreshSession();
      if (!refreshErr && refreshed.session?.access_token) {
        return refreshed.session.access_token;
      }
      
      // If token is already expired and refresh failed, DO NOT return expired token
      if (expiresAt <= now) {
        console.warn('[SITEPOINT_AUTH] Access token expired and refresh failed.');
        return null;
      }
    }

    return session.access_token || null;
  } catch (err) {
    console.warn('[SITEPOINT_AUTH] Failed to acquire valid auth token:', err);
    return null;
  }
}
