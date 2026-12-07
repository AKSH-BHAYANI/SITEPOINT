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
      icon: <Building2 className="w-4 h-4 text-[#6B7280]" />,
      iconBg: 'bg-[#EEF2FF] border-[#4F46E5]',
      description: 'Multi-tenant organization oversight, all-sites visibility, inventory audits, team invitations, and centralized governance.',
    },
    {
      title: 'Project Coordination',
      role: 'Project Managers',
      roleKey: 'project_manager' as const,
      icon: <ClipboardList className="w-4 h-4 text-[#6B7280]" />,
      iconBg: 'bg-[#EEF2FF] border-[#4F46E5]',
      description: 'Cross-site coordination, task assignments, material dispatch authorization, and equipment mobilization across active projects.',
    },
    {
      title: 'Field Execution',
      role: 'Site Engineers',
      roleKey: 'site_engineer' as const,
      icon: <HardHat className="w-4 h-4 text-[#6B7280]" />,
      iconBg: 'bg-[#EEF2FF] border-[#4F46E5]',
      description: 'Standardized daily roll-call attendance, material truck receiving, and verified photographic task completion evidence.',
    },
  ];

  // Session Initialization Loading Screen
  if (isInitializingAuth) {
    return (
      <div className="min-h-screen bg-[#F6F7F9] flex flex-col items-center justify-center p-4">
        <div className="flex flex-col items-center space-y-4">
          <img
            src="/assets/logos/sitepoint-circular.png"
            alt="SITEPOINT"
            className="w-16 h-16 object-contain rounded-full animate-pulse shadow-sm"
          />
          <div className="flex items-center space-x-2 text-[#6B7280] text-xs font-semibold">
            <Loader2 className="w-4 h-4 animate-spin text-[#6B7280]" />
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
      <div className="min-h-screen bg-[#F6F7F9] flex flex-col items-center justify-center p-4 text-[#111827]">
        <div className="bg-white border border-[#EAECEF] rounded-lg p-6 sm:p-8 max-w-md w-full text-center space-y-4">
          <h2 className="text-base font-extrabold text-[#111827]">No Active Organization Membership</h2>
          <p className="text-xs text-[#6B7280] leading-relaxed">
            Your account ({authSession.user?.email || authSession.user?.loginIdentifier}) does not currently have an active company role assigned.
          </p>
          <button
            type="button"
            onClick={handleSignOut}
            className="px-4 py-2 rounded-lg bg-[#111827] hover:bg-[#4338CA] text-white text-xs font-bold cursor-pointer"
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
      <div className="min-h-screen bg-[#F6F7F9] flex flex-col items-center justify-center p-4 text-[#111827]">
        <div className="bg-white border border-[#EAECEF] rounded-lg p-6 sm:p-8 max-w-md w-full space-y-5">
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
              className="inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-lg bg-[#F6F7F9] hover:bg-[#EEF2FF] border border-[#EAECEF] text-[#111827] text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Check Status</span>
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="px-4 py-2 rounded-lg bg-[#111827] hover:bg-[#4338CA] text-white text-xs font-bold cursor-pointer whitespace-nowrap"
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
    <div className="min-h-screen bg-[#F6F7F9] text-[#111827] flex flex-col font-sans antialiased selection:bg-[#4F46E5] selection:text-[#111827]">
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
                {/* Product Overview */}
                <section className="bg-white text-[#111827] rounded-xl p-6 sm:p-8 border border-[#EAECEF]">
                  <div className="max-w-2xl">
                    <div className="mb-4 flex items-center space-x-3">
                      <img
                        src="/assets/logos/sitepoint-horizontal.png"
                        alt="SITEPOINT"
                        className="h-9 sm:h-10 w-auto max-w-[200px] object-contain"
                      />
                      <span className="inline-flex items-center px-2 py-0.5 rounded bg-[#F3F4F6] border border-[#EAECEF] text-[#6B7280] text-[11px] font-medium">
                        Construction Operations
                      </span>
                    </div>

                    <h1 className="text-xl sm:text-2xl font-semibold text-[#111827] tracking-tight mb-2">
                      Multi-site construction operations, inventory, and field reporting.
                    </h1>
                    <p className="text-[#6B7280] text-sm leading-relaxed mb-6">
                      Built for construction company leadership, project managers, and site engineers to coordinate daily site progress, material logistics, workforce attendance, and equipment status.
                    </p>

                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        onClick={() => setAuthMode('request-access')}
                        className="inline-flex items-center space-x-2 px-4 py-2 rounded-lg bg-[#111827] hover:bg-[#4338CA] text-white font-medium text-xs transition-colors cursor-pointer"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>Request Company Access</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => setAuthMode('signin')}
                        className="inline-flex items-center space-x-2 px-4 py-2 rounded-lg bg-white hover:bg-[#F6F7F9] border border-[#E5E7EB] text-[#111827] font-medium text-xs transition-colors cursor-pointer"
                      >
                        <span>Sign In</span>
                      </button>
                    </div>
                  </div>
                </section>

                {/* Operational Pillars Overview */}
                <section aria-labelledby="pillars-heading" className="space-y-3">
                  <h2 id="pillars-heading" className="text-sm font-bold text-[#111827] tracking-tight">
                    Role-Based Workflows
                  </h2>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {pillars.map((pillar) => (
                      <div
                        key={pillar.title}
                        className="bg-white border border-[#EAECEF] rounded-lg p-5 shadow-2xs flex flex-col justify-between"
                      >
                        <div>
                          <div className="flex items-center space-x-2.5 mb-3">
                            <div className={`w-8 h-8 rounded-lg border flex items-center justify-center ${pillar.iconBg}`}>
                              {pillar.icon}
                            </div>
                            <div>
                              <h3 className="text-xs font-bold text-[#111827]">{pillar.title}</h3>
                              <p className="text-[11px] text-[#6B7280] font-semibold">{pillar.role}</p>
                            </div>
                          </div>
                          <p className="text-xs text-[#6B7280] leading-relaxed">
                            {pillar.description}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>

                {/* Platform Architecture Notice */}
                <section className="bg-white border border-[#EAECEF] rounded-lg p-5 shadow-2xs">
                  <div className="flex items-start space-x-3">
                    <div className="w-7 h-7 rounded-lg bg-[#EEF2FF] border border-[#C7D2FE] flex items-center justify-center text-[#6B7280] shrink-0 mt-0.5">
                      <CheckCircle2 className="w-4 h-4 text-[#6B7280]" />
                    </div>
                    <div>
                      <h3 className="text-xs font-bold text-[#111827]">Hardened Multi-Tenant Architecture</h3>
                      <p className="text-xs text-[#6B7280] leading-relaxed mt-1">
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

      {/* Clean Enterprise Footer */}
      <footer className="border-t border-[#EAECEF] bg-white py-4 text-xs text-[#6B7280]">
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
            <span className="text-[#EAECEF]">·</span>
            <span className="text-[#6B7280]">Enterprise Construction SaaS</span>
          </div>
          <div className="flex items-center space-x-3 text-[#6B7280] text-[11px]">
            <span>Official Brand Identity</span>
            <span className="text-[#EAECEF]">·</span>
            <button
              type="button"
              onClick={() => {
                setSuperAdminNotice(null);
                navigateToPath('/super-admin');
              }}
              className="inline-flex items-center space-x-1 text-[#6B7280] hover:text-[#111827] font-semibold transition-colors cursor-pointer"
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
