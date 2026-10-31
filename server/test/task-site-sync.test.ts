/**
 * SITEPOINT — Task Site Selection Synchronization Tests
 * Phase: 4C (Task Management Frontend Integration)
 * 
 * Verifies:
 * 1. Initial site selection resolves initialSiteId when present in loaded sites.
 * 2. Auto-selection falls back to first active site if initialSiteId is null or not in list.
 * 3. Auto-selection falls back to first site if no active site exists.
 * 4. Auto-selection preserves already-selected site if valid in loaded sites.
 * 5. Parent changing initialSiteId from site-1 to site-2 updates selectedSiteId to site-2.
 * 6. User manual selection of site-custom is PRESERVED when parent re-renders with unchanged initialSiteId.
 * 7. Parent setting initialSiteId to null/undefined/empty string does NOT clear active selection.
 * 8. Parent setting initialSiteId back after null correctly synchronizes to the target site.
 * 9. Invalid site ID from parent is rejected when loaded sites are known.
 * 10. If sites are still loading, target site is accepted and validated upon site fetch completion.
 * 11. Component lifecycle simulation: mount -> manual switch -> parent re-render -> prop change.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { 
  computeSynchronizedSiteId, 
  resolveAutoSelectedSiteId 
} from '../../src/lib/task-site-sync.ts';

test('SITEPOINT Phase 4C: Task Site Selection Synchronization Suite', async (t) => {
  const mockSites = [
    { id: 'site-alpha', name: 'Alpha Site', status: 'active' },
    { id: 'site-beta', name: 'Beta Site', status: 'active' },
    { id: 'site-gamma-archived', name: 'Gamma Site', status: 'archived' }
  ];

  await t.test('1. resolveAutoSelectedSiteId prefers initialSiteId when present in loaded sites', () => {
    const selected = resolveAutoSelectedSiteId(mockSites, '', 'site-beta');
    assert.equal(selected, 'site-beta');
  });

  await t.test('2. resolveAutoSelectedSiteId falls back to first active site if initialSiteId is null or invalid', () => {
    const selectedNull = resolveAutoSelectedSiteId(mockSites, '', null);
    assert.equal(selectedNull, 'site-alpha');

    const selectedInvalid = resolveAutoSelectedSiteId(mockSites, '', 'non-existent-site');
    assert.equal(selectedInvalid, 'site-alpha');
  });

  await t.test('3. resolveAutoSelectedSiteId falls back to first site if no active sites exist', () => {
    const allArchived = [
      { id: 'archived-1', name: 'Old 1', status: 'archived' },
      { id: 'archived-2', name: 'Old 2', status: 'archived' }
    ];
    const selected = resolveAutoSelectedSiteId(allArchived, '', null);
    assert.equal(selected, 'archived-1');
  });

  await t.test('4. resolveAutoSelectedSiteId preserves existing selection if valid in loaded sites', () => {
    // Current selection is site-beta; initialSiteId prop was site-alpha
    const selected = resolveAutoSelectedSiteId(mockSites, 'site-beta', 'site-alpha');
    assert.equal(selected, 'site-beta', 'Must not overwrite existing valid site selection');
  });

  await t.test('5. computeSynchronizedSiteId updates when parent changes initialSiteId while component is mounted', () => {
    const result = computeSynchronizedSiteId({
      prevInitialSiteId: 'site-alpha',
      currentInitialSiteId: 'site-beta',
      currentSelectedSiteId: 'site-alpha',
      loadedSites: mockSites,
    });

    assert.equal(result.shouldUpdate, true);
    assert.equal(result.nextSelectedSiteId, 'site-beta');
  });

  await t.test('6. Invariant: User manual selection is preserved when parent re-renders with UNCHANGED initialSiteId', () => {
    // User selected site-beta manually. Parent re-renders, but initialSiteId remains site-alpha.
    const result = computeSynchronizedSiteId({
      prevInitialSiteId: 'site-alpha',
      currentInitialSiteId: 'site-alpha',
      currentSelectedSiteId: 'site-beta',
      loadedSites: mockSites,
    });

    assert.equal(result.shouldUpdate, false);
    assert.equal(result.nextSelectedSiteId, 'site-beta', 'Must never clobber manual selection when initialSiteId has not changed');
  });

  await t.test('7. Invariant: Parent setting initialSiteId to null/undefined/empty string does NOT clear active selection', () => {
    const resultNull = computeSynchronizedSiteId({
      prevInitialSiteId: 'site-alpha',
      currentInitialSiteId: null,
      currentSelectedSiteId: 'site-beta',
      loadedSites: mockSites,
    });
    assert.equal(resultNull.shouldUpdate, false);
    assert.equal(resultNull.nextSelectedSiteId, 'site-beta');

    const resultEmpty = computeSynchronizedSiteId({
      prevInitialSiteId: 'site-alpha',
      currentInitialSiteId: '',
      currentSelectedSiteId: 'site-beta',
      loadedSites: mockSites,
    });
    assert.equal(resultEmpty.shouldUpdate, false);
    assert.equal(resultEmpty.nextSelectedSiteId, 'site-beta');
  });

  await t.test('8. Parent setting initialSiteId after null correctly synchronizes to the new site', () => {
    // Step 1: prop was null, now changed to site-beta
    const result = computeSynchronizedSiteId({
      prevInitialSiteId: null,
      currentInitialSiteId: 'site-beta',
      currentSelectedSiteId: 'site-alpha',
      loadedSites: mockSites,
    });
    assert.equal(result.shouldUpdate, true);
    assert.equal(result.nextSelectedSiteId, 'site-beta');
  });

  await t.test('9. Invalid site ID from parent is rejected when loaded sites are known', () => {
    const result = computeSynchronizedSiteId({
      prevInitialSiteId: 'site-alpha',
      currentInitialSiteId: 'non-existent-site',
      currentSelectedSiteId: 'site-alpha',
      loadedSites: mockSites,
    });

    assert.equal(result.shouldUpdate, false, 'Must reject synchronizing to a site not in user sites');
    assert.equal(result.nextSelectedSiteId, 'site-alpha');
  });

  await t.test('10. If sites are still loading (loadedSites empty), synchronization permits target site', () => {
    const result = computeSynchronizedSiteId({
      prevInitialSiteId: null,
      currentInitialSiteId: 'site-pending',
      currentSelectedSiteId: '',
      loadedSites: [],
    });

    assert.equal(result.shouldUpdate, true);
    assert.equal(result.nextSelectedSiteId, 'site-pending');
  });

  await t.test('11. Lifecycle simulation: mount -> manual switch -> parent re-render -> prop change -> clear -> re-select', () => {
    // State simulation of TasksManager
    let initialSiteIdProp: string | null = 'site-alpha';
    let prevInitialSiteIdRef: string | null = initialSiteIdProp;
    let selectedSiteId = resolveAutoSelectedSiteId(mockSites, initialSiteIdProp, initialSiteIdProp);
    assert.equal(selectedSiteId, 'site-alpha');

    // 1. User manually switches dropdown to site-beta
    selectedSiteId = 'site-beta';
    assert.equal(selectedSiteId, 'site-beta');

    // 2. Parent re-renders with unchanged initialSiteIdProp = 'site-alpha'
    let syncResult = computeSynchronizedSiteId({
      prevInitialSiteId: prevInitialSiteIdRef,
      currentInitialSiteId: initialSiteIdProp,
      currentSelectedSiteId: selectedSiteId,
      loadedSites: mockSites,
    });
    if (initialSiteIdProp !== prevInitialSiteIdRef) {
      prevInitialSiteIdRef = initialSiteIdProp;
    }
    if (syncResult.shouldUpdate) {
      selectedSiteId = syncResult.nextSelectedSiteId;
    }
    assert.equal(selectedSiteId, 'site-beta', 'User manual selection must be preserved across parent re-renders');

    // 3. User clicks "View Tasks" for Gamma on Sites page -> parent updates prop to 'site-gamma-archived'
    initialSiteIdProp = 'site-gamma-archived';
    syncResult = computeSynchronizedSiteId({
      prevInitialSiteId: prevInitialSiteIdRef,
      currentInitialSiteId: initialSiteIdProp,
      currentSelectedSiteId: selectedSiteId,
      loadedSites: mockSites,
    });
    if (initialSiteIdProp !== prevInitialSiteIdRef) {
      prevInitialSiteIdRef = initialSiteIdProp;
    }
    if (syncResult.shouldUpdate) {
      selectedSiteId = syncResult.nextSelectedSiteId;
    }
    assert.equal(selectedSiteId, 'site-gamma-archived', 'Must synchronize to new site from parent');
    assert.equal(prevInitialSiteIdRef, 'site-gamma-archived');

    // 4. Parent navigates away or clears prop to null
    initialSiteIdProp = null;
    syncResult = computeSynchronizedSiteId({
      prevInitialSiteId: prevInitialSiteIdRef,
      currentInitialSiteId: initialSiteIdProp,
      currentSelectedSiteId: selectedSiteId,
      loadedSites: mockSites,
    });
    if (initialSiteIdProp !== prevInitialSiteIdRef) {
      prevInitialSiteIdRef = initialSiteIdProp;
    }
    if (syncResult.shouldUpdate) {
      selectedSiteId = syncResult.nextSelectedSiteId;
    }
    assert.equal(selectedSiteId, 'site-gamma-archived', 'Clearing prop must not clear user selection');
    assert.equal(prevInitialSiteIdRef, null);

    // 5. Parent sets prop to 'site-alpha' again
    initialSiteIdProp = 'site-alpha';
    syncResult = computeSynchronizedSiteId({
      prevInitialSiteId: prevInitialSiteIdRef,
      currentInitialSiteId: initialSiteIdProp,
      currentSelectedSiteId: selectedSiteId,
      loadedSites: mockSites,
    });
    if (initialSiteIdProp !== prevInitialSiteIdRef) {
      prevInitialSiteIdRef = initialSiteIdProp;
    }
    if (syncResult.shouldUpdate) {
      selectedSiteId = syncResult.nextSelectedSiteId;
    }
    assert.equal(selectedSiteId, 'site-alpha', 'Must synchronize when prop is set again');
    assert.equal(prevInitialSiteIdRef, 'site-alpha');
  });
});
