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
  isConfigured,
}) => {
  return (
    <header className="bg-slate-900 border-b border-slate-800 sticky top-0 z-50 shadow-sm">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
        {/* Brand identity with construction-tech mark */}
        <div 
          className="flex items-center space-x-3 cursor-pointer"
          onClick={() => onSelectMode('overview')}
        >
          <div className="w-8 h-8 rounded-md bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
            <HardHat className="w-4 h-4" />
          </div>
          <div className="flex items-center space-x-2">
            <span className="font-extrabold text-base tracking-wider text-white">SITEPOINT</span>
          </div>
          <span className="text-slate-600 hidden sm:inline">|</span>
          <span className="text-xs text-slate-400 font-medium hidden sm:inline">
            Construction Site Management
          </span>
        </div>

        {/* Right side navigation / session state */}
        <div className="flex items-center space-x-3">
          {authSession?.authenticated && authSession.user ? (
            <div className="flex items-center space-x-3">
              {/* Company & Role indicator */}
              <div className="hidden sm:flex items-center space-x-2 text-xs">
                <div className="flex items-center space-x-1 px-2.5 py-1 rounded bg-slate-800 border border-slate-700 text-slate-200">
                  <Building2 className="w-3.5 h-3.5 text-amber-400" />
                  <span className="font-medium text-slate-300">
                    {authSession.membership?.company.name || 'Company'}
                  </span>
                </div>
                <div className="flex items-center space-x-1 px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 font-semibold uppercase text-[10px]">
                  <ShieldCheck className="w-3 h-3 text-amber-400" />
                  <span>{authSession.membership?.role || 'Member'}</span>
                </div>
              </div>

              {/* User Name */}
              <div className="text-right hidden md:block">
                <p className="text-xs font-semibold text-white leading-tight">
                  {authSession.user.fullName}
                </p>
                <p className="text-[10px] text-slate-400 font-mono">
                  {authSession.user.loginIdentifier}
                </p>
              </div>

              {/* Sign Out Button */}
              <button
                onClick={onSignOut}
                className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 hover:text-white text-xs font-medium transition-colors"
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
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  authMode === 'overview'
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Overview
              </button>
              <button
                onClick={() => onSelectMode('signin')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  authMode === 'signin'
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Sign In
              </button>
              <button
                onClick={() => onSelectMode('register')}
                className={`inline-flex items-center space-x-1 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  authMode === 'register'
                    ? 'bg-slate-700 text-white'
                    : 'bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200'
                }`}
              >
                <KeyRound className="w-3.5 h-3.5 text-amber-400" />
                <span>Register Company</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
