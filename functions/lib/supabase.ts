/**
 * SITEPOINT 2.0 — Edge-Compatible Supabase Client Factory
 * 
 * Works across both Cloudflare Pages Functions (consuming c.env)
 * and local Node.js environments (consuming process.env fallback).
 */

import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { CloudflareBindings } from './types.ts';

const isValidHttpUrl = (str?: string): boolean => {
  if (!str) return false;
  try {
    const parsed = new URL(str);
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && !str.includes('your-project-id');
  } catch {
    return false;
  }
};

export function getSupabaseCredentials(bindings?: CloudflareBindings) {
  const url = 
    bindings?.SUPABASE_URL || 
    bindings?.VITE_SUPABASE_URL || 
    (typeof process !== 'undefined' ? process.env?.SUPABASE_URL || process.env?.VITE_SUPABASE_URL : undefined);

  const serviceRoleKey = 
    bindings?.SUPABASE_SERVICE_ROLE_KEY || 
    (typeof process !== 'undefined' ? process.env?.SUPABASE_SERVICE_ROLE_KEY : undefined);

  const anonKey = 
    bindings?.SUPABASE_ANON_KEY || 
    bindings?.VITE_SUPABASE_ANON_KEY || 
    (typeof process !== 'undefined' ? process.env?.SUPABASE_ANON_KEY || process.env?.VITE_SUPABASE_ANON_KEY : undefined);

  const hasMock = Boolean(bindings?.__mockSupabaseClient);

  const isConfigured = hasMock || Boolean(
    isValidHttpUrl(url) &&
    serviceRoleKey &&
    !serviceRoleKey.includes('your-supabase-service-role-key') &&
    serviceRoleKey.length > 20
  );

  return { url, serviceRoleKey, anonKey, isConfigured };
}

export function getServerSupabaseClient(bindings?: CloudflareBindings): SupabaseClient | null {
  if (bindings?.__mockSupabaseClient) {
    return bindings.__mockSupabaseClient;
  }

  const { url, serviceRoleKey, isConfigured } = getSupabaseCredentials(bindings);

  if (!isConfigured || !url || !serviceRoleKey) {
    return null;
  }

  return createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

export function getAnonSupabaseClient(bindings?: CloudflareBindings): SupabaseClient | null {
  if (bindings?.__mockSupabaseClient) {
    return bindings.__mockSupabaseClient;
  }

  const { url, anonKey, serviceRoleKey } = getSupabaseCredentials(bindings);
  const authKey = anonKey || serviceRoleKey;

  if (!isValidHttpUrl(url) || !url || !authKey || authKey.length <= 20) {
    return null;
  }

  return createClient(url, authKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}
