import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { 
  Users, 
  UserPlus, 
  Clock, 
  CheckCircle2, 
  Ban, 
  Copy, 
  Check, 
  AlertCircle, 
  Loader2, 
  RefreshCw, 
  X, 
  Link as LinkIcon, 
  Info 
} from 'lucide-react';
import { InvitationListItem, CreateInvitationResponse } from '../types/auth.ts';
import { getSupabaseClient, getValidAuthToken } from '../lib/supabase.ts';

interface InvitationsManagerProps {
  companySlug: string;
}

export const InvitationsManager: React.FC<InvitationsManagerProps> = ({ companySlug }) => {
  const [invitations, setInvitations] = useState<InvitationListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [assignedRole, setAssignedRole] = useState<'project_manager' | 'site_engineer'>('site_engineer');
  const [identifierPrefix, setIdentifierPrefix] = useState('');
  const [expiresInDays, setExpiresInDays] = useState(7);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createdInvite, setCreatedInvite] = useState<CreateInvitationResponse | null>(null);
  const [copied, setCopied] = useState(false);

  // Action states
  const [revokingId, setRevokingId] = useState<string | null>(null);

  // Helper to get access token from Supabase client
  const getAccessToken = useCallback(async (): Promise<string | null> => {
    return await getValidAuthToken();
  }, []);

  // Fetch invitations
  const fetchInvitations = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getAccessToken();
      if (!token) {
        setError('No active session found.');
        setLoading(false);
        return;
      }

      const res = await fetch('/api/invitations', {
        headers: { Authorization: `Bearer ${token}` },
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to load invitations.');
      }

      setInvitations(data.invitations || []);
    } catch (err: any) {
      setError(err?.message || 'Error loading invitations.');
    } finally {
      setLoading(false);
    }
  }, [getAccessToken]);

  useEffect(() => {
    fetchInvitations();
  }, [fetchInvitations]);

  // Handle invitation creation
  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);

    const cleanPrefix = identifierPrefix.trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '');
    if (cleanPrefix.length < 2) {
      setCreateError('Handle prefix must be at least 2 characters.');
      return;
    }

    setCreating(true);
    try {
      const token = await getAccessToken();
      if (!token) {
        throw new Error('No active session.');
      }

      const res = await fetch('/api/invitations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          assignedRole,
          identifierPrefix: cleanPrefix,
          expiresInDays,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to create invitation.');
      }

      setCreatedInvite(data as CreateInvitationResponse);
      fetchInvitations();
    } catch (err: any) {
      setCreateError(err?.message || 'Network error creating invitation.');
    } finally {
      setCreating(false);
    }
  };

  // Handle invitation revocation
  const handleRevoke = async (id: string) => {
    setRevokingId(id);
    try {
      const token = await getAccessToken();
      if (!token) return;

      const res = await fetch(`/api/invitations/${id}/revoke`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!res.ok) {
        const data = await res.json();
        alert(data.error || 'Failed to revoke invitation.');
      } else {
        fetchInvitations();
      }
    } catch (err: any) {
      alert(err?.message || 'Network error revoking invitation.');
    } finally {
      setRevokingId(null);
    }
  };

  const handleCopyLink = (link: string) => {
    navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const resetModal = () => {
    setIsModalOpen(false);
    setCreatedInvite(null);
    setCreateError(null);
    setIdentifierPrefix('');
    setAssignedRole('site_engineer');
  };

  // Live identifier preview (short <handle>@<company>.app format)
  const previewIdentifier = useMemo(() => {
    const p = identifierPrefix.trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '') || 'handle';
    const cleanedSlug = (companySlug || 'company')
      .toLowerCase()
      .replace(/-(pvt-ltd|private-limited|limited|ltd|llp|inc|corp)$/i, '')
      .replace(/-(construction|constructions|builders|infra|projects|enterprises)$/i, '')
      .replace(/-+$/, '');
    const shortSlug = (cleanedSlug || (companySlug || 'company').toLowerCase()).slice(0, 14).replace(/-+$/, '') || 'co';
    return `${p}@${shortSlug}.app`;
  }, [identifierPrefix, companySlug]);

  const stats = useMemo(() => {
    const total = invitations.length;
    const now = new Date();
    const pending = invitations.filter(i => i.status === 'pending' && new Date(i.expiresAt) > now).length;
    const accepted = invitations.filter(i => i.status === 'accepted').length;
    const expired = invitations.filter(i => i.status === 'expired' || (i.status === 'pending' && new Date(i.expiresAt) <= now)).length;
    const revoked = invitations.filter(i => i.status === 'revoked').length;
    return { total, pending, accepted, expired, revoked };
  }, [invitations]);

  return (
    <div className="space-y-5">
      {/* Header & Action Button */}
      <div className="bg-white border border-slate-200/90 rounded-lg p-4 sm:p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight flex items-center space-x-2">
            <Users className="w-5 h-5 text-amber-500" />
            <span>Team Invitations & Access Control</span>
          </h2>
          <p className="text-xs text-slate-500 mt-1 max-w-xl leading-relaxed">
            Issue single-use cryptographic invitation links to securely onboard Project Managers and Site Engineers.
          </p>
        </div>

        <div className="flex items-center space-x-2 shrink-0">
          <button
            onClick={() => fetchInvitations()}
            disabled={loading}
            className="p-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 transition-colors disabled:opacity-50 shadow-2xs cursor-pointer"
            title="Refresh invitations"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-amber-500' : ''}`} />
          </button>
          <button
            onClick={() => {
              setCreatedInvite(null);
              setIsModalOpen(true);
            }}
            className="inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs shadow-xs transition-colors cursor-pointer"
          >
            <UserPlus className="w-4 h-4 stroke-[2.5]" />
            <span>Invite Team Member</span>
          </button>
        </div>
      </div>

      {/* Summary KPI Badges */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-3 rounded-lg border border-amber-200 bg-amber-50/50 shadow-2xs">
          <span className="text-[10px] font-bold text-amber-800 block uppercase tracking-wider">Pending</span>
          <span className="text-xl font-extrabold text-amber-900 mt-0.5 block">{stats.pending}</span>
        </div>
        <div className="p-3 rounded-lg border border-emerald-200 bg-emerald-50/50 shadow-2xs">
          <span className="text-[10px] font-bold text-emerald-700 block uppercase tracking-wider">Accepted</span>
          <span className="text-xl font-extrabold text-emerald-800 mt-0.5 block">{stats.accepted}</span>
        </div>
        <div className="p-3 rounded-lg border border-slate-200/90 bg-white shadow-2xs">
          <span className="text-[10px] font-bold text-slate-500 block uppercase tracking-wider">Expired</span>
          <span className="text-xl font-extrabold text-slate-700 mt-0.5 block">{stats.expired}</span>
        </div>
        <div className="p-3 rounded-lg border border-slate-200/90 bg-white shadow-2xs">
          <span className="text-[10px] font-bold text-slate-500 block uppercase tracking-wider">Revoked</span>
          <span className="text-xl font-extrabold text-slate-700 mt-0.5 block">{stats.revoked}</span>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center space-x-2 shadow-2xs">
          <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
          <span className="font-medium">{error}</span>
        </div>
      )}

      {/* Invitations List Table */}
      <div className="bg-white border border-slate-200/90 rounded-lg overflow-hidden shadow-xs">
        {loading && invitations.length === 0 ? (
          <div className="py-12 text-center text-slate-500 text-xs">
            <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-amber-500" />
            <span className="font-medium">Loading organization invitations...</span>
          </div>
        ) : invitations.length === 0 ? (
          <div className="py-12 text-center p-6 space-y-2">
            <Users className="w-8 h-8 text-slate-300 mx-auto" />
            <h3 className="text-sm font-bold text-slate-800">No invitations created yet</h3>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              Click "Invite Team Member" above to generate your first single-use invitation token for an engineer or manager.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200/80 text-slate-500 uppercase text-[10px] tracking-wider font-bold">
                  <th className="py-3 px-4">Assigned Login Identifier</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Expires At</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invitations.map((inv) => {
                  const isPending = inv.status === 'pending';
                  const isExpired = inv.status === 'expired' || new Date(inv.expiresAt) <= new Date();

                  return (
                    <tr key={inv.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 font-mono text-slate-800 font-semibold">
                        {inv.loginIdentifier}
                      </td>
                      <td className="py-3 px-4">
                        <span className={`inline-flex px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                          inv.assignedRole === 'project_manager'
                            ? 'bg-sky-50 text-sky-800 border border-sky-200'
                            : 'bg-amber-50 text-amber-800 border border-amber-200'
                        }`}>
                          {inv.assignedRole === 'project_manager' ? 'Project Manager' : 'Site Engineer'}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span className={`inline-flex items-center space-x-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                          inv.status === 'accepted' ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' :
                          inv.status === 'revoked' ? 'bg-rose-50 text-rose-800 border border-rose-200' :
                          isExpired ? 'bg-slate-100 text-slate-600 border border-slate-200' :
                          'bg-amber-50 text-amber-800 border border-amber-200'
                        }`}>
                          {inv.status === 'accepted' ? <CheckCircle2 className="w-3 h-3 text-emerald-600" /> :
                           inv.status === 'revoked' ? <Ban className="w-3 h-3 text-rose-600" /> :
                           isExpired ? <Clock className="w-3 h-3 text-slate-400" /> :
                           <Clock className="w-3 h-3 text-amber-600" />}
                          <span>{isExpired && isPending ? 'Expired' : inv.status}</span>
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-500 text-xs">
                        {new Date(inv.expiresAt).toLocaleDateString()} {new Date(inv.expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {isPending && !isExpired && (
                          <button
                            onClick={() => handleRevoke(inv.id)}
                            disabled={revokingId === inv.id}
                            className="px-2.5 py-1 rounded-lg bg-white hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 border border-slate-200 text-slate-600 text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer shadow-2xs"
                          >
                            {revokingId === inv.id ? 'Revoking...' : 'Revoke'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create Invitation Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
          <div className="bg-white rounded-lg shadow-xl border border-slate-200 max-w-md w-full p-6 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center space-x-2">
                <UserPlus className="w-4 h-4 text-amber-600" />
                <span>Invite Team Member</span>
              </h3>
              <button
                onClick={resetModal}
                className="p-1 rounded-md text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {createdInvite ? (
              // Success Display showing copyable invite link
              <div className="space-y-4">
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 text-xs flex items-start space-x-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold">Invitation Created Successfully</span>
                    <p className="text-[11px] text-emerald-700 mt-0.5">
                      Send this single-use link to the invitee. The token is stored as a SHA-256 hash in the database.
                    </p>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                    Single-Use Invitation Link
                  </label>
                  <div className="flex items-center space-x-2">
                    <input
                      type="text"
                      readOnly
                      value={createdInvite.inviteLink}
                      className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 font-mono text-xs text-slate-800 select-all"
                    />
                    <button
                      type="button"
                      onClick={() => handleCopyLink(createdInvite.inviteLink)}
                      className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center space-x-1 transition-colors flex-shrink-0"
                    >
                      {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copied ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                </div>

                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-1">
                  <div className="flex justify-between text-slate-600">
                    <span>Assigned Role:</span>
                    <span className="font-semibold uppercase">{createdInvite.invitation.assignedRole}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Assigned Identifier:</span>
                    <span className="font-mono font-medium">{createdInvite.invitation.loginIdentifier}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Expires In:</span>
                    <span>{new Date(createdInvite.invitation.expiresAt).toLocaleDateString()}</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={resetModal}
                  className="w-full py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors"
                >
                  Done
                </button>
              </div>
            ) : (
              // Creation Form
              <form onSubmit={handleCreate} className="space-y-4">
                {createError && (
                  <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs flex items-center space-x-2">
                    <AlertCircle className="w-4 h-4 text-red-500 flex-shrink-0" />
                    <span>{createError}</span>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Assigned Role
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setAssignedRole('site_engineer')}
                      className={`p-2.5 rounded-lg border text-xs font-semibold text-center transition-all ${
                        assignedRole === 'site_engineer'
                          ? 'border-amber-500 bg-amber-50/50 text-amber-900 ring-2 ring-amber-500/20'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                      }`}
                    >
                      Site Engineer
                      <span className="block text-[10px] font-normal text-slate-500 mt-0.5">Field execution</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setAssignedRole('project_manager')}
                      className={`p-2.5 rounded-lg border text-xs font-semibold text-center transition-all ${
                        assignedRole === 'project_manager'
                          ? 'border-sky-500 bg-sky-50/50 text-sky-900 ring-2 ring-sky-500/20'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                      }`}
                    >
                      Project Manager
                      <span className="block text-[10px] font-normal text-slate-500 mt-0.5">Project oversight</span>
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Identifier Handle Prefix
                  </label>
                  <input
                    type="text"
                    value={identifierPrefix}
                    onChange={(e) => setIdentifierPrefix(e.target.value)}
                    placeholder="e.g. alex.turner or eng-site-1"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 font-mono"
                    required
                  />
                </div>

                {/* Live Preview */}
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                  <div className="flex items-center space-x-1 text-slate-500 text-[11px] mb-0.5">
                    <Info className="w-3 h-3" />
                    <span>Generated Login Identifier:</span>
                  </div>
                  <span className="font-mono text-slate-800 font-semibold break-all text-[11px]">
                    {previewIdentifier}
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Expiration Period
                  </label>
                  <select
                    value={expiresInDays}
                    onChange={(e) => setExpiresInDays(parseInt(e.target.value, 10))}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 bg-white"
                  >
                    <option value={1}>1 Day (24 hours)</option>
                    <option value={3}>3 Days</option>
                    <option value={7}>7 Days (Standard)</option>
                    <option value={14}>14 Days</option>
                  </select>
                </div>

                <div className="pt-2 flex items-center justify-end space-x-2">
                  <button
                    type="button"
                    onClick={resetModal}
                    className="px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={creating}
                    className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold shadow-xs transition-colors disabled:opacity-50 flex items-center space-x-1.5"
                  >
                    {creating ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Generating Token...</span>
                      </>
                    ) : (
                      <>
                        <LinkIcon className="w-3.5 h-3.5" />
                        <span>Generate Invitation</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
