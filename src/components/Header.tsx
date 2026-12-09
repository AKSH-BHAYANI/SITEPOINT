import React from 'react';
import { Building, LogOut, Building2, ShieldCheck, KeyRound } from 'lucide-react';
import { AuthSessionState } from '../types/auth.ts';
import { ThemeToggle } from '../contexts/ThemeContext.tsx';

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
    <header className="bg-white border-b border-[#EAECEF] sticky top-0 z-50 shadow-2xs font-sans">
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
          <span className="text-[#EAECEF] hidden md:inline">|</span>
          <span className="text-xs text-[#6B7280] font-semibold hidden md:inline">
            Enterprise Construction SaaS
          </span>
        </div>

        {/* Right side navigation / session state */}
        <div className="flex items-center space-x-2 sm:space-x-3">
          <ThemeToggle />
          {authSession?.authenticated && authSession.user ? (
            <div className="flex items-center space-x-3">
              {/* Company & Role indicator */}
              <div className="hidden sm:flex items-center space-x-2 text-xs">
                <div className="flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-[#F6F7F9] border border-[#EAECEF] text-[#111827]">
                  <Building2 className="w-3.5 h-3.5 text-[#6B7280]" />
                  <span className="font-bold text-[#111827]">
                    {authSession.membership?.company?.name || 'Company'}
                  </span>
                </div>
                <div className="flex items-center space-x-1 px-2 py-0.5 rounded-full bg-[#EEF2FF] border border-[#C7D2FE] text-[#6B7280] font-bold uppercase text-[10px]">
                  <ShieldCheck className="w-3 h-3 text-[#6B7280]" />
                  <span>{authSession.membership?.role || 'Member'}</span>
                </div>
              </div>

              {/* User Name */}
              <div className="text-right hidden md:block">
                <p className="text-xs font-bold text-[#111827] leading-tight">
                  {authSession.user.fullName}
                </p>
                <p className="text-[10px] text-[#6B7280] font-mono">
                  {authSession.user.loginIdentifier}
                </p>
              </div>

              {/* Sign Out Button */}
              <button
                onClick={onSignOut}
                className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-[#FEF2F2] border border-[#EAECEF] text-[#B91C1C] text-xs font-semibold transition-colors cursor-pointer"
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
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  authMode === 'overview'
                    ? 'bg-[#F3F4F6] text-[#111827] font-semibold'
                    : 'text-[#6B7280] hover:text-[#111827] hover:bg-[#F6F7F9]'
                }`}
              >
                Overview
              </button>
              <button
                onClick={() => onSelectMode('signin')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  authMode === 'signin'
                    ? 'bg-[#F3F4F6] text-[#111827] font-semibold'
                    : 'text-[#6B7280] hover:text-[#111827] hover:bg-[#F6F7F9]'
                }`}
              >
                Sign In
              </button>
              <button
                onClick={() => onSelectMode('request-access')}
                className={`inline-flex items-center space-x-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  authMode === 'request-access'
                    ? 'bg-[#4338CA] text-white'
                    : 'bg-[#4F46E5] hover:bg-[#4338CA] text-white'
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
