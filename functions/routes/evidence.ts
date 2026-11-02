/**
 * SITEPOINT 2.0 — Production-Grade Cloudflare R2 Evidence Storage Route Handler (Hono)
 * 
 * Strict Permissions:
 * - Boss: Upload, view, and download authorized company site evidence.
 * - Project Manager: Upload photo evidence for assigned sites. FORBIDDEN from viewing/downloading (403).
 * - Site Engineer: Upload photo evidence for assigned sites. FORBIDDEN from viewing/downloading (403).
 * 
 * Security & Integrity:
 * - Magic bytes validation (JPEG, PNG, WebP)
 * - Unique, unpredictable object keys (company/site/entity/id/timestamp-uuid.ext)
 * - Automatic R2 rollback on database insertion failure
 * - Deduplication and idempotency protection
 * - Per-company storage usage tracking for future billing foundation
 * - Private bucket with zero public URLs
 */

import { Hono } from 'hono';
import { AppEnv } from '../lib/types.ts';
import { verifyActiveSession, verifyCallerSiteAccess, writeAuditLog } from '../lib/auth-middleware.ts';
import { 
  putEvidenceObject, 
  getEvidenceObject, 
  deleteEvidenceObject, 
  validateImageBuffer, 
  computeSha256, 
  generateEvidenceObjectKey,
  getMaxEvidenceSizeBytes,
  formatBytes,
  isMemoryFallbackPermitted
} from '../lib/r2.ts';

export const evidenceRoute = new Hono<AppEnv>();

/**
 * POST /api/evidence/upload
 * Unified evidence upload for Daily Reports, Tasks, and Site Logistics.
 * Authorized for: Boss (all sites), PM & SE (assigned sites only).
 */
evidenceRoute.post('/evidence/upload', async (c) => {
  let stagedObjectKey: string | null = null;
  const bucket = c.env?.EVIDENCE_BUCKET;

  // Fail explicitly if R2 binding is missing in production
  if (!bucket && !isMemoryFallbackPermitted(c.env)) {
    console.error('[SITEPOINT_R2_CRITICAL] EVIDENCE_BUCKET binding missing in production runtime.');
    return c.json({
      error: 'Cloudflare R2 storage binding (EVIDENCE_BUCKET) is not configured in this environment.',
    }, 503);
  }

  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status);
    }

    const { user, companyId, role, serverSupabase } = auth;

    // Parse multipart form data
    const formData = await c.req.formData().catch(() => null);
    if (!formData) {
      return c.json({ error: 'Invalid multipart/form-data request body.' }, 400);
    }

    const candidateFile = formData.get('photo') || formData.get('evidence') || formData.get('file');
    if (!candidateFile || !(candidateFile instanceof File)) {
      return c.json({ error: 'No photo evidence file found in upload form.' }, 400);
    }

    const siteId = formData.get('siteId');
    if (!siteId || typeof siteId !== 'string') {
      return c.json({ error: 'siteId is required to associate evidence with an authorized construction site.' }, 400);
    }

    // Verify caller has access to the target construction site
    const siteAccess = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, siteId.trim());
    if (!siteAccess.hasAccess) {
      return c.json({ error: siteAccess.error || 'Access denied to target construction site.' }, siteAccess.statusCode as any);
    }

    const entityType = String(formData.get('entityType') || 'daily_report').toLowerCase().trim();
    const entityId = String(formData.get('entityId') || crypto.randomUUID()).trim();

    // Read raw file bytes
    const arrayBuffer = await candidateFile.arrayBuffer();
    const buffer = new Uint8Array(arrayBuffer);

    // Validate size limit
    const maxSizeBytes = getMaxEvidenceSizeBytes(c.env);
    if (buffer.length > maxSizeBytes) {
      const limitMb = Math.round(maxSizeBytes / (1024 * 1024));
      return c.json({ 
        error: `File size exceeds the configured storage limit of ${limitMb} MB.` 
      }, 400);
    }

    // Validate genuine magic bytes (JPEG, PNG, WebP)
    const validation = validateImageBuffer(buffer, candidateFile.type, maxSizeBytes);
    if (!validation.valid || !validation.mimeType) {
      return c.json({ 
        error: validation.error || 'Invalid image file signature. Only genuine JPEG, PNG, and WebP images are accepted.' 
      }, 400);
    }

    // Compute cryptographic SHA-256 checksum
    const sha256 = await computeSha256(buffer);

    // Duplicate submission safety check
    const { data: existingDuplicate } = await serverSupabase
      .from('r2_staged_uploads')
      .select('*')
      .eq('company_id', companyId)
      .eq('sha256_checksum', sha256)
      .eq('attached_entity_type', entityType)
      .eq('attached_entity_id', entityId)
      .maybeSingle();

    if (existingDuplicate) {
      return c.json({
        success: true,
        duplicate: true,
        message: 'Identical photo evidence is already registered.',
        evidence: {
          id: existingDuplicate.id,
          objectKey: existingDuplicate.object_key,
          fileSizeBytes: existingDuplicate.file_size_bytes,
          mimeType: existingDuplicate.mime_type,
          sha256Checksum: existingDuplicate.sha256_checksum,
          entityType: existingDuplicate.attached_entity_type,
          entityId: existingDuplicate.attached_entity_id,
          uploadedAt: existingDuplicate.created_at,
        },
      }, 200);
    }

    // Determine extension from validated MIME type
    const ext = validation.mimeType === 'image/jpeg' ? 'jpg' : validation.mimeType === 'image/png' ? 'png' : 'webp';

    // Generate unique, unpredictable object key
    const objectKey = generateEvidenceObjectKey(companyId, siteId.trim(), entityType, entityId, ext);
    stagedObjectKey = objectKey;

    // 1. Upload to Cloudflare R2 bucket (EVIDENCE_BUCKET)
    await putEvidenceObject(bucket, objectKey, buffer, validation.mimeType, {
      companyId,
      siteId: siteId.trim(),
      entityType,
      entityId,
      uploadedBy: user.id,
      uploaderRole: role,
      sha256,
      originalFilename: candidateFile.name.slice(0, 100),
    }, c.env);

    // 2. Persist metadata in public.r2_staged_uploads
    const { data: stagedRecord, error: dbError } = await serverSupabase
      .from('r2_staged_uploads')
      .insert({
        company_id: companyId,
        uploaded_by: user.id,
        object_key: objectKey,
        original_filename: candidateFile.name.slice(0, 150),
        mime_type: validation.mimeType,
        file_size_bytes: buffer.byteLength,
        sha256_checksum: sha256,
        validation_status: 'VALIDATED',
        is_committed: true,
        attached_entity_type: entityType,
        attached_entity_id: entityId,
        committed_at: new Date().toISOString(),
      })
      .select('*')
      .single();

    // 3. Rollback R2 object if database persistence fails
    if (dbError || !stagedRecord) {
      console.error('[SITEPOINT_R2] Database metadata persistence failed. Initiating R2 rollback for:', objectKey, dbError);
      await deleteEvidenceObject(bucket, objectKey, c.env);
      return c.json({ 
        error: 'Storage transaction aborted: failed to record evidence metadata. Object rolled back.' 
      }, 500);
    }

    // 4. Audit Log
    await writeAuditLog(
      serverSupabase,
      companyId,
      user.id,
      'EVIDENCE_UPLOADED',
      stagedRecord.id,
      {
        objectKey,
        fileSizeBytes: buffer.byteLength,
        mimeType: validation.mimeType,
        sha256,
        siteId: siteId.trim(),
        entityType,
        entityId,
      },
      c
    );

    return c.json({
      success: true,
      evidence: {
        id: stagedRecord.id,
        objectKey: stagedRecord.object_key,
        fileSizeBytes: stagedRecord.file_size_bytes,
        mimeType: stagedRecord.mime_type,
        sha256Checksum: stagedRecord.sha256_checksum,
        entityType: stagedRecord.attached_entity_type,
        entityId: stagedRecord.attached_entity_id,
        uploadedAt: stagedRecord.created_at,
      },
    }, 201);

  } catch (error: any) {
    // If unhandled exception occurred after R2 upload, ensure rollback
    if (stagedObjectKey) {
      await deleteEvidenceObject(bucket, stagedObjectKey, c.env).catch(() => {});
    }
    console.error('[SITEPOINT_R2] Upload handler exception:', error);
    return c.json({ error: `Storage service exception: ${error.message || 'Internal failure'}` }, 500);
  }
});

/**
 * GET /api/evidence/usage
 * Aggregates per-company storage metrics for future billing foundation.
 * STRICTLY RESTRICTED: Company Boss only (403 for PM & SE).
 */
evidenceRoute.get('/evidence/usage', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status);
    }

    const { companyId, role, serverSupabase } = auth;

    // LOCKED BUSINESS PERMISSION: Strictly Company Boss
    if (role !== 'boss') {
      return c.json({
        error: 'Access denied. Storage usage metrics are restricted exclusively to Company Boss.',
      }, 403);
    }

    const { data: uploads, error } = await serverSupabase
      .from('r2_staged_uploads')
      .select('id, file_size_bytes, attached_entity_type, validation_status, created_at')
      .eq('company_id', companyId);

    if (error) {
      return c.json({ error: `Failed to query storage usage: ${error.message}` }, 500);
    }

    const records = uploads || [];
    let totalSizeBytes = 0;
    const byEntityType: Record<string, { count: number; sizeBytes: number }> = {};

    records.forEach((rec: any) => {
      const bytes = Number(rec.file_size_bytes) || 0;
      totalSizeBytes += bytes;
      const type = rec.attached_entity_type || 'unclassified';
      if (!byEntityType[type]) {
        byEntityType[type] = { count: 0, sizeBytes: 0 };
      }
      byEntityType[type].count += 1;
      byEntityType[type].sizeBytes += bytes;
    });

    const storageQuotaBytes = 5 * 1024 * 1024 * 1024; // 5 GB default foundation limit
    const usagePercentage = Number(((totalSizeBytes / storageQuotaBytes) * 100).toFixed(2));

    return c.json({
      success: true,
      usage: {
        companyId,
        totalFiles: records.length,
        totalSizeBytes,
        totalSizeFormatted: formatBytes(totalSizeBytes),
        storageQuotaBytes,
        storageQuotaFormatted: formatBytes(storageQuotaBytes),
        usagePercentage,
        byEntityType,
      },
    }, 200);

  } catch (error: any) {
    return c.json({ error: `Failed to calculate storage usage: ${error.message || 'Internal failure'}` }, 500);
  }
});

/**
 * GET /api/evidence/:id
 * Retrieves evidence metadata and generates an authenticated stream URL.
 * STRICTLY RESTRICTED: Company Boss only (403 for PM & SE).
 */
evidenceRoute.get('/evidence/:id', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status);
    }

    const { companyId, role, serverSupabase } = auth;
    const evidenceId = c.req.param('id');

    // LOCKED BUSINESS PERMISSION: Strictly Company Boss
    if (role !== 'boss') {
      return c.json({
        error: 'Access denied. Evidence viewing and retrieval is restricted exclusively to Company Boss.',
      }, 403);
    }

    const { data: record, error } = await serverSupabase
      .from('r2_staged_uploads')
      .select('*')
      .eq('id', evidenceId)
      .eq('company_id', companyId)
      .maybeSingle();

    if (error || !record) {
      return c.json({ error: 'Evidence record not found or inaccessible.' }, 404);
    }

    return c.json({
      success: true,
      evidence: {
        id: record.id,
        objectKey: record.object_key,
        originalFilename: record.original_filename,
        mimeType: record.mime_type,
        fileSizeBytes: record.file_size_bytes,
        fileSizeFormatted: formatBytes(record.file_size_bytes),
        sha256Checksum: record.sha256_checksum,
        entityType: record.attached_entity_type,
        entityId: record.attached_entity_id,
        uploadedAt: record.created_at,
        streamUrl: `/api/evidence/${record.id}/stream`,
        downloadUrl: `/api/evidence/${record.id}/download`,
      },
    }, 200);

  } catch (error: any) {
    return c.json({ error: `Failed to retrieve evidence metadata: ${error.message || 'Internal failure'}` }, 500);
  }
});

/**
 * GET /api/evidence/:id/stream
 * Authenticated binary streaming of photo evidence from private R2 bucket.
 * STRICTLY RESTRICTED: Company Boss only (403 for PM & SE).
 */
evidenceRoute.get('/evidence/:id/stream', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status);
    }

    const { companyId, role, serverSupabase } = auth;
    const evidenceId = c.req.param('id');

    // LOCKED BUSINESS PERMISSION: Strictly Company Boss
    if (role !== 'boss') {
      return c.json({
        error: 'Access denied. Evidence streaming is restricted exclusively to Company Boss.',
      }, 403);
    }

    const { data: record, error } = await serverSupabase
      .from('r2_staged_uploads')
      .select('*')
      .eq('id', evidenceId)
      .eq('company_id', companyId)
      .maybeSingle();

    if (error || !record) {
      return c.json({ error: 'Evidence record not found.' }, 404);
    }

    // Retrieve binary from R2
    const obj = await getEvidenceObject(c.env?.EVIDENCE_BUCKET, record.object_key, c.env);
    if (!obj) {
      return c.json({ error: 'Evidence binary file missing from Cloudflare R2 storage.' }, 404);
    }

    return new Response(obj.data as unknown as BodyInit, {
      status: 200,
      headers: {
        'Content-Type': record.mime_type || obj.contentType || 'image/jpeg',
        'Content-Length': String(obj.data.byteLength),
        'Cache-Control': 'private, no-cache, no-store, must-revalidate',
        'Pragma': 'no-cache',
        'Expires': '0',
        'X-Content-Type-Options': 'nosniff',
      },
    });

  } catch (error: any) {
    return c.json({ error: `Evidence stream error: ${error.message || 'Internal failure'}` }, 500);
  }
});

/**
 * GET /api/evidence/:id/download
 * Authenticated attachment download of photo evidence from private R2 bucket.
 * STRICTLY RESTRICTED: Company Boss only (403 for PM & SE).
 */
evidenceRoute.get('/evidence/:id/download', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status);
    }

    const { companyId, role, serverSupabase } = auth;
    const evidenceId = c.req.param('id');

    // LOCKED BUSINESS PERMISSION: Strictly Company Boss
    if (role !== 'boss') {
      return c.json({
        error: 'Access denied. Evidence download is restricted exclusively to Company Boss.',
      }, 403);
    }

    const { data: record, error } = await serverSupabase
      .from('r2_staged_uploads')
      .select('*')
      .eq('id', evidenceId)
      .eq('company_id', companyId)
      .maybeSingle();

    if (error || !record) {
      return c.json({ error: 'Evidence record not found.' }, 404);
    }

    const obj = await getEvidenceObject(c.env?.EVIDENCE_BUCKET, record.object_key, c.env);
    if (!obj) {
      return c.json({ error: 'Evidence binary file missing from Cloudflare R2 storage.' }, 404);
    }

    const cleanFilename = (record.original_filename || `evidence-${evidenceId}.jpg`).replace(/["\r\n]/g, '');

    return new Response(obj.data as unknown as BodyInit, {
      status: 200,
      headers: {
        'Content-Type': record.mime_type || obj.contentType || 'image/jpeg',
        'Content-Length': String(obj.data.byteLength),
        'Content-Disposition': `attachment; filename="${cleanFilename}"`,
        'Cache-Control': 'private, no-cache, no-store, must-revalidate',
        'Pragma': 'no-cache',
        'Expires': '0',
        'X-Content-Type-Options': 'nosniff',
      },
    });

  } catch (error: any) {
    return c.json({ error: `Evidence download error: ${error.message || 'Internal failure'}` }, 500);
  }
});
