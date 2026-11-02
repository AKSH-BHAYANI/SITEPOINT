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
  Building
} from 'lucide-react';
import { AuthSessionState, RegisterBossResponse, UserRole } from './types/auth.ts';
import { Header } from './components/Header.tsx';
import { SignInForm } from './components/SignInForm.tsx';
import { RegisterBossForm } from './components/RegisterBossForm.tsx';
import { MasterRecoveryCodeModal } from './components/MasterRecoveryCodeModal.tsx';
import { AuthenticatedWorkspace } from './components/AuthenticatedWorkspace.tsx';
import { UnconfiguredNotice } from './components/UnconfiguredNotice.tsx';
import { AcceptInvitationView } from './components/AcceptInvitationView.tsx';
import { getSupabaseClient, isSupabaseConfigured } from './lib/supabase.ts';

export function App() {
  const [authSession, setAuthSession] = useState<AuthSessionState | null>(null);
  const [authMode, setAuthMode] = useState<'overview' | 'signin' | 'register'>('overview');
  const [registrationSuccessData, setRegistrationSuccessData] = useState<RegisterBossResponse | null>(null);
  const [invitationToken, setInvitationToken] = useState<string | null>(null);

  // Check URL parameters for invitation token on initial load
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const token = params.get('token');
      if (token) {
        setInvitationToken(token);
      }
    }
  }, []);

  // Fetch verified user profile & company membership from backend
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
        user: data.user,
        membership: data.membership,
      };
    } catch (err) {
      console.warn('[SITEPOINT_AUTH] Failed to verify session with backend /api/auth/me:', err);
      return null;
    }
  }, []);

  // Proactively check existing Supabase session on app initialization
  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (session?.access_token) {
        const verifiedSession = await fetchAuthMe(session.access_token);
        if (verifiedSession) {
          setAuthSession(verifiedSession);
        }
      }
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (_event, session) => {
      if (session?.access_token) {
        const verifiedSession = await fetchAuthMe(session.access_token);
        if (verifiedSession) {
          setAuthSession(verifiedSession);
        }
      } else {
        setAuthSession(null);
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [fetchAuthMe]);

  const handleSignInSuccess = async (accessToken: string) => {
    const verified = await fetchAuthMe(accessToken);
    if (verified) {
      setAuthSession(verified);
    }
  };

  const handleRegistrationSuccess = async (regData: RegisterBossResponse, plaintextPassword?: string) => {
    setRegistrationSuccessData(regData);
    const supabase = getSupabaseClient();
    if (supabase && plaintextPassword) {
      try {
        const { data: signinData } = await supabase.auth.signInWithPassword({
          email: regData.user.loginIdentifier.includes('@')
            ? regData.user.loginIdentifier
            : `${regData.user.loginIdentifier}@sitepoint.internal`,
          password: plaintextPassword,
        });
        if (signinData?.session?.access_token) {
          const verified = await fetchAuthMe(signinData.session.access_token);
          if (verified) {
            setAuthSession(verified);
            return;
          }
        }
      } catch (e) {
        console.warn('Auto signin failed post-registration:', e);
      }
    }
    setAuthSession({
      authenticated: true,
      user: regData.user,
      membership: {
        role: 'boss',
        status: 'active',
        company: regData.company,
      },
    });
  };

  const handleAcknowledgeRecoveryCode = () => {
    setRegistrationSuccessData(null);
  };

  const handleSignOut = async () => {
    const supabase = getSupabaseClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    setAuthSession(null);
    setAuthMode('overview');
  };

  const handleLaunchPreview = (role: UserRole) => {
    const roleTitles: Record<UserRole, string> = {
      boss: 'Kishore Bhayani (Company Boss)',
      project_manager: 'Marcus Sterling (Project Manager)',
      site_engineer: 'Sarah Lin (Site Engineer)',
    };

    const simulatedSession: AuthSessionState = {
      authenticated: true,
      user: {
        id: `preview-user-${role}`,
        loginIdentifier: `${role}-preview@sarjan.sitepoint.internal`,
        fullName: roleTitles[role],
      },
      membership: {
        role: role,
        status: 'active',
        company: {
          id: 'company-sarjan-uuid',
          name: 'Sarjan Construction',
          slug: 'sarjan',
        },
      },
    };

    setAuthSession(simulatedSession);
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
    <div className="min-h-screen bg-[#F1F7F7] text-[#2C3636] flex flex-col font-sans antialiased selection:bg-[#B0D7D8] selection:text-[#2C3636]">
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

        {/* Invitation Acceptance Flow */}
        {invitationToken ? (
          <AcceptInvitationView
            token={invitationToken}
            onSuccess={(token) => {
              setInvitationToken(null);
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
              setAuthMode('overview');
            }}
            onSwitchToSignIn={() => {
              setInvitationToken(null);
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
                        <span className="text-xs font-black uppercase tracking-wider text-[#5D6B6B] bg-[#E8F4F4] border border-[#B0D7D8] px-2 py-0.5 rounded-lg">
                          2.0
                        </span>
                      </div>
                      <p className="text-[#5D6B6B] text-sm sm:text-base leading-relaxed mb-6 font-medium">
                        Purpose-built construction management platform connecting field engineers, project managers, and company leadership with structured daily workflows, verifiable inventory logistics, and authoritative jobsite oversight.
                      </p>

                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        onClick={() => setAuthMode('register')}
                        className="inline-flex items-center space-x-2 px-5 py-2.5 rounded-xl bg-[#5D6B6B] hover:bg-[#4A5757] text-white font-bold text-xs shadow-2xs transition-colors cursor-pointer"
                      >
                        <KeyRound className="w-4 h-4" />
                        <span>Register Company & Boss</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => setAuthMode('signin')}
                        className="inline-flex items-center space-x-2 px-5 py-2.5 rounded-xl bg-white hover:bg-[#F1F7F7] border border-[#D5E5E5] text-[#2C3636] font-semibold text-xs transition-colors cursor-pointer"
                      >
                        <span>Sign In to Existing Account</span>
                      </button>
                    </div>

                    {/* Instant Interactive Role Dashboard Previews */}
                    <div className="mt-8 pt-6 border-t border-[#E5EDED]">
                      <span className="text-[11px] font-bold text-[#5D6B6B] uppercase tracking-wider block mb-3">
                        Explore Live Role Dashboards
                      </span>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          onClick={() => handleLaunchPreview('boss')}
                          className="px-4 py-2 rounded-xl bg-[#5D6B6B] hover:bg-[#4A5757] text-white font-bold text-xs transition-all shadow-2xs cursor-pointer inline-flex items-center space-x-1.5"
                        >
                          <Building2 className="w-3.5 h-3.5" />
                          <span>Boss Dashboard</span>
                        </button>
                        <button
                          onClick={() => handleLaunchPreview('project_manager')}
                          className="px-4 py-2 rounded-xl bg-white hover:bg-[#F1F7F7] border border-[#D5E5E5] text-[#2C3636] font-bold text-xs transition-all shadow-2xs cursor-pointer inline-flex items-center space-x-1.5"
                        >
                          <ClipboardList className="w-3.5 h-3.5 text-[#5D6B6B]" />
                          <span>Project Manager Dashboard</span>
                        </button>
                        <button
                          onClick={() => handleLaunchPreview('site_engineer')}
                          className="px-4 py-2 rounded-xl bg-white hover:bg-[#F1F7F7] border border-[#D5E5E5] text-[#2C3636] font-bold text-xs transition-all shadow-2xs cursor-pointer inline-flex items-center space-x-1.5"
                        >
                          <HardHat className="w-3.5 h-3.5 text-[#5D6B6B]" />
                          <span>Site Engineer Dashboard</span>
                        </button>
                      </div>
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

                        <button
                          onClick={() => handleLaunchPreview(pillar.roleKey)}
                          className="mt-4 pt-3 border-t border-[#E5EDED] text-xs font-bold text-[#5D6B6B] hover:text-[#2C3636] flex items-center justify-between cursor-pointer"
                        >
                          <span>Preview {pillar.role} View</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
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
          <div className="flex items-center space-x-2 text-[#5D6B6B] text-[11px]">
            <span>Official Brand Identity · 2.0</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default App;
