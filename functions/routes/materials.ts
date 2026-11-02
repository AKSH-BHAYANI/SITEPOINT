/**
 * SITEPOINT — Materials & Inventory Route Handler (Hono on Cloudflare)
 * 
 * Strict Tenant Isolation & Least-Privilege Rules:
 * 1. Derives actor identity and company solely from verified session tokens.
 * 2. Role-Based Access Control (RBAC):
 *    - Company Boss: Full company-wide material catalog, stock, and transaction access.
 *    - Project Manager: Material creation/update, stock operations on assigned active sites.
 *    - Site Engineer: Stock receipt & consumption on assigned active sites only. Adjustments forbidden.
 * 3. Atomic Database Operations:
 *    - All stock mutations execute via PostgreSQL atomic RPC 'record_stock_transaction_atomic' with row-level locks.
 * 4. Append-Only Ledger:
 *    - Stock transactions can never be modified or deleted.
 * 5. Security Audit Logging:
 *    - Recorded for all catalog creations, updates, and stock movements.
 */

import { Hono } from 'hono';
import { AppEnv } from '../lib/types.ts';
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

export const materialsRoute = new Hono<AppEnv>();

// ==============================================================================
// 1. MATERIAL CATALOG MANAGEMENT
// ==============================================================================

/**
 * GET /api/materials
 * Lists master material items for the caller's company.
 */
materialsRoute.get('/materials', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status as any);
    }

    const { companyId, serverSupabase } = auth;
    const status = c.req.query('status');
    const category = c.req.query('category');
    const search = c.req.query('search');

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
      query = query.eq('status', status);
    }

    if (category && category.trim()) {
      query = query.eq('category', category.trim());
    }

    const { data: materials, error } = await query;

    if (error) {
      return c.json({ error: `Failed to load materials: ${error.message}` }, 500);
    }

    let items = materials || [];

    if (search && search.trim()) {
      const q = search.trim().toLowerCase();
      items = items.filter((m: any) => 
        m.name.toLowerCase().includes(q) || 
        m.material_code.toLowerCase().includes(q) ||
        (m.category && m.category.toLowerCase().includes(q))
      );
    }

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

    return c.json({ success: true, materials: formatted }, 200);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});

/**
 * POST /api/materials
 * Creates a new material item in the company catalog.
 */
materialsRoute.post('/materials', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status as any);
    }

    const { user, companyId, role, serverSupabase } = auth;

    if (role !== 'boss' && role !== 'project_manager') {
      return c.json({ 
        error: 'Access denied. Only Company Boss and Project Managers can create catalog materials.' 
      }, 403);
    }

    const body = await c.req.json().catch(() => ({}));
    const { materialCode, name, category, unit, description } = body;

    if (!materialCode || typeof materialCode !== 'string') {
      return c.json({ error: 'Material code is required.' }, 400);
    }

    const normalizedCode = materialCode.trim().toUpperCase();
    if (!/^[A-Z0-9_-]+$/.test(normalizedCode) || normalizedCode.length < 2 || normalizedCode.length > 50) {
      return c.json({ 
        error: 'Material code must be 2-50 characters using uppercase letters, numbers, hyphens, and underscores.' 
      }, 400);
    }

    if (!name || typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 200) {
      return c.json({ error: 'Material name must be between 2 and 200 characters.' }, 400);
    }

    if (!category || typeof category !== 'string' || category.trim().length < 1 || category.trim().length > 50) {
      return c.json({ error: 'Material category is required (1-50 characters).' }, 400);
    }

    if (!unit || typeof unit !== 'string' || unit.trim().length < 1 || unit.trim().length > 20) {
      return c.json({ error: 'Unit of measure is required (e.g. BAG, KG, TONNE, M3).' }, 400);
    }

    const normalizedUnit = unit.trim().toUpperCase();

    const { data: existing } = await serverSupabase
      .from('material_items')
      .select('id')
      .eq('company_id', companyId)
      .eq('material_code', normalizedCode)
      .maybeSingle();

    if (existing) {
      return c.json({ error: `Material code '${normalizedCode}' already exists in this organization.` }, 409);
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
      return c.json({ error: `Failed to create material item: ${insertError?.message || 'Database error'}` }, 500);
    }

    await writeAuditLog(
      serverSupabase,
      companyId,
      user.id,
      'MATERIAL_CREATED',
      created.id,
      { materialCode: normalizedCode, name: name.trim(), category: category.trim(), unit: normalizedUnit },
      c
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

    return c.json({ success: true, material: formatted }, 201);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});

/**
 * PATCH /api/materials/:id
 * Updates details or status of a catalog material item.
 */
materialsRoute.patch('/materials/:id', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status as any);
    }

    const { user, companyId, role, serverSupabase } = auth;

    if (role !== 'boss' && role !== 'project_manager') {
      return c.json({ 
        error: 'Access denied. Only Company Boss and Project Managers can update catalog materials.' 
      }, 403);
    }

    const id = c.req.param('id');
    const body = await c.req.json().catch(() => ({}));
    const { name, category, unit, description, status } = body;

    const { data: existing, error: fetchError } = await serverSupabase
      .from('material_items')
      .select('*')
      .eq('id', id)
      .eq('company_id', companyId)
      .maybeSingle();

    if (fetchError || !existing) {
      return c.json({ error: 'Material item not found.' }, 404);
    }

    const updates: Record<string, any> = {};

    if (name !== undefined) {
      if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 200) {
        return c.json({ error: 'Material name must be between 2 and 200 characters.' }, 400);
      }
      updates.name = name.trim();
    }

    if (category !== undefined) {
      if (typeof category !== 'string' || category.trim().length < 1 || category.trim().length > 50) {
        return c.json({ error: 'Material category must be 1-50 characters.' }, 400);
      }
      updates.category = category.trim();
    }

    if (unit !== undefined) {
      if (typeof unit !== 'string' || unit.trim().length < 1 || unit.trim().length > 20) {
        return c.json({ error: 'Material unit must be 1-20 characters.' }, 400);
      }
      updates.unit = unit.trim().toUpperCase();
    }

    if (description !== undefined) {
      updates.description = typeof description === 'string' ? description.trim() : null;
    }

    if (status !== undefined) {
      if (status !== 'active' && status !== 'inactive') {
        return c.json({ error: "Material status must be 'active' or 'inactive'." }, 400);
      }
      updates.status = status;
    }

    if (Object.keys(updates).length === 0) {
      return c.json({ error: 'No valid update fields provided.' }, 400);
    }

    const { data: updated, error: updateError } = await serverSupabase
      .from('material_items')
      .update(updates)
      .eq('id', id)
      .eq('company_id', companyId)
      .select('*')
      .single();

    if (updateError || !updated) {
      return c.json({ error: `Failed to update material item: ${updateError?.message || 'Database error'}` }, 500);
    }

    await writeAuditLog(
      serverSupabase,
      companyId,
      user.id,
      'MATERIAL_UPDATED',
      id,
      { updates, previous: { name: existing.name, status: existing.status } },
      c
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

    return c.json({ success: true, material: formatted }, 200);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});

// ==============================================================================
// 2. SITE STOCK BALANCES
// ==============================================================================

/**
 * GET /api/materials/stock
 * Retrieves real-time stock balances for an authorized site.
 */
materialsRoute.get('/materials/stock', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status as any);
    }

    const { user, companyId, role, serverSupabase } = auth;
    const siteId = c.req.query('siteId');

    if (!siteId || typeof siteId !== 'string') {
      return c.json({ error: 'siteId query parameter is required.' }, 400);
    }

    const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, siteId);
    if (!access.hasAccess) {
      return c.json({ error: access.error }, access.statusCode as any);
    }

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
      return c.json({ error: `Failed to load site stock: ${error.message}` }, 500);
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

    return c.json({ success: true, siteId, stock: formatted }, 200);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});

// ==============================================================================
// 3. ATOMIC STOCK MUTATIONS (RECEIVE, CONSUME, ADJUST)
// ==============================================================================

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
 */
materialsRoute.post('/materials/stock/receive', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status as any);
    }

    const { user, companyId, role, serverSupabase } = auth;
    const body = await c.req.json().catch(() => ({}));
    const validation = validateMutationBody(body);

    if (!validation.valid) {
      return c.json({ error: validation.error }, 400);
    }

    const { siteId, materialItemId, parsedQuantity, reference, notes, idempotencyKey } = validation;

    const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, siteId!);
    if (!access.hasAccess) {
      return c.json({ error: access.error }, access.statusCode as any);
    }

    if (access.site?.status === 'archived') {
      return c.json({ error: 'Cannot receive stock on an archived construction site.' }, 400);
    }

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
      return c.json({ error: `Database error during stock receipt: ${rpcError.message}` }, 500);
    }

    if (!rpcResult || !rpcResult.success) {
      const code = rpcResult?.code;
      const status = code === 'IDEMPOTENCY_KEY_PAYLOAD_MISMATCH'
        ? 409
        : (code === 'INSUFFICIENT_STOCK' || code === 'SITE_ARCHIVED' || code === 'MATERIAL_INACTIVE' ? 400 : 500);
      return c.json({ 
        error: rpcResult?.error || 'Stock receipt transaction failed.',
        code: rpcResult?.code 
      }, status as any);
    }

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
      c
    );

    return c.json({
      success: true,
      transaction: rpcResult.transaction,
      balanceAfter: rpcResult.balance_after,
      previousBalance: rpcResult.previous_balance,
      idempotentReplay: rpcResult.idempotent_replay || false,
    }, 200);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});

/**
 * POST /api/materials/stock/consume
 * Consumes stock on an authorized site via atomic database RPC.
 */
materialsRoute.post('/materials/stock/consume', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status as any);
    }

    const { user, companyId, role, serverSupabase } = auth;
    const body = await c.req.json().catch(() => ({}));
    const validation = validateMutationBody(body);

    if (!validation.valid) {
      return c.json({ error: validation.error }, 400);
    }

    const { siteId, materialItemId, parsedQuantity, reference, notes, idempotencyKey } = validation;

    const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, siteId!);
    if (!access.hasAccess) {
      return c.json({ error: access.error }, access.statusCode as any);
    }

    if (access.site?.status === 'archived') {
      return c.json({ error: 'Cannot consume stock on an archived construction site.' }, 400);
    }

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
      return c.json({ error: `Database error during stock consumption: ${rpcError.message}` }, 500);
    }

    if (!rpcResult || !rpcResult.success) {
      const code = rpcResult?.code;
      const status = code === 'IDEMPOTENCY_KEY_PAYLOAD_MISMATCH'
        ? 409
        : (code === 'INSUFFICIENT_STOCK' || code === 'SITE_ARCHIVED' || code === 'MATERIAL_INACTIVE' ? 400 : 500);
      return c.json({ 
        error: rpcResult?.error || 'Stock consumption transaction failed.',
        code: rpcResult?.code,
        availableQuantity: rpcResult?.available_quantity
      }, status as any);
    }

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
      c
    );

    return c.json({
      success: true,
      transaction: rpcResult.transaction,
      balanceAfter: rpcResult.balance_after,
      previousBalance: rpcResult.previous_balance,
      idempotentReplay: rpcResult.idempotent_replay || false,
    }, 200);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});

/**
 * POST /api/materials/stock/adjust
 * Adjusts stock up or down.
 */
materialsRoute.post('/materials/stock/adjust', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status as any);
    }

    const { user, companyId, role, serverSupabase } = auth;

    if (role !== 'boss' && role !== 'project_manager') {
      return c.json({ 
        error: 'Access denied. Only Company Boss and Project Managers can perform stock adjustments.' 
      }, 403);
    }

    const body = await c.req.json().catch(() => ({}));
    const { adjustmentMode } = body;
    if (adjustmentMode !== 'ADD' && adjustmentMode !== 'DEDUCT') {
      return c.json({ error: "adjustmentMode must be 'ADD' or 'DEDUCT'." }, 400);
    }

    const validation = validateMutationBody(body);
    if (!validation.valid) {
      return c.json({ error: validation.error }, 400);
    }

    const { siteId, materialItemId, parsedQuantity, reference, notes, idempotencyKey } = validation;

    if (!notes || notes.trim().length < 3) {
      return c.json({ error: 'Adjustment reason/notes are mandatory (minimum 3 characters).' }, 400);
    }

    const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, siteId!);
    if (!access.hasAccess) {
      return c.json({ error: access.error }, access.statusCode as any);
    }

    if (access.site?.status === 'archived') {
      return c.json({ error: 'Cannot adjust stock on an archived construction site.' }, 400);
    }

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
      return c.json({ error: `Database error during stock adjustment: ${rpcError.message}` }, 500);
    }

    if (!rpcResult || !rpcResult.success) {
      const code = rpcResult?.code;
      const status = code === 'IDEMPOTENCY_KEY_PAYLOAD_MISMATCH'
        ? 409
        : (code === 'INSUFFICIENT_STOCK' || code === 'SITE_ARCHIVED' || code === 'MATERIAL_INACTIVE' ? 400 : 500);
      return c.json({ 
        error: rpcResult?.error || 'Stock adjustment transaction failed.',
        code: rpcResult?.code,
        availableQuantity: rpcResult?.available_quantity
      }, status as any);
    }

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
      c
    );

    return c.json({
      success: true,
      transaction: rpcResult.transaction,
      balanceAfter: rpcResult.balance_after,
      previousBalance: rpcResult.previous_balance,
      idempotentReplay: rpcResult.idempotent_replay || false,
    }, 200);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});

// ==============================================================================
// 4. TRANSACTION HISTORY LEDGER
// ==============================================================================

/**
 * GET /api/materials/transactions
 * Returns append-only stock transaction history with pagination and site/material filtering.
 */
materialsRoute.get('/materials/transactions', async (c) => {
  try {
    const auth = await verifyActiveSession(c);
    if (!auth.success) {
      return c.json({ error: auth.error }, auth.status as any);
    }

    const { user, companyId, role, serverSupabase } = auth;
    const siteId = c.req.query('siteId');
    const materialItemId = c.req.query('materialItemId');
    const transactionType = c.req.query('transactionType');
    const limit = c.req.query('limit') || '50';
    const page = c.req.query('page') || '1';

    const parsedLimit = Math.min(Math.max(parseInt(limit as string, 10) || 50, 1), 100);
    const parsedPage = Math.max(parseInt(page as string, 10) || 1, 1);
    const offset = (parsedPage - 1) * parsedLimit;

    if (siteId && typeof siteId === 'string') {
      const access = await verifyCallerSiteAccess(serverSupabase, companyId, user.id, role, siteId);
      if (!access.hasAccess) {
        return c.json({ error: access.error }, access.statusCode as any);
      }
    } else if (role !== 'boss') {
      const { data: assignments } = await serverSupabase
        .from('site_assignments')
        .select('site_id')
        .eq('company_id', companyId)
        .eq('user_id', user.id)
        .eq('status', 'active');

      const assignedSiteIds = (assignments || []).map((a: any) => a.site_id);
      if (assignedSiteIds.length === 0) {
        return c.json({ success: true, transactions: [], total: 0 }, 200);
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
      return c.json({ error: `Failed to load stock ledger: ${error.message}` }, 500);
    }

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

    return c.json({
      success: true,
      transactions: formatted,
      total: count || 0,
      page: parsedPage,
      limit: parsedLimit,
    }, 200);
  } catch (error: any) {
    return c.json({ error: `Internal server error: ${error.message || 'Unknown error'}` }, 500);
  }
});
