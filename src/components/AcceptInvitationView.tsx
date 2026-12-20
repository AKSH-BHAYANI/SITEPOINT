import React, { useState, useEffect } from 'react';
import { SitepointWordmark3D } from './SitepointWordmark3D.tsx';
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
      <div className="bg-white border border-[#EAECEF] rounded-lg p-8 max-w-md mx-auto text-center shadow-xs">
        <img
          src="/assets/logos/sitepoint-circular.png?v=2"
          alt="SITEPOINT"
          className="w-16 h-16 object-contain rounded-full shadow-xs mx-auto mb-4 animate-pulse"
        />
        <h3 className="text-sm font-bold text-[#111827]">Verifying Invitation Token...</h3>
        <p className="text-xs text-[#6B7280] mt-1">Checking cryptographic signature and expiration status.</p>
      </div>
    );
  }

  // 2. Success state (if auto-signin did not immediately trigger)
  if (acceptedSuccess) {
    return (
      <div className="bg-white border border-[#EAECEF] rounded-lg p-8 max-w-md mx-auto text-center shadow-xs space-y-4">
        <img
          src="/assets/logos/sitepoint-circular.png?v=2"
          alt="SITEPOINT"
          className="w-16 h-16 object-contain rounded-full shadow-xs mx-auto mb-2"
        />
        <div className="flex justify-center py-1">
          <SitepointWordmark3D size="lg" tone="auto" />
        </div>
        <h2 className="text-lg font-extrabold text-[#111827]">Welcome to SITEPOINT</h2>
        <p className="text-xs text-[#6B7280] leading-relaxed">
          Your account has been activated and enrolled in your company organization.
        </p>
        <div className="p-3 bg-[#F6F7F9] border border-[#EAECEF] rounded-lg text-xs font-mono text-[#111827] break-all select-all font-semibold">
          {acceptedSuccess.user.loginIdentifier}
        </div>
        <button
          onClick={onSwitchToSignIn}
          className="w-full inline-flex items-center justify-center space-x-2 px-4 py-2.5 rounded-lg bg-[#111827] hover:bg-[#EA580C] text-white font-bold text-xs transition-colors cursor-pointer"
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
      <div className="bg-white border border-slate-200 rounded-lg p-8 max-w-md mx-auto shadow-xs text-center space-y-4">
        <div className={`w-12 h-12 rounded-lg flex items-center justify-center mx-auto ${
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
    <div className="bg-white border border-[#EAECEF] rounded-lg p-6 sm:p-8 max-w-lg mx-auto shadow-xl w-full space-y-6 text-[#111827]">
      <div>
        <div className="inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded-md bg-[#F6F7F9] border border-[#F97316] text-[#6B7280] text-[11px] font-semibold mb-2">
          <span>Organization Onboarding</span>
        </div>
        <h2 className="text-xl font-extrabold text-[#111827] tracking-tight">Accept Team Invitation</h2>
        <p className="text-xs text-[#6B7280] mt-1">
          Complete your profile and choose your password to join your organization on SITEPOINT.
        </p>
      </div>

      {/* Invitation Details Summary Card */}
      <div className="p-4 rounded-lg bg-[#F6F7F9] border border-[#EAECEF] space-y-2.5 text-xs text-[#111827]">
        <div className="flex items-center justify-between pb-2 border-b border-[#EAECEF]">
          <div className="flex items-center space-x-2">
            <Building2 className="w-4 h-4 text-[#6B7280]" />
            <span className="font-bold text-[#111827]">{invitation.companyName}</span>
          </div>
          <span className="px-2 py-0.5 rounded-md bg-white text-[#6B7280] font-semibold text-[10px] uppercase border border-[#EAECEF]">
            {roleDisplay}
          </span>
        </div>

        <div>
          <span className="text-[11px] text-[#6B7280] block">Assigned Login Identifier:</span>
          <span className="font-mono text-[#111827] font-semibold select-all break-all">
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
          <label className="block text-xs font-semibold text-[#111827] mb-1">
            Your Full Name
          </label>
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#6B7280]">
              <User className="w-4 h-4" />
            </div>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Marcus Taylor"
              className="w-full pl-9 pr-3.5 py-2.5 text-xs rounded-lg border border-[#EAECEF] focus:outline-none focus:ring-1 focus:ring-[#6B7280] focus:border-[#6B7280] bg-[#F6F7F9] text-[#111827]"
              required
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#111827] mb-1">
            Phone Number (Optional)
          </label>
          <input
            type="tel"
            value={phoneNumber}
            onChange={(e) => setPhoneNumber(e.target.value)}
            placeholder="e.g. +1 (555) 019-2834"
            className="w-full px-3.5 py-2.5 text-xs rounded-lg border border-[#EAECEF] focus:outline-none focus:ring-1 focus:ring-[#6B7280] focus:border-[#6B7280] bg-[#F6F7F9] text-[#111827]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-[#111827] mb-1">
              Choose Password
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#6B7280]">
                <Lock className="w-4 h-4" />
              </div>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min. 8 chars"
                className="w-full pl-9 pr-3.5 py-2.5 text-xs rounded-lg border border-[#EAECEF] focus:outline-none focus:ring-1 focus:ring-[#6B7280] focus:border-[#6B7280] bg-[#F6F7F9] text-[#111827]"
                minLength={8}
                required
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#111827] mb-1">
              Confirm Password
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#6B7280]">
                <Lock className="w-4 h-4" />
              </div>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repeat password"
                className="w-full pl-9 pr-3.5 py-2.5 text-xs rounded-lg border border-[#EAECEF] focus:outline-none focus:ring-1 focus:ring-[#6B7280] focus:border-[#6B7280] bg-[#F6F7F9] text-[#111827]"
                minLength={8}
                required
              />
            </div>
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full mt-2 inline-flex items-center justify-center space-x-2 px-4 py-2.5 rounded-lg bg-[#111827] hover:bg-[#EA580C] active:bg-[#EA580C] text-white font-bold text-xs shadow-xs transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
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
