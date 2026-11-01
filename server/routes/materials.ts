/**
 * SITEPOINT — Materials & Inventory Route Handler
 * Phase: 5A (Materials & Inventory Foundation)
 * 
 * Strict Tenant Isolation & Least-Privilege Rules:
 * 1. Derives actor identity and company solely from verified session tokens.
 * 2. Role-Based Access Control (RBAC):
 *    - Company Boss: Full company-wide material catalog, stock, and transaction access.
 *    - Project Manager: Material creation/update, stock operations on assigned active sites.
 *    - Site Engineer: Stock receipt & consumption on assigned active sites only. Adjustments forbidden.
 * 3. Atomic Database Operations:
 *    - All stock mutations (receipt, consumption, adjustment) execute via the
 *      PostgreSQL atomic RPC 'record_stock_transaction_atomic' with row-level locks.
 * 4. Append-Only Ledger:
 *    - Stock transactions can never be modified or deleted.
 * 5. Security Audit Logging:
 *    - Recorded for all catalog creations, updates, and stock movements.
 */

import { Router, type Request, type Response } from 'express';
import { 
  verifyActiveSession, 
  writeAuditLog, 
  verifyCallerSiteAccess 
} from '../lib/auth-middleware.ts';
import { 
  MaterialItem, 
  SiteStock, 
  StockTransaction, 
  StockTransactionType,
  AdjustmentMode 
} from '../../src/types/material.ts';

export const materialsRouter = Router();

// ==============================================================================
// 1. MATERIAL CATALOG MANAGEMENT
// ==============================================================================

/**
 * GET /api/materials
 * Lists master material items for the caller's company.
 * Query params: status (active | inactive | all), category, search
 */
materialsRouter.get('/materials', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { companyId, serverSupabase } = auth;
    const { status, category, search } = req.query;

    let query = serverSupabase
      .from('material_items')
      .select(`
        id,
        company_id,
        material_code,
        name,
        category,
        unit,
        description,
        status,
        created_by,
        created_at,
        updated_at
      `)
      .eq('company_id', companyId)
      .order('name', { ascending: true });

    if (status && status !== 'all') {
      query = query.eq('status', status as string);
    }

    if (category && typeof category === 'string' && category.trim()) {
      query = query.eq('category', category.trim());
    }

    const { data: materials, error } = await query;

    if (error) {
      return res.status(500).json({ error: `Failed to load materials: ${error.message}` });
    }

    let items = materials || [];

    // Apply client search filter if provided
    if (search && typeof search === 'string' && search.trim()) {
      const q = search.trim().toLowerCase();
      items = items.filter((m: any) => 
        m.name.toLowerCase().includes(q) || 
        m.material_code.toLowerCase().includes(q) ||
        (m.category && m.category.toLowerCase().includes(q))
      );
    }

    // Hydrate creator profiles
    const creatorIds = Array.from(new Set(items.map((m: any) => m.created_by).filter(Boolean)));
    const creatorMap = new Map<string, string>();

    if (creatorIds.length > 0) {
      const { data: profiles } = await serverSupabase
        .from('user_profiles')
        .select('id, full_name')
        .in('id', creatorIds);

      profiles?.forEach((p: any) => creatorMap.set(p.id, p.full_name));
    }

    const formatted: MaterialItem[] = items.map((m: any) => ({
      id: m.id,
      companyId: m.company_id,
      materialCode: m.material_code,
      name: m.name,
      category: m.category,
      unit: m.unit,
      description: m.description,
      status: m.status,
      createdBy: m.created_by,
      creatorName: creatorMap.get(m.created_by) || 'Unknown',
      createdAt: m.created_at,
      updatedAt: m.updated_at,
    }));

    return res.status(200).json({ success: true, materials: formatted });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

/**
 * POST /api/materials
 * Creates a new material item in the company catalog.
 * Allowed roles: Boss, Project Manager.
 */
materialsRouter.post('/materials', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { user, companyId, role, serverSupabase } = auth;

    // RBAC: Boss and PM can define catalog materials
    if (role !== 'boss' && role !== 'project_manager') {
      return res.status(403).json({ 
        error: 'Access denied. Only Company Boss and Project Managers can create catalog materials.' 
      });
    }

    const { materialCode, name, category, unit, description } = req.body;

    // Validation
    if (!materialCode || typeof materialCode !== 'string') {
      return res.status(400).json({ error: 'Material code is required.' });
    }

    const normalizedCode = materialCode.trim().toUpperCase();
    if (!/^[A-Z0-9_-]+$/.test(normalizedCode) || normalizedCode.length < 2 || normalizedCode.length > 50) {
      return res.status(400).json({ 
        error: 'Material code must be 2-50 characters using uppercase letters, numbers, hyphens, and underscores.' 
      });
    }

    if (!name || typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 200) {
      return res.status(400).json({ error: 'Material name must be between 2 and 200 characters.' });
    }

    if (!category || typeof category !== 'string' || category.trim().length < 1 || category.trim().length > 50) {
      return res.status(400).json({ error: 'Material category is required (1-50 characters).' });
    }

    if (!unit || typeof unit !== 'string' || unit.trim().length < 1 || unit.trim().length > 20) {
      return res.status(400).json({ error: 'Unit of measure is required (e.g. BAG, KG, TONNE, M3).' });
    }

    const normalizedUnit = unit.trim().toUpperCase();

    // Check code collision within company
    const { data: existing } = await serverSupabase
      .from('material_items')
      .select('id')
      .eq('company_id', companyId)
      .eq('material_code', normalizedCode)
      .maybeSingle();

    if (existing) {
      return res.status(409).json({ error: `Material code '${normalizedCode}' already exists in this organization.` });
    }

    const { data: created, error: insertError } = await serverSupabase
      .from('material_items')
      .insert({
        company_id: companyId,
        material_code: normalizedCode,
        name: name.trim(),
        category: category.trim(),
        unit: normalizedUnit,
        description: description?.trim() || null,
        status: 'active',
        created_by: user.id,
      })
      .select('*')
      .single();

    if (insertError || !created) {
      return res.status(500).json({ error: `Failed to create material item: ${insertError?.message || 'Database error'}` });
    }

    await writeAuditLog(
      serverSupabase,
      companyId,
      user.id,
      'MATERIAL_CREATED',
      created.id,
      { materialCode: normalizedCode, name: name.trim(), category: category.trim(), unit: normalizedUnit },
      req
    );

    const formatted: MaterialItem = {
      id: created.id,
      companyId: created.company_id,
      materialCode: created.material_code,
      name: created.name,
      category: created.category,
      unit: created.unit,
      description: created.description,
      status: created.status,
      createdBy: created.created_by,
      createdAt: created.created_at,
      updatedAt: created.updated_at,
    };

    return res.status(201).json({ success: true, material: formatted });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

/**
 * PATCH /api/materials/:id
 * Updates details or status of a catalog material item.
 * Allowed roles: Boss, Project Manager.
 */
materialsRouter.patch('/materials/:id', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { user, companyId, role, serverSupabase } = auth;

    if (role !== 'boss' && role !== 'project_manager') {
      return res.status(403).json({ 
        error: 'Access denied. Only Company Boss and Project Managers can update catalog materials.' 
      });
    }

    const { id } = req.params;
    const { name, category, unit, description, status } = req.body;

    // Check material exists in caller's company
    const { data: existing, error: fetchError } = await serverSupabase
      .from('material_items')
      .select('*')
      .eq('id', id)
      .eq('company_id', companyId)
      .maybeSingle();

    if (fetchError || !existing) {
      return res.status(404).json({ error: 'Material item not found.' });
    }

    const updates: Record<string, any> = {};

    if (name !== undefined) {
      if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 200) {
        return res.status(400).json({ error: 'Material name must be between 2 and 200 characters.' });
      }
      updates.name = name.trim();
    }

    if (category !== undefined) {
      if (typeof category !== 'string' || category.trim().length < 1 || category.trim().length > 50) {
        return res.status(400).json({ error: 'Material category must be 1-50 characters.' });
      }
      updates.category = category.trim();
    }

    if (unit !== undefined) {
      if (typeof unit !== 'string' || unit.trim().length < 1 || unit.trim().length > 20) {
        return res.status(400).json({ error: 'Material unit must be 1-20 characters.' });
      }
      updates.unit = unit.trim().toUpperCase();
    }

    if (description !== undefined) {
      updates.description = typeof description === 'string' ? description.trim() : null;
    }

    if (status !== undefined) {
      if (status !== 'active' && status !== 'inactive') {
        return res.status(400).json({ error: "Material status must be 'active' or 'inactive'." });
      }
      updates.status = status;
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ error: 'No valid update fields provided.' });
    }

    const { data: updated, error: updateError } = await serverSupabase
      .from('material_items')
      .update(updates)
      .eq('id', id)
      .eq('company_id', companyId)
      .select('*')
      .single();

    if (updateError || !updated) {
      return res.status(500).json({ error: `Failed to update material item: ${updateError?.message || 'Database error'}` });
    }

    await writeAuditLog(
      serverSupabase,
      companyId,
      user.id,
      'MATERIAL_UPDATED',
      id,
      { updates, previous: { name: existing.name, status: existing.status } },
      req
    );

    const formatted: MaterialItem = {
      id: updated.id,
      companyId: updated.company_id,
      materialCode: updated.material_code,
      name: updated.name,
      category: updated.category,
      unit: updated.unit,
      description: updated.description,
      status: updated.status,
      createdBy: updated.created_by,
      createdAt: updated.created_at,
      updatedAt: updated.updated_at,
    };

    return res.status(200).json({ success: true, material: formatted });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

// ==============================================================================
// 2. SITE STOCK BALANCES
// ==============================================================================

/**
 * GET /api/materials/stock
 * Retrieves real-time stock balances for an authorized site.
 * Query params: siteId (required)
 */
materialsRouter.get('/materials/stock', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { user, companyId, role, serverSupabase } = auth;
    const { siteId } = req.query;

    if (!siteId || typeof siteId !== 'string') {
      return res.status(400).json({ error: 'siteId query parameter is required.' });
    }

    // Enforce site authorization
    const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, siteId);
    if (!access.hasAccess) {
      return res.status(access.statusCode).json({ error: access.error });
    }

    // Fetch site stock balances joined with material items
    const { data: stockRecords, error } = await serverSupabase
      .from('site_stock')
      .select(`
        id,
        company_id,
        site_id,
        material_item_id,
        quantity,
        updated_at,
        material_items:material_item_id (
          id,
          company_id,
          material_code,
          name,
          category,
          unit,
          description,
          status,
          created_by,
          created_at,
          updated_at
        )
      `)
      .eq('company_id', companyId)
      .eq('site_id', siteId)
      .order('quantity', { ascending: false });

    if (error) {
      return res.status(500).json({ error: `Failed to load site stock: ${error.message}` });
    }

    const formatted: SiteStock[] = (stockRecords || []).map((s: any) => {
      const mat = s.material_items;
      return {
        id: s.id,
        companyId: s.company_id,
        siteId: s.site_id,
        materialItemId: s.material_item_id,
        quantity: parseFloat(s.quantity) || 0,
        updatedAt: s.updated_at,
        material: mat ? {
          id: mat.id,
          companyId: mat.company_id,
          materialCode: mat.material_code,
          name: mat.name,
          category: mat.category,
          unit: mat.unit,
          description: mat.description,
          status: mat.status,
          createdBy: mat.created_by,
          createdAt: mat.created_at,
          updatedAt: mat.updated_at,
        } : undefined,
      };
    });

    return res.status(200).json({ success: true, siteId, stock: formatted });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

// ==============================================================================
// 3. ATOMIC STOCK MUTATIONS (RECEIVE, CONSUME, ADJUST)
// ==============================================================================

/**
 * Validates stock mutation request body
 */
function validateMutationBody(body: any): { 
  valid: boolean; 
  error?: string; 
  parsedQuantity?: number;
  siteId?: string;
  materialItemId?: string;
  reference?: string | null;
  notes?: string | null;
  idempotencyKey?: string | null;
} {
  const { siteId, materialItemId, quantity, reference, notes, idempotencyKey } = body;

  if (!siteId || typeof siteId !== 'string') {
    return { valid: false, error: 'siteId is required.' };
  }

  if (!materialItemId || typeof materialItemId !== 'string') {
    return { valid: false, error: 'materialItemId is required.' };
  }

  const numQty = typeof quantity === 'number' ? quantity : parseFloat(quantity);
  if (isNaN(numQty) || numQty <= 0) {
    return { valid: false, error: 'Transaction quantity must be a positive number greater than 0.' };
  }

  if (numQty > 100000000) {
    return { valid: false, error: 'Transaction quantity exceeds maximum permitted limit.' };
  }

  if (reference && (typeof reference !== 'string' || reference.trim().length > 100)) {
    return { valid: false, error: 'Reference must not exceed 100 characters.' };
  }

  if (notes && (typeof notes !== 'string' || notes.trim().length > 500)) {
    return { valid: false, error: 'Notes must not exceed 500 characters.' };
  }

  return {
    valid: true,
    siteId,
    materialItemId,
    parsedQuantity: numQty,
    reference: reference ? reference.trim() : null,
    notes: notes ? notes.trim() : null,
    idempotencyKey: idempotencyKey && typeof idempotencyKey === 'string' ? idempotencyKey.trim() : null,
  };
}

/**
 * POST /api/materials/stock/receive
 * Receives stock at an authorized site via atomic database RPC.
 * Allowed roles: Boss, PM, assigned SE.
 */
materialsRouter.post('/materials/stock/receive', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { user, companyId, role, serverSupabase } = auth;
    const validation = validateMutationBody(req.body);

    if (!validation.valid) {
      return res.status(400).json({ error: validation.error });
    }

    const { siteId, materialItemId, parsedQuantity, reference, notes, idempotencyKey } = validation;

    // Verify site access
    const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, siteId!);
    if (!access.hasAccess) {
      return res.status(access.statusCode).json({ error: access.error });
    }

    if (access.site?.status === 'archived') {
      return res.status(400).json({ error: 'Cannot receive stock on an archived construction site.' });
    }

    // Call atomic RPC
    const { data: rpcResult, error: rpcError } = await serverSupabase.rpc(
      'record_stock_transaction_atomic',
      {
        p_company_id: companyId,
        p_site_id: siteId,
        p_material_item_id: materialItemId,
        p_transaction_type: 'RECEIPT',
        p_quantity: parsedQuantity,
        p_performed_by: user.id,
        p_adjustment_mode: null,
        p_reference: reference || null,
        p_notes: notes || null,
        p_idempotency_key: idempotencyKey || null,
      }
    );

    if (rpcError) {
      return res.status(500).json({ error: `Database error during stock receipt: ${rpcError.message}` });
    }

    if (!rpcResult || !rpcResult.success) {
      const code = rpcResult?.code;
      const status = code === 'IDEMPOTENCY_KEY_PAYLOAD_MISMATCH'
        ? 409
        : (code === 'INSUFFICIENT_STOCK' || code === 'SITE_ARCHIVED' || code === 'MATERIAL_INACTIVE' ? 400 : 500);
      return res.status(status).json({ 
        error: rpcResult?.error || 'Stock receipt transaction failed.',
        code: rpcResult?.code 
      });
    }

    // Audit log
    await writeAuditLog(
      serverSupabase,
      companyId,
      user.id,
      'STOCK_RECEIVED',
      rpcResult.transaction?.id || siteId!,
      {
        siteId,
        materialItemId,
        quantity: parsedQuantity,
        balanceAfter: rpcResult.balance_after,
        reference,
        idempotentReplay: rpcResult.idempotent_replay || false,
      },
      req
    );

    return res.status(200).json({
      success: true,
      transaction: rpcResult.transaction,
      balanceAfter: rpcResult.balance_after,
      previousBalance: rpcResult.previous_balance,
      idempotentReplay: rpcResult.idempotent_replay || false,
    });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

/**
 * POST /api/materials/stock/consume
 * Consumes stock on an authorized site via atomic database RPC.
 * Validates sufficient stock and rolls back if balance would become negative.
 * Allowed roles: Boss, PM, assigned SE.
 */
materialsRouter.post('/materials/stock/consume', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { user, companyId, role, serverSupabase } = auth;
    const validation = validateMutationBody(req.body);

    if (!validation.valid) {
      return res.status(400).json({ error: validation.error });
    }

    const { siteId, materialItemId, parsedQuantity, reference, notes, idempotencyKey } = validation;

    // Verify site access
    const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, siteId!);
    if (!access.hasAccess) {
      return res.status(access.statusCode).json({ error: access.error });
    }

    if (access.site?.status === 'archived') {
      return res.status(400).json({ error: 'Cannot consume stock on an archived construction site.' });
    }

    // Call atomic RPC
    const { data: rpcResult, error: rpcError } = await serverSupabase.rpc(
      'record_stock_transaction_atomic',
      {
        p_company_id: companyId,
        p_site_id: siteId,
        p_material_item_id: materialItemId,
        p_transaction_type: 'CONSUMPTION',
        p_quantity: parsedQuantity,
        p_performed_by: user.id,
        p_adjustment_mode: null,
        p_reference: reference || null,
        p_notes: notes || null,
        p_idempotency_key: idempotencyKey || null,
      }
    );

    if (rpcError) {
      return res.status(500).json({ error: `Database error during stock consumption: ${rpcError.message}` });
    }

    if (!rpcResult || !rpcResult.success) {
      const code = rpcResult?.code;
      const status = code === 'IDEMPOTENCY_KEY_PAYLOAD_MISMATCH'
        ? 409
        : (code === 'INSUFFICIENT_STOCK' || code === 'SITE_ARCHIVED' || code === 'MATERIAL_INACTIVE' ? 400 : 500);
      return res.status(status).json({ 
        error: rpcResult?.error || 'Stock consumption transaction failed.',
        code: rpcResult?.code,
        availableQuantity: rpcResult?.available_quantity
      });
    }

    // Audit log
    await writeAuditLog(
      serverSupabase,
      companyId,
      user.id,
      'STOCK_CONSUMED',
      rpcResult.transaction?.id || siteId!,
      {
        siteId,
        materialItemId,
        quantity: parsedQuantity,
        balanceAfter: rpcResult.balance_after,
        reference,
        idempotentReplay: rpcResult.idempotent_replay || false,
      },
      req
    );

    return res.status(200).json({
      success: true,
      transaction: rpcResult.transaction,
      balanceAfter: rpcResult.balance_after,
      previousBalance: rpcResult.previous_balance,
      idempotentReplay: rpcResult.idempotent_replay || false,
    });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

/**
 * POST /api/materials/stock/adjust
 * Adjusts stock up or down (e.g. inventory audit count, damage reconciliation).
 * Allowed roles: Boss, Project Manager only. (Site Engineers forbidden).
 */
materialsRouter.post('/materials/stock/adjust', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { user, companyId, role, serverSupabase } = auth;

    // RBAC: Adjustments require managerial oversight
    if (role !== 'boss' && role !== 'project_manager') {
      return res.status(403).json({ 
        error: 'Access denied. Only Company Boss and Project Managers can perform stock adjustments.' 
      });
    }

    const { adjustmentMode } = req.body;
    if (adjustmentMode !== 'ADD' && adjustmentMode !== 'DEDUCT') {
      return res.status(400).json({ error: "adjustmentMode must be 'ADD' or 'DEDUCT'." });
    }

    const validation = validateMutationBody(req.body);
    if (!validation.valid) {
      return res.status(400).json({ error: validation.error });
    }

    const { siteId, materialItemId, parsedQuantity, reference, notes, idempotencyKey } = validation;

    // Reason/notes required for stock adjustments
    if (!notes || notes.trim().length < 3) {
      return res.status(400).json({ error: 'Adjustment reason/notes are mandatory (minimum 3 characters).' });
    }

    // Verify site access
    const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, siteId!);
    if (!access.hasAccess) {
      return res.status(access.statusCode).json({ error: access.error });
    }

    if (access.site?.status === 'archived') {
      return res.status(400).json({ error: 'Cannot adjust stock on an archived construction site.' });
    }

    // Call atomic RPC
    const { data: rpcResult, error: rpcError } = await serverSupabase.rpc(
      'record_stock_transaction_atomic',
      {
        p_company_id: companyId,
        p_site_id: siteId,
        p_material_item_id: materialItemId,
        p_transaction_type: 'ADJUSTMENT',
        p_quantity: parsedQuantity,
        p_performed_by: user.id,
        p_adjustment_mode: adjustmentMode,
        p_reference: reference || null,
        p_notes: notes || null,
        p_idempotency_key: idempotencyKey || null,
      }
    );

    if (rpcError) {
      return res.status(500).json({ error: `Database error during stock adjustment: ${rpcError.message}` });
    }

    if (!rpcResult || !rpcResult.success) {
      const code = rpcResult?.code;
      const status = code === 'IDEMPOTENCY_KEY_PAYLOAD_MISMATCH'
        ? 409
        : (code === 'INSUFFICIENT_STOCK' || code === 'SITE_ARCHIVED' || code === 'MATERIAL_INACTIVE' ? 400 : 500);
      return res.status(status).json({ 
        error: rpcResult?.error || 'Stock adjustment transaction failed.',
        code: rpcResult?.code,
        availableQuantity: rpcResult?.available_quantity
      });
    }

    // Audit log
    await writeAuditLog(
      serverSupabase,
      companyId,
      user.id,
      'STOCK_ADJUSTED',
      rpcResult.transaction?.id || siteId!,
      {
        siteId,
        materialItemId,
        adjustmentMode,
        quantity: parsedQuantity,
        balanceAfter: rpcResult.balance_after,
        notes,
        reference,
        idempotentReplay: rpcResult.idempotent_replay || false,
      },
      req
    );

    return res.status(200).json({
      success: true,
      transaction: rpcResult.transaction,
      balanceAfter: rpcResult.balance_after,
      previousBalance: rpcResult.previous_balance,
      idempotentReplay: rpcResult.idempotent_replay || false,
    });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});

// ==============================================================================
// 4. TRANSACTION HISTORY LEDGER
// ==============================================================================

/**
 * GET /api/materials/transactions
 * Returns append-only stock transaction history with pagination and site/material filtering.
 */
materialsRouter.get('/materials/transactions', async (req: Request, res: Response) => {
  try {
    const auth = await verifyActiveSession(req);
    if (!auth.success) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { user, companyId, role, serverSupabase } = auth;
    const { siteId, materialItemId, transactionType, limit = '50', page = '1' } = req.query;

    const parsedLimit = Math.min(Math.max(parseInt(limit as string, 10) || 50, 1), 100);
    const parsedPage = Math.max(parseInt(page as string, 10) || 1, 1);
    const offset = (parsedPage - 1) * parsedLimit;

    // If siteId is specified, verify site access
    if (siteId && typeof siteId === 'string') {
      const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, siteId);
      if (!access.hasAccess) {
        return res.status(access.statusCode).json({ error: access.error });
      }
    } else if (role !== 'boss') {
      // Non-boss must filter by an authorized site or can only query assigned sites
      const { data: assignments } = await serverSupabase
        .from('site_assignments')
        .select('site_id')
        .eq('company_id', companyId)
        .eq('user_id', user.id)
        .eq('status', 'active');

      const assignedSiteIds = (assignments || []).map((a: any) => a.site_id);
      if (assignedSiteIds.length === 0) {
        return res.status(200).json({ success: true, transactions: [], total: 0 });
      }
    }

    let query = serverSupabase
      .from('stock_transactions')
      .select(`
        id,
        company_id,
        site_id,
        material_item_id,
        transaction_type,
        quantity,
        balance_after,
        reference,
        notes,
        performed_by,
        idempotency_key,
        created_at,
        material_items:material_item_id (
          id,
          name,
          material_code,
          unit,
          category
        ),
        sites:site_id (
          id,
          name,
          code
        )
      `, { count: 'exact' })
      .eq('company_id', companyId)
      .order('created_at', { ascending: false })
      .range(offset, offset + parsedLimit - 1);

    if (siteId && typeof siteId === 'string') {
      query = query.eq('site_id', siteId);
    } else if (role !== 'boss') {
      // Constrain to active assigned sites
      const { data: assignments } = await serverSupabase
        .from('site_assignments')
        .select('site_id')
        .eq('company_id', companyId)
        .eq('user_id', user.id)
        .eq('status', 'active');

      const assignedSiteIds = (assignments || []).map((a: any) => a.site_id);
      query = query.in('site_id', assignedSiteIds);
    }

    if (materialItemId && typeof materialItemId === 'string') {
      query = query.eq('material_item_id', materialItemId);
    }

    if (transactionType && typeof transactionType === 'string' && ['RECEIPT', 'CONSUMPTION', 'ADJUSTMENT'].includes(transactionType)) {
      query = query.eq('transaction_type', transactionType);
    }

    const { data: rows, count, error } = await query;

    if (error) {
      return res.status(500).json({ error: `Failed to load stock ledger: ${error.message}` });
    }

    // Hydrate performer names
    const performerIds = Array.from(new Set((rows || []).map((r: any) => r.performed_by).filter(Boolean)));
    const performerMap = new Map<string, string>();

    if (performerIds.length > 0) {
      const { data: profiles } = await serverSupabase
        .from('user_profiles')
        .select('id, full_name')
        .in('id', performerIds);

      profiles?.forEach((p: any) => performerMap.set(p.id, p.full_name));
    }

    const formatted: StockTransaction[] = (rows || []).map((r: any) => ({
      id: r.id,
      companyId: r.company_id,
      siteId: r.site_id,
      materialItemId: r.material_item_id,
      transactionType: r.transaction_type as StockTransactionType,
      quantity: parseFloat(r.quantity) || 0,
      balanceAfter: parseFloat(r.balance_after) || 0,
      reference: r.reference,
      notes: r.notes,
      performedBy: r.performed_by,
      performerName: performerMap.get(r.performed_by) || 'Unknown',
      idempotencyKey: r.idempotency_key,
      createdAt: r.created_at,
      material: r.material_items ? {
        id: r.material_items.id,
        companyId: r.company_id,
        materialCode: r.material_items.material_code,
        name: r.material_items.name,
        category: r.material_items.category,
        unit: r.material_items.unit,
        description: null,
        status: 'active',
        createdBy: '',
        createdAt: '',
        updatedAt: '',
      } : undefined,
      siteName: r.sites?.name,
      siteCode: r.sites?.code,
    }));

    return res.status(200).json({
      success: true,
      transactions: formatted,
      total: count || 0,
      page: parsedPage,
      limit: parsedLimit,
    });
  } catch (error: any) {
    return res.status(500).json({ error: `Internal server error: ${error.message || 'Unknown error'}` });
  }
});
