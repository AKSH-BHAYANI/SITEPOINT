/**
 * SITEPOINT — Task Site Selection Synchronization Logic
 * 
 * Manages synchronization between the parent workspace initialSiteId prop and
 * the active selectedSiteId state in TasksManager.
 * 
 * Invariants:
 * 1. Synchronize when initialSiteId changes to a new non-empty value different from previous prop.
 * 2. Never overwrite a user's manual site selection when initialSiteId has not changed.
 * 3. Never clear the active site selection when initialSiteId becomes falsy (null, undefined, empty).
 * 4. Only switch to valid sites if the sites list is already loaded; if sites are still loading,
 *    permit the target ID and validate once sites finish loading.
 * 5. Auto-select initialSiteId if valid, else first active site, else first site.
 */

export interface SyncSiteSelectionParams {
  prevInitialSiteId: string | null | undefined;
  currentInitialSiteId: string | null | undefined;
  currentSelectedSiteId: string;
  loadedSites?: Array<{ id: string; status?: string }>;
}

export interface SyncSiteSelectionResult {
  shouldUpdate: boolean;
  nextSelectedSiteId: string;
}

/**
 * Computes whether selectedSiteId should synchronize when initialSiteId prop changes.
 */
export function computeSynchronizedSiteId({
  prevInitialSiteId,
  currentInitialSiteId,
  currentSelectedSiteId,
  loadedSites,
}: SyncSiteSelectionParams): SyncSiteSelectionResult {
  // If the parent prop changed to a new, non-empty ID different from currentSelectedSiteId
  if (
    currentInitialSiteId &&
    currentInitialSiteId !== prevInitialSiteId &&
    currentInitialSiteId !== currentSelectedSiteId
  ) {
    // If sites are already loaded, verify the site exists in loadedSites
    if (!loadedSites || loadedSites.length === 0 || loadedSites.some(s => s.id === currentInitialSiteId)) {
      return {
        shouldUpdate: true,
        nextSelectedSiteId: currentInitialSiteId,
      };
    }
  }

  return {
    shouldUpdate: false,
    nextSelectedSiteId: currentSelectedSiteId,
  };
}

/**
 * Resolves which site should be selected when sites are loaded or re-validated.
 * Preserves the current selection if valid; otherwise prefers initialSiteId,
 * then first active site, then first available site.
 */
export function resolveAutoSelectedSiteId(
  loadedSites: Array<{ id: string; status?: string }>,
  currentSelectedSiteId: string,
  initialSiteId?: string | null
): string {
  if (!loadedSites || loadedSites.length === 0) {
    return currentSelectedSiteId;
  }

  // If already selected and valid in loaded sites, preserve it
  if (currentSelectedSiteId && loadedSites.some(s => s.id === currentSelectedSiteId)) {
    return currentSelectedSiteId;
  }

  // If initialSiteId is specified and present in loaded sites, prefer it
  if (initialSiteId && loadedSites.some(s => s.id === initialSiteId)) {
    return initialSiteId;
  }

  // Fallback: first active site, or first site
  const firstActive = loadedSites.find(s => s.status === 'active');
  return firstActive ? firstActive.id : loadedSites[0].id;
}
