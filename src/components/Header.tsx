import React from 'react';
import { Building, LogOut, Building2, ShieldCheck, KeyRound } from 'lucide-react';
import { AuthSessionState } from '../types/auth.ts';

interface HeaderProps {
  authSession: AuthSessionState | null;
  authMode: 'overview' | 'signin' | 'request-access';
  onSelectMode: (mode: 'overview' | 'signin' | 'request-access') => void;
  onSignOut: () => void;
  isConfigured: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  authSession,
  authMode,
  onSelectMode,
  onSignOut,
}) => {
  return (
    <header className="bg-white border-b border-[#E2E8F0] sticky top-0 z-50 shadow-2xs font-sans">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
        {/* Brand identity with official SITEPOINT logo */}
        <div 
          className="flex items-center space-x-2.5 cursor-pointer group py-1"
          onClick={() => onSelectMode('overview')}
        >
          <img
            src="/assets/logos/sitepoint-circular.png"
            alt="SITEPOINT"
            className="w-8 h-8 object-contain rounded-full shadow-2xs group-hover:scale-105 transition-transform shrink-0"
          />
          <img
            src="/assets/logos/sitepoint-horizontal.png"
            alt="SITEPOINT"
            className="h-7 w-auto max-w-[140px] object-contain shrink-0"
          />
          <span className="text-[#E2E8F0] hidden md:inline">|</span>
          <span className="text-xs text-[#475569] font-semibold hidden md:inline">
            Enterprise Construction SaaS
          </span>
        </div>

        {/* Right side navigation / session state */}
        <div className="flex items-center space-x-3">
          {authSession?.authenticated && authSession.user ? (
            <div className="flex items-center space-x-3">
              {/* Company & Role indicator */}
              <div className="hidden sm:flex items-center space-x-2 text-xs">
                <div className="flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-[#0F172A]">
                  <Building2 className="w-3.5 h-3.5 text-[#475569]" />
                  <span className="font-bold text-[#0F172A]">
                    {authSession.membership?.company?.name || 'Company'}
                  </span>
                </div>
                <div className="flex items-center space-x-1 px-2 py-0.5 rounded-full bg-[#EFF6FF] border border-[#BFDBFE] text-[#475569] font-bold uppercase text-[10px]">
                  <ShieldCheck className="w-3 h-3 text-[#475569]" />
                  <span>{authSession.membership?.role || 'Member'}</span>
                </div>
              </div>

              {/* User Name */}
              <div className="text-right hidden md:block">
                <p className="text-xs font-bold text-[#0F172A] leading-tight">
                  {authSession.user.fullName}
                </p>
                <p className="text-[10px] text-[#475569] font-mono">
                  {authSession.user.loginIdentifier}
                </p>
              </div>

              {/* Sign Out Button */}
              <button
                onClick={onSignOut}
                className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-[#FEF2F2] border border-[#E2E8F0] text-[#B91C1C] text-xs font-semibold transition-colors cursor-pointer"
                title="Sign out of SITEPOINT"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center space-x-2">
              <button
                onClick={() => onSelectMode('overview')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  authMode === 'overview'
                    ? 'bg-[#475569] text-white shadow-2xs font-bold'
                    : 'text-[#475569] hover:text-[#0F172A] hover:bg-[#F8FAFC]'
                }`}
              >
                Overview
              </button>
              <button
                onClick={() => onSelectMode('signin')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  authMode === 'signin'
                    ? 'bg-[#475569] text-white shadow-2xs font-bold'
                    : 'text-[#475569] hover:text-[#0F172A] hover:bg-[#F8FAFC]'
                }`}
              >
                Sign In
              </button>
              <button
                onClick={() => onSelectMode('request-access')}
                className={`inline-flex items-center space-x-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all shadow-2xs cursor-pointer ${
                  authMode === 'request-access'
                    ? 'bg-[#4A5757] text-white'
                    : 'bg-[#0F172A] hover:bg-[#1E293B] text-white'
                }`}
              >
                <KeyRound className="w-3.5 h-3.5 text-white" />
                <span>Request Access</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
