/**
 * SITEPOINT 2.0 — Cloudflare R2 Storage Service
 * Private Evidence Bucket Operations with in-memory fallback for testing.
 * 
 * Strict Architecture:
 * - Bucket: sitepoint-evidence (EVIDENCE_BUCKET)
 * - Access: Strictly private, no public bucket URLs, no exposed credentials
 * - Magic bytes validation for genuine JPEG, PNG, and WebP
 * - Rollback on database failure
 * - Per-company storage usage tracking
 */

import { R2BucketBinding, R2ObjectMetadata } from './types.ts';

export const DEFAULT_MAX_EVIDENCE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_EVIDENCE_SIZE_BYTES = DEFAULT_MAX_EVIDENCE_SIZE_BYTES;

// In-memory fallback map for environments where Cloudflare R2 binding is not available (e.g., local tests)
export const inMemoryR2Store = new Map<string, { data: Uint8Array; contentType: string; metadata?: Record<string, string> }>();
export const memoryStorageFallback = inMemoryR2Store;

export interface ImageValidationResult {
  valid: boolean;
  mimeType?: 'image/jpeg' | 'image/png' | 'image/webp';
  error?: string;
}

export interface RetrievedEvidenceObject {
  key: string;
  size: number;
  data: Uint8Array;
  contentType: string;
  customMetadata?: Record<string, string>;
  arrayBuffer: () => Promise<ArrayBuffer>;
}

export interface StorageUsageSummary {
  companyId: string;
  totalFiles: number;
  totalSizeBytes: number;
  totalSizeFormatted: string;
  byEntityType: Record<string, { count: number; sizeBytes: number }>;
  storageQuotaBytes: number;
  usagePercentage: number;
}

/**
 * Returns configurable maximum evidence size from environment or defaults to 10 MB.
 */
export function getMaxEvidenceSizeBytes(env?: any): number {
  if (env?.MAX_EVIDENCE_SIZE_BYTES) {
    const parsed = parseInt(String(env.MAX_EVIDENCE_SIZE_BYTES), 10);
    if (!isNaN(parsed) && parsed > 0) return parsed;
  }
  return DEFAULT_MAX_EVIDENCE_SIZE_BYTES;
}

/**
 * Formats byte counts into human-readable strings (KB, MB, GB).
 */
export function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${units[i]}`;
}

/**
 * Validates genuine image magic bytes on raw bytes.
 * Never trusts client Content-Type headers or file extensions.
 * Supported formats: JPEG, PNG, WebP.
 */
export function validateImageBuffer(
  buffer: Uint8Array,
  _declaredMime?: string,
  maxSizeBytes?: number
): ImageValidationResult {
  if (!buffer || buffer.length === 0) {
    return { valid: false, error: 'Empty file buffer received.' };
  }

  const limit = maxSizeBytes || DEFAULT_MAX_EVIDENCE_SIZE_BYTES;
  if (buffer.length > limit) {
    const limitMb = (limit / (1024 * 1024)).toFixed(0);
    return { valid: false, error: `Image exceeds maximum allowed size of ${limitMb} MB.` };
  }

  // Check JPEG signature: 0xFF, 0xD8, 0xFF
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { valid: true, mimeType: 'image/jpeg' };
  }

  // Check PNG signature: 0x89, 0x50, 0x4E, 0x47
  if (
    buffer.length >= 4 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return { valid: true, mimeType: 'image/png' };
  }

  // Check WebP signature: 'RIFF' at 0..3 and 'WEBP' at 8..11
  if (
    buffer.length >= 12 &&
    buffer[0] === 0x52 && // 'R'
    buffer[1] === 0x49 && // 'I'
    buffer[2] === 0x46 && // 'F'
    buffer[3] === 0x46 && // 'F'
    buffer[8] === 0x57 && // 'W'
    buffer[9] === 0x45 && // 'E'
    buffer[10] === 0x42 && // 'B'
    buffer[11] === 0x50    // 'P'
  ) {
    return { valid: true, mimeType: 'image/webp' };
  }

  return {
    valid: false,
    error: 'Invalid file signature mismatch. Only genuine JPEG, PNG, and WebP images are permitted as photo evidence.',
  };
}

/**
 * Computes hexadecimal SHA-256 checksum for byte integrity and deduplication.
 */
export async function computeSha256(data: Uint8Array): Promise<string> {
  const hashBuffer = await crypto.subtle.digest('SHA-256', data as unknown as BufferSource);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Generates unique, unpredictable object keys organized logically by
 * company, site, entity type, entity ID, and timestamp + UUID.
 * Never uses user-supplied filenames as object keys.
 */
export function generateEvidenceObjectKey(
  companyId: string,
  siteId: string,
  entityType: string,
  entityId: string,
  extension: string
): string {
  const safeCompany = companyId.replace(/[^a-zA-Z0-9_-]/g, '');
  const safeSite = siteId.replace(/[^a-zA-Z0-9_-]/g, '');
  const safeType = entityType.replace(/[^a-zA-Z0-9_-]/g, '');
  const safeEntity = entityId.replace(/[^a-zA-Z0-9_-]/g, '');
  const cleanExt = extension.replace(/^\./, '').toLowerCase() || 'jpg';
  const timestamp = Date.now();
  const randomToken = typeof crypto.randomUUID === 'function' 
    ? crypto.randomUUID() 
    : Math.random().toString(36).substring(2, 15);

  return `evidence/${safeCompany}/${safeSite}/${safeType}/${safeEntity}/${timestamp}-${randomToken}.${cleanExt}`;
}

/**
 * Determines whether in-memory fallback storage is permitted.
 * Strictly forbidden in production environments (where CF_PAGES, NODE_ENV=production, or ENVIRONMENT=production).
 * Only allowed during local automated test execution or offline mock dev.
 */
export function isMemoryFallbackPermitted(env?: any): boolean {
  // Production environment guards
  if (env?.ENVIRONMENT === 'production' || env?.NODE_ENV === 'production') {
    return false;
  }
  if (typeof process !== 'undefined' && (process.env?.NODE_ENV === 'production' || process.env?.ENVIRONMENT === 'production')) {
    return false;
  }
  // Cloudflare Pages deployment runtime (edge environments require provisioned R2 binding)
  if (env?.CF_PAGES === '1' || env?.CF_PAGES_COMMIT_SHA) {
    return false;
  }
  // Restricted strictly to local development and automated tests
  const isTest = typeof process !== 'undefined' && (
    process.env?.NODE_ENV === 'test' ||
    Boolean(process.env?.NODE_TEST_CONTEXT)
  );
  const isLocalDev = typeof process !== 'undefined' && process.env?.NODE_ENV !== 'production';

  return Boolean(isTest || isLocalDev);
}

/**
 * Puts an object into Cloudflare R2 or the in-memory fallback.
 * Strictly refuses in-memory fallback in production environments.
 */
export async function putEvidenceObject(
  bucket: R2BucketBinding | undefined,
  key: string,
  data: Uint8Array,
  mimeType: string,
  customMetadata?: Record<string, string>,
  env?: any
): Promise<R2ObjectMetadata> {
  if (bucket && typeof bucket.put === 'function') {
    try {
      const res = await bucket.put(key, data, {
        httpMetadata: {
          contentType: mimeType,
          cacheControl: 'private, no-cache, no-store, must-revalidate',
        },
        customMetadata,
      });
      return {
        key: res?.key || key,
        size: res?.size || data.byteLength,
        etag: res?.etag || `etag-${Date.now()}`,
        httpMetadata: res?.httpMetadata || { contentType: mimeType },
        customMetadata: res?.customMetadata || customMetadata,
      };
    } catch (putErr: any) {
      console.error(`[SITEPOINT_R2] Cloudflare R2 bucket.put failed for key '${key}':`, putErr);
      throw new Error(`R2 storage write failure: ${putErr?.message || 'Storage write failed'}`);
    }
  }

  // Strictly prevent silent fallback in production
  if (!isMemoryFallbackPermitted(env)) {
    throw new Error('Cloudflare R2 binding EVIDENCE_BUCKET is not configured or unavailable in production environment.');
  }

  // Fallback strictly for local dev/testing
  inMemoryR2Store.set(key, { data, contentType: mimeType, metadata: customMetadata });
  return {
    key,
    size: data.byteLength,
    etag: `mock-etag-${Date.now()}`,
    httpMetadata: { contentType: mimeType },
    customMetadata,
  };
}

/**
 * Retrieves an object from Cloudflare R2 or the in-memory fallback.
 * Strictly refuses in-memory fallback in production environments.
 */
export async function getEvidenceObject(
  bucket: R2BucketBinding | undefined,
  key: string,
  env?: any
): Promise<RetrievedEvidenceObject | null> {
  if (bucket && typeof bucket.get === 'function') {
    try {
      const obj = await bucket.get(key);
      if (!obj) return null;
      const arrayBuf = await obj.arrayBuffer();
      const data = new Uint8Array(arrayBuf);
      return {
        key: obj.key || key,
        size: obj.size || data.byteLength,
        data,
        contentType: obj.httpMetadata?.contentType || 'image/jpeg',
        customMetadata: obj.customMetadata,
        arrayBuffer: async () => arrayBuf,
      };
    } catch (getErr: any) {
      console.error(`[SITEPOINT_R2] Cloudflare R2 bucket.get failed for key '${key}':`, getErr);
      throw new Error(`R2 storage read failure: ${getErr?.message || 'Storage read failed'}`);
    }
  }

  // Strictly prevent silent fallback in production
  if (!isMemoryFallbackPermitted(env)) {
    throw new Error('Cloudflare R2 binding EVIDENCE_BUCKET is not configured or unavailable in production environment.');
  }

  // Fallback strictly for local dev/testing
  const stored = inMemoryR2Store.get(key);
  if (!stored) return null;
  return {
    key,
    size: stored.data.byteLength,
    data: stored.data,
    contentType: stored.contentType,
    customMetadata: stored.metadata,
    arrayBuffer: async (): Promise<ArrayBuffer> => {
      const copy = new Uint8Array(stored.data.byteLength);
      copy.set(stored.data);
      return copy.buffer as ArrayBuffer;
    },
  };
}

/**
 * Deletes an object from Cloudflare R2 or the in-memory fallback (used for RPC rollback).
 */
export async function deleteEvidenceObject(
  bucket: R2BucketBinding | undefined,
  key: string | null | undefined,
  env?: any
): Promise<void> {
  if (!key) return;

  if (bucket && typeof bucket.delete === 'function') {
    try {
      await bucket.delete(key);
    } catch (err: any) {
      console.warn(`[SITEPOINT_R2] Failed to delete evidence object '${key}':`, err?.message || err);
    }
    return;
  }

  if (!isMemoryFallbackPermitted(env)) {
    throw new Error('Cloudflare R2 binding EVIDENCE_BUCKET is not configured or unavailable in production environment.');
  }

  inMemoryR2Store.delete(key);
}
