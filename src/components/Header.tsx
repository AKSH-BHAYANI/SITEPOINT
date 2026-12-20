import React from 'react';
import { LogOut, Building2, ShieldCheck } from 'lucide-react';
import { AuthSessionState } from '../types/auth.ts';
import { ThemeToggle } from '../contexts/ThemeContext.tsx';
import { SitepointWordmark3D } from './SitepointWordmark3D.tsx';

interface HeaderProps {
  authSession: AuthSessionState | null;
  authMode: 'overview' | 'signin' | 'request-access';
  onSelectMode: (mode: 'overview' | 'signin' | 'request-access') => void;
  onSignOut: () => void;
  isConfigured: boolean;
}

const NAV_LINKS = [
  { id: 'features', label: 'Features' },
  { id: 'solutions', label: 'Solutions' },
  { id: 'about', label: 'About' },
  { id: 'contact', label: 'Contact' },
] as const;

export const Header: React.FC<HeaderProps> = ({
  authSession,
  authMode,
  onSelectMode,
  onSignOut,
}) => {
  const scrollToSection = (id: string) => {
    if (authMode !== 'overview') {
      onSelectMode('overview');
      setTimeout(() => {
        document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
      }, 120);
      return;
    }
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <header className="bg-[#09090B]/92 backdrop-blur-md border-b border-[#1D1D24] sticky top-0 z-50 font-sans">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Brand mark & 3D hanging wordmark */}
        <button
          type="button"
          className="sp-no-hover flex items-center gap-2.5 cursor-pointer group whitespace-nowrap shrink-0 pt-1"
          onClick={() => onSelectMode('overview')}
          aria-label="SITEPOINT Home"
        >
          <img
            src="/assets/logos/sitepoint-circular.png"
            alt="SITEPOINT emblem"
            className="w-7 h-7 object-contain rounded-full shrink-0 transition-transform duration-200 group-hover:scale-110 group-hover:rotate-6 shadow-[0_0_16px_rgba(249,115,22,0.25)]"
            referrerPolicy="no-referrer"
          />
          <SitepointWordmark3D size="md" />
        </button>

        {/* Zone 2: Concise single-line navigation links with warm orange hover */}
        {!authSession?.authenticated && (
          <nav
            aria-label="Primary"
            className="hidden md:flex items-center gap-7 text-[13px] font-medium text-[#A1A1AA]"
          >
            {NAV_LINKS.map((link) => (
              <button
                key={link.id}
                type="button"
                onClick={() => scrollToSection(link.id)}
                className="sp-no-hover relative py-1 group/nav transition-colors duration-200 hover:text-[#FB923C] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span className="transition-all duration-200 group-hover/nav:drop-shadow-[0_0_8px_rgba(249,115,22,0.5)]">
                  {link.label}
                </span>
                <span
                  aria-hidden="true"
                  className="absolute left-0 right-0 -bottom-0.5 h-[2px] rounded-full bg-gradient-to-r from-[#EA580C] via-[#F97316] to-[#FDBA74] origin-center scale-x-0 transition-transform duration-250 ease-out group-hover/nav:scale-x-100"
                />
              </button>
            ))}
          </nav>
        )}

        {/* Zone 3: Session / Primary action */}
        <div className="flex items-center gap-2.5 shrink-0">
          {authSession?.authenticated && authSession.user ? (
            <div className="flex items-center gap-3">
              <ThemeToggle />
              <div className="hidden sm:flex items-center gap-2 text-xs">
                <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#141418] border border-[#232329] text-[#F4F4F5]">
                  <Building2 className="w-3.5 h-3.5 text-[#A1A1AA]" />
                  <span className="font-semibold">
                    {authSession.membership?.company?.name || 'Company'}
                  </span>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#FB923C]">
                  <ShieldCheck className="w-3 h-3" />
                  <span>{authSession.membership?.role || 'Member'}</span>
                </span>
              </div>

              <button
                type="button"
                onClick={onSignOut}
                className="sp-btn-danger inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#141418] hover:bg-[#1F1616] border border-[#232329] text-[#F87171] text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={() => onSelectMode('signin')}
                className={`sp-no-hover relative px-3 py-1.5 text-[13px] font-medium transition-colors duration-200 cursor-pointer whitespace-nowrap group/login ${
                  authMode === 'signin'
                    ? 'text-[#FB923C]'
                    : 'text-[#A1A1AA] hover:text-[#FB923C]'
                }`}
              >
                <span>Login</span>
                <span
                  aria-hidden="true"
                  className={`absolute left-3 right-3 bottom-0.5 h-[2px] rounded-full bg-gradient-to-r from-[#EA580C] via-[#F97316] to-[#FDBA74] origin-center transition-transform duration-200 ease-out ${
                    authMode === 'signin' ? 'scale-x-100' : 'scale-x-0 group-hover/login:scale-x-100'
                  }`}
                />
              </button>
              <button
                type="button"
                onClick={() => onSelectMode('request-access')}
                className="px-4 py-2 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white text-[13px] font-semibold transition-all duration-150 hover:shadow-[0_6px_22px_-6px_rgba(249,115,22,0.7)] active:scale-[0.98] cursor-pointer whitespace-nowrap"
              >
                Request Access
              </button>
            </>
          )}
        </div>
      </div>
    </header>
  );
};
