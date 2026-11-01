import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { 
  Boxes, 
  Plus, 
  Search, 
  Filter, 
  Building, 
  ChevronDown, 
  RefreshCw, 
  ArrowDownLeft, 
  ArrowUpRight, 
  SlidersHorizontal, 
  CheckCircle2, 
  AlertTriangle, 
  Layers, 
  History, 
  X, 
  Check, 
  FileText, 
  Package, 
  Tag, 
  MapPin, 
  Hash, 
  Edit3,
  Calendar,
  User,
  Truck
} from 'lucide-react';
import { MaterialRequestsTab } from './materials/MaterialRequestsTab.tsx';
import { MaterialTransfersTab } from './materials/MaterialTransfersTab.tsx';
import { 
  MaterialItem, 
  SiteStock, 
  StockTransaction, 
  StockTransactionType, 
  AdjustmentMode,
  COMMON_MATERIAL_CATEGORIES,
  COMMON_MATERIAL_UNITS
} from '../types/material.ts';
import { Site } from '../types/site.ts';
import { UserRole } from '../types/auth.ts';
import { getSupabaseClient, getValidAuthToken } from '../lib/supabase.ts';
import { PageHeader } from './shell/PageHeader.tsx';
import { Card, CardHeader, CardTitle, CardContent } from './ui/Card.tsx';
import { Badge } from './ui/Badge.tsx';
import { Button } from './ui/Button.tsx';
import { useSiteContext } from '../contexts/SiteContext.tsx';

interface MaterialsManagerProps {
  userRole?: UserRole;
  currentUserId?: string;
  initialSiteId?: string | null;
  initialSubtab?: string;
  onSubtabChange?: (subtab: string) => void;
  onNavigateSites?: () => void;
}

type MaterialsViewTab = 'inventory' | 'catalog' | 'ledger' | 'requests' | 'transfers';

export const MaterialsManager: React.FC<MaterialsManagerProps> = ({
  userRole = 'site_engineer',
  currentUserId,
  initialSiteId,
  initialSubtab,
  onSubtabChange,
  onNavigateSites,
}) => {
  const isBoss = userRole === 'boss';
  const isPM = userRole === 'project_manager';
  const canManageCatalog = isBoss || isPM;
  const canAdjustStock = isBoss || isPM;

  // View state
  const [currentTab, setCurrentTab] = useState<MaterialsViewTab>(() => {
    if (initialSubtab && ['inventory', 'catalog', 'ledger', 'requests', 'transfers'].includes(initialSubtab)) {
      return initialSubtab as MaterialsViewTab;
    }
    return 'inventory';
  });

  useEffect(() => {
    if (initialSubtab && ['inventory', 'catalog', 'ledger', 'requests', 'transfers'].includes(initialSubtab)) {
      setCurrentTab(initialSubtab as MaterialsViewTab);
    }
  }, [initialSubtab]);

  const handleTabChange = (tab: MaterialsViewTab) => {
    setCurrentTab(tab);
    if (onSubtabChange) {
      onSubtabChange(tab);
    }
  };

  // Sites state
  const [sites, setSites] = useState<Site[]>([]);
  const [loadingSites, setLoadingSites] = useState(true);
  const [selectedSiteId, setSelectedSiteId] = useState<string | null>(initialSiteId || null);

  const { selectedSiteId: globalSiteId, setSelectedSiteId: setGlobalSiteId } = useSiteContext();

  // Synchronize with global site context when changed via TopBar
  useEffect(() => {
    if (globalSiteId && globalSiteId !== 'all' && globalSiteId !== selectedSiteId) {
      setSelectedSiteId(globalSiteId);
    }
  }, [globalSiteId, selectedSiteId]);

  // Stock state
  const [stock, setStock] = useState<SiteStock[]>([]);
  const [loadingStock, setLoadingStock] = useState(false);
  const [stockSearchQuery, setStockSearchQuery] = useState('');
  const [stockCategoryFilter, setStockCategoryFilter] = useState<string>('ALL');

  // Catalog state
  const [materials, setMaterials] = useState<MaterialItem[]>([]);
  const [loadingMaterials, setLoadingMaterials] = useState(false);
  const [catalogSearchQuery, setCatalogSearchQuery] = useState('');
  const [catalogCategoryFilter, setCatalogCategoryFilter] = useState<string>('ALL');
  const [catalogStatusFilter, setCatalogStatusFilter] = useState<'all' | 'active' | 'inactive'>('active');

  // Ledger state
  const [transactions, setTransactions] = useState<StockTransaction[]>([]);
  const [loadingTransactions, setLoadingTransactions] = useState(false);
  const [ledgerTypeFilter, setLedgerTypeFilter] = useState<string>('ALL');
  const [ledgerMaterialFilter, setLedgerMaterialFilter] = useState<string>('ALL');

  // Messages & feedback
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);

  // Modals state
  const [isCreateMaterialOpen, setIsCreateMaterialOpen] = useState(false);
  const [editingMaterial, setEditingMaterial] = useState<MaterialItem | null>(null);

  // Stock action modals (Receive, Consume, Adjust)
  const [actionModalType, setActionModalType] = useState<'RECEIVE' | 'CONSUME' | 'ADJUST' | null>(null);
  const [actionTargetStock, setActionTargetStock] = useState<SiteStock | null>(null);
  const [actionTargetMaterial, setActionTargetMaterial] = useState<MaterialItem | null>(null);
  
  // Action form fields
  const [actionQuantity, setActionQuantity] = useState<string>('');
  const [actionReference, setActionReference] = useState<string>('');
  const [actionNotes, setActionNotes] = useState<string>('');
  const [actionAdjustmentMode, setActionAdjustmentMode] = useState<AdjustmentMode>('ADD');
  const [actionSubmitting, setActionSubmitting] = useState(false);
  const [actionConfirmStep, setActionConfirmStep] = useState(false);

  // Material form fields
  const [matFormCode, setMatFormCode] = useState('');
  const [matFormName, setMatFormName] = useState('');
  const [matFormCategory, setMatFormCategory] = useState<string>(COMMON_MATERIAL_CATEGORIES[0]);
  const [matFormUnit, setMatFormUnit] = useState<string>(COMMON_MATERIAL_UNITS[0]);
  const [matFormDescription, setMatFormDescription] = useState('');
  const [matFormStatus, setMatFormStatus] = useState<'active' | 'inactive'>('active');
  const [actionSelectedMaterialId, setActionSelectedMaterialId] = useState<string>('');
  const [matFormSubmitting, setMatFormSubmitting] = useState(false);
  const [matFormError, setMatFormError] = useState<string | null>(null);

  // Helper to fetch session token
  const getAuthToken = async (): Promise<string | null> => {
    return await getValidAuthToken();
  };

  // 1. Fetch authorized sites
  const fetchSites = useCallback(async () => {
    setLoadingSites(true);
    try {
      const token = await getAuthToken();
      if (!token) throw new Error('Authentication session token is missing.');

      const response = await fetch('/api/sites', {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!response.ok) {
        throw new Error(`Failed to load sites (${response.status})`);
      }

      const data = await response.json();
      const loadedSites: Site[] = data.sites || [];
      setSites(loadedSites);

      if (loadedSites.length > 0 && !selectedSiteId) {
        const firstActive = loadedSites.find((s) => s.status === 'active');
        setSelectedSiteId(firstActive ? firstActive.id : loadedSites[0].id);
      }
    } catch (err: any) {
      setFeedbackError(err.message || 'Failed to load construction sites.');
    } finally {
      setLoadingSites(false);
    }
  }, [selectedSiteId]);

  // 2. Fetch catalog materials
  const fetchMaterials = useCallback(async () => {
    setLoadingMaterials(true);
    try {
      const token = await getAuthToken();
      if (!token) throw new Error('Authentication session token is missing.');

      const queryParams = new URLSearchParams();
      if (catalogStatusFilter !== 'all') queryParams.set('status', catalogStatusFilter);

      const response = await fetch(`/api/materials?${queryParams.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Failed to fetch catalog materials.');
      }

      const data = await response.json();
      setMaterials(data.materials || []);
    } catch (err: any) {
      setFeedbackError(err.message || 'Failed to load materials catalog.');
    } finally {
      setLoadingMaterials(false);
    }
  }, [catalogStatusFilter]);

  // 3. Fetch stock for selected site
  const fetchStock = useCallback(async (siteId: string) => {
    setLoadingStock(true);
    try {
      const token = await getAuthToken();
      if (!token) throw new Error('Authentication session token is missing.');

      const response = await fetch(`/api/materials/stock?siteId=${siteId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Failed to fetch site stock.');
      }

      const data = await response.json();
      setStock(data.stock || []);
    } catch (err: any) {
      setFeedbackError(err.message || 'Failed to load site inventory.');
    } finally {
      setLoadingStock(false);
    }
  }, []);

  // 4. Fetch stock transactions
  const fetchTransactions = useCallback(async (siteId?: string | null) => {
    setLoadingTransactions(true);
    try {
      const token = await getAuthToken();
      if (!token) throw new Error('Authentication session token is missing.');

      const queryParams = new URLSearchParams();
      if (siteId) queryParams.set('siteId', siteId);
      if (ledgerTypeFilter !== 'ALL') queryParams.set('transactionType', ledgerTypeFilter);
      if (ledgerMaterialFilter !== 'ALL') queryParams.set('materialItemId', ledgerMaterialFilter);
      queryParams.set('limit', '100');

      const response = await fetch(`/api/materials/transactions?${queryParams.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Failed to fetch stock transactions.');
      }

      const data = await response.json();
      setTransactions(data.transactions || []);
    } catch (err: any) {
      setFeedbackError(err.message || 'Failed to load transaction history.');
    } finally {
      setLoadingTransactions(false);
    }
  }, [ledgerTypeFilter, ledgerMaterialFilter]);

  // Initialize
  useEffect(() => {
    fetchSites();
    fetchMaterials();
  }, [fetchSites, fetchMaterials]);

  // Refresh stock when selectedSiteId changes
  useEffect(() => {
    if (selectedSiteId) {
      fetchStock(selectedSiteId);
      if (currentTab === 'ledger') {
        fetchTransactions(selectedSiteId);
      }
    }
  }, [selectedSiteId, fetchStock, fetchTransactions, currentTab]);

  // Auto-clear feedback messages after 5 seconds
  useEffect(() => {
    if (feedbackSuccess) {
      const timer = setTimeout(() => setFeedbackSuccess(null), 5000);
      return () => clearTimeout(timer);
    }
  }, [feedbackSuccess]);

  // Selected site object
  const selectedSite = useMemo(() => {
    return sites.find((s) => s.id === selectedSiteId) || null;
  }, [sites, selectedSiteId]);

  const isSiteArchived = selectedSite?.status === 'archived';

  // Filtered Stock list
  const filteredStock = useMemo(() => {
    return stock.filter((s) => {
      const mat = s.material;
      if (!mat) return false;

      const matchesSearch = 
        !stockSearchQuery ||
        mat.name.toLowerCase().includes(stockSearchQuery.toLowerCase()) ||
        mat.materialCode.toLowerCase().includes(stockSearchQuery.toLowerCase());

      const matchesCat = stockCategoryFilter === 'ALL' || mat.category === stockCategoryFilter;

      return matchesSearch && matchesCat;
    });
  }, [stock, stockSearchQuery, stockCategoryFilter]);

  // Filtered Catalog list
  const filteredCatalog = useMemo(() => {
    return materials.filter((m) => {
      const matchesSearch = 
        !catalogSearchQuery ||
        m.name.toLowerCase().includes(catalogSearchQuery.toLowerCase()) ||
        m.materialCode.toLowerCase().includes(catalogSearchQuery.toLowerCase());

      const matchesCat = catalogCategoryFilter === 'ALL' || m.category === catalogCategoryFilter;

      return matchesSearch && matchesCat;
    });
  }, [materials, catalogSearchQuery, catalogCategoryFilter]);

  // Unique categories in catalog
  const availableCategories = useMemo(() => {
    const cats = new Set(materials.map((m) => m.category).filter(Boolean));
    return Array.from(cats).sort();
  }, [materials]);

  // Stock summary stats
  const stockStats = useMemo(() => {
    const totalItems = stock.length;
    const inStock = stock.filter((s) => s.quantity > 0).length;
    const zeroStock = stock.filter((s) => s.quantity === 0).length;
    return { totalItems, inStock, zeroStock };
  }, [stock]);

  // Open Receive / Consume / Adjust modal
  const handleOpenStockAction = (
    type: 'RECEIVE' | 'CONSUME' | 'ADJUST', 
    st?: SiteStock,
    mat?: MaterialItem
  ) => {
    setActionModalType(type);
    setActionTargetStock(st || null);
    setActionTargetMaterial(mat || st?.material || null);
    setActionSelectedMaterialId(mat?.id || st?.materialItemId || '');
    setActionQuantity('');
    setActionReference('');
    setActionNotes('');
    setActionAdjustmentMode('ADD');
    setActionConfirmStep(false);
    setFeedbackError(null);
  };

  // Close Action modal
  const handleCloseStockAction = () => {
    setActionModalType(null);
    setActionTargetStock(null);
    setActionTargetMaterial(null);
    setActionSelectedMaterialId('');
    setActionConfirmStep(false);
  };

  // Execute Stock Mutation
  const handleExecuteStockAction = async () => {
    if (!actionModalType || !selectedSiteId) return;

    const targetMaterialId = actionTargetStock?.materialItemId || actionTargetMaterial?.id || actionSelectedMaterialId;
    if (!targetMaterialId) {
      setFeedbackError('Target material item is missing.');
      return;
    }

    const qty = parseFloat(actionQuantity);
    if (isNaN(qty) || qty <= 0) {
      setFeedbackError('Please enter a valid positive quantity greater than 0.');
      return;
    }

    if (actionModalType === 'CONSUME') {
      const currentBalance = actionTargetStock?.quantity || 0;
      if (qty > currentBalance) {
        setFeedbackError(`Cannot consume ${qty}. Available stock balance is only ${currentBalance}.`);
        return;
      }
    }

    if (actionModalType === 'ADJUST') {
      if (!actionNotes.trim() || actionNotes.trim().length < 3) {
        setFeedbackError('A specific adjustment reason/note is required (minimum 3 characters).');
        return;
      }
      if (actionAdjustmentMode === 'DEDUCT') {
        const currentBalance = actionTargetStock?.quantity || 0;
        if (qty > currentBalance) {
          setFeedbackError(`Cannot deduct ${qty}. Available stock balance is only ${currentBalance}.`);
          return;
        }
      }
    }

    setActionSubmitting(true);
    setFeedbackError(null);

    try {
      const token = await getAuthToken();
      if (!token) throw new Error('Authentication session token is missing.');

      let endpoint = '';
      let payload: any = {
        siteId: selectedSiteId,
        materialItemId: targetMaterialId,
        quantity: qty,
        reference: actionReference.trim() || undefined,
        notes: actionNotes.trim() || undefined,
      };

      if (actionModalType === 'RECEIVE') {
        endpoint = '/api/materials/stock/receive';
      } else if (actionModalType === 'CONSUME') {
        endpoint = '/api/materials/stock/consume';
      } else if (actionModalType === 'ADJUST') {
        endpoint = '/api/materials/stock/adjust';
        payload.adjustmentMode = actionAdjustmentMode;
      }

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || `Stock transaction failed (${res.status})`);
      }

      const matName = actionTargetMaterial?.name || actionTargetStock?.material?.name || 'Material';
      const unit = actionTargetMaterial?.unit || actionTargetStock?.material?.unit || '';

      setFeedbackSuccess(
        `${actionModalType === 'RECEIVE' ? 'Received' : actionModalType === 'CONSUME' ? 'Consumed' : 'Adjusted'} ${qty} ${unit} of "${matName}". New balance: ${data.balanceAfter} ${unit}.`
      );

      handleCloseStockAction();
      await fetchStock(selectedSiteId);
      if (currentTab === 'ledger') {
        await fetchTransactions(selectedSiteId);
      }
    } catch (err: any) {
      setFeedbackError(err.message || 'Stock transaction failed.');
    } finally {
      setActionSubmitting(false);
    }
  };

  // Open Create Material modal
  const handleOpenCreateMaterial = () => {
    setMatFormCode('');
    setMatFormName('');
    setMatFormCategory(COMMON_MATERIAL_CATEGORIES[0]);
    setMatFormUnit(COMMON_MATERIAL_UNITS[0]);
    setMatFormDescription('');
    setMatFormStatus('active');
    setMatFormError(null);
    setEditingMaterial(null);
    setIsCreateMaterialOpen(true);
  };

  // Open Edit Material modal
  const handleOpenEditMaterial = (m: MaterialItem) => {
    setEditingMaterial(m);
    setMatFormCode(m.materialCode);
    setMatFormName(m.name);
    setMatFormCategory(m.category);
    setMatFormUnit(m.unit);
    setMatFormDescription(m.description || '');
    setMatFormStatus(m.status);
    setMatFormError(null);
    setIsCreateMaterialOpen(true);
  };

  // Save Material (Create or Edit)
  const handleSaveMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    setMatFormError(null);

    if (!matFormName.trim() || matFormName.trim().length < 2) {
      setMatFormError('Material name must be at least 2 characters.');
      return;
    }

    if (!editingMaterial) {
      const code = matFormCode.trim().toUpperCase();
      if (!/^[A-Z0-9_-]+$/.test(code) || code.length < 2 || code.length > 50) {
        setMatFormError('Material code must be 2-50 characters using uppercase letters, numbers, hyphens, and underscores.');
        return;
      }
    }

    setMatFormSubmitting(true);

    try {
      const token = await getAuthToken();
      if (!token) throw new Error('Authentication session token is missing.');

      if (editingMaterial) {
        // PATCH
        const res = await fetch(`/api/materials/${editingMaterial.id}`, {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            name: matFormName.trim(),
            category: matFormCategory.trim(),
            unit: matFormUnit.trim().toUpperCase(),
            description: matFormDescription.trim() || undefined,
            status: matFormStatus,
          }),
        });

        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to update material item.');

        setFeedbackSuccess(`Updated material item "${data.material.name}".`);
      } else {
        // POST
        const res = await fetch('/api/materials', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            materialCode: matFormCode.trim().toUpperCase(),
            name: matFormName.trim(),
            category: matFormCategory.trim(),
            unit: matFormUnit.trim().toUpperCase(),
            description: matFormDescription.trim() || undefined,
          }),
        });

        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to create material item.');

        setFeedbackSuccess(`Added "${data.material.name}" (${data.material.materialCode}) to catalog.`);
      }

      setIsCreateMaterialOpen(false);
      setEditingMaterial(null);
      await fetchMaterials();
      if (selectedSiteId) {
        await fetchStock(selectedSiteId);
      }
    } catch (err: any) {
      setMatFormError(err.message || 'Operation failed.');
    } finally {
      setMatFormSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <PageHeader
        title="Materials & Site Inventory"
        description="Master catalog management, real-time site stock balances, and append-only stock movement ledger."
        badge={
          <Badge variant="amber" size="sm">
            Phase 5A Active
          </Badge>
        }
        actions={
          <div className="flex items-center space-x-2">
            <Button
              variant="outline"
              size="sm"
              icon={<RefreshCw className={`w-3.5 h-3.5 ${loadingStock || loadingMaterials ? 'animate-spin' : ''}`} />}
              onClick={() => {
                if (selectedSiteId) fetchStock(selectedSiteId);
                fetchMaterials();
                if (currentTab === 'ledger') fetchTransactions(selectedSiteId);
              }}
            >
              Refresh
            </Button>
            {canManageCatalog && (
              <Button
                variant="primary"
                size="sm"
                icon={<Plus className="w-3.5 h-3.5 stroke-[2.5]" />}
                onClick={handleOpenCreateMaterial}
              >
                New Material
              </Button>
            )}
          </div>
        }
      />

      {/* Feedback Banners */}
      {feedbackSuccess && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs px-4 py-3 rounded-xl flex items-center justify-between animate-in fade-in">
          <div className="flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="font-semibold">{feedbackSuccess}</span>
          </div>
          <button onClick={() => setFeedbackSuccess(null)} className="text-emerald-500 hover:text-emerald-700">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {feedbackError && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 text-xs px-4 py-3 rounded-xl flex items-center justify-between animate-in fade-in">
          <div className="flex items-center space-x-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span className="font-semibold">{feedbackError}</span>
          </div>
          <button onClick={() => setFeedbackError(null)} className="text-rose-500 hover:text-rose-700">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Sub-Tab Navigation Bar in Pastel Palette */}
      <div className="flex flex-wrap items-center gap-1.5 bg-white p-2 rounded-2xl border border-[#D5E5E5] shadow-2xs">
        <button
          onClick={() => handleTabChange('inventory')}
          className={`flex items-center space-x-2 py-2 px-3.5 text-xs font-semibold rounded-xl transition-all cursor-pointer ${
            currentTab === 'inventory'
              ? 'bg-[#5D6B6B] text-white shadow-2xs font-bold'
              : 'text-[#5D6B6B] hover:text-[#2C3636] hover:bg-[#F1F7F7]'
          }`}
        >
          <Boxes className="w-3.5 h-3.5" />
          <span>Site Inventory</span>
          {stock.length > 0 && (
            <span className={`ml-1.5 px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
              currentTab === 'inventory' ? 'bg-[#4A5757] text-white' : 'bg-[#E8F4F4] text-[#5D6B6B]'
            }`}>
              {stock.length}
            </span>
          )}
        </button>

        <button
          onClick={() => handleTabChange('catalog')}
          className={`flex items-center space-x-2 py-2 px-3.5 text-xs font-semibold rounded-xl transition-all cursor-pointer ${
            currentTab === 'catalog'
              ? 'bg-[#5D6B6B] text-white shadow-2xs font-bold'
              : 'text-[#5D6B6B] hover:text-[#2C3636] hover:bg-[#F1F7F7]'
          }`}
        >
          <Package className="w-3.5 h-3.5" />
          <span>Material Catalog</span>
          {materials.length > 0 && (
            <span className={`ml-1.5 px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
              currentTab === 'catalog' ? 'bg-[#4A5757] text-white' : 'bg-[#E8F4F4] text-[#5D6B6B]'
            }`}>
              {materials.length}
            </span>
          )}
        </button>

        <button
          onClick={() => {
            handleTabChange('ledger');
            fetchTransactions(selectedSiteId);
          }}
          className={`flex items-center space-x-2 py-2 px-3.5 text-xs font-semibold rounded-xl transition-all cursor-pointer ${
            currentTab === 'ledger'
              ? 'bg-[#5D6B6B] text-white shadow-2xs font-bold'
              : 'text-[#5D6B6B] hover:text-[#2C3636] hover:bg-[#F1F7F7]'
          }`}
        >
          <History className="w-3.5 h-3.5" />
          <span>Stock Movement Ledger</span>
        </button>

        <button
          onClick={() => handleTabChange('requests')}
          className={`flex items-center space-x-2 py-2 px-3.5 text-xs font-semibold rounded-xl transition-all cursor-pointer ${
            currentTab === 'requests'
              ? 'bg-[#5D6B6B] text-white shadow-2xs font-bold'
              : 'text-[#5D6B6B] hover:text-[#2C3636] hover:bg-[#F1F7F7]'
          }`}
        >
          <FileText className="w-3.5 h-3.5" />
          <span>Material Requests</span>
        </button>

        <button
          onClick={() => handleTabChange('transfers')}
          className={`flex items-center space-x-2 py-2 px-3.5 text-xs font-semibold rounded-xl transition-all cursor-pointer ${
            currentTab === 'transfers'
              ? 'bg-[#5D6B6B] text-white shadow-2xs font-bold'
              : 'text-[#5D6B6B] hover:text-[#2C3636] hover:bg-[#F1F7F7]'
          }`}
        >
          <Truck className="w-3.5 h-3.5" />
          <span>Transfers & Logistics</span>
        </button>
      </div>

      {/* ========================================================================= */}
      {/* VIEW 1: SITE INVENTORY                                                    */}
      {/* ========================================================================= */}
      {currentTab === 'inventory' && (
        <div className="space-y-5">
          {/* Site Selector Context Card */}
          <div className="bg-white border border-slate-200/90 rounded-xl p-4 sm:p-5 shadow-xs">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-start sm:items-center space-x-3.5">
                <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-700 shrink-0">
                  <Building className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Active Site Context
                    </span>
                    {selectedSite && (
                      <span className="font-mono text-[10px] font-bold text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                        {selectedSite.code}
                      </span>
                    )}
                    {isSiteArchived && (
                      <span className="text-[10px] uppercase font-bold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                        Archived
                      </span>
                    )}
                  </div>
                  <h2 className="text-base sm:text-lg font-bold text-slate-900 leading-tight">
                    {selectedSite ? selectedSite.name : 'Select Construction Site'}
                  </h2>
                  {selectedSite?.location && (
                    <p className="text-xs text-slate-500 flex items-center space-x-1 mt-0.5">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">{selectedSite.location}</span>
                    </p>
                  )}
                </div>
              </div>

              {/* Site Dropdown */}
              <div className="flex items-center space-x-3">
                <div className="relative min-w-56">
                  <label htmlFor="inventory-site-select" className="sr-only">Choose Construction Site</label>
                  <select
                    id="inventory-site-select"
                    value={selectedSiteId || ''}
                    onChange={(e) => setSelectedSiteId(e.target.value)}
                    disabled={loadingSites || sites.length === 0}
                    className="w-full bg-slate-50 hover:bg-slate-100 border border-slate-300 text-slate-800 rounded-lg px-3 py-2 text-xs font-semibold focus:outline-hidden focus:ring-1 focus:ring-amber-500 cursor-pointer appearance-none transition-colors pr-8"
                  >
                    {sites.length === 0 ? (
                      <option value="">No sites available</option>
                    ) : (
                      sites.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.code} — {s.name} {s.status === 'archived' ? '(Archived)' : ''}
                        </option>
                      ))
                    )}
                  </select>
                  <ChevronDown className="w-4 h-4 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>

                {!isSiteArchived && (
                  <Button
                    variant="primary"
                    size="sm"
                    icon={<ArrowDownLeft className="w-3.5 h-3.5" />}
                    onClick={() => handleOpenStockAction('RECEIVE')}
                    disabled={!selectedSiteId || materials.length === 0}
                  >
                    Receive Stock
                  </Button>
                )}
              </div>
            </div>
          </div>

          {/* Metric Summary Counters */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="bg-white border border-slate-200/90 rounded-xl p-3.5 shadow-xs">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                Total Tracked Materials
              </span>
              <div className="text-xl font-extrabold text-slate-900 mt-1">
                {stockStats.totalItems}
              </div>
              <span className="text-[11px] text-slate-500">items registered at this site</span>
            </div>

            <div className="bg-white border border-slate-200/90 rounded-xl p-3.5 shadow-xs">
              <span className="text-[11px] font-bold text-emerald-600 uppercase tracking-wider block">
                Available In-Stock
              </span>
              <div className="text-xl font-extrabold text-emerald-700 mt-1">
                {stockStats.inStock}
              </div>
              <span className="text-[11px] text-slate-500">positive quantity on hand</span>
            </div>

            <div className="bg-white border border-slate-200/90 rounded-xl p-3.5 shadow-xs">
              <span className="text-[11px] font-bold text-amber-600 uppercase tracking-wider block">
                Depleted / Zero Stock
              </span>
              <div className="text-xl font-extrabold text-amber-700 mt-1">
                {stockStats.zeroStock}
              </div>
              <span className="text-[11px] text-slate-500">require stock receipt replenishment</span>
            </div>
          </div>

          {/* Filter Toolbar */}
          <div className="bg-white border border-slate-200/90 rounded-xl p-3 sm:p-4 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={stockSearchQuery}
                  onChange={(e) => setStockSearchQuery(e.target.value)}
                  placeholder="Search inventory by material name or code..."
                  className="w-full bg-slate-50 border border-slate-200 hover:border-slate-300 rounded-lg pl-9 pr-8 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-hidden focus:ring-1 focus:ring-amber-500 focus:border-amber-500 focus:bg-white transition-colors"
                />
                {stockSearchQuery && (
                  <button
                    onClick={() => setStockSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex items-center space-x-2.5 shrink-0">
                <div className="flex items-center space-x-1.5 text-xs">
                  <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap">
                    Category:
                  </span>
                  <div className="relative">
                    <select
                      value={stockCategoryFilter}
                      onChange={(e) => setStockCategoryFilter(e.target.value)}
                      className="bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-800 rounded-lg pl-2.5 pr-7 py-1.5 text-xs font-semibold focus:outline-hidden focus:ring-1 focus:ring-amber-500 cursor-pointer appearance-none transition-colors"
                    >
                      <option value="ALL">All Categories</option>
                      {availableCategories.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </div>

                <span className="text-[11px] font-medium text-slate-500 hidden md:inline whitespace-nowrap">
                  Showing <span className="font-bold text-slate-800">{filteredStock.length}</span> of {stock.length}
                </span>
              </div>
            </div>
          </div>

          {/* Inventory Stock Table */}
          {loadingStock ? (
            <div className="bg-white border border-slate-200 rounded-xl p-12 text-center shadow-xs space-y-3">
              <RefreshCw className="w-6 h-6 animate-spin text-amber-500 mx-auto" />
              <p className="text-xs font-semibold text-slate-600">Retrieving real-time site stock balances...</p>
            </div>
          ) : !selectedSiteId ? (
            <div className="bg-white border border-slate-200 rounded-xl p-12 text-center shadow-xs space-y-3">
              <Building className="w-8 h-8 text-slate-300 mx-auto" />
              <h3 className="text-sm font-bold text-slate-800">No Construction Site Selected</h3>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                Please select a construction site from the top context switcher to view current inventory.
              </p>
            </div>
          ) : filteredStock.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-12 text-center shadow-xs space-y-3">
              <Boxes className="w-8 h-8 text-slate-300 mx-auto" />
              <h3 className="text-sm font-bold text-slate-800">No Stock Records Found</h3>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                {stockSearchQuery || stockCategoryFilter !== 'ALL'
                  ? 'No inventory matches your search filter.'
                  : 'No materials have been received or recorded at this construction site yet.'}
              </p>
              {!isSiteArchived && (
                <Button
                  variant="primary"
                  size="sm"
                  icon={<ArrowDownLeft className="w-4 h-4" />}
                  onClick={() => handleOpenStockAction('RECEIVE')}
                  className="mt-2"
                >
                  Receive First Stock
                </Button>
              )}
            </div>
          ) : (
            <div className="bg-white border border-slate-200/90 rounded-xl shadow-xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50/75 border-b border-slate-200/90 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      <th className="py-3 px-4">Material Code & Name</th>
                      <th className="py-3 px-4">Category</th>
                      <th className="py-3 px-4 text-right">Available Balance</th>
                      <th className="py-3 px-4">Unit</th>
                      <th className="py-3 px-4">Last Updated</th>
                      <th className="py-3 px-4 text-right">Stock Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs text-slate-700">
                    {filteredStock.map((item) => {
                      const mat = item.material;
                      const isZero = item.quantity === 0;

                      return (
                        <tr key={item.id} className="hover:bg-slate-50/50 transition-colors">
                          <td className="py-3 px-4">
                            <div className="flex items-center space-x-2">
                              <span className="font-mono text-[10px] font-bold text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200 shrink-0">
                                {mat?.materialCode}
                              </span>
                              <div>
                                <span className="font-bold text-slate-900 block">{mat?.name}</span>
                                {mat?.description && (
                                  <span className="text-[11px] text-slate-400 truncate block max-w-xs">
                                    {mat.description}
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>

                          <td className="py-3 px-4">
                            <span className="text-[11px] text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                              {mat?.category}
                            </span>
                          </td>

                          <td className="py-3 px-4 text-right">
                            <span className={`font-mono text-sm font-extrabold ${
                              isZero ? 'text-rose-600' : 'text-slate-900'
                            }`}>
                              {item.quantity.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 4 })}
                            </span>
                            {isZero && (
                              <span className="block text-[10px] font-bold text-rose-500 uppercase">
                                Depleted
                              </span>
                            )}
                          </td>

                          <td className="py-3 px-4 font-semibold text-slate-600">
                            {mat?.unit}
                          </td>

                          <td className="py-3 px-4 text-slate-500 text-[11px]">
                            {new Date(item.updatedAt).toLocaleDateString()}
                          </td>

                          <td className="py-3 px-4 text-right">
                            {!isSiteArchived ? (
                              <div className="flex items-center justify-end space-x-1.5">
                                <Button
                                  variant="outline"
                                  size="sm"
                                  icon={<ArrowDownLeft className="w-3.5 h-3.5 text-emerald-600" />}
                                  onClick={() => handleOpenStockAction('RECEIVE', item)}
                                  title="Receive stock"
                                >
                                  Receive
                                </Button>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  icon={<ArrowUpRight className="w-3.5 h-3.5 text-amber-600" />}
                                  onClick={() => handleOpenStockAction('CONSUME', item)}
                                  disabled={isZero}
                                  title={isZero ? 'Cannot consume zero balance' : 'Consume stock'}
                                >
                                  Consume
                                </Button>
                                {canAdjustStock && (
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    icon={<SlidersHorizontal className="w-3.5 h-3.5 text-sky-600" />}
                                    onClick={() => handleOpenStockAction('ADJUST', item)}
                                    title="Adjust stock (audit reconciliation)"
                                  >
                                    Adjust
                                  </Button>
                                )}
                              </div>
                            ) : (
                              <span className="text-[11px] text-slate-400 italic">Archived (Locked)</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* VIEW 2: MATERIAL CATALOG                                                  */}
      {/* ========================================================================= */}
      {currentTab === 'catalog' && (
        <div className="space-y-5">
          {/* Filter Toolbar */}
          <div className="bg-white border border-slate-200/90 rounded-xl p-3 sm:p-4 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={catalogSearchQuery}
                  onChange={(e) => setCatalogSearchQuery(e.target.value)}
                  placeholder="Search catalog by material name or code..."
                  className="w-full bg-slate-50 border border-slate-200 hover:border-slate-300 rounded-lg pl-9 pr-8 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-hidden focus:ring-1 focus:ring-amber-500 focus:border-amber-500 focus:bg-white transition-colors"
                />
                {catalogSearchQuery && (
                  <button
                    onClick={() => setCatalogSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex items-center space-x-2.5 shrink-0">
                <div className="flex items-center space-x-1.5 text-xs">
                  <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap">
                    Category:
                  </span>
                  <div className="relative">
                    <select
                      value={catalogCategoryFilter}
                      onChange={(e) => setCatalogCategoryFilter(e.target.value)}
                      className="bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-800 rounded-lg pl-2.5 pr-7 py-1.5 text-xs font-semibold focus:outline-hidden focus:ring-1 focus:ring-amber-500 cursor-pointer appearance-none transition-colors"
                    >
                      <option value="ALL">All Categories</option>
                      {availableCategories.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </div>

                <div className="flex items-center space-x-1.5 text-xs">
                  <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap">
                    Status:
                  </span>
                  <div className="relative">
                    <select
                      value={catalogStatusFilter}
                      onChange={(e) => setCatalogStatusFilter(e.target.value as any)}
                      className="bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-800 rounded-lg pl-2.5 pr-7 py-1.5 text-xs font-semibold focus:outline-hidden focus:ring-1 focus:ring-amber-500 cursor-pointer appearance-none transition-colors"
                    >
                      <option value="all">All</option>
                      <option value="active">Active Only</option>
                      <option value="inactive">Inactive Only</option>
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </div>

                {canManageCatalog && (
                  <Button
                    variant="primary"
                    size="sm"
                    icon={<Plus className="w-3.5 h-3.5 stroke-[2.5]" />}
                    onClick={handleOpenCreateMaterial}
                  >
                    Add Material
                  </Button>
                )}
              </div>
            </div>
          </div>

          {/* Catalog Table */}
          {loadingMaterials ? (
            <div className="bg-white border border-slate-200 rounded-xl p-12 text-center shadow-xs space-y-3">
              <RefreshCw className="w-6 h-6 animate-spin text-amber-500 mx-auto" />
              <p className="text-xs font-semibold text-slate-600">Loading company material catalog...</p>
            </div>
          ) : filteredCatalog.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-12 text-center shadow-xs space-y-3">
              <Package className="w-8 h-8 text-slate-300 mx-auto" />
              <h3 className="text-sm font-bold text-slate-800">No Catalog Materials</h3>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                {catalogSearchQuery || catalogCategoryFilter !== 'ALL'
                  ? 'No materials match the filter criteria.'
                  : 'No materials have been added to the master catalog yet.'}
              </p>
              {canManageCatalog && (
                <Button
                  variant="primary"
                  size="sm"
                  icon={<Plus className="w-4 h-4" />}
                  onClick={handleOpenCreateMaterial}
                  className="mt-2"
                >
                  Create Master Material
                </Button>
              )}
            </div>
          ) : (
            <div className="bg-white border border-slate-200/90 rounded-xl shadow-xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50/75 border-b border-slate-200/90 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      <th className="py-3 px-4">Material Code</th>
                      <th className="py-3 px-4">Name & Description</th>
                      <th className="py-3 px-4">Category</th>
                      <th className="py-3 px-4">Unit of Measure</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Created By</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs text-slate-700">
                    {filteredCatalog.map((m) => (
                      <tr key={m.id} className="hover:bg-slate-50/50 transition-colors">
                        <td className="py-3 px-4">
                          <span className="font-mono text-xs font-bold text-amber-800 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                            {m.materialCode}
                          </span>
                        </td>

                        <td className="py-3 px-4">
                          <span className="font-bold text-slate-900 block">{m.name}</span>
                          {m.description && (
                            <span className="text-[11px] text-slate-400 block max-w-md truncate">
                              {m.description}
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-4">
                          <span className="text-[11px] text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                            {m.category}
                          </span>
                        </td>

                        <td className="py-3 px-4 font-semibold text-slate-800">
                          {m.unit}
                        </td>

                        <td className="py-3 px-4">
                          <Badge variant={m.status === 'active' ? 'emerald' : 'slate'} size="sm">
                            {m.status.toUpperCase()}
                          </Badge>
                        </td>

                        <td className="py-3 px-4 text-[11px] text-slate-500">
                          <span>{m.creatorName || 'Staff'}</span>
                        </td>

                        <td className="py-3 px-4 text-right">
                          {canManageCatalog ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              icon={<Edit3 className="w-3.5 h-3.5 text-slate-600" />}
                              onClick={() => handleOpenEditMaterial(m)}
                            >
                              Edit
                            </Button>
                          ) : (
                            <span className="text-[11px] text-slate-400 italic">Read Only</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* VIEW 3: STOCK LEDGER                                                      */}
      {/* ========================================================================= */}
      {currentTab === 'ledger' && (
        <div className="space-y-5">
          {/* Ledger Filter Toolbar */}
          <div className="bg-white border border-slate-200/90 rounded-xl p-3 sm:p-4 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                {/* Site Filter */}
                <div className="flex items-center space-x-1.5 text-xs">
                  <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap">
                    Site:
                  </span>
                  <div className="relative min-w-44">
                    <select
                      value={selectedSiteId || ''}
                      onChange={(e) => {
                        setSelectedSiteId(e.target.value);
                        fetchTransactions(e.target.value);
                      }}
                      className="w-full bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-800 rounded-lg pl-2.5 pr-7 py-1.5 text-xs font-semibold focus:outline-hidden focus:ring-1 focus:ring-amber-500 cursor-pointer appearance-none transition-colors"
                    >
                      {isBoss && <option value="">All Company Sites</option>}
                      {sites.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.code} — {s.name}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </div>

                {/* Movement Type Filter */}
                <div className="flex items-center space-x-1.5 text-xs">
                  <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap">
                    Type:
                  </span>
                  <div className="relative">
                    <select
                      value={ledgerTypeFilter}
                      onChange={(e) => {
                        setLedgerTypeFilter(e.target.value);
                      }}
                      className="bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-800 rounded-lg pl-2.5 pr-7 py-1.5 text-xs font-semibold focus:outline-hidden focus:ring-1 focus:ring-amber-500 cursor-pointer appearance-none transition-colors"
                    >
                      <option value="ALL">All Types</option>
                      <option value="RECEIPT">Receipt (+)</option>
                      <option value="CONSUMPTION">Consumption (-)</option>
                      <option value="ADJUSTMENT">Adjustment (~)</option>
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </div>

                {/* Material Filter */}
                <div className="flex items-center space-x-1.5 text-xs">
                  <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap">
                    Material:
                  </span>
                  <div className="relative min-w-44">
                    <select
                      value={ledgerMaterialFilter}
                      onChange={(e) => {
                        setLedgerMaterialFilter(e.target.value);
                      }}
                      className="w-full bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-800 rounded-lg pl-2.5 pr-7 py-1.5 text-xs font-semibold focus:outline-hidden focus:ring-1 focus:ring-amber-500 cursor-pointer appearance-none transition-colors"
                    >
                      <option value="ALL">All Materials</option>
                      {materials.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.materialCode} — {m.name}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </div>
              </div>

              <Button
                variant="outline"
                size="sm"
                icon={<RefreshCw className={`w-3.5 h-3.5 ${loadingTransactions ? 'animate-spin' : ''}`} />}
                onClick={() => fetchTransactions(selectedSiteId)}
              >
                Reload Ledger
              </Button>
            </div>
          </div>

          {/* Ledger Table */}
          {loadingTransactions ? (
            <div className="bg-white border border-slate-200 rounded-xl p-12 text-center shadow-xs space-y-3">
              <RefreshCw className="w-6 h-6 animate-spin text-amber-500 mx-auto" />
              <p className="text-xs font-semibold text-slate-600">Loading append-only stock movement history...</p>
            </div>
          ) : transactions.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-12 text-center shadow-xs space-y-3">
              <History className="w-8 h-8 text-slate-300 mx-auto" />
              <h3 className="text-sm font-bold text-slate-800">No Transactions Recorded</h3>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                No stock receipts, consumptions, or adjustments match the specified filters.
              </p>
            </div>
          ) : (
            <div className="bg-white border border-slate-200/90 rounded-xl shadow-xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50/75 border-b border-slate-200/90 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      <th className="py-3 px-4">Timestamp</th>
                      <th className="py-3 px-4">Site</th>
                      <th className="py-3 px-4">Type</th>
                      <th className="py-3 px-4">Material</th>
                      <th className="py-3 px-4 text-right">Quantity</th>
                      <th className="py-3 px-4 text-right">Balance After</th>
                      <th className="py-3 px-4">Reference & Notes</th>
                      <th className="py-3 px-4">Logged By</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs text-slate-700">
                    {transactions.map((tx) => {
                      const isReceipt = tx.transactionType === 'RECEIPT';
                      const isConsumption = tx.transactionType === 'CONSUMPTION';
                      const isAdjustment = tx.transactionType === 'ADJUSTMENT';

                      return (
                        <tr key={tx.id} className="hover:bg-slate-50/50 transition-colors">
                          <td className="py-3 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                            {new Date(tx.createdAt).toLocaleString()}
                          </td>

                          <td className="py-3 px-4">
                            <span className="font-semibold text-slate-900 block truncate max-w-36">
                              {tx.siteName || 'Site'}
                            </span>
                            {tx.siteCode && (
                              <span className="font-mono text-[10px] text-slate-400">
                                {tx.siteCode}
                              </span>
                            )}
                          </td>

                          <td className="py-3 px-4">
                            {isReceipt && (
                              <span className="inline-flex items-center space-x-1 text-[11px] font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                                <ArrowDownLeft className="w-3 h-3 text-emerald-600" />
                                <span>RECEIPT</span>
                              </span>
                            )}
                            {isConsumption && (
                              <span className="inline-flex items-center space-x-1 text-[11px] font-bold text-amber-800 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                                <ArrowUpRight className="w-3 h-3 text-amber-600" />
                                <span>CONSUME</span>
                              </span>
                            )}
                            {isAdjustment && (
                              <span className="inline-flex items-center space-x-1 text-[11px] font-bold text-sky-800 bg-sky-50 px-2 py-0.5 rounded border border-sky-200">
                                <SlidersHorizontal className="w-3 h-3 text-sky-600" />
                                <span>ADJUST</span>
                              </span>
                            )}
                          </td>

                          <td className="py-3 px-4">
                            <span className="font-bold text-slate-900 block truncate max-w-44">
                              {tx.material?.name || 'Material Item'}
                            </span>
                            <span className="font-mono text-[10px] text-slate-400">
                              {tx.material?.materialCode}
                            </span>
                          </td>

                          <td className="py-3 px-4 text-right font-mono font-bold">
                            <span className={isReceipt ? 'text-emerald-700' : isConsumption ? 'text-amber-700' : 'text-sky-700'}>
                              {isReceipt ? '+' : isConsumption ? '-' : ''}
                              {tx.quantity.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 4 })}
                            </span>
                            <span className="text-[10px] text-slate-400 ml-1">
                              {tx.material?.unit}
                            </span>
                          </td>

                          <td className="py-3 px-4 text-right font-mono font-extrabold text-slate-900">
                            {tx.balanceAfter.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 4 })}
                            <span className="text-[10px] font-normal text-slate-400 ml-1">
                              {tx.material?.unit}
                            </span>
                          </td>

                          <td className="py-3 px-4 max-w-xs">
                            {tx.reference && (
                              <span className="font-mono text-[10px] font-bold text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded inline-block mr-1">
                                {tx.reference}
                              </span>
                            )}
                            {tx.notes && (
                              <span className="text-[11px] text-slate-500 italic block truncate">
                                {tx.notes}
                              </span>
                            )}
                          </td>

                          <td className="py-3 px-4 text-[11px] text-slate-500 whitespace-nowrap">
                            <span className="font-medium text-slate-700">{tx.performerName || 'User'}</span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* VIEW 4: MATERIAL REQUESTS                                                 */}
      {/* ========================================================================= */}
      {currentTab === 'requests' && (
        <MaterialRequestsTab
          userRole={userRole}
          currentUserId={currentUserId}
          sites={sites}
          materials={materials}
          selectedSiteId={selectedSiteId}
          onSelectSite={(siteId) => setSelectedSiteId(siteId)}
          getAuthToken={getAuthToken}
        />
      )}

      {/* ========================================================================= */}
      {/* VIEW 5: TRANSFERS & LOGISTICS                                             */}
      {/* ========================================================================= */}
      {currentTab === 'transfers' && (
        <MaterialTransfersTab
          userRole={userRole}
          currentUserId={currentUserId}
          sites={sites}
          materials={materials}
          getAuthToken={getAuthToken}
        />
      )}

      {/* ========================================================================= */}
      {/* MODAL 1: STOCK MUTATION (RECEIVE / CONSUME / ADJUST)                       */}
      {/* ========================================================================= */}
      {actionModalType && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-md w-full p-6 space-y-4 animate-in fade-in duration-200">
            {/* Header */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center space-x-2">
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                  actionModalType === 'RECEIVE'
                    ? 'bg-emerald-50 border border-emerald-200 text-emerald-600'
                    : actionModalType === 'CONSUME'
                    ? 'bg-amber-50 border border-amber-200 text-amber-600'
                    : 'bg-sky-50 border border-sky-200 text-sky-600'
                }`}>
                  {actionModalType === 'RECEIVE' && <ArrowDownLeft className="w-4 h-4 stroke-[2.5]" />}
                  {actionModalType === 'CONSUME' && <ArrowUpRight className="w-4 h-4 stroke-[2.5]" />}
                  {actionModalType === 'ADJUST' && <SlidersHorizontal className="w-4 h-4 stroke-[2.5]" />}
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {actionModalType === 'RECEIVE' && 'Receive Stock (Delivery In)'}
                    {actionModalType === 'CONSUME' && 'Consume Stock (Field Usage)'}
                    {actionModalType === 'ADJUST' && 'Adjust Stock (Audit Reconciliation)'}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Site: <span className="font-semibold text-slate-800">{selectedSite?.name}</span>
                  </p>
                </div>
              </div>
              <button
                onClick={handleCloseStockAction}
                className="text-slate-400 hover:text-slate-600 p-1"
                disabled={actionSubmitting}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Target Material Context */}
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                Target Material Item
              </span>
              {actionTargetStock || actionTargetMaterial ? (
                <div className="flex items-center justify-between">
                  <div>
                    <span className="font-bold text-slate-900 text-xs">
                      {actionTargetMaterial?.name || actionTargetStock?.material?.name}
                    </span>
                    <span className="font-mono text-[10px] text-amber-800 bg-amber-50 px-1.5 py-0.2 rounded border border-amber-200 ml-2">
                      {actionTargetMaterial?.materialCode || actionTargetStock?.material?.materialCode}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] text-slate-400 block">Current Balance</span>
                    <span className="font-mono text-xs font-extrabold text-slate-900">
                      {actionTargetStock ? actionTargetStock.quantity : 0}{' '}
                      {actionTargetMaterial?.unit || actionTargetStock?.material?.unit}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="relative mt-1">
                  <select
                    value={actionSelectedMaterialId}
                    onChange={(e) => {
                      const val = e.target.value;
                      setActionSelectedMaterialId(val);
                      const found = materials.find((m) => m.id === val);
                      setActionTargetMaterial(found || null);
                      const existingStock = stock.find((s) => s.materialItemId === val);
                      setActionTargetStock(existingStock || null);
                    }}
                    className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 font-semibold focus:ring-1 focus:ring-amber-500 appearance-none pr-7"
                  >
                    <option value="">Select a catalog material...</option>
                    {materials.filter(m => m.status === 'active').map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.materialCode} — {m.name} ({m.unit})
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              )}
            </div>

            {/* Adjustment Mode Selector (if ADJUST) */}
            {actionModalType === 'ADJUST' && (
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider block">
                  Adjustment Mode
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setActionAdjustmentMode('ADD')}
                    className={`py-2 px-3 text-xs font-bold rounded-lg border text-center transition-colors ${
                      actionAdjustmentMode === 'ADD'
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-800 ring-1 ring-emerald-400'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    + Add to Stock
                  </button>
                  <button
                    type="button"
                    onClick={() => setActionAdjustmentMode('DEDUCT')}
                    className={`py-2 px-3 text-xs font-bold rounded-lg border text-center transition-colors ${
                      actionAdjustmentMode === 'DEDUCT'
                        ? 'bg-rose-50 border-rose-300 text-rose-800 ring-1 ring-rose-400'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    - Deduct from Stock
                  </button>
                </div>
              </div>
            )}

            {/* Quantity Input */}
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider block">
                Quantity ({actionTargetMaterial?.unit || actionTargetStock?.material?.unit || 'Units'}) *
              </label>
              <input
                type="number"
                step="any"
                min="0.0001"
                value={actionQuantity}
                onChange={(e) => setActionQuantity(e.target.value)}
                placeholder="e.g. 50"
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 font-mono font-bold focus:outline-hidden focus:ring-1 focus:ring-amber-500 focus:bg-white"
              />
            </div>

            {/* Reference Input */}
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider block">
                Reference ID / Document #
              </label>
              <input
                type="text"
                value={actionReference}
                onChange={(e) => setActionReference(e.target.value)}
                placeholder={
                  actionModalType === 'RECEIVE'
                    ? 'e.g. PO-8921, GRN-041'
                    : actionModalType === 'CONSUME'
                    ? 'e.g. Foundation Pour, Task #14'
                    : 'e.g. Q4 Audit Count, Spillage Report'
                }
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-hidden focus:ring-1 focus:ring-amber-500 focus:bg-white"
              />
            </div>

            {/* Notes / Reason */}
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider block">
                {actionModalType === 'ADJUST' ? 'Adjustment Reason *' : 'Operational Notes'}
              </label>
              <textarea
                rows={2}
                value={actionNotes}
                onChange={(e) => setActionNotes(e.target.value)}
                placeholder={
                  actionModalType === 'ADJUST'
                    ? 'State precise justification for stock adjustment (mandatory)...'
                    : 'Optional observations or location notes...'
                }
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-hidden focus:ring-1 focus:ring-amber-500 focus:bg-white resize-none"
              />
            </div>

            {/* Projected Balance Confirmation Banner */}
            {actionQuantity && !isNaN(parseFloat(actionQuantity)) && parseFloat(actionQuantity) > 0 && (
              <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-lg text-xs space-y-1">
                <span className="font-bold text-amber-900 block">Projected Balance After Transaction:</span>
                <div className="flex items-center justify-between text-slate-700">
                  <span>Current: <strong>{actionTargetStock?.quantity || 0}</strong></span>
                  <span className="text-amber-800 font-bold">
                    {actionModalType === 'RECEIVE' && `+ ${actionQuantity}`}
                    {actionModalType === 'CONSUME' && `- ${actionQuantity}`}
                    {actionModalType === 'ADJUST' && (actionAdjustmentMode === 'ADD' ? `+ ${actionQuantity}` : `- ${actionQuantity}`)}
                  </span>
                  <span>
                    New Balance:{' '}
                    <strong className="text-slate-900 font-mono">
                      {actionModalType === 'RECEIVE'
                        ? ((actionTargetStock?.quantity || 0) + parseFloat(actionQuantity)).toFixed(2)
                        : actionModalType === 'CONSUME'
                        ? Math.max(0, (actionTargetStock?.quantity || 0) - parseFloat(actionQuantity)).toFixed(2)
                        : actionAdjustmentMode === 'ADD'
                        ? ((actionTargetStock?.quantity || 0) + parseFloat(actionQuantity)).toFixed(2)
                        : Math.max(0, (actionTargetStock?.quantity || 0) - parseFloat(actionQuantity)).toFixed(2)
                      }{' '}
                      {actionTargetMaterial?.unit || actionTargetStock?.material?.unit}
                    </strong>
                  </span>
                </div>
              </div>
            )}

            {/* Footer Buttons */}
            <div className="flex items-center justify-end space-x-2 pt-2 border-t border-slate-100">
              <Button
                variant="outline"
                size="sm"
                onClick={handleCloseStockAction}
                disabled={actionSubmitting}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={handleExecuteStockAction}
                loading={actionSubmitting}
                disabled={
                  !actionQuantity || 
                  isNaN(parseFloat(actionQuantity)) || 
                  parseFloat(actionQuantity) <= 0 ||
                  (!actionTargetStock && !actionTargetMaterial)
                }
              >
                Confirm {actionModalType === 'RECEIVE' ? 'Receipt' : actionModalType === 'CONSUME' ? 'Consumption' : 'Adjustment'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 2: CREATE / EDIT MATERIAL CATALOG ITEM                             */}
      {/* ========================================================================= */}
      {isCreateMaterialOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveMaterial}
            className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-md w-full p-6 space-y-4 animate-in fade-in duration-200"
          >
            {/* Header */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center space-x-2">
                <div className="w-8 h-8 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600">
                  <Package className="w-4 h-4 stroke-[2.5]" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {editingMaterial ? 'Edit Material Item' : 'New Master Material'}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {editingMaterial ? `Code: ${editingMaterial.materialCode}` : 'Define catalog item for tenant company'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsCreateMaterialOpen(false);
                  setEditingMaterial(null);
                }}
                className="text-slate-400 hover:text-slate-600 p-1"
                disabled={matFormSubmitting}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {matFormError && (
              <div className="bg-rose-50 border border-rose-200 text-rose-800 text-xs p-2.5 rounded-lg flex items-center space-x-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{matFormError}</span>
              </div>
            )}

            {/* Material Code */}
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider block">
                Material Code * {editingMaterial && <span className="text-slate-400 font-normal lowercase">(immutable)</span>}
              </label>
              <input
                type="text"
                required
                disabled={!!editingMaterial}
                value={matFormCode}
                onChange={(e) => setMatFormCode(e.target.value.toUpperCase())}
                placeholder="e.g. CEM-425, STL-REBAR-12"
                className={`w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono font-bold text-slate-900 focus:outline-hidden focus:ring-1 focus:ring-amber-500 focus:bg-white uppercase ${
                  editingMaterial ? 'cursor-not-allowed opacity-75' : ''
                }`}
              />
            </div>

            {/* Name */}
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider block">
                Material Name *
              </label>
              <input
                type="text"
                required
                value={matFormName}
                onChange={(e) => setMatFormName(e.target.value)}
                placeholder="e.g. Portland Cement Grade 42.5"
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 font-medium focus:outline-hidden focus:ring-1 focus:ring-amber-500 focus:bg-white"
              />
            </div>

            {/* Category & Unit */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider block">
                  Category *
                </label>
                <div className="relative">
                  <input
                    type="text"
                    required
                    list="category-suggestions"
                    value={matFormCategory}
                    onChange={(e) => setMatFormCategory(e.target.value)}
                    placeholder="Select or type..."
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 text-xs text-slate-900 focus:outline-hidden focus:ring-1 focus:ring-amber-500 focus:bg-white"
                  />
                  <datalist id="category-suggestions">
                    {COMMON_MATERIAL_CATEGORIES.map((c) => (
                      <option key={c} value={c} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider block">
                  Unit of Measure *
                </label>
                <div className="relative">
                  <input
                    type="text"
                    required
                    list="unit-suggestions"
                    value={matFormUnit}
                    onChange={(e) => setMatFormUnit(e.target.value.toUpperCase())}
                    placeholder="BAG, KG, M3"
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 text-xs text-slate-900 font-bold focus:outline-hidden focus:ring-1 focus:ring-amber-500 focus:bg-white uppercase"
                  />
                  <datalist id="unit-suggestions">
                    {COMMON_MATERIAL_UNITS.map((u) => (
                      <option key={u} value={u} />
                    ))}
                  </datalist>
                </div>
              </div>
            </div>

            {/* Description */}
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider block">
                Description & Specifications
              </label>
              <textarea
                rows={2}
                value={matFormDescription}
                onChange={(e) => setMatFormDescription(e.target.value)}
                placeholder="Optional specifications, storage requirements, or supplier notes..."
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-hidden focus:ring-1 focus:ring-amber-500 focus:bg-white resize-none"
              />
            </div>

            {/* Status (if editing) */}
            {editingMaterial && (
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider block">
                  Lifecycle Status
                </label>
                <div className="flex items-center space-x-3">
                  <label className="inline-flex items-center space-x-1.5 text-xs font-semibold text-slate-800 cursor-pointer">
                    <input
                      type="radio"
                      name="mat-status"
                      checked={matFormStatus === 'active'}
                      onChange={() => setMatFormStatus('active')}
                      className="text-amber-500 focus:ring-amber-500"
                    />
                    <span>Active</span>
                  </label>
                  <label className="inline-flex items-center space-x-1.5 text-xs font-semibold text-slate-800 cursor-pointer">
                    <input
                      type="radio"
                      name="mat-status"
                      checked={matFormStatus === 'inactive'}
                      onChange={() => setMatFormStatus('inactive')}
                      className="text-amber-500 focus:ring-amber-500"
                    />
                    <span>Inactive (Archived)</span>
                  </label>
                </div>
              </div>
            )}

            {/* Footer Buttons */}
            <div className="flex items-center justify-end space-x-2 pt-2 border-t border-slate-100">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setIsCreateMaterialOpen(false);
                  setEditingMaterial(null);
                }}
                disabled={matFormSubmitting}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                loading={matFormSubmitting}
              >
                {editingMaterial ? 'Update Material' : 'Save to Catalog'}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
