import React, { useState } from 'react';
import { 
  Building2, 
  ShieldCheck, 
  User, 
  KeyRound, 
  CheckCircle2, 
  RefreshCw, 
  Lock,
  HardHat,
  ClipboardList,
  Building,
  UserPlus
} from 'lucide-react';
import { AuthSessionState } from '../types/auth.ts';
import { InvitationsManager } from './InvitationsManager.tsx';
import { SitesManager } from './SitesManager.tsx';

interface AuthenticatedWorkspaceProps {
  authSession: AuthSessionState;
  onRefresh: () => Promise<void>;
  onSignOut: () => void;
}

export const AuthenticatedWorkspace: React.FC<AuthenticatedWorkspaceProps> = ({
  authSession,
  onRefresh,
  onSignOut,
}) => {
  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState<'sites' | 'invitations'>('sites');

  const handleManualRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const company = authSession.membership?.company;
  const user = authSession.user;
  const role = authSession.membership?.role;
  const isBoss = role === 'boss';

  const roleTitle = role === 'boss' 
    ? 'Company Executive' 
    : role === 'project_manager' 
    ? 'Project Manager' 
    : 'Site Engineer';

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="bg-slate-900 text-white rounded-xl p-6 sm:p-8 border border-slate-800 shadow-sm relative overflow-hidden">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-semibold mb-3">
              <ShieldCheck className="w-3.5 h-3.5 text-amber-400" />
              <span>Workspace Active · Phase 3A Foundation</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white mb-2">
              {company?.name || 'Company Workspace'}
            </h1>
            <p className="text-slate-300 text-xs sm:text-sm">
              Organization slug: <span className="font-mono text-amber-300 font-semibold">{company?.slug || 'unknown'}</span> · Logged in as <span className="font-semibold text-white">{user?.fullName}</span> ({roleTitle})
            </p>
          </div>

          <div className="flex items-center space-x-2">
            <button
              onClick={handleManualRefresh}
              disabled={refreshing}
              className="inline-flex items-center space-x-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-medium transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>Verify Session</span>
            </button>
            <button
              onClick={onSignOut}
              className="inline-flex items-center space-x-1.5 px-3 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-colors"
            >
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Details Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* User & Role Credentials Card */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center space-x-2">
              <User className="w-4 h-4 text-slate-600" />
              <span>Active Identity & Credentials</span>
            </h2>
            <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold uppercase">
              Authenticated
            </span>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <span className="text-slate-400 text-[11px] block">Full Name:</span>
              <span className="font-bold text-slate-800 text-sm">{user?.fullName}</span>
            </div>

            <div>
              <span className="text-slate-400 text-[11px] block">Synthetic Login Identifier:</span>
              <span className="font-mono text-slate-900 bg-slate-50 px-2 py-1 rounded border border-slate-200 text-xs block break-all select-all">
                {user?.loginIdentifier}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <div>
                <span className="text-slate-400 text-[11px] block">Assigned Role:</span>
                <span className={`inline-flex items-center space-x-1 font-bold px-2 py-0.5 rounded border text-xs mt-0.5 ${
                  role === 'boss'
                    ? 'text-amber-800 bg-amber-50 border-amber-200'
                    : role === 'project_manager'
                    ? 'text-sky-800 bg-sky-50 border-sky-200'
                    : 'text-emerald-800 bg-emerald-50 border-emerald-200'
                }`}>
                  <KeyRound className="w-3 h-3" />
                  <span className="uppercase">{role || 'member'}</span>
                </span>
              </div>
              <div>
                <span className="text-slate-400 text-[11px] block">Membership Status:</span>
                <span className="inline-flex items-center space-x-1 text-emerald-800 font-bold bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 text-xs mt-0.5">
                  <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                  <span className="capitalize">{authSession.membership?.status || 'active'}</span>
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Security & Multi-Tenancy Architecture Card */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center space-x-2">
              <Lock className="w-4 h-4 text-slate-600" />
              <span>Multi-Tenant Security Controls</span>
            </h2>
            <span className="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold uppercase">
              Phase 2D Ready
            </span>
          </div>

          <div className="space-y-2.5 text-xs text-slate-600">
            <div className="flex items-start space-x-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold text-slate-900">Cryptographic Single-Use Invitations</span>
                <p className="text-[11px] text-slate-500">256-bit CSPRNG tokens with SHA-256 hash storage and atomic database acceptance.</p>
              </div>
            </div>

            <div className="flex items-start space-x-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold text-slate-900">Role-Escalation Barrier</span>
                <p className="text-[11px] text-slate-500">Invitations and RLS policies restrict membership additions strictly to PM and SE roles.</p>
              </div>
            </div>

            <div className="flex items-start space-x-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold text-slate-900">Tenant Isolation & Audit Trails</span>
                <p className="text-[11px] text-slate-500">All invitation events, site lifecycle changes, and revocations are immutably logged with actor IDs.</p>
              </div>
            </div>

            <div className="flex items-start space-x-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold text-slate-900">Construction Sites Foundation (Phase 3A)</span>
                <p className="text-[11px] text-slate-500">Strict unique site codes, immutable tenant assignment, and soft-delete archive protection.</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Role-Specific Workspace Section */}
      {isBoss ? (
        <div className="space-y-4">
          {/* Boss Navigation Tabs */}
          <div className="flex items-center space-x-2 border-b border-slate-200 pb-2">
            <button
              onClick={() => setActiveTab('sites')}
              className={`inline-flex items-center space-x-2 px-4 py-2 rounded-lg text-xs font-bold transition-all ${
                activeTab === 'sites'
                  ? 'bg-slate-900 text-amber-300 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <Building className="w-4 h-4" />
              <span>Construction Sites</span>
            </button>
            <button
              onClick={() => setActiveTab('invitations')}
              className={`inline-flex items-center space-x-2 px-4 py-2 rounded-lg text-xs font-bold transition-all ${
                activeTab === 'invitations'
                  ? 'bg-slate-900 text-amber-300 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <UserPlus className="w-4 h-4" />
              <span>Team Invitations</span>
            </button>
          </div>

          {activeTab === 'sites' ? (
            <SitesManager 
              userRole="boss" 
              companyName={company?.name || 'Company'} 
            />
          ) : (
            <InvitationsManager 
              companySlug={company?.slug || 'company'} 
            />
          )}
        </div>
      ) : role === 'project_manager' ? (
        // Project Manager Workspace
        <div className="space-y-4">
          <SitesManager 
            userRole="project_manager" 
            companyName={company?.name || 'Company'} 
          />
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
            <div className="flex items-start space-x-3">
              <div className="w-8 h-8 rounded-lg bg-sky-50 border border-sky-200 flex items-center justify-center text-sky-600 flex-shrink-0">
                <ClipboardList className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-bold text-slate-900">Project Coordination Workspace Active</h3>
                <p className="text-xs text-slate-600 leading-relaxed mt-1">
                  You are enrolled as an active Project Manager in {company?.name}. In Phase 3B, project creation, site assignments, cross-site scheduling, and task management will be available here.
                </p>
              </div>
            </div>
          </div>
        </div>
      ) : (
        // Site Engineer Workspace
        <div className="space-y-4">
          <SitesManager 
            userRole="site_engineer" 
            companyName={company?.name || 'Company'} 
          />
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
            <div className="flex items-start space-x-3">
              <div className="w-8 h-8 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 flex-shrink-0">
                <HardHat className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-bold text-slate-900">Field Execution Workspace Active</h3>
                <p className="text-xs text-slate-600 leading-relaxed mt-1">
                  You are enrolled as an active Site Engineer in {company?.name}. In Phase 3B, daily shift reporting, site task updates, and snag tracking will be accessible here.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
