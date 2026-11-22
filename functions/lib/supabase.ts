/**
 * SITEPOINT 2.0 — Edge-Compatible Supabase Client Factory
 * 
 * Works across both Cloudflare Pages Functions (consuming c.env)
 * and local Node.js environments (consuming process.env fallback).
 */

import { createClient, SupabaseClient } from '@supabase/supabase-js';
import type { CloudflareBindings } from './types.ts';
import { getEnvValue } from './super-admin-auth.ts';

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
    getEnvValue('SUPABASE_URL', bindings) || 
    getEnvValue('VITE_SUPABASE_URL', bindings);

  const serviceRoleKey = 
    getEnvValue('SUPABASE_SERVICE_ROLE_KEY', bindings);

  const anonKey = 
    getEnvValue('SUPABASE_ANON_KEY', bindings) || 
    getEnvValue('VITE_SUPABASE_ANON_KEY', bindings);

  const hasMock = Boolean(
    bindings?.__mockSupabaseClient ||
    (bindings as any)?.eventContext?.env?.__mockSupabaseClient
  );

  const isConfigured = hasMock || Boolean(
    isValidHttpUrl(url) &&
    serviceRoleKey &&
    !serviceRoleKey.includes('your-supabase-service-role-key') &&
    serviceRoleKey.length > 20
  );

  return { url, serviceRoleKey, anonKey, isConfigured };
}

export function getServerSupabaseClient(bindings?: CloudflareBindings): SupabaseClient | null {
  const mockClient = 
    bindings?.__mockSupabaseClient ||
    (bindings as any)?.eventContext?.env?.__mockSupabaseClient;

  if (mockClient) {
    return mockClient;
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
  const mockClient = 
    bindings?.__mockSupabaseClient ||
    (bindings as any)?.eventContext?.env?.__mockSupabaseClient;

  if (mockClient) {
    return mockClient;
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
