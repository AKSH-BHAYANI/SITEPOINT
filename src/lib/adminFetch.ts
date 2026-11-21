/**
 * SITEPOINT 2.0 — Authenticated Super Admin API Fetch Helper
 *
 * Always includes HttpOnly cookies (`credentials: 'include'`) for dedicated
 * Super Admin sessions, while preserving Bearer JWT headers for legacy
 * Supabase-JWT Super Admin sessions. Never reads or stores secrets in Web Storage.
 */

import { AuthSessionState } from '../types/auth.ts';
import { getValidAuthToken } from './supabase.ts';

export async function adminApiFetch(
  url: string,
  authSession: AuthSessionState,
  init: RequestInit = {}
): Promise<Response> {
  const headers = new Headers(init.headers || {});

  if (authSession.authMethod !== 'super_admin_cookie') {
    const token = (await getValidAuthToken()) || authSession.accessToken;
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  return fetch(url, {
    ...init,
    credentials: 'include',
    headers,
  });
}
