import React from 'react';
import { HardHat, LogOut, Building2, ShieldCheck, KeyRound } from 'lucide-react';
import { AuthSessionState } from '../types/auth.ts';

interface HeaderProps {
  authSession: AuthSessionState | null;
  authMode: 'overview' | 'signin' | 'register';
  onSelectMode: (mode: 'overview' | 'signin' | 'register') => void;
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
    <header className="bg-[#1F2A1F] border-b border-[#8CA98C]/20 sticky top-0 z-50 shadow-md">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
        {/* Brand identity with construction-tech mark */}
        <div 
          className="flex items-center space-x-3 cursor-pointer"
          onClick={() => onSelectMode('overview')}
        >
          <div className="w-8 h-8 rounded-md bg-[#3E5A3F] border border-[#B08D57]/40 flex items-center justify-center text-[#D9C7A3]">
            <HardHat className="w-4 h-4" />
          </div>
          <div className="flex items-center space-x-2">
            <span className="font-extrabold text-base tracking-wider text-[#F5F2EB]">SITEPOINT</span>
          </div>
          <span className="text-[#8CA98C]/40 hidden sm:inline">|</span>
          <span className="text-xs text-[#8CA98C] font-medium hidden sm:inline">
            Forest & Earth Edition
          </span>
        </div>

        {/* Right side navigation / session state */}
        <div className="flex items-center space-x-3">
          {authSession?.authenticated && authSession.user ? (
            <div className="flex items-center space-x-3">
              {/* Company & Role indicator */}
              <div className="hidden sm:flex items-center space-x-2 text-xs">
                <div className="flex items-center space-x-1 px-2.5 py-1 rounded bg-[#162017] border border-[#8CA98C]/20 text-[#F5F2EB]">
                  <Building2 className="w-3.5 h-3.5 text-[#B08D57]" />
                  <span className="font-medium text-[#C9D6C9]">
                    {authSession.membership?.company.name || 'Company'}
                  </span>
                </div>
                <div className="flex items-center space-x-1 px-2 py-0.5 rounded bg-[#3E5A3F]/50 border border-[#B08D57]/40 text-[#D9C7A3] font-semibold uppercase text-[10px]">
                  <ShieldCheck className="w-3 h-3 text-[#B08D57]" />
                  <span>{authSession.membership?.role || 'Member'}</span>
                </div>
              </div>

              {/* User Name */}
              <div className="text-right hidden md:block">
                <p className="text-xs font-semibold text-[#F5F2EB] leading-tight">
                  {authSession.user.fullName}
                </p>
                <p className="text-[10px] text-[#8CA98C] font-mono">
                  {authSession.user.loginIdentifier}
                </p>
              </div>

              {/* Sign Out Button */}
              <button
                onClick={onSignOut}
                className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-md bg-[#162017] hover:bg-[#4A181A] hover:text-[#FCA5A5] border border-[#8CA98C]/20 text-[#8CA98C] text-xs font-medium transition-colors"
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
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  authMode === 'overview'
                    ? 'bg-[#3E5A3F] text-[#F5F2EB] font-semibold'
                    : 'text-[#8CA98C] hover:text-[#F5F2EB]'
                }`}
              >
                Overview
              </button>
              <button
                onClick={() => onSelectMode('signin')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  authMode === 'signin'
                    ? 'bg-[#B08D57] text-[#0B0F0D] font-bold shadow-xs'
                    : 'text-[#D9C7A3] hover:text-[#F5F2EB]'
                }`}
              >
                Sign In
              </button>
              <button
                onClick={() => onSelectMode('register')}
                className={`inline-flex items-center space-x-1 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  authMode === 'register'
                    ? 'bg-[#3E5A3F] text-[#F5F2EB] border border-[#B08D57]/40 font-semibold'
                    : 'bg-[#162017] hover:bg-[#3E5A3F]/50 border border-[#8CA98C]/30 text-[#D9C7A3]'
                }`}
              >
                <KeyRound className="w-3.5 h-3.5 text-[#B08D57]" />
                <span>Register Company</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
