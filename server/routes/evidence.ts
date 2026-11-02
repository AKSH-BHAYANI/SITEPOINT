/**
 * SITEPOINT 2.0 — Production-Grade Evidence Storage Route Handler (Express Dev Server)
 * Mirrors functions/routes/evidence.ts for local development parity.
 */

import { Router, Request, Response } from 'express';
import multer from 'multer';
import crypto from 'crypto';
import { verifyActiveSession, verifyCallerSiteAccess, writeAuditLog } from '../lib/auth-middleware.ts';
import { 
  inMemoryR2Store, 
  validateImageBuffer, 
  generateEvidenceObjectKey, 
  DEFAULT_MAX_EVIDENCE_SIZE_BYTES,
  formatBytes
} from '../../functions/lib/r2.ts';

export const evidenceRouter = Router();

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: DEFAULT_MAX_EVIDENCE_SIZE_BYTES },
}).fields([
  { name: 'photo', maxCount: 1 },
  { name: 'evidence', maxCount: 1 },
  { name: 'file', maxCount: 1 },
]);

/**
 * POST /api/evidence/upload
 * Unified evidence upload for Daily Reports, Tasks, and Logistics.
 */
evidenceRouter.post('/evidence/upload', (req: Request, res: Response) => {
  uploadMiddleware(req, res, async (uploadErr) => {
    if (uploadErr) {
      if (uploadErr.code === 'LIMIT_FILE_SIZE') {
        const limitMb = Math.round(DEFAULT_MAX_EVIDENCE_SIZE_BYTES / (1024 * 1024));
        return res.status(400).json({ error: `File size exceeds the configured storage limit of ${limitMb} MB.` });
      }
      return res.status(400).json({ error: `Upload error: ${uploadErr.message}` });
    }

    let stagedObjectKey: string | null = null;

    try {
      const auth = await verifyActiveSession(req);
      if (!auth.success) {
        return res.status(auth.status).json({ error: auth.error });
      }

      const { user, companyId, role, serverSupabase } = auth;

      const files = req.files as { [fieldname: string]: Express.Multer.File[] } | undefined;
      const uploadedFile = files?.photo?.[0] || files?.evidence?.[0] || files?.file?.[0];

      if (!uploadedFile || !uploadedFile.buffer) {
        return res.status(400).json({ error: 'No photo evidence file found in upload form.' });
      }

      const siteId = String(req.body.siteId || '').trim();
      if (!siteId) {
        return res.status(400).json({ error: 'siteId is required to associate evidence with an authorized construction site.' });
      }

      // Verify site access
      const siteAccess = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, siteId);
      if (!siteAccess.hasAccess) {
        return res.status(siteAccess.statusCode).json({ error: siteAccess.error || 'Access denied to target construction site.' });
      }

      const entityType = String(req.body.entityType || 'daily_report').toLowerCase().trim();
      const entityId = String(req.body.entityId || crypto.randomUUID()).trim();

      // Magic byte validation
      const validation = validateImageBuffer(uploadedFile.buffer, uploadedFile.mimetype, DEFAULT_MAX_EVIDENCE_SIZE_BYTES);
      if (!validation.valid || !validation.mimeType) {
        return res.status(400).json({
          error: validation.error || 'Invalid image file signature. Only genuine JPEG, PNG, and WebP images are accepted.',
        });
      }

      // SHA-256 Checksum
      const sha256 = crypto.createHash('sha256').update(uploadedFile.buffer).digest('hex');

      // Duplicate detection
      const { data: existingDuplicate } = await serverSupabase
        .from('r2_staged_uploads')
        .select('*')
        .eq('company_id', companyId)
        .eq('sha256_checksum', sha256)
        .eq('attached_entity_type', entityType)
        .eq('attached_entity_id', entityId)
        .maybeSingle();

      if (existingDuplicate) {
        return res.status(200).json({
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
        });
      }

      const ext = validation.mimeType === 'image/jpeg' ? 'jpg' : validation.mimeType === 'image/png' ? 'png' : 'webp';
      const objectKey = generateEvidenceObjectKey(companyId, siteId, entityType, entityId, ext);
      stagedObjectKey = objectKey;

      // Put in in-memory R2 store
      inMemoryR2Store.set(objectKey, {
        data: uploadedFile.buffer,
        contentType: validation.mimeType,
        metadata: {
          companyId,
          siteId,
          entityType,
          entityId,
          uploadedBy: user.id,
          sha256,
          originalFilename: uploadedFile.originalname,
        },
      });

      // Insert metadata into r2_staged_uploads
      const { data: stagedRecord, error: dbError } = await serverSupabase
        .from('r2_staged_uploads')
        .insert({
          company_id: companyId,
          uploaded_by: user.id,
          object_key: objectKey,
          original_filename: uploadedFile.originalname.slice(0, 150),
          mime_type: validation.mimeType,
          file_size_bytes: uploadedFile.buffer.length,
          sha256_checksum: sha256,
          validation_status: 'VALIDATED',
          is_committed: true,
          attached_entity_type: entityType,
          attached_entity_id: entityId,
          committed_at: new Date().toISOString(),
        })
        .select('*')
        .single();

      // Rollback on DB error
      if (dbError || !stagedRecord) {
        console.error('[SITEPOINT_R2] Metadata record failure. Rolling back object:', objectKey, dbError);
        inMemoryR2Store.delete(objectKey);
        return res.status(500).json({
          error: 'Storage transaction aborted: failed to record evidence metadata. Object rolled back.',
        });
      }

      // Audit Log
      await writeAuditLog(
        serverSupabase,
        companyId,
        user.id,
        'EVIDENCE_UPLOADED',
        stagedRecord.id,
        {
          objectKey,
          fileSizeBytes: uploadedFile.buffer.length,
          mimeType: validation.mimeType,
          sha256,
          siteId,
          entityType,
          entityId,
        },
        req
      );

      return res.status(201).json({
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
      });

    } catch (err: any) {
      if (stagedObjectKey) {
        inMemoryR2Store.delete(stagedObjectKey);
      }
      return res.status(500).json({ error: `Storage service exception: ${err.message || 'Internal error'}` });
    }
  });
});

/**
 * GET /api/evidence/usage
 * Aggregates per-company storage metrics for future billing foundation.
 * STRICTLY RESTRICTED: Company Boss only (403 for PM & SE).
 */
evidenceRouter.get('/evidence/usage', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { companyId, role, serverSupabase } = auth;

    if (role !== 'boss') {
      return res.status(403).json({
        error: 'Access denied. Storage usage metrics are restricted exclusively to Company Boss.',
      });
    }

    const { data: uploads, error } = await serverSupabase
      .from('r2_staged_uploads')
      .select('id, file_size_bytes, attached_entity_type, validation_status, created_at')
      .eq('company_id', companyId);

    if (error) {
      return res.status(500).json({ error: `Failed to query storage usage: ${error.message}` });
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

    return res.status(200).json({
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
    });

  } catch (error: any) {
    return res.status(500).json({ error: `Failed to calculate storage usage: ${error.message || 'Internal error'}` });
  }
});

/**
 * GET /api/evidence/:id
 * Retrieves evidence metadata and stream URL.
 * STRICTLY RESTRICTED: Company Boss only (403 for PM & SE).
 */
evidenceRouter.get('/evidence/:id', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { companyId, role, serverSupabase } = auth;
    const evidenceId = req.params.id;

    if (role !== 'boss') {
      return res.status(403).json({
        error: 'Access denied. Evidence viewing and retrieval is restricted exclusively to Company Boss.',
      });
    }

    const { data: record, error } = await serverSupabase
      .from('r2_staged_uploads')
      .select('*')
      .eq('id', evidenceId)
      .eq('company_id', companyId)
      .maybeSingle();

    if (error || !record) {
      return res.status(404).json({ error: 'Evidence record not found or inaccessible.' });
    }

    return res.status(200).json({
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
    });

  } catch (error: any) {
    return res.status(500).json({ error: `Failed to retrieve evidence metadata: ${error.message || 'Internal error'}` });
  }
});

/**
 * GET /api/evidence/:id/stream
 * Authenticated binary streaming of photo evidence from private R2 bucket.
 * STRICTLY RESTRICTED: Company Boss only (403 for PM & SE).
 */
evidenceRouter.get('/evidence/:id/stream', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { companyId, role, serverSupabase } = auth;
    const evidenceId = req.params.id;

    if (role !== 'boss') {
      return res.status(403).json({
        error: 'Access denied. Evidence streaming is restricted exclusively to Company Boss.',
      });
    }

    const { data: record, error } = await serverSupabase
      .from('r2_staged_uploads')
      .select('*')
      .eq('id', evidenceId)
      .eq('company_id', companyId)
      .maybeSingle();

    if (error || !record) {
      return res.status(404).json({ error: 'Evidence record not found.' });
    }

    const item = inMemoryR2Store.get(record.object_key);
    if (!item) {
      return res.status(404).json({ error: 'Evidence binary file missing from Cloudflare R2 storage.' });
    }

    res.setHeader('Content-Type', record.mime_type || item.contentType || 'image/jpeg');
    res.setHeader('Content-Length', String(item.data.length));
    res.setHeader('Cache-Control', 'private, no-cache, no-store, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    return res.status(200).send(Buffer.from(item.data));

  } catch (error: any) {
    return res.status(500).json({ error: `Evidence stream error: ${error.message || 'Internal error'}` });
  }
});

/**
 * GET /api/evidence/:id/download
 * Authenticated attachment download of photo evidence from private R2 bucket.
 * STRICTLY RESTRICTED: Company Boss only (403 for PM & SE).
 */
evidenceRouter.get('/evidence/:id/download', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { companyId, role, serverSupabase } = auth;
    const evidenceId = req.params.id;

    if (role !== 'boss') {
      return res.status(403).json({
        error: 'Access denied. Evidence download is restricted exclusively to Company Boss.',
      });
    }

    const { data: record, error } = await serverSupabase
      .from('r2_staged_uploads')
      .select('*')
      .eq('id', evidenceId)
      .eq('company_id', companyId)
      .maybeSingle();

    if (error || !record) {
      return res.status(404).json({ error: 'Evidence record not found.' });
    }

    const item = inMemoryR2Store.get(record.object_key);
    if (!item) {
      return res.status(404).json({ error: 'Evidence binary file missing from Cloudflare R2 storage.' });
    }

    const cleanFilename = (record.original_filename || `evidence-${evidenceId}.jpg`).replace(/["\r\n]/g, '');

    res.setHeader('Content-Type', record.mime_type || item.contentType || 'image/jpeg');
    res.setHeader('Content-Length', String(item.data.length));
    res.setHeader('Content-Disposition', `attachment; filename="${cleanFilename}"`);
    res.setHeader('Cache-Control', 'private, no-cache, no-store, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    return res.status(200).send(Buffer.from(item.data));

  } catch (error: any) {
    return res.status(500).json({ error: `Evidence download error: ${error.message || 'Internal error'}` });
  }
});
