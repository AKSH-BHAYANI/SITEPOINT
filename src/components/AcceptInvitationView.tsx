import React, { useState, useEffect } from 'react';
import { 
  Building2, 
  ShieldCheck, 
  User, 
  Lock, 
  ArrowRight, 
  AlertCircle, 
  CheckCircle2, 
  Clock, 
  Ban, 
  Loader2 
} from 'lucide-react';
import { ValidateInvitationResponse, AcceptInvitationResponse } from '../types/auth.ts';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase.ts';

interface AcceptInvitationViewProps {
  token: string;
  onSuccess: (accessToken?: string) => void;
  onCancel: () => void;
  onSwitchToSignIn: () => void;
}

export const AcceptInvitationView: React.FC<AcceptInvitationViewProps> = ({
  token,
  onSuccess,
  onCancel,
  onSwitchToSignIn,
}) => {
  const [validating, setValidating] = useState(true);
  const [validationResult, setValidationResult] = useState<ValidateInvitationResponse | null>(null);

  const [fullName, setFullName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [acceptedSuccess, setAcceptedSuccess] = useState<AcceptInvitationResponse | null>(null);

  // Validate token on mount
  useEffect(() => {
    let isMounted = true;
    async function validate() {
      try {
        const res = await fetch(`/api/invitations/validate?token=${encodeURIComponent(token)}`);
        const data: ValidateInvitationResponse = await res.json();
        if (isMounted) {
          setValidationResult(data);
          setValidating(false);
        }
      } catch (err: any) {
        if (isMounted) {
          setValidationResult({
            valid: false,
            error: 'Unable to reach invitation validation server.',
            reason: 'NOT_FOUND',
          });
          setValidating(false);
        }
      }
    }
    validate();
    return () => {
      isMounted = false;
    };
  }, [token]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (fullName.trim().length < 2) {
      setError('Please provide your full name (minimum 2 characters).');
      return;
    }

    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }

    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/invitations/accept', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token,
          fullName: fullName.trim(),
          phoneNumber: phoneNumber.trim() || undefined,
          password,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to accept invitation.');
      }

      setAcceptedSuccess(data as AcceptInvitationResponse);

      // Attempt automatic sign-in if client is configured
      if (isSupabaseConfigured && validationResult?.invitation?.loginIdentifier) {
        const supabase = getSupabaseClient();
        if (supabase) {
          try {
            const { data: authData } = await supabase.auth.signInWithPassword({
              email: validationResult.invitation.loginIdentifier,
              password,
            });
            if (authData.session?.access_token) {
              onSuccess(authData.session.access_token);
              return;
            }
          } catch (signInErr) {
            console.warn('[SITEPOINT] Auto sign-in after invite acceptance skipped:', signInErr);
          }
        }
      }
    } catch (err: any) {
      setError(err?.message || 'Network error accepting invitation.');
    } finally {
      setSubmitting(false);
    }
  };

  // 1. Loading State
  if (validating) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 max-w-md mx-auto text-center shadow-xs">
        <Loader2 className="w-8 h-8 text-amber-500 animate-spin mx-auto mb-3" />
        <h3 className="text-sm font-bold text-slate-800">Verifying Invitation Token...</h3>
        <p className="text-xs text-slate-500 mt-1">Checking cryptographic signature and expiration status.</p>
      </div>
    );
  }

  // 2. Success state (if auto-signin did not immediately trigger)
  if (acceptedSuccess) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 max-w-md mx-auto text-center shadow-xs space-y-4">
        <div className="w-12 h-12 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600 mx-auto">
          <CheckCircle2 className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-extrabold text-slate-900">Welcome to SITEPOINT</h2>
        <p className="text-xs text-slate-600 leading-relaxed">
          Your account has been activated and enrolled in your company organization.
        </p>
        <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono text-slate-800 break-all select-all">
          {acceptedSuccess.user.loginIdentifier}
        </div>
        <button
          onClick={onSwitchToSignIn}
          className="w-full inline-flex items-center justify-center space-x-2 px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs transition-colors"
        >
          <span>Proceed to Sign In</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    );
  }

  // 3. Error / Invalid / Expired / Revoked States
  if (!validationResult?.valid || !validationResult.invitation) {
    const reason = validationResult?.reason;

    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 max-w-md mx-auto shadow-xs text-center space-y-4">
        <div className={`w-12 h-12 rounded-xl flex items-center justify-center mx-auto ${
          reason === 'EXPIRED' ? 'bg-amber-50 border border-amber-200 text-amber-600' :
          reason === 'REVOKED' ? 'bg-red-50 border border-red-200 text-red-600' :
          'bg-slate-100 border border-slate-200 text-slate-600'
        }`}>
          {reason === 'EXPIRED' ? <Clock className="w-6 h-6" /> :
           reason === 'REVOKED' ? <Ban className="w-6 h-6" /> :
           <AlertCircle className="w-6 h-6" />}
        </div>

        <div>
          <h2 className="text-lg font-extrabold text-slate-900">
            {reason === 'EXPIRED' ? 'Invitation Expired' :
             reason === 'REVOKED' ? 'Invitation Revoked' :
             reason === 'ALREADY_ACCEPTED' ? 'Invitation Already Accepted' :
             'Invalid Invitation Token'}
          </h2>
          <p className="text-xs text-slate-600 mt-2 leading-relaxed">
            {validationResult?.error || 'This invitation token is invalid or cannot be found.'}
          </p>
        </div>

        <div className="pt-2 flex flex-col sm:flex-row gap-2 justify-center">
          <button
            onClick={onCancel}
            className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors"
          >
            Back to Home
          </button>
          <button
            onClick={onSwitchToSignIn}
            className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-colors"
          >
            Sign In with Existing Account
          </button>
        </div>
      </div>
    );
  }

  const { invitation } = validationResult;
  const roleDisplay = invitation.assignedRole === 'project_manager' ? 'Project Manager' : 'Site Engineer';

  // 4. Valid Invitation Form
  return (
    <div className="bg-[#1F2A1F] border border-[#8CA98C]/30 rounded-xl p-6 sm:p-8 max-w-lg mx-auto shadow-xl w-full space-y-6 text-[#F5F2EB]">
      <div>
        <div className="inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded bg-[#3E5A3F]/50 border border-[#8CA98C]/30 text-[#D9C7A3] text-[11px] font-semibold mb-2">
          <span>Organization Onboarding</span>
        </div>
        <h2 className="text-xl font-extrabold text-[#F5F2EB] tracking-tight">Accept Team Invitation</h2>
        <p className="text-xs text-[#8CA98C] mt-1">
          Complete your profile and choose your password to join your organization on SITEPOINT.
        </p>
      </div>

      {/* Invitation Details Summary Card */}
      <div className="p-4 rounded-lg bg-[#162017] border border-[#8CA98C]/20 space-y-2.5 text-xs">
        <div className="flex items-center justify-between pb-2 border-b border-[#8CA98C]/20">
          <div className="flex items-center space-x-2">
            <Building2 className="w-4 h-4 text-[#B08D57]" />
            <span className="font-bold text-[#F5F2EB]">{invitation.companyName}</span>
          </div>
          <span className="px-2 py-0.5 rounded bg-[#3E5A3F] text-[#D9C7A3] font-semibold text-[10px] uppercase border border-[#8CA98C]/30">
            {roleDisplay}
          </span>
        </div>

        <div>
          <span className="text-[11px] text-slate-400 block">Assigned Login Identifier:</span>
          <span className="font-mono text-slate-900 font-semibold select-all break-all">
            {invitation.loginIdentifier}
          </span>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs flex items-start space-x-2">
          <AlertCircle className="w-4 h-4 text-red-500 flex-shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Your Full Name
          </label>
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
              <User className="w-4 h-4" />
            </div>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Marcus Taylor"
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 bg-white"
              required
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Phone Number (Optional)
          </label>
          <input
            type="tel"
            value={phoneNumber}
            onChange={(e) => setPhoneNumber(e.target.value)}
            placeholder="e.g. +1 (555) 019-2834"
            className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 bg-white"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Choose Password
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                <Lock className="w-4 h-4" />
              </div>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min. 8 chars"
                className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 bg-white"
                minLength={8}
                required
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Confirm Password
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                <Lock className="w-4 h-4" />
              </div>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repeat password"
                className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 bg-white"
                minLength={8}
                required
              />
            </div>
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full mt-2 inline-flex items-center justify-center space-x-2 px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 active:bg-amber-600 text-slate-950 font-bold text-xs shadow-xs transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {submitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Activating Account...</span>
            </>
          ) : (
            <>
              <span>Join Organization</span>
              <ArrowRight className="w-4 h-4" />
            </>
          )}
        </button>
      </form>
    </div>
  );
};
