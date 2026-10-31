import React, { useState, useEffect, useCallback } from 'react';
import { Header } from './components/Header.tsx';
import { SignInForm } from './components/SignInForm.tsx';
import { RegisterBossForm } from './components/RegisterBossForm.tsx';
import { MasterRecoveryCodeModal } from './components/MasterRecoveryCodeModal.tsx';
import { AuthenticatedWorkspace } from './components/AuthenticatedWorkspace.tsx';
import { UnconfiguredNotice } from './components/UnconfiguredNotice.tsx';
import { AcceptInvitationView } from './components/AcceptInvitationView.tsx';
import { HardHat, ClipboardList, Building2, CheckCircle2, ArrowRight, KeyRound } from 'lucide-react';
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

  // Handler: When user confirms they saved the master recovery code
  const handleAcknowledgeRecoveryCode = async () => {
    if (!registrationSuccessData) return;

    const identifier = registrationSuccessData.user.loginIdentifier;
    const password = pendingPassword;

    setRegistrationSuccessData(null);
    setPendingPassword(null);

    // If client is configured and password is known, auto sign-in
    if (isSupabaseConfigured && password) {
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

    // Default: switch to sign in view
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

  const pillars = [
    {
      title: 'Field Execution',
      role: 'Site Engineers',
      icon: <HardHat className="w-4 h-4 text-amber-500" />,
      iconBg: 'bg-amber-50 border-amber-200',
      description: 'Standardized daily field reporting, progress tracking, and on-site task execution.',
    },
    {
      title: 'Project Coordination',
      role: 'Project Managers',
      icon: <ClipboardList className="w-4 h-4 text-sky-600" />,
      iconBg: 'bg-sky-50 border-sky-200',
      description: 'Cross-site coordination, schedule alignment, and operational oversight across active projects.',
    },
    {
      title: 'Company Governance',
      role: 'Company Leadership',
      icon: <Building2 className="w-4 h-4 text-slate-800" />,
      iconBg: 'bg-slate-100 border-slate-300',
      description: 'Multi-tenant organization oversight, team permissions, and centralized activity auditability.',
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
    <div className="min-h-screen bg-slate-100/70 text-slate-800 flex flex-col font-sans antialiased">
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
                <section className="bg-slate-900 text-white rounded-xl p-6 sm:p-8 border border-slate-800 shadow-sm relative overflow-hidden">
                  <div className="max-w-2xl">
                    <div className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-semibold mb-4">
                      <span>Construction Site Management Platform</span>
                    </div>

                    <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white mb-3">
                      SITEPOINT
                    </h1>
                    <p className="text-slate-300 text-sm sm:text-base leading-relaxed mb-6">
                      Purpose-built construction management software connecting field engineers, project managers, and company leadership with structured daily workflows and reliable site oversight.
                    </p>

                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        onClick={() => setAuthMode('register')}
                        className="inline-flex items-center space-x-2 px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 active:bg-amber-600 text-slate-950 font-bold text-xs shadow-xs transition-colors"
                      >
                        <KeyRound className="w-4 h-4" />
                        <span>Register Company & Boss</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => setAuthMode('signin')}
                        className="inline-flex items-center space-x-2 px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-semibold text-xs transition-colors"
                      >
                        <span>Sign In to Existing Account</span>
                      </button>
                    </div>
                  </div>
                </section>

                {/* Operational Pillars Overview */}
                <section aria-labelledby="pillars-heading" className="space-y-3">
                  <h2 id="pillars-heading" className="text-sm font-bold text-slate-900 tracking-tight">
                    Role-Based Workflows
                  </h2>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {pillars.map((pillar) => (
                      <div
                        key={pillar.title}
                        className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs flex flex-col justify-between"
                      >
                        <div>
                          <div className="flex items-center space-x-2.5 mb-3">
                            <div className={`w-8 h-8 rounded-lg border flex items-center justify-center ${pillar.iconBg}`}>
                              {pillar.icon}
                            </div>
                            <div>
                              <h3 className="text-xs font-bold text-slate-900">{pillar.title}</h3>
                              <p className="text-[11px] text-slate-500">{pillar.role}</p>
                            </div>
                          </div>
                          <p className="text-xs text-slate-600 leading-relaxed">
                            {pillar.description}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>

                {/* Platform Status Notice */}
                <section className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
                  <div className="flex items-start space-x-3">
                    <div className="w-6 h-6 rounded-md bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600 flex-shrink-0 mt-0.5">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <h3 className="text-xs font-bold text-slate-900">Authentication & Security Architecture (Phase 2C)</h3>
                      <p className="text-xs text-slate-600 leading-relaxed mt-1">
                        Hardened database migrations with Row-Level Security, single-active-Boss constraints, creator immutability triggers, and secure server Admin API provisioning are deployed.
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
      <footer className="border-t border-slate-200 bg-white py-4 text-xs text-slate-500">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-2">
          <div className="flex items-center space-x-2">
            <span className="font-semibold text-slate-700">SITEPOINT</span>
            <span>·</span>
            <span>Construction Site Management Platform</span>
          </div>
          <div className="flex items-center space-x-2 text-slate-500 text-[11px]">
            <span>Phase 2D · Invitations & Role Provisioning</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
