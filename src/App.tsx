import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence, MotionConfig } from 'motion/react';
import { 
  ShieldCheck, 
  ArrowRight, 
  CheckCircle2, 
  Loader2,
  ShieldAlert,
  Archive,
  RefreshCw,
} from 'lucide-react';
import { AuthSessionState, RegisterBossResponse } from './types/auth.ts';
import { Header } from './components/Header.tsx';
import { SignInForm } from './components/SignInForm.tsx';
import { CompanyAccessRequestForm } from './components/CompanyAccessRequestForm.tsx';
import { AcceptCompanyOnboardingView } from './components/AcceptCompanyOnboardingView.tsx';
import { SuperAdminDashboard } from './components/admin/SuperAdminDashboard.tsx';
import { SuperAdminLoginPage } from './components/admin/SuperAdminLoginPage.tsx';
import { MasterRecoveryCodeModal } from './components/MasterRecoveryCodeModal.tsx';
import { AuthenticatedWorkspace } from './components/AuthenticatedWorkspace.tsx';
import { UnconfiguredNotice } from './components/UnconfiguredNotice.tsx';
import { AcceptInvitationView } from './components/AcceptInvitationView.tsx';
import { LandingPage } from './components/LandingPage.tsx';
import { SitepointWordmark3D } from './components/SitepointWordmark3D.tsx';
import { RisingBuilding3D } from './components/RisingBuilding3D.tsx';
import { RotateCcw, LogIn, Home } from 'lucide-react';
import {
  getSupabaseClient,
  isSupabaseConfigured,
  getValidAuthToken,
  ensureSupabaseConfigured,
  setDemoModeActive,
} from './lib/supabase.ts';
import {
  getDemoAuthSession,
  installDemoFetchInterceptor,
  uninstallDemoFetchInterceptor,
  resetDemoStore,
  setDemoActiveRole,
} from './lib/demoInterceptor.ts';
import type { UserRole } from './types/auth.ts';

function isSuperAdminPathname(pathname: string): boolean {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  return (
    normalized === '/super-admin' ||
    normalized === '/super-admin/login' ||
    normalized === '/admin-login'
  );
}

export function App() {
  const [authSession, setAuthSession] = useState<AuthSessionState | null>(null);
  const [authMode, setAuthMode] = useState<'overview' | 'signin' | 'request-access'>('overview');
  const [registrationSuccessData, setRegistrationSuccessData] = useState<RegisterBossResponse | null>(null);
  const [invitationToken, setInvitationToken] = useState<string | null>(null);
  const [onboardingToken, setOnboardingToken] = useState<string | null>(null);
  const [isInitializingAuth, setIsInitializingAuth] = useState<boolean>(true);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [superAdminNotice, setSuperAdminNotice] = useState<string | null>(null);
  const [isSuperAdminRoute, setIsSuperAdminRoute] = useState<boolean>(() =>
    typeof window !== 'undefined' ? isSuperAdminPathname(window.location.pathname) : false
  );
  const [isDemoMode, setIsDemoMode] = useState<boolean>(false);
  const [demoRole, setDemoRole] = useState<UserRole>('boss');
  const [demoRefreshKey, setDemoRefreshKey] = useState<number>(0);

  // Cleanly manage demo interceptor across StrictMode remounts and exit
  useEffect(() => {
    if (!isDemoMode) {
      uninstallDemoFetchInterceptor();
      setDemoModeActive(false);
      return;
    }
    setDemoModeActive(true);
    installDemoFetchInterceptor();
    return () => {
      uninstallDemoFetchInterceptor();
      setDemoModeActive(false);
    };
  }, [isDemoMode]);

  const navigateToPath = useCallback((path: string) => {
    if (typeof window !== 'undefined' && window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setIsSuperAdminRoute(isSuperAdminPathname(path));
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePopState = () => {
      setIsSuperAdminRoute(isSuperAdminPathname(window.location.pathname));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const clearUrlQueryParams = useCallback(() => {
    if (typeof window !== 'undefined' && window.location.search) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

  const exitDemoMode = useCallback(
    (targetMode: 'signin' | 'overview') => {
      uninstallDemoFetchInterceptor();
      setDemoModeActive(false);
      setIsDemoMode(false);
      setDemoRole('boss');
      clearUrlQueryParams();
      setAuthMode(targetMode);
      if (targetMode === 'overview' && typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [clearUrlQueryParams]
  );

  // Capture Boss onboarding token or PM/SE invitation token on initial load and strip from browser history immediately
  useEffect(() => {
    if (typeof window === 'undefined' || !window.location.search) {
      return;
    }

    const params = new URLSearchParams(window.location.search);
    const onbToken = params.get('onboarding_token');
    const inviteToken = params.get('token') || params.get('invite');

    if (onbToken) {
      setOnboardingToken((prev) => prev || onbToken);
    } else if (inviteToken) {
      setInvitationToken((prev) => prev || inviteToken);
    }

    if (onbToken || inviteToken) {
      params.delete('onboarding_token');
      params.delete('token');
      params.delete('invite');
      const remaining = params.toString();
      const scrubbedUrl = `${window.location.pathname}${remaining ? `?${remaining}` : ''}${window.location.hash || ''}`;
      window.history.replaceState({}, '', scrubbedUrl);
    }
  }, []);

  // Fetch verified user profile, Super Admin status & company membership from backend
  const fetchAuthMe = useCallback(async (token: string): Promise<AuthSessionState | null> => {
    try {
      const res = await fetch('/api/auth/me', {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!res.ok) {
        return null;
      }

      const data = await res.json();
      return {
        authenticated: true,
        isSuperAdmin: Boolean(data.isSuperAdmin),
        companyAccessBlocked: Boolean(data.companyAccessBlocked),
        accessToken: token,
        user: data.user,
        membership: data.membership,
      };
    } catch (err) {
      console.warn('[SITEPOINT_AUTH] Failed to verify session with backend /api/auth/me:', err);
      return null;
    }
  }, []);

  // Fetch verified dedicated Super Admin HttpOnly cookie session (isolated from tenant auth)
  const fetchSuperAdminCookieSession = useCallback(async (): Promise<AuthSessionState | null> => {
    try {
      const res = await fetch('/api/super-admin/session', {
        method: 'GET',
        credentials: 'include',
      });
      if (!res.ok) {
        return null;
      }
      const data = await res.json().catch(() => null);
      if (data?.authenticated && data?.isSuperAdmin && data?.user) {
        return {
          authenticated: true,
          isSuperAdmin: true,
          authMethod: 'super_admin_cookie',
          sessionExpiresAt: typeof data.expiresAt === 'string' ? data.expiresAt : undefined,
          companyAccessBlocked: false,
          user: data.user,
          membership: null,
        };
      }
      return null;
    } catch {
      return null;
    }
  }, []);

  // Proactively initialize runtime Supabase config, restore session, and register a single auth listener
  useEffect(() => {
    let isMounted = true;
    let authSubscription: { unsubscribe: () => void } | null = null;

    async function initSession() {
      try {
        // 1. Check dedicated Super Admin HttpOnly cookie session first
        const superAdminSession = await fetchSuperAdminCookieSession();
        if (superAdminSession && isMounted) {
          setAuthSession(superAdminSession);
          return;
        }

        // 2. Initialize tenant Supabase Auth session (Boss, Project Manager, Site Engineer)
        await ensureSupabaseConfigured();
        if (!isMounted) return;

        const supabase = getSupabaseClient();
        if (supabase && !authSubscription) {
          const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
            if (!isMounted) return;
            if (session?.access_token && (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED')) {
              const verified = await fetchAuthMe(session.access_token);
              if (verified && isMounted) {
                setAuthSession((prev) => (prev?.authMethod === 'super_admin_cookie' ? prev : verified));
              }
            } else if (event === 'SIGNED_OUT') {
              setAuthSession((prev) => (prev?.authMethod === 'super_admin_cookie' ? prev : null));
            }
          });

          if (!isMounted) {
            subscription.unsubscribe();
            return;
          }
          authSubscription = subscription;
        }

        const token = await getValidAuthToken();
        if (token && isMounted) {
          const verified = await fetchAuthMe(token);
          if (verified && isMounted) {
            setAuthSession((prev) => (prev?.authMethod === 'super_admin_cookie' ? prev : verified));
          }
        }
      } catch (err) {
        console.warn('[SITEPOINT_AUTH] Session restore error:', err);
      } finally {
        if (isMounted) {
          setIsInitializingAuth(false);
        }
      }
    }

    initSession();

    return () => {
      isMounted = false;
      if (authSubscription) {
        authSubscription.unsubscribe();
        authSubscription = null;
      }
    };
  }, [fetchAuthMe, fetchSuperAdminCookieSession]);

  const handleSignInSuccess = async (accessToken: string) => {
    setAuthNotice(null);
    const verified = await fetchAuthMe(accessToken);
    if (verified) {
      setAuthSession(verified);
    }
  };

  const handleRegistrationSuccess = async (regData: RegisterBossResponse, plaintextPassword?: string) => {
    setRegistrationSuccessData(regData);
    setOnboardingToken(null);
    clearUrlQueryParams();
    setAuthNotice(null);

    await ensureSupabaseConfigured();
    const supabase = getSupabaseClient();

    if (supabase && plaintextPassword) {
      try {
        const targetEmail = regData.user.email || regData.user.loginIdentifier;

        const { data: signinData, error: signinError } = await supabase.auth.signInWithPassword({
          email: targetEmail,
          password: plaintextPassword,
        });

        if (signinData?.session?.access_token) {
          const verified = await fetchAuthMe(signinData.session.access_token);
          if (verified) {
            setAuthSession(verified);
            return;
          }
        } else if (signinError) {
          console.warn('[SITEPOINT_AUTH] Post-onboarding automatic sign-in rejected:', signinError.message);
        }
      } catch (e) {
        console.warn('[SITEPOINT_AUTH] Auto signin failed post-onboarding:', e);
      }
    }

    // Never set a phantom unauthenticated state without valid Supabase session
    setAuthMode('signin');
    setAuthNotice(`Company "${regData.company.name}" provisioned successfully! Please sign in with your business email and password.`);
  };

  const handleAcknowledgeRecoveryCode = () => {
    setRegistrationSuccessData(null);
  };

  const handleSignOut = async () => {
    const wasSuperAdminCookie = authSession?.authMethod === 'super_admin_cookie';
    const wasSuperAdmin = Boolean(authSession?.isSuperAdmin || wasSuperAdminCookie);

    if (wasSuperAdmin) {
      try {
        await fetch('/api/super-admin/logout', {
          method: 'POST',
          credentials: 'include',
        });
      } catch (err) {
        console.warn('[SITEPOINT_AUTH] Super Admin logout request failed:', err);
      }
    }

    const supabase = getSupabaseClient();
    if (supabase && !wasSuperAdminCookie) {
      await supabase.auth.signOut();
    }

    setAuthSession(null);

    if (wasSuperAdminCookie || isSuperAdminRoute) {
      setSuperAdminNotice('You have been signed out of the Super Admin Console.');
      navigateToPath('/super-admin');
    } else {
      setAuthMode('overview');
    }
  };

  // Session Initialization Loading Screen
  if (isInitializingAuth) {
    return (
      <MotionConfig reducedMotion="user">
        <div className="min-h-screen bg-[#09090B] flex flex-col items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
            className="flex flex-col items-center space-y-4"
          >
            <img
              src="/assets/logos/sitepoint-circular.png?v=2"
              alt="SITEPOINT"
              className="w-14 h-14 object-contain rounded-full animate-pulse shadow-sm"
            />
            <SitepointWordmark3D size="lg" />
            <div className="flex items-center space-x-2 text-[#A1A1AA] text-xs font-medium">
              <Loader2 className="w-4 h-4 animate-spin text-[#F97316]" />
              <span>Verifying session...</span>
            </div>
          </motion.div>
        </div>
      </MotionConfig>
    );
  }

  // One-click isolated demo mode rendering the EXACT real AuthenticatedWorkspace over in-memory sample data
  if (isDemoMode) {
    setDemoModeActive(true);
    installDemoFetchInterceptor();
    setDemoActiveRole(demoRole);
    const demoSession = getDemoAuthSession(demoRole);

    return (
      <MotionConfig reducedMotion="user">
        <AuthenticatedWorkspace
          key={`${demoRole}-${demoRefreshKey}`}
          authSession={demoSession}
          onRefresh={async () => {
            setDemoRefreshKey((k) => k + 1);
          }}
          onSignOut={() => exitDemoMode('signin')}
        />

        {/* Compact floating demo control dock (keeps real post-login layout pixel-identical) */}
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
                onClick={() => setDemoRole(item.role)}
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
            onClick={() => exitDemoMode('signin')}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-white/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap"
          >
            <LogIn className="w-3 h-3" />
            <span>Sign In</span>
          </button>

          <button
            type="button"
            onClick={() => exitDemoMode('overview')}
            title="Back to Home"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-white/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Home className="w-3 h-3" />
          </button>
        </div>
      </MotionConfig>
    );
  }

  // Authenticated Super Admin Console Flow (isolated from tenant workspace)
  if (authSession?.authenticated && authSession.isSuperAdmin) {
    return (
      <MotionConfig reducedMotion="user">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
        >
          <SuperAdminDashboard authSession={authSession} onSignOut={handleSignOut} />
        </motion.div>
      </MotionConfig>
    );
  }

  // Dedicated Super Admin Login Route (/super-admin) — isolated from Boss / PM / SE flows
  if (isSuperAdminRoute) {
    return (
      <MotionConfig reducedMotion="user">
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
        >
          <SuperAdminLoginPage
            notice={superAdminNotice}
            onLoginSuccess={(session) => {
              setSuperAdminNotice(null);
              setAuthSession(session);
            }}
            onBackToSitepoint={() => {
              setSuperAdminNotice(null);
              navigateToPath('/');
            }}
          />
        </motion.div>
      </MotionConfig>
    );
  }

  // Authenticated User without an Active Company Membership
  if (authSession?.authenticated && !authSession.membership) {
    return (
      <MotionConfig reducedMotion="user">
        <div className="min-h-screen bg-[#F6F7F9] flex flex-col items-center justify-center p-4 text-[#111827]">
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="bg-white border border-[#EAECEF] rounded-lg p-6 sm:p-8 max-w-md w-full text-center space-y-4"
          >
            <h2 className="text-base font-extrabold text-[#111827]">No Active Organization Membership</h2>
            <p className="text-xs text-[#6B7280] leading-relaxed">
              Your account ({authSession.user?.email || authSession.user?.loginIdentifier}) does not currently have an active company role assigned.
            </p>
            <button
              type="button"
              onClick={handleSignOut}
              className="px-4 py-2 rounded-lg bg-[#111827] hover:bg-[#EA580C] text-white text-xs font-bold cursor-pointer transition-all active:scale-[0.97]"
            >
              Sign Out
            </button>
          </motion.div>
        </div>
      </MotionConfig>
    );
  }

  // Authenticated User whose Company is Missing, Inactive, Suspended, or Archived (Fail-Closed Enforcement)
  const memberCompany = authSession?.membership?.company;
  const memberCompanyStatus = memberCompany?.status;
  if (
    authSession?.authenticated &&
    !authSession.isSuperAdmin &&
    (authSession.companyAccessBlocked || !memberCompany || memberCompanyStatus !== 'active')
  ) {
    const isArchived = memberCompanyStatus === 'archived';
    const isSuspended = memberCompanyStatus === 'suspended';
    const displayedReason = isArchived
      ? memberCompany?.archiveReason || memberCompany?.statusReason
      : memberCompany?.statusReason;

    const statusHeading = isArchived
      ? 'Organization Account Archived'
      : isSuspended
      ? 'Organization Access Suspended'
      : 'Organization Access Unavailable';

    const statusDescription = isArchived
      ? 'This organization has been archived by the SITEPOINT platform administrator. All project records remain safely preserved, and workspace access is disabled until the organization is restored.'
      : isSuspended
      ? 'Workspace access for this organization is currently suspended by the SITEPOINT platform administrator. All existing project data remains preserved.'
      : 'Your organization status could not be verified as active. Workspace access is restricted until the organization record is verified by a SITEPOINT platform administrator.';

    return (
      <MotionConfig reducedMotion="user">
        <div className="min-h-screen bg-[#F6F7F9] flex flex-col items-center justify-center p-4 text-[#111827]">
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="bg-white border border-[#EAECEF] rounded-lg p-6 sm:p-8 max-w-md w-full space-y-5"
          >
            <div className="flex items-start space-x-3">
              <div
                className={`w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 ${
                  isArchived
                    ? 'bg-[#F6F7F9] border-[#EAECEF] text-[#6B7280]'
                    : 'bg-[#FDF6EC] border-[#F3D9B1] text-[#8E5B15]'
                }`}
              >
                {isArchived ? <Archive className="w-5 h-5" /> : <ShieldAlert className="w-5 h-5" />}
              </div>
              <div>
                <h2 className="text-base font-extrabold text-[#111827]">
                  {statusHeading}
                </h2>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  {memberCompany?.name || 'Your organization'}{' '}
                  {memberCompany?.slug ? (
                    <span className="font-mono text-[11px]">({memberCompany.slug})</span>
                  ) : null}
                </p>
              </div>
            </div>

            <p className="text-xs text-[#6B7280] leading-relaxed">
              {statusDescription}
            </p>

            {displayedReason && (
              <div className="p-3 rounded-lg bg-[#F6F7F9] border border-[#EAECEF] text-xs space-y-1">
                <span className="text-[11px] font-bold text-[#6B7280] uppercase tracking-wider block">
                  Administrative Note
                </span>
                <p className="text-[#111827] leading-relaxed">{displayedReason}</p>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#EAECEF]">
              <button
                type="button"
                onClick={async () => {
                  const token = await getValidAuthToken();
                  if (token) {
                    const verified = await fetchAuthMe(token);
                    if (verified) setAuthSession(verified);
                  }
                }}
                className="inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-lg bg-[#F6F7F9] hover:bg-[#FFF7ED] border border-[#EAECEF] text-[#111827] text-xs font-semibold cursor-pointer whitespace-nowrap transition-all active:scale-[0.97]"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Check Status</span>
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                className="px-4 py-2 rounded-lg bg-[#111827] hover:bg-[#EA580C] text-white text-xs font-bold cursor-pointer whitespace-nowrap transition-all active:scale-[0.97]"
              >
                Sign Out
              </button>
            </div>
          </motion.div>
        </div>
      </MotionConfig>
    );
  }

  // Authenticated Enterprise Workspace Flow
  if (authSession?.authenticated) {
    return (
      <MotionConfig reducedMotion="user">
        {!isSupabaseConfigured && <UnconfiguredNotice />}
        <AuthenticatedWorkspace
          authSession={authSession}
          onRefresh={async () => {
            const token = await getValidAuthToken();
            if (token) {
              const verified = await fetchAuthMe(token);
              if (verified) setAuthSession(verified);
            }
          }}
          onSignOut={handleSignOut}
        />
        {registrationSuccessData && (
          <MasterRecoveryCodeModal
            registrationData={registrationSuccessData}
            onAcknowledge={handleAcknowledgeRecoveryCode}
          />
        )}
      </MotionConfig>
    );
  }

  const isLandingOverview = !onboardingToken && !invitationToken && authMode === 'overview';

  return (
    <MotionConfig reducedMotion="user">
    <div className="min-h-screen bg-[#09090B] text-[#F4F4F5] flex flex-col font-sans antialiased selection:bg-[#F97316]/30 selection:text-white">
      {/* Product Navigation */}
      <Header
        authSession={authSession}
        authMode={authMode}
        onSelectMode={(mode) => {
          setOnboardingToken(null);
          setInvitationToken(null);
          setAuthMode(mode);
          if (typeof window !== 'undefined') {
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }
        }}
        onSignOut={handleSignOut}
        isConfigured={isSupabaseConfigured}
      />

      {!isSupabaseConfigured && (
        <div className="max-w-5xl w-full mx-auto px-4 sm:px-6 pt-4">
          <UnconfiguredNotice />
        </div>
      )}

      {isLandingOverview ? (
        <main className="flex-1 w-full">
          <LandingPage
            onSignIn={() => {
              setAuthMode('signin');
              if (typeof window !== 'undefined') {
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }
            }}
            onRequestAccess={() => {
              setAuthMode('request-access');
              if (typeof window !== 'undefined') {
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }
            }}
            onOpenSuperAdmin={() => {
              setSuperAdminNotice(null);
              navigateToPath('/super-admin');
            }}
          />
        </main>
      ) : !onboardingToken && !invitationToken && (authMode === 'signin' || authMode === 'request-access') ? (
        <main className="relative flex-1 w-full overflow-hidden flex items-center justify-center min-h-[calc(100vh-4rem)]">
          {/* Full-bleed interactive 3D rising construction skyscraper backdrop */}
          <div className="absolute inset-0 z-0">
            <RisingBuilding3D showControls={false} />
          </div>
          {/* Directional obsidian scrims for crisp contrast while keeping 3D crane & tower visible */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-[1] bg-gradient-to-r from-[#09090B]/92 via-[#09090B]/68 to-[#09090B]/74"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-32 z-[1] bg-gradient-to-t from-[#09090B] to-transparent"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-20 z-[1] bg-gradient-to-b from-[#09090B]/75 to-transparent"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-[1] bg-[linear-gradient(to_right,rgba(249,115,22,0.03)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.02)_1px,transparent_1px)] bg-[size:64px_64px] [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_88%)]"
          />

          <div className="relative z-10 w-full pointer-events-none [&>*]:pointer-events-auto">
            <AnimatePresence mode="wait">
              {authMode === 'signin' ? (
                <motion.div
                  key="auth-signin"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                >
                  <SignInForm
                    onSuccess={handleSignInSuccess}
                    onSwitchToRegister={() => setAuthMode('request-access')}
                    onOpenSuperAdminLogin={() => {
                      setSuperAdminNotice(null);
                      navigateToPath('/super-admin');
                    }}
                    onOpenDemo={() => setIsDemoMode(true)}
                    onBackToHome={() => {
                      setAuthMode('overview');
                      if (typeof window !== 'undefined') {
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }
                    }}
                    notice={authNotice}
                  />
                </motion.div>
              ) : (
                <motion.div
                  key="auth-request-access"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                >
                  <CompanyAccessRequestForm
                    onSwitchToSignIn={() => setAuthMode('signin')}
                    onBackToOverview={() => {
                      setAuthMode('overview');
                      if (typeof window !== 'undefined') {
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }
                    }}
                  />
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </main>
      ) : (
        <>
          <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-10 sm:py-14 flex flex-col justify-center">
            {onboardingToken ? (
              <AcceptCompanyOnboardingView
                token={onboardingToken}
                onSuccess={handleRegistrationSuccess}
                onCancel={() => {
                  setOnboardingToken(null);
                  clearUrlQueryParams();
                  setAuthMode('overview');
                }}
                onSwitchToSignIn={() => {
                  setOnboardingToken(null);
                  clearUrlQueryParams();
                  setAuthMode('signin');
                }}
              />
            ) : (
              invitationToken && (
                <AcceptInvitationView
                  token={invitationToken}
                  onSuccess={(token) => {
                    setInvitationToken(null);
                    clearUrlQueryParams();
                    if (token) {
                      fetchAuthMe(token).then((session) => {
                        if (session) setAuthSession(session);
                      });
                    } else {
                      setAuthMode('signin');
                    }
                  }}
                  onCancel={() => {
                    setInvitationToken(null);
                    clearUrlQueryParams();
                    setAuthMode('overview');
                  }}
                  onSwitchToSignIn={() => {
                    setInvitationToken(null);
                    clearUrlQueryParams();
                    setAuthMode('signin');
                  }}
                />
              )
            )}
          </main>

          <footer className="border-t border-[#1C1C26] bg-[#08080B] py-5 text-xs text-[#71717A]">
            <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="flex items-center space-x-2.5">
                <img
                  src="/assets/logos/sitepoint-circular.png?v=2"
                  alt="SITEPOINT"
                  className="w-5 h-5 object-contain rounded-full"
                />
                <SitepointWordmark3D size="sm" />
                <span className="text-[#27272E]">·</span>
                <span className="hidden md:inline">Construction Operations Platform</span>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5">
                <a
                  href="mailto:akshbhayani23@gmail.com"
                  className="text-[#A1A1AA] hover:text-[#FB923C] transition-colors"
                >
                  akshbhayani23@gmail.com
                </a>
                <a
                  href="tel:9428801035"
                  className="font-mono tabular-nums text-[#A1A1AA] hover:text-[#FB923C] transition-colors"
                >
                  9428801035
                </a>
                <button
                  type="button"
                  onClick={() => {
                    setSuperAdminNotice(null);
                    navigateToPath('/super-admin');
                  }}
                  className="inline-flex items-center space-x-1.5 text-[#A1A1AA] hover:text-[#FB923C] font-medium transition-colors cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-[#FB923C]" />
                  <span>Platform Admin</span>
                </button>
              </div>
            </div>
          </footer>
        </>
      )}

      {/* Master Recovery Code Modal (shown once post-registration) */}
      {registrationSuccessData && (
        <MasterRecoveryCodeModal
          registrationData={registrationSuccessData}
          onAcknowledge={handleAcknowledgeRecoveryCode}
        />
      )}
    </div>
    </MotionConfig>
  );
}

export default App;
