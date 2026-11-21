import React, { useState, useEffect, useCallback } from 'react';
import { 
  Building2, 
  HardHat, 
  ClipboardList, 
  ShieldCheck, 
  Sparkles, 
  ArrowRight, 
  CheckCircle2, 
  KeyRound,
  Building,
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
import { 
  getSupabaseClient, 
  isSupabaseConfigured, 
  getValidAuthToken, 
  ensureSupabaseConfigured 
} from './lib/supabase.ts';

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

  const pillars = [
    {
      title: 'Company Governance',
      role: 'Company Boss',
      roleKey: 'boss' as const,
      icon: <Building2 className="w-4 h-4 text-[#5D6B6B]" />,
      iconBg: 'bg-[#E8F4F4] border-[#B0D7D8]',
      description: 'Multi-tenant organization oversight, all-sites visibility, inventory audits, team invitations, and centralized governance.',
    },
    {
      title: 'Project Coordination',
      role: 'Project Managers',
      roleKey: 'project_manager' as const,
      icon: <ClipboardList className="w-4 h-4 text-[#5D6B6B]" />,
      iconBg: 'bg-[#E8F4F4] border-[#B0D7D8]',
      description: 'Cross-site coordination, task assignments, material dispatch authorization, and equipment mobilization across active projects.',
    },
    {
      title: 'Field Execution',
      role: 'Site Engineers',
      roleKey: 'site_engineer' as const,
      icon: <HardHat className="w-4 h-4 text-[#5D6B6B]" />,
      iconBg: 'bg-[#E8F4F4] border-[#B0D7D8]',
      description: 'Standardized daily roll-call attendance, material truck receiving, and verified photographic task completion evidence.',
    },
  ];

  // Session Initialization Loading Screen
  if (isInitializingAuth) {
    return (
      <div className="min-h-screen bg-[#F1F7F7] flex flex-col items-center justify-center p-4">
        <div className="flex flex-col items-center space-y-4">
          <img
            src="/assets/logos/sitepoint-circular.png"
            alt="SITEPOINT"
            className="w-16 h-16 object-contain rounded-full animate-pulse shadow-sm"
          />
          <div className="flex items-center space-x-2 text-[#5D6B6B] text-xs font-semibold">
            <Loader2 className="w-4 h-4 animate-spin text-[#5D6B6B]" />
            <span>Verifying session...</span>
          </div>
        </div>
      </div>
    );
  }

  // Authenticated Super Admin Console Flow (isolated from tenant workspace)
  if (authSession?.authenticated && authSession.isSuperAdmin) {
    return (
      <>
        <SuperAdminDashboard authSession={authSession} onSignOut={handleSignOut} />
      </>
    );
  }

  // Dedicated Super Admin Login Route (/super-admin) — isolated from Boss / PM / SE flows
  if (isSuperAdminRoute) {
    return (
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
    );
  }

  // Authenticated User without an Active Company Membership
  if (authSession?.authenticated && !authSession.membership) {
    return (
      <div className="min-h-screen bg-[#F1F7F7] flex flex-col items-center justify-center p-4 text-[#2C3636]">
        <div className="bg-white border border-[#D5E5E5] rounded-2xl p-6 sm:p-8 max-w-md w-full text-center space-y-4">
          <h2 className="text-base font-extrabold text-[#2C3636]">No Active Organization Membership</h2>
          <p className="text-xs text-[#5D6B6B] leading-relaxed">
            Your account ({authSession.user?.email || authSession.user?.loginIdentifier}) does not currently have an active company role assigned.
          </p>
          <button
            type="button"
            onClick={handleSignOut}
            className="px-4 py-2 rounded-xl bg-[#5D6B6B] hover:bg-[#4A5757] text-white text-xs font-bold cursor-pointer"
          >
            Sign Out
          </button>
        </div>
      </div>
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
      <div className="min-h-screen bg-[#F1F7F7] flex flex-col items-center justify-center p-4 text-[#2C3636]">
        <div className="bg-white border border-[#D5E5E5] rounded-2xl p-6 sm:p-8 max-w-md w-full space-y-5">
          <div className="flex items-start space-x-3">
            <div
              className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                isArchived
                  ? 'bg-[#F1F7F7] border-[#D5E5E5] text-[#5D6B6B]'
                  : 'bg-[#FDF6EC] border-[#F3D9B1] text-[#8E5B15]'
              }`}
            >
              {isArchived ? <Archive className="w-5 h-5" /> : <ShieldAlert className="w-5 h-5" />}
            </div>
            <div>
              <h2 className="text-base font-extrabold text-[#2C3636]">
                {statusHeading}
              </h2>
              <p className="text-xs text-[#5D6B6B] mt-0.5">
                {memberCompany?.name || 'Your organization'}{' '}
                {memberCompany?.slug ? (
                  <span className="font-mono text-[11px]">({memberCompany.slug})</span>
                ) : null}
              </p>
            </div>
          </div>

          <p className="text-xs text-[#5D6B6B] leading-relaxed">
            {statusDescription}
          </p>

          {displayedReason && (
            <div className="p-3 rounded-xl bg-[#F1F7F7] border border-[#D5E5E5] text-xs space-y-1">
              <span className="text-[11px] font-bold text-[#5D6B6B] uppercase tracking-wider block">
                Administrative Note
              </span>
              <p className="text-[#2C3636] leading-relaxed">{displayedReason}</p>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#D5E5E5]">
            <button
              type="button"
              onClick={async () => {
                const token = await getValidAuthToken();
                if (token) {
                  const verified = await fetchAuthMe(token);
                  if (verified) setAuthSession(verified);
                }
              }}
              className="inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-xl bg-[#F1F7F7] hover:bg-[#E8F4F4] border border-[#D5E5E5] text-[#2C3636] text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Check Status</span>
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="px-4 py-2 rounded-xl bg-[#5D6B6B] hover:bg-[#4A5757] text-white text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Authenticated Enterprise Workspace Flow
  if (authSession?.authenticated) {
    return (
      <>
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
      </>
    );
  }

  return (
    <div className="min-h-screen bg-[#F1F7F7] text-[#2C3636] flex flex-col font-sans antialiased selection:bg-[#B0D7D8] selection:text-[#2C3636]">
      {/* Product Navigation */}
      <Header
        authSession={authSession}
        authMode={authMode}
        onSelectMode={(mode) => {
          setOnboardingToken(null);
          setInvitationToken(null);
          setAuthMode(mode);
        }}
        onSignOut={handleSignOut}
        isConfigured={isSupabaseConfigured}
      />

      {/* Main Product Container */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Unconfigured Alert banner if credentials are not in environment */}
        {!isSupabaseConfigured && <UnconfiguredNotice />}

        {/* Approved Boss Company Onboarding Flow (?onboarding_token=...) */}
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
        ) : invitationToken ? (
          /* PM / SE Team Invitation Acceptance Flow (?token=...) */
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
        ) : (
          /* Unauthenticated Views */
          <>
            {authMode === 'overview' && (
              <>
                {/* Product Hero Banner */}
                <section className="bg-white text-[#2C3636] rounded-3xl p-6 sm:p-10 border border-[#D5E5E5] shadow-2xs relative overflow-hidden">
                  <div className="flex flex-col md:flex-row md:items-start justify-between gap-6 relative z-10">
                    <div className="max-w-xl">
                      <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-full bg-[#E8F4F4] border border-[#B0D7D8] text-[#5D6B6B] text-xs font-bold mb-4">
                        <img
                          src="/assets/logos/sitepoint-circular.png"
                          alt="SITEPOINT"
                          className="w-4 h-4 object-contain rounded-full"
                        />
                        <span>Official Enterprise Construction SaaS</span>
                      </div>

                      <div className="mb-3 flex items-center space-x-3">
                        <img
                          src="/assets/logos/sitepoint-horizontal.png"
                          alt="SITEPOINT"
                          className="h-10 sm:h-12 w-auto max-w-[220px] object-contain"
                        />
                      </div>
                      <p className="text-[#5D6B6B] text-sm sm:text-base leading-relaxed mb-6 font-medium">
                        Purpose-built construction management platform connecting field engineers, project managers, and company leadership with structured daily workflows, verifiable inventory logistics, and authoritative jobsite oversight.
                      </p>

                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        onClick={() => setAuthMode('request-access')}
                        className="inline-flex items-center space-x-2 px-5 py-2.5 rounded-xl bg-[#5D6B6B] hover:bg-[#4A5757] text-white font-bold text-xs shadow-2xs transition-colors cursor-pointer"
                      >
                        <KeyRound className="w-4 h-4" />
                        <span>Request Company Access</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => setAuthMode('signin')}
                        className="inline-flex items-center space-x-2 px-5 py-2.5 rounded-xl bg-white hover:bg-[#F1F7F7] border border-[#D5E5E5] text-[#2C3636] font-semibold text-xs transition-colors cursor-pointer"
                      >
                        <span>Sign In to Existing Account</span>
                      </button>
                    </div>
                  </div>

                  {/* Prominent Circular Brand Identity Showcase */}
                  <div className="hidden md:flex flex-col items-center justify-center p-6 bg-[#F1F7F7] border border-[#D5E5E5] rounded-2xl shrink-0 self-center shadow-2xs">
                      <img
                        src="/assets/logos/sitepoint-circular.png"
                        alt="SITEPOINT Official Brand Mark"
                        className="w-28 h-28 object-contain rounded-full shadow-sm hover:scale-105 transition-transform"
                      />
                      <span className="text-[11px] font-black tracking-wider text-[#2C3636] uppercase mt-3">
                        Official Brand
                      </span>
                      <span className="text-[10px] text-[#5D6B6B] font-semibold">
                        Field Ops Platform
                      </span>
                    </div>
                  </div>
                </section>

                {/* Operational Pillars Overview */}
                <section aria-labelledby="pillars-heading" className="space-y-3">
                  <h2 id="pillars-heading" className="text-sm font-bold text-[#2C3636] tracking-tight">
                    Role-Based Workflows
                  </h2>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {pillars.map((pillar) => (
                      <div
                        key={pillar.title}
                        className="bg-white border border-[#D5E5E5] rounded-2xl p-5 shadow-2xs flex flex-col justify-between"
                      >
                        <div>
                          <div className="flex items-center space-x-2.5 mb-3">
                            <div className={`w-8 h-8 rounded-xl border flex items-center justify-center ${pillar.iconBg}`}>
                              {pillar.icon}
                            </div>
                            <div>
                              <h3 className="text-xs font-bold text-[#2C3636]">{pillar.title}</h3>
                              <p className="text-[11px] text-[#5D6B6B] font-semibold">{pillar.role}</p>
                            </div>
                          </div>
                          <p className="text-xs text-[#5D6B6B] leading-relaxed">
                            {pillar.description}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>

                {/* Platform Architecture Notice */}
                <section className="bg-white border border-[#D5E5E5] rounded-2xl p-5 shadow-2xs">
                  <div className="flex items-start space-x-3">
                    <div className="w-7 h-7 rounded-xl bg-[#E8F4F4] border border-[#B0D7D8] flex items-center justify-center text-[#5D6B6B] shrink-0 mt-0.5">
                      <CheckCircle2 className="w-4 h-4 text-[#5D6B6B]" />
                    </div>
                    <div>
                      <h3 className="text-xs font-bold text-[#2C3636]">Hardened Multi-Tenant Architecture</h3>
                      <p className="text-xs text-[#5D6B6B] leading-relaxed mt-1">
                        PostgreSQL database migrations with strict Row-Level Security, single-active-Boss constraints, creator immutability triggers, and persistent in-app notifications with deduplication are active.
                      </p>
                    </div>
                  </div>
                </section>
              </>
            )}

            {authMode === 'signin' && (
              <SignInForm
                onSuccess={handleSignInSuccess}
                onSwitchToRegister={() => setAuthMode('request-access')}
                onOpenSuperAdminLogin={() => {
                  setSuperAdminNotice(null);
                  navigateToPath('/super-admin');
                }}
                notice={authNotice}
              />
            )}

            {authMode === 'request-access' && (
              <CompanyAccessRequestForm
                onSwitchToSignIn={() => setAuthMode('signin')}
                onBackToOverview={() => setAuthMode('overview')}
              />
            )}
          </>
        )}
      </main>

      {/* Master Recovery Code Modal (shown once post-registration) */}
      {registrationSuccessData && (
        <MasterRecoveryCodeModal
          registrationData={registrationSuccessData}
          onAcknowledge={handleAcknowledgeRecoveryCode}
        />
      )}

      {/* Clean Product Footer in Strict Pastel Palette */}
      <footer className="border-t border-[#D5E5E5] bg-white py-4 text-xs text-[#5D6B6B]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-2">
          <div className="flex items-center space-x-2.5">
            <img
              src="/assets/logos/sitepoint-circular.png"
              alt="SITEPOINT"
              className="w-5 h-5 object-contain rounded-full"
            />
            <img
              src="/assets/logos/sitepoint-horizontal.png"
              alt="SITEPOINT"
              className="h-4 w-auto max-w-[90px] object-contain"
            />
            <span className="text-[#D5E5E5]">·</span>
            <span className="text-[#5D6B6B]">Enterprise Construction SaaS</span>
          </div>
          <div className="flex items-center space-x-3 text-[#5D6B6B] text-[11px]">
            <span>Official Brand Identity</span>
            <span className="text-[#D5E5E5]">·</span>
            <button
              type="button"
              onClick={() => {
                setSuperAdminNotice(null);
                navigateToPath('/super-admin');
              }}
              className="inline-flex items-center space-x-1 text-[#5D6B6B] hover:text-[#2C3636] font-semibold transition-colors cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Platform Admin</span>
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default App;
