/**
 * SITEPOINT 2.0 — Cloudflare R2 Storage Service
 * Private Evidence Bucket Operations with in-memory fallback for testing.
 */

import { R2BucketBinding, R2ObjectMetadata } from './types.ts';

export const MAX_EVIDENCE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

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

/**
 * Validates genuine image magic bytes on raw bytes.
 * Never trusts client Content-Type headers or file extensions.
 */
export function validateImageBuffer(buffer: Uint8Array, declaredMime?: string): ImageValidationResult {
  if (!buffer || buffer.length === 0) {
    return { valid: false, error: 'Empty file buffer received.' };
  }

  if (buffer.length > MAX_EVIDENCE_SIZE_BYTES) {
    return { valid: false, error: 'Image exceeds maximum allowed size of 5 MB.' };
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
    error: 'Invalid file signature mismatch. Only genuine JPEG, PNG, and WebP images are permitted as completion evidence.',
  };
}

/**
 * Puts an object into Cloudflare R2 or the in-memory fallback.
 */
export async function putEvidenceObject(
  bucket: R2BucketBinding | undefined,
  key: string,
  data: Uint8Array,
  mimeType: string,
  customMetadata?: Record<string, string>
): Promise<R2ObjectMetadata> {
  if (bucket && typeof bucket.put === 'function') {
    const res = await bucket.put(key, data, {
      httpMetadata: {
        contentType: mimeType,
        cacheControl: 'private, max-age=31536000',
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
  }

  // Fallback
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
 */
export async function getEvidenceObject(
  bucket: R2BucketBinding | undefined,
  key: string
): Promise<RetrievedEvidenceObject | null> {
  if (bucket && typeof bucket.get === 'function') {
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
  }

  // Fallback
  const stored = inMemoryR2Store.get(key);
  if (!stored) return null;
  return {
    key,
    size: stored.data.byteLength,
    data: stored.data,
    contentType: stored.contentType,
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
  key: string | null | undefined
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

  inMemoryR2Store.delete(key);
}
