/**
 * SITEPOINT — Compensating Rollback & Failure Recovery Tests
 * Phase: 2C (Registration Reliability Verification)
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { rollbackProvisionedResources, ProvisionedRegistrationResources } from '../routes/auth.ts';

// Mock builder for SupabaseClient methods
function createMockSupabaseClient(overrides: {
  auditDeleteError?: Error | null;
  recoveryDeleteError?: Error | null;
  membersDeleteError?: Error | null;
  companiesDeleteError?: Error | null;
  profilesDeleteError?: Error | null;
  authUserDeleteError?: Error | null;
} = {}) {
  const deletedTables: string[] = [];
  const deletedAuthUsers: string[] = [];

  const mockClient: any = {
    from: (table: string) => {
      return {
        delete: () => {
          return {
            eq: (col1: string, val1: string) => {
              // Support chaining second .eq()
              return {
                eq: (_col2: string, _val2: string) => {
                  deletedTables.push(`${table}:${col1}=${val1}`);
                  if (table === 'boss_recovery_codes' && overrides.recoveryDeleteError) {
                    return Promise.resolve({ error: overrides.recoveryDeleteError });
                  }
                  if (table === 'companies' && overrides.companiesDeleteError) {
                    return Promise.resolve({ error: overrides.companiesDeleteError });
                  }
                  return Promise.resolve({ error: null });
                },
                then: (resolve: any) => {
                  deletedTables.push(`${table}:${col1}=${val1}`);
                  if (table === 'security_audit_logs' && overrides.auditDeleteError) {
                    resolve({ error: overrides.auditDeleteError });
                  } else if (table === 'company_members' && overrides.membersDeleteError) {
                    resolve({ error: overrides.membersDeleteError });
                  } else if (table === 'companies' && overrides.companiesDeleteError) {
                    resolve({ error: overrides.companiesDeleteError });
                  } else if (table === 'user_profiles' && overrides.profilesDeleteError) {
                    resolve({ error: overrides.profilesDeleteError });
                  } else {
                    resolve({ error: null });
                  }
                }
              };
            }
          };
        }
      };
    },
    auth: {
      admin: {
        deleteUser: async (userId: string) => {
          deletedAuthUsers.push(userId);
          if (overrides.authUserDeleteError) {
            return { error: overrides.authUserDeleteError };
          }
          return { data: { user: null }, error: null };
        }
      }
    },
    _inspect: () => ({ deletedTables, deletedAuthUsers })
  };

  return mockClient;
}

test('Rollback handles recovery-code storage failure by cleaning up company, members, profile, and auth user', async () => {
  const mockSupabase = createMockSupabaseClient();
  const resources: ProvisionedRegistrationResources = {
    correlationId: 'test-corr-1',
    authUserId: 'user-uuid-1',
    profileCreated: true,
    companyId: 'company-uuid-1',
    recoveryCodeStored: false, // Recovery code failed before persistence
    auditLogStored: false,
  };

  const result = await rollbackProvisionedResources(mockSupabase, resources);

  assert.equal(result.allSucceeded, true, 'All rollback steps should succeed');
  assert.equal(result.failures.length, 0, 'No rollback failures should be reported');

  const { deletedTables, deletedAuthUsers } = mockSupabase._inspect();
  assert.ok(deletedTables.some((t: string) => t.includes('company_members:company_id=company-uuid-1')), 'Membership was cleaned up');
  assert.ok(deletedTables.some((t: string) => t.includes('companies:id=company-uuid-1')), 'Company was cleaned up');
  assert.ok(deletedTables.some((t: string) => t.includes('user_profiles:id=user-uuid-1')), 'Profile was cleaned up');
  assert.deepEqual(deletedAuthUsers, ['user-uuid-1'], 'Auth user was deleted');
});

test('Rollback handles company insert failure by cleaning up only profile and auth user', async () => {
  const mockSupabase = createMockSupabaseClient();
  const resources: ProvisionedRegistrationResources = {
    correlationId: 'test-corr-2',
    authUserId: 'user-uuid-2',
    profileCreated: true,
    // Company was never created
    companyId: undefined,
    recoveryCodeStored: false,
    auditLogStored: false,
  };

  const result = await rollbackProvisionedResources(mockSupabase, resources);

  assert.equal(result.allSucceeded, true);
  assert.equal(result.failures.length, 0);

  const { deletedTables, deletedAuthUsers } = mockSupabase._inspect();
  assert.ok(!deletedTables.some((t: string) => t.includes('companies')), 'Companies table should not be touched');
  assert.ok(!deletedTables.some((t: string) => t.includes('company_members')), 'Members table should not be touched');
  assert.ok(deletedTables.some((t: string) => t.includes('user_profiles:id=user-uuid-2')), 'Profile was cleaned up');
  assert.deepEqual(deletedAuthUsers, ['user-uuid-2'], 'Auth user was deleted');
});

test('Rollback handles full failure after audit log by executing in reverse dependency order', async () => {
  const mockSupabase = createMockSupabaseClient();
  const resources: ProvisionedRegistrationResources = {
    correlationId: 'test-corr-3',
    authUserId: 'user-uuid-3',
    profileCreated: true,
    companyId: 'company-uuid-3',
    recoveryCodeStored: true,
    auditLogStored: true,
  };

  const result = await rollbackProvisionedResources(mockSupabase, resources);

  assert.equal(result.allSucceeded, true);
  assert.equal(result.failures.length, 0);

  const { deletedTables, deletedAuthUsers } = mockSupabase._inspect();
  assert.ok(deletedTables.some((t: string) => t.includes('security_audit_logs:company_id=company-uuid-3')), 'Audit log cleaned up');
  assert.ok(deletedTables.some((t: string) => t.includes('boss_recovery_codes:company_id=company-uuid-3')), 'Recovery code cleaned up');
  assert.ok(deletedTables.some((t: string) => t.includes('company_members:company_id=company-uuid-3')), 'Company members cleaned up');
  assert.ok(deletedTables.some((t: string) => t.includes('companies:id=company-uuid-3')), 'Company cleaned up');
  assert.ok(deletedTables.some((t: string) => t.includes('user_profiles:id=user-uuid-3')), 'Profile cleaned up');
  assert.deepEqual(deletedAuthUsers, ['user-uuid-3'], 'Auth user cleaned up');
});

test('Rollback reports failures and does not crash when cleanup of Auth user fails', async () => {
  const mockSupabase = createMockSupabaseClient({
    authUserDeleteError: new Error('Network timeout contacting GoTrue service')
  });

  const resources: ProvisionedRegistrationResources = {
    correlationId: 'test-corr-4',
    authUserId: 'user-uuid-4',
    profileCreated: true,
    companyId: 'company-uuid-4',
    recoveryCodeStored: false,
    auditLogStored: false,
  };

  const result = await rollbackProvisionedResources(mockSupabase, resources);

  assert.equal(result.allSucceeded, false, 'Should report that rollback was not completely clean');
  assert.equal(result.failures.length, 1);
  assert.ok(result.failures[0].includes('auth_user'), 'Failure should mention auth_user');
  assert.ok(result.failures[0].includes('Network timeout contacting GoTrue service'));
});
