import React, { useState } from 'react';
import { KeyRound, ShieldAlert, Copy, Check, ArrowRight } from 'lucide-react';
import { RegisterBossResponse } from '../types/auth.ts';

interface MasterRecoveryCodeModalProps {
  registrationData: RegisterBossResponse;
  onAcknowledge: () => void;
}

export const MasterRecoveryCodeModal: React.FC<MasterRecoveryCodeModalProps> = ({
  registrationData,
  onAcknowledge,
}) => {
  const [copied, setCopied] = useState(false);
  const [confirmedBackup, setConfirmedBackup] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(registrationData.recoveryCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
      <div className="bg-white rounded-xl shadow-xl border border-slate-200 max-w-lg w-full p-6 sm:p-8 animate-in fade-in zoom-in-95 duration-200">
        <div className="flex items-center space-x-3 mb-4">
          <div className="w-10 h-10 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-600 flex-shrink-0">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-extrabold text-slate-900">
              Master Recovery Code Generated
            </h3>
            <p className="text-xs text-slate-500">
              Company: {registrationData.company.name} ({registrationData.company.slug})
            </p>
          </div>
        </div>

        {/* Security Warning Box */}
        <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-300/80 text-amber-950 text-xs mb-5 flex items-start space-x-2.5">
          <ShieldAlert className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-bold text-amber-900">
              CRITICAL: Save this code immediately. It will NEVER be shown again.
            </p>
            <p className="text-amber-800 text-[11px] leading-relaxed">
              SITEPOINT hashes this code with SHA-256 before storing it in your database. Because it cannot be decrypted or emailed, this code is the single emergency recovery key for the Boss account.
            </p>
          </div>
        </div>

        {/* Recovery Code Display */}
        <div className="mb-5">
          <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">
            Your Emergency Recovery Key
          </label>
          <div className="flex items-center space-x-2">
            <div className="flex-1 bg-slate-900 border border-slate-800 rounded-lg py-2.5 px-3 font-mono font-bold text-amber-400 text-sm tracking-wider select-all text-center">
              {registrationData.recoveryCode}
            </div>
            <button
              type="button"
              onClick={handleCopy}
              className="px-3 py-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 active:bg-slate-300 border border-slate-300 text-slate-700 text-xs font-semibold flex items-center space-x-1 transition-colors"
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4 text-emerald-600" />
                  <span className="text-emerald-700">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  <span>Copy</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Assigned Synthetic Identifier */}
        <div className="mb-6 p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs">
          <span className="block text-slate-500 font-semibold text-[11px] mb-1">
            Assigned Boss Login Identifier:
          </span>
          <span className="font-mono text-slate-900 font-semibold break-all">
            {registrationData.user.loginIdentifier}
          </span>
        </div>

        {/* Checkbox confirmation */}
        <div className="mb-6">
          <label className="flex items-start space-x-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={confirmedBackup}
              onChange={(e) => setConfirmedBackup(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
            />
            <span className="text-xs text-slate-600 font-medium select-none">
              I have copied and safely stored my Master Recovery Code in a password manager or secure vault.
            </span>
          </label>
        </div>

        {/* Proceed Button */}
        <button
          type="button"
          disabled={!confirmedBackup}
          onClick={onAcknowledge}
          className="w-full inline-flex items-center justify-center space-x-2 px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 active:bg-amber-600 text-slate-950 font-bold text-xs shadow-xs transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <span>Continue to Company Workspace</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
