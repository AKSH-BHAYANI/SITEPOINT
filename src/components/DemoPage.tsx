import React, { useState, useEffect, useCallback } from 'react';
import { MotionConfig } from 'motion/react';
import { RotateCcw, LogIn, Home, Link2, Check } from 'lucide-react';
import { AuthenticatedWorkspace } from './AuthenticatedWorkspace.tsx';
import { setDemoModeActive } from '../lib/supabase.ts';
import {
  getDemoAuthSession,
  installDemoFetchInterceptor,
  uninstallDemoFetchInterceptor,
  resetDemoStore,
  setDemoActiveRole,
} from '../lib/demoInterceptor.ts';
import type { UserRole } from '../types/auth.ts';

function getInitialDemoRole(): UserRole {
  if (typeof window === 'undefined') return 'boss';
  const raw = (new URLSearchParams(window.location.search).get('role') || '').toLowerCase();
  if (raw === 'pm' || raw === 'project_manager') return 'project_manager';
  if (raw === 'se' || raw === 'site_engineer') return 'site_engineer';
  return 'boss';
}

export const DemoPage: React.FC = () => {
  const [demoRole, setDemoRole] = useState<UserRole>(() => getInitialDemoRole());
  const [demoRefreshKey, setDemoRefreshKey] = useState<number>(0);
  const [copiedDemoLink, setCopiedDemoLink] = useState<boolean>(false);

  // Install demo interceptor synchronously and maintain across React StrictMode remounts
  setDemoModeActive(true);
  installDemoFetchInterceptor();
  setDemoActiveRole(demoRole);

  useEffect(() => {
    setDemoModeActive(true);
    installDemoFetchInterceptor();
    return () => {
      uninstallDemoFetchInterceptor();
      setDemoModeActive(false);
    };
  }, []);

  const handleSelectRole = useCallback((role: UserRole) => {
    setDemoActiveRole(role);
    setDemoRole(role);
    if (typeof window !== 'undefined') {
      const roleQuery = role === 'project_manager' ? '?role=pm' : role === 'site_engineer' ? '?role=se' : '';
      window.history.replaceState({}, '', `/demo${roleQuery}`);
    }
  }, []);

  const handleCopyDemoLink = useCallback(async () => {
    if (typeof window === 'undefined') return;
    const roleQuery =
      demoRole === 'project_manager' ? '?role=pm' : demoRole === 'site_engineer' ? '?role=se' : '';
    const shareUrl = `${window.location.origin}/demo${roleQuery}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedDemoLink(true);
      setTimeout(() => setCopiedDemoLink(false), 2000);
    } catch {
      const input = document.createElement('input');
      input.value = shareUrl;
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      document.body.removeChild(input);
      setCopiedDemoLink(true);
      setTimeout(() => setCopiedDemoLink(false), 2000);
    }
  }, [demoRole]);

  const navigateAway = (targetUrl: string) => {
    uninstallDemoFetchInterceptor();
    setDemoModeActive(false);
    if (typeof window !== 'undefined') {
      window.location.assign(targetUrl);
    }
  };

  const demoSession = getDemoAuthSession(demoRole);

  return (
    <MotionConfig reducedMotion="user">
      <AuthenticatedWorkspace
        key={`${demoRole}-${demoRefreshKey}`}
        authSession={demoSession}
        onRefresh={async () => {
          setDemoRefreshKey((k) => k + 1);
        }}
        onSignOut={() => navigateAway('/?mode=signin')}
      />

      {/* Compact floating demo control dock */}
      <div
        role="region"
        aria-label="Demo mode controls"
        className="fixed bottom-4 right-4 z-50 flex flex-wrap items-center gap-1.5 px-3 py-2 rounded-2xl bg-[#111827]/95 text-white border border-white/15 shadow-2xl backdrop-blur-md text-[11px]"
      >
        <span className="inline-flex items-center gap-1.5 pr-2 mr-1 border-r border-white/15 font-semibold text-[#FDBA74] whitespace-nowrap">
          <span className="w-2 h-2 rounded-full bg-[#F97316]" />
          Sample Data
        </span>

        {(
          [
            { role: 'boss', label: 'Boss' },
            { role: 'project_manager', label: 'PM' },
            { role: 'site_engineer', label: 'SE' },
          ] as Array<{ role: UserRole; label: string }>
        ).map((item) => {
          const active = demoRole === item.role;
          return (
            <button
              key={item.role}
              type="button"
              onClick={() => handleSelectRole(item.role)}
              className={`px-2 py-1 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-[#F97316] text-white'
                  : 'text-white/75 hover:text-white hover:bg-white/10'
              }`}
            >
              {item.label}
            </button>
          );
        })}

        <span className="w-px h-4 bg-white/15 mx-0.5" aria-hidden="true" />

        <button
          type="button"
          onClick={handleCopyDemoLink}
          title="Copy shareable demo link"
          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer whitespace-nowrap"
        >
          {copiedDemoLink ? (
            <>
              <Check className="w-3 h-3 text-[#4ADE80]" />
              <span className="text-[#4ADE80]">Copied</span>
            </>
          ) : (
            <>
              <Link2 className="w-3 h-3" />
              <span>Copy Link</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            resetDemoStore();
            setDemoRefreshKey((k) => k + 1);
          }}
          title="Reset sample data"
          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-white/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap"
        >
          <RotateCcw className="w-3 h-3" />
          <span>Reset</span>
        </button>

        <button
          type="button"
          onClick={() => navigateAway('/?mode=signin')}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-white/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap"
        >
          <LogIn className="w-3 h-3" />
          <span>Sign In</span>
        </button>

        <button
          type="button"
          onClick={() => navigateAway('/')}
          title="Back to Home"
          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-white/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap"
        >
          <Home className="w-3 h-3" />
        </button>
      </div>
    </MotionConfig>
  );
};

export default DemoPage;
