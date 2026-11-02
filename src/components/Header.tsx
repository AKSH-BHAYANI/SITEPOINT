import React from 'react';
import { Building, LogOut, Building2, ShieldCheck, KeyRound } from 'lucide-react';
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
    <header className="bg-white border-b border-[#D5E5E5] sticky top-0 z-50 shadow-2xs font-sans">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
        {/* Brand identity with construction mark */}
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
          <span className="text-[10px] font-black uppercase tracking-wider text-[#5D6B6B] bg-[#E8F4F4] border border-[#B0D7D8] px-1.5 py-0.5 rounded-md hidden sm:inline-block">
            2.0
          </span>
          <span className="text-[#D5E5E5] hidden md:inline">|</span>
          <span className="text-xs text-[#5D6B6B] font-semibold hidden md:inline">
            Enterprise Construction SaaS
          </span>
        </div>

        {/* Right side navigation / session state */}
        <div className="flex items-center space-x-3">
          {authSession?.authenticated && authSession.user ? (
            <div className="flex items-center space-x-3">
              {/* Company & Role indicator */}
              <div className="hidden sm:flex items-center space-x-2 text-xs">
                <div className="flex items-center space-x-1 px-2.5 py-1 rounded-xl bg-[#F1F7F7] border border-[#D5E5E5] text-[#2C3636]">
                  <Building2 className="w-3.5 h-3.5 text-[#5D6B6B]" />
                  <span className="font-bold text-[#2C3636]">
                    {authSession.membership?.company.name || 'Company'}
                  </span>
                </div>
                <div className="flex items-center space-x-1 px-2 py-0.5 rounded-full bg-[#E8F4F4] border border-[#B0D7D8] text-[#5D6B6B] font-bold uppercase text-[10px]">
                  <ShieldCheck className="w-3 h-3 text-[#5D6B6B]" />
                  <span>{authSession.membership?.role || 'Member'}</span>
                </div>
              </div>

              {/* User Name */}
              <div className="text-right hidden md:block">
                <p className="text-xs font-bold text-[#2C3636] leading-tight">
                  {authSession.user.fullName}
                </p>
                <p className="text-[10px] text-[#5D6B6B] font-mono">
                  {authSession.user.loginIdentifier}
                </p>
              </div>

              {/* Sign Out Button */}
              <button
                onClick={onSignOut}
                className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-[#FCF1F1] border border-[#D5E5E5] text-[#C84B31] text-xs font-semibold transition-colors cursor-pointer"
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
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                  authMode === 'overview'
                    ? 'bg-[#5D6B6B] text-white shadow-2xs font-bold'
                    : 'text-[#5D6B6B] hover:text-[#2C3636] hover:bg-[#F1F7F7]'
                }`}
              >
                Overview
              </button>
              <button
                onClick={() => onSelectMode('signin')}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                  authMode === 'signin'
                    ? 'bg-[#5D6B6B] text-white shadow-2xs font-bold'
                    : 'text-[#5D6B6B] hover:text-[#2C3636] hover:bg-[#F1F7F7]'
                }`}
              >
                Sign In
              </button>
              <button
                onClick={() => onSelectMode('register')}
                className={`inline-flex items-center space-x-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all shadow-2xs cursor-pointer ${
                  authMode === 'register'
                    ? 'bg-[#4A5757] text-white'
                    : 'bg-[#5D6B6B] hover:bg-[#4A5757] text-white'
                }`}
              >
                <KeyRound className="w-3.5 h-3.5 text-white" />
                <span>Register Company</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
