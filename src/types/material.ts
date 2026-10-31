/**
 * SITEPOINT — Materials & Inventory Foundation Types
 * Phase: 5A (Materials & Inventory Foundation)
 */

export type MaterialStatus = 'active' | 'inactive';

export type StockTransactionType = 'RECEIPT' | 'CONSUMPTION' | 'ADJUSTMENT';

export type AdjustmentMode = 'ADD' | 'DEDUCT';

export interface MaterialItem {
  id: string;
  companyId: string;
  materialCode: string;
  name: string;
  category: string;
  unit: string;
  description: string | null;
  status: MaterialStatus;
  createdBy: string;
  creatorName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SiteStock {
  id: string;
  companyId: string;
  siteId: string;
  materialItemId: string;
  quantity: number;
  updatedAt: string;
  material?: MaterialItem;
}

export interface StockTransaction {
  id: string;
  companyId: string;
  siteId: string;
  materialItemId: string;
  transactionType: StockTransactionType;
  quantity: number;
  balanceAfter: number;
  reference: string | null;
  notes: string | null;
  performedBy: string;
  performerName?: string;
  idempotencyKey: string | null;
  createdAt: string;
  material?: MaterialItem;
  siteName?: string;
  siteCode?: string;
}

export interface CreateMaterialRequest {
  materialCode: string;
  name: string;
  category: string;
  unit: string;
  description?: string;
}

export interface UpdateMaterialRequest {
  name?: string;
  category?: string;
  unit?: string;
  description?: string;
  status?: MaterialStatus;
}

export interface StockReceiptRequest {
  siteId: string;
  materialItemId: string;
  quantity: number;
  reference?: string;
  notes?: string;
  idempotencyKey?: string;
}

export interface StockConsumptionRequest {
  siteId: string;
  materialItemId: string;
  quantity: number;
  reference?: string;
  notes?: string;
  idempotencyKey?: string;
}

export interface StockAdjustmentRequest {
  siteId: string;
  materialItemId: string;
  adjustmentMode: AdjustmentMode;
  quantity: number;
  reference?: string;
  notes?: string;
  idempotencyKey?: string;
}

export const COMMON_MATERIAL_CATEGORIES = [
  'Aggregates & Sand',
  'Cement & Concrete',
  'Steel & Rebar',
  'Masonry & Brickwork',
  'Timber & Formwork',
  'Plumbing & Drainage',
  'Electrical & Conduits',
  'Finishes & Paint',
  'Hardware & Fasteners',
  'Safety & Consumables',
  'Other'
] as const;

export const COMMON_MATERIAL_UNITS = [
  'BAG',
  'KG',
  'TONNE',
  'M',
  'M2',
  'M3',
  'PCS',
  'BOX',
  'LTR',
  'ROLL'
] as const;

// ==============================================================================
// PHASE 5B: MATERIALS LOGISTICS & TRANSFERS TYPES
// ==============================================================================

export type MaterialRequestStatus = 
  | 'DRAFT' 
  | 'SUBMITTED' 
  | 'APPROVED' 
  | 'PARTIALLY_APPROVED' 
  | 'REJECTED' 
  | 'PARTIALLY_FULFILLED' 
  | 'FULFILLED' 
  | 'CANCELLED' 
  | 'ARCHIVED';

export type MaterialRequestUrgency = 'LOW' | 'ROUTINE' | 'URGENT' | 'CRITICAL';

export interface MaterialRequestItem {
  id: string;
  companyId: string;
  requestId: string;
  materialItemId: string;
  requestedQuantity: number;
  approvedQuantity: number;
  reservedInFlightQuantity: number;
  fulfilledQuantity: number;
  createdAt: string;
  updatedAt: string;
  material?: MaterialItem;
}

export interface MaterialRequestActivityLog {
  id: string;
  companyId: string;
  requestId: string;
  actorId: string | null;
  actorName?: string;
  eventType: string;
  eventPayload: Record<string, any>;
  createdAt: string;
}

export interface MaterialRequest {
  id: string;
  companyId: string;
  requestNumber: string;
  siteId: string;
  status: MaterialRequestStatus;
  urgency: MaterialRequestUrgency;
  requiredByDate: string;
  notes: string | null;
  createdBy: string;
  creatorName?: string;
  submittedAt: string | null;
  approvedBy: string | null;
  approverName?: string;
  approvedAt: string | null;
  rejectedBy: string | null;
  rejectionReason: string | null;
  rejectedAt: string | null;
  archivedAt: string | null;
  archivedBy: string | null;
  createdAt: string;
  updatedAt: string;
  items?: MaterialRequestItem[];
  siteName?: string;
  siteCode?: string;
  activities?: MaterialRequestActivityLog[];
}

export type MaterialTransferStatus = 
  | 'DRAFT' 
  | 'PENDING_DISPATCH' 
  | 'PARTIALLY_DISPATCHED' 
  | 'DISPATCHED' 
  | 'PARTIALLY_RECEIVED' 
  | 'COMPLETED' 
  | 'CANCELLED';

export interface MaterialTransferItem {
  id: string;
  companyId: string;
  transferId: string;
  requestItemId: string | null;
  materialItemId: string;
  requestedQuantity: number;
  dispatchedQuantity: number;
  receivedQuantity: number;
  varianceQuantity: number;
  createdAt: string;
  updatedAt: string;
  material?: MaterialItem;
}

export type MaterialTransferTruckStatus = 'DISPATCHED' | 'IN_TRANSIT' | 'PARTIALLY_RECEIVED' | 'RECEIVED';

export interface MaterialTransferTruckItem {
  id: string;
  companyId: string;
  truckId: string;
  transferItemId: string;
  dispatchedQuantity: number;
  receivedQuantity: number;
  varianceQuantity: number;
  returnedQuantity: number;
  createdAt: string;
  updatedAt: string;
}

export interface MaterialTransferTruckReceiptEvent {
  id: string;
  companyId: string;
  transferId: string;
  truckId: string;
  transferItemId: string;
  receiptSequence: number;
  receivedQuantity: number;
  varianceQuantity: number;
  returnedQuantity: number;
  varianceReason: string | null;
  isFinalForTruck: boolean;
  receivedBy: string;
  receiverName?: string;
  receivedAt: string;
  evidenceIds: string[];
}

export interface MaterialTransferTruck {
  id: string;
  companyId: string;
  transferId: string;
  truckNumber: string;
  driverName: string;
  driverContact: string | null;
  status: MaterialTransferTruckStatus;
  waybillEvidenceId: string | null;
  dispatchedAt: string;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  items?: MaterialTransferTruckItem[];
  receiptEvents?: MaterialTransferTruckReceiptEvent[];
}

export interface MaterialTransferActivityLog {
  id: string;
  companyId: string;
  transferId: string;
  actorId: string;
  actorName?: string;
  eventType: string;
  eventPayload: Record<string, any>;
  createdAt: string;
}

export interface MaterialTransfer {
  id: string;
  companyId: string;
  transferNumber: string;
  sourceRequestId: string | null;
  sourceSiteId: string;
  destinationSiteId: string;
  status: MaterialTransferStatus;
  notes: string | null;
  createdBy: string;
  creatorName?: string;
  dispatchedBy: string | null;
  dispatchedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  sourceSiteName?: string;
  sourceSiteCode?: string;
  destinationSiteName?: string;
  destinationSiteCode?: string;
  items?: MaterialTransferItem[];
  trucks?: MaterialTransferTruck[];
  activities?: MaterialTransferActivityLog[];
}

