/**
 * SITEPOINT 2.0 — Cloudflare Pages Functions & Hono Type Definitions
 */

import { SupabaseClient } from '@supabase/supabase-js';

export type UserRole = 'boss' | 'project_manager' | 'site_engineer';

export interface R2ObjectMetadata {
  key: string;
  size: number;
  etag: string;
  httpMetadata?: {
    contentType?: string;
    cacheControl?: string;
    contentDisposition?: string;
  };
  customMetadata?: Record<string, string>;
}

export interface R2ObjectBody extends R2ObjectMetadata {
  body: ReadableStream;
  arrayBuffer(): Promise<ArrayBuffer>;
  text(): Promise<string>;
  json<T = unknown>(): Promise<T>;
  blob(): Promise<Blob>;
}

export interface R2BucketBinding {
  put(
    key: string,
    value: ArrayBuffer | ArrayBufferView | ReadableStream | string | Blob,
    options?: {
      httpMetadata?: {
        contentType?: string;
        contentLanguage?: string;
        contentDisposition?: string;
        cacheControl?: string;
      };
      customMetadata?: Record<string, string>;
    }
  ): Promise<R2ObjectMetadata>;
  get(key: string): Promise<R2ObjectBody | null>;
  delete(key: string | string[]): Promise<void>;
  head?(key: string): Promise<R2ObjectMetadata | null>;
}

export interface CloudflareRateLimiterBinding {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface CloudflareKVNamespaceBinding {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
}

export type CloudflareBindings = {
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  SUPABASE_ANON_KEY?: string;
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_ANON_KEY?: string;
  APP_BASE_URL?: string;
  APP_URL?: string;
  ALLOWED_APP_ORIGINS?: string;
  SUPER_ADMIN_LOGIN_ID?: string;
  SUPER_ADMIN_PASSWORD_HASH?: string;
  SUPER_ADMIN_SESSION_SECRET?: string;
  SUPER_ADMIN_USER_ID?: string;
  SUPER_ADMIN_SESSION_TTL_SECONDS?: string;
  RESEND_API_KEY?: string;
  CONTACT_FROM_EMAIL?: string;
  CONTACT_TO_EMAIL?: string;
  EVIDENCE_BUCKET?: R2BucketBinding;
  RATE_LIMITER?: CloudflareRateLimiterBinding;
  RATE_LIMIT_KV?: CloudflareKVNamespaceBinding;
  NODE_ENV?: string;
  ENVIRONMENT?: string;
  __mockSupabaseClient?: SupabaseClient;
};

export type CloudflareVariables = {
  user?: any;
  companyId?: string;
  role?: UserRole;
  isSuperAdmin?: boolean;
  serverSupabase?: SupabaseClient;
};

export type AppEnv = {
  Bindings: CloudflareBindings;
  Variables: CloudflareVariables;
};
