import React, { useState, useEffect, useCallback } from 'react';
import { Header } from './components/Header.tsx';
import { SignInForm } from './components/SignInForm.tsx';
import { RegisterBossForm } from './components/RegisterBossForm.tsx';
import { MasterRecoveryCodeModal } from './components/MasterRecoveryCodeModal.tsx';
import { AuthenticatedWorkspace } from './components/AuthenticatedWorkspace.tsx';
import { UnconfiguredNotice } from './components/UnconfiguredNotice.tsx';
import { AcceptInvitationView } from './components/AcceptInvitationView.tsx';
import { HardHat, ClipboardList, Building2, CheckCircle2, ArrowRight, KeyRound, Sparkles } from 'lucide-react';
import { AuthSessionState, RegisterBossResponse } from './types/auth.ts';
import { getSupabaseClient, isSupabaseConfigured } from './lib/supabase.ts';

export default function App() {
  const [authSession, setAuthSession] = useState<AuthSessionState | null>(null);
  const [authMode, setAuthMode] = useState<'overview' | 'signin' | 'register'>('overview');
  const [registrationSuccessData, setRegistrationSuccessData] = useState<RegisterBossResponse | null>(null);
  const [pendingPassword, setPendingPassword] = useState<string | null>(null);
  const [sessionLoading, setSessionLoading] = useState<boolean>(true);
  const [inviteToken, setInviteToken] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      return params.get('invite') || params.get('token');
    }
    return null;
  });

  // Fetch verified profile & company membership from server API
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

      const data: AuthSessionState = await res.json();
      return data;
    } catch (err) {
      console.warn('[SITEPOINT] Failed to verify session with /api/auth/me:', err);
      return null;
    }
  }, []);

  // Listen to Supabase Auth state and bootstrap active session
  useEffect(() => {
    if (!isSupabaseConfigured) {
      setSessionLoading(false);
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      setSessionLoading(false);
      return;
    }

    // 1. Initial session check
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (session?.access_token) {
        const verified = await fetchAuthMe(session.access_token);
        if (verified?.authenticated) {
          setAuthSession(verified);
        }
      }
      setSessionLoading(false);
    }).catch(() => {
      setSessionLoading(false);
    });

    // 2. Auth state subscription
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      if ((event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') && session?.access_token) {
        const verified = await fetchAuthMe(session.access_token);
        if (verified?.authenticated) {
          setAuthSession(verified);
        }
      } else if (event === 'SIGNED_OUT') {
        setAuthSession(null);
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [fetchAuthMe]);

  // Handler: Sign in success from SignInForm
  const handleSignInSuccess = async (accessToken: string) => {
    const verified = await fetchAuthMe(accessToken);
    if (verified?.authenticated) {
      setAuthSession(verified);
    }
  };

  // Handler: Successful registration from RegisterBossForm
  const handleRegistrationSuccess = (data: RegisterBossResponse, plaintextPassword: string) => {
    setRegistrationSuccessData(data);
    setPendingPassword(plaintextPassword);
  };

  // Handler: Dismiss recovery modal
  const handleAcknowledgeRecoveryCode = async () => {
    const identifier = registrationSuccessData?.user.loginIdentifier;
    const password = pendingPassword;

    setRegistrationSuccessData(null);
    setPendingPassword(null);

    if (identifier && password && isSupabaseConfigured) {
      const supabase = getSupabaseClient();
      if (supabase) {
        try {
          const { data, error } = await supabase.auth.signInWithPassword({
            email: identifier,
            password: password,
          });

          if (!error && data.session) {
            await handleSignInSuccess(data.session.access_token);
            return;
          }
        } catch (e) {
          console.warn('[SITEPOINT] Auto sign-in failed after registration, switching to sign-in screen:', e);
        }
      }
    }

    setAuthMode('signin');
  };

  // Handler: Sign Out
  const handleSignOut = async () => {
    if (isSupabaseConfigured) {
      const supabase = getSupabaseClient();
      if (supabase) {
        await supabase.auth.signOut();
      }
    }
    setAuthSession(null);
    setAuthMode('overview');
  };

  // Instant Interactive Role Preview Launcher (Boss, PM, SE)
  const handleLaunchPreview = (role: 'boss' | 'project_manager' | 'site_engineer') => {
    const roleName = role === 'boss' 
      ? 'Arthur Vance (Company Boss)' 
      : role === 'project_manager' 
      ? 'Elena Rostova (Project Manager)' 
      : 'Marcus Reid (Site Engineer)';

    const identifier = role === 'boss'
      ? 'boss@timberline.sitepoint.internal'
      : role === 'project_manager'
      ? 'elena@timberline.sitepoint.internal'
      : 'marcus@timberline.sitepoint.internal';

    setAuthSession({
      authenticated: true,
      user: {
        id: `demo-${role}-user-id`,
        fullName: roleName,
        loginIdentifier: identifier,
      },
      membership: {
        company: {
          id: 'demo-company-id',
          name: 'Timberline Civil Works',
          slug: 'timberline',
        },
        role,
        status: 'active',
      },
    });
  };

  const pillars = [
    {
      title: 'Company Governance',
      role: 'Company Boss',
      roleKey: 'boss' as const,
      icon: <Building2 className="w-4 h-4 text-[#D9C7A3]" />,
      iconBg: 'bg-[#3E5A3F] border-[#B08D57]/40',
      description: 'Multi-tenant organization oversight, all-sites visibility, inventory audits, team invitations, and centralized governance.',
    },
    {
      title: 'Project Coordination',
      role: 'Project Managers',
      roleKey: 'project_manager' as const,
      icon: <ClipboardList className="w-4 h-4 text-[#8CA98C]" />,
      iconBg: 'bg-[#243625] border-[#8CA98C]/35',
      description: 'Cross-site coordination, task assignments, material dispatch authorization, and equipment mobilization across active projects.',
    },
    {
      title: 'Field Execution',
      role: 'Site Engineers',
      roleKey: 'site_engineer' as const,
      icon: <HardHat className="w-4 h-4 text-[#A3D9A5]" />,
      iconBg: 'bg-[#3E5A3F]/50 border-[#8CA98C]/40',
      description: 'Standardized daily roll-call attendance, material truck receiving, and verified photographic task completion evidence.',
    },
  ];

  // Authenticated Enterprise Workspace Flow
  if (authSession?.authenticated) {
    return (
      <>
        {!isSupabaseConfigured && <UnconfiguredNotice />}
        <AuthenticatedWorkspace
          authSession={authSession}
          onRefresh={async () => {
            const supabase = getSupabaseClient();
            if (supabase) {
              const { data } = await supabase.auth.getSession();
              if (data.session?.access_token) {
                const verified = await fetchAuthMe(data.session.access_token);
                if (verified) setAuthSession(verified);
              }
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
    <div className="min-h-screen bg-[#0B0F0D] text-[#F5F2EB] flex flex-col font-sans antialiased selection:bg-[#B08D57] selection:text-[#0B0F0D]">
      {/* Product Navigation */}
      <Header
        authSession={authSession}
        authMode={authMode}
        onSelectMode={(mode) => setAuthMode(mode)}
        onSignOut={handleSignOut}
        isConfigured={isSupabaseConfigured}
      />

      {/* Main Product Container */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Unconfigured Alert banner if credentials are not in environment */}
        {!isSupabaseConfigured && <UnconfiguredNotice />}

        {inviteToken ? (
          <AcceptInvitationView
            token={inviteToken}
            onSuccess={async (accessToken) => {
              setInviteToken(null);
              window.history.replaceState({}, '', '/');
              if (accessToken) {
                await handleSignInSuccess(accessToken);
              }
            }}
            onCancel={() => {
              setInviteToken(null);
              window.history.replaceState({}, '', '/');
            }}
            onSwitchToSignIn={() => {
              setInviteToken(null);
              setAuthMode('signin');
              window.history.replaceState({}, '', '/');
            }}
          />
        ) : (
          /* Unauthenticated Views */
          <>
            {authMode === 'overview' && (
              <>
                {/* Product Hero Banner */}
                <section className="bg-[#1F2A1F] text-[#F5F2EB] rounded-2xl p-6 sm:p-8 border border-[#8CA98C]/25 shadow-xl relative overflow-hidden">
                  <div className="max-w-2xl relative z-10">
                    <div className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded bg-[#3E5A3F]/50 border border-[#B08D57]/40 text-[#D9C7A3] text-xs font-semibold mb-4">
                      <Sparkles className="w-3.5 h-3.5 text-[#B08D57]" />
                      <span>Forest & Earth Theme · Modern Construction SaaS</span>
                    </div>

                    <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-[#F5F2EB] mb-3">
                      SITEPOINT
                    </h1>
                    <p className="text-[#C9D6C9] text-sm sm:text-base leading-relaxed mb-6">
                      Purpose-built construction management software connecting field engineers, project managers, and company leadership with structured daily workflows, verifiable inventory logistics, and authoritative site oversight.
                    </p>

                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        onClick={() => setAuthMode('register')}
                        className="inline-flex items-center space-x-2 px-4 py-2.5 rounded-lg bg-[#B08D57] hover:bg-[#C4A066] active:bg-[#9B7946] text-[#0B0F0D] font-bold text-xs shadow-md transition-colors cursor-pointer"
                      >
                        <KeyRound className="w-4 h-4" />
                        <span>Register Company & Boss</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => setAuthMode('signin')}
                        className="inline-flex items-center space-x-2 px-4 py-2.5 rounded-lg bg-[#3E5A3F] hover:bg-[#4C6E4D] border border-[#8CA98C]/30 text-[#F5F2EB] font-semibold text-xs transition-colors cursor-pointer"
                      >
                        <span>Sign In to Existing Account</span>
                      </button>
                    </div>

                    {/* Instant Interactive Role Dashboard Previews */}
                    <div className="mt-7 pt-5 border-t border-[#8CA98C]/20">
                      <span className="text-[11px] font-bold text-[#D9C7A3] uppercase tracking-wider block mb-2.5">
                        Explore Live Role Dashboards
                      </span>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          onClick={() => handleLaunchPreview('boss')}
                          className="px-3.5 py-2 rounded-lg bg-[#B08D57] hover:bg-[#C4A066] text-[#0B0F0D] font-bold text-xs transition-all shadow-xs cursor-pointer inline-flex items-center space-x-1.5"
                        >
                          <Building2 className="w-3.5 h-3.5" />
                          <span>Boss Dashboard</span>
                        </button>
                        <button
                          onClick={() => handleLaunchPreview('project_manager')}
                          className="px-3.5 py-2 rounded-lg bg-[#3E5A3F] hover:bg-[#4C6E4D] border border-[#8CA98C]/30 text-[#F5F2EB] font-semibold text-xs transition-all shadow-xs cursor-pointer inline-flex items-center space-x-1.5"
                        >
                          <ClipboardList className="w-3.5 h-3.5 text-[#D9C7A3]" />
                          <span>Project Manager Dashboard</span>
                        </button>
                        <button
                          onClick={() => handleLaunchPreview('site_engineer')}
                          className="px-3.5 py-2 rounded-lg bg-[#243625] hover:bg-[#344C35] border border-[#8CA98C]/40 text-[#A3D9A5] font-semibold text-xs transition-all shadow-xs cursor-pointer inline-flex items-center space-x-1.5"
                        >
                          <HardHat className="w-3.5 h-3.5" />
                          <span>Site Engineer Dashboard</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </section>

                {/* Operational Pillars Overview */}
                <section aria-labelledby="pillars-heading" className="space-y-3">
                  <h2 id="pillars-heading" className="text-sm font-bold text-[#F5F2EB] tracking-tight">
                    Role-Based Workflows
                  </h2>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {pillars.map((pillar) => (
                      <div
                        key={pillar.title}
                        className="bg-[#1F2A1F] border border-[#8CA98C]/25 rounded-xl p-5 shadow-md flex flex-col justify-between"
                      >
                        <div>
                          <div className="flex items-center space-x-2.5 mb-3">
                            <div className={`w-8 h-8 rounded-lg border flex items-center justify-center ${pillar.iconBg}`}>
                              {pillar.icon}
                            </div>
                            <div>
                              <h3 className="text-xs font-bold text-[#F5F2EB]">{pillar.title}</h3>
                              <p className="text-[11px] text-[#D9C7A3]">{pillar.role}</p>
                            </div>
                          </div>
                          <p className="text-xs text-[#8CA98C] leading-relaxed">
                            {pillar.description}
                          </p>
                        </div>

                        <button
                          onClick={() => handleLaunchPreview(pillar.roleKey)}
                          className="mt-4 pt-3 border-t border-[#8CA98C]/20 text-xs font-semibold text-[#D9C7A3] hover:text-[#B08D57] flex items-center justify-between cursor-pointer"
                        >
                          <span>Preview {pillar.role} View</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </section>

                {/* Platform Status Notice */}
                <section className="bg-[#1F2A1F] border border-[#8CA98C]/25 rounded-xl p-5 shadow-md">
                  <div className="flex items-start space-x-3">
                    <div className="w-6 h-6 rounded-md bg-[#3E5A3F]/50 border border-[#8CA98C]/40 flex items-center justify-center text-[#A3D9A5] shrink-0 mt-0.5">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <h3 className="text-xs font-bold text-[#F5F2EB]">Construction Enterprise Architecture</h3>
                      <p className="text-xs text-[#8CA98C] leading-relaxed mt-1">
                        Hardened database migrations with Row-Level Security, single-active-Boss constraints, creator immutability triggers, and persistent in-app notifications with deduplication are active.
                      </p>
                    </div>
                  </div>
                </section>
              </>
            )}

            {authMode === 'signin' && (
              <SignInForm
                onSuccess={handleSignInSuccess}
                onSwitchToRegister={() => setAuthMode('register')}
              />
            )}

            {authMode === 'register' && (
              <RegisterBossForm
                onSuccess={handleRegistrationSuccess}
                onSwitchToSignIn={() => setAuthMode('signin')}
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

      {/* Clean Minimal Product Footer */}
      <footer className="border-t border-[#8CA98C]/20 bg-[#1A251B] py-4 text-xs text-[#8CA98C]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-2">
          <div className="flex items-center space-x-2">
            <span className="font-semibold text-[#F5F2EB]">SITEPOINT</span>
            <span>·</span>
            <span className="text-[#8CA98C]">Forest & Earth Edition</span>
          </div>
          <div className="flex items-center space-x-2 text-[#8CA98C] text-[11px]">
            <span>6-Colour Architectural Palette Verified</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
