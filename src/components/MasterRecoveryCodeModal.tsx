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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#111827]/50 backdrop-blur-xs">
      <div className="bg-white rounded-lg shadow-2xl border border-[#EAECEF] max-w-lg w-full p-6 sm:p-8 animate-in fade-in zoom-in-95 duration-200 text-[#111827]">
        <div className="flex items-center space-x-3 mb-4">
          <div className="w-10 h-10 rounded-lg bg-[#F6F7F9] border border-[#4F46E5] flex items-center justify-center text-[#6B7280] shrink-0">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-extrabold text-[#111827]">
              Master Recovery Code Generated
            </h3>
            <p className="text-xs text-[#6B7280]">
              Company: {registrationData.company.name} ({registrationData.company.slug})
            </p>
          </div>
        </div>

        {/* Security Warning Box */}
        <div className="p-3.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs mb-5 flex items-start space-x-2.5">
          <ShieldAlert className="w-4 h-4 text-[#B91C1C] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-bold text-[#B91C1C]">
              CRITICAL: Save this code immediately. It will NEVER be shown again.
            </p>
            <p className="text-[#B91C1C]/90 text-[11px] leading-relaxed">
              SITEPOINT hashes this code with SHA-256 before storing it in your database. Because it cannot be decrypted or emailed, this code is the single emergency recovery key for the Boss account.
            </p>
          </div>
        </div>

        {/* Recovery Code Display */}
        <div className="mb-5">
          <label className="block text-[11px] font-bold text-[#6B7280] uppercase tracking-wider mb-1.5">
            Your Emergency Recovery Key
          </label>
          <div className="flex items-center space-x-2">
            <div className="flex-1 bg-[#F6F7F9] border border-[#EAECEF] rounded-lg py-2.5 px-3 font-mono font-bold text-[#111827] text-sm tracking-wider select-all text-center">
              {registrationData.recoveryCode}
            </div>
            <button
              type="button"
              onClick={handleCopy}
              className="px-3.5 py-2.5 rounded-lg bg-[#111827] hover:bg-[#4338CA] text-white text-xs font-semibold flex items-center space-x-1.5 transition-colors cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4 text-[#4F46E5]" />
                  <span className="text-[#4F46E5]">Copied</span>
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
        <div className="mb-6 p-3 rounded-lg bg-[#F6F7F9] border border-[#EAECEF] text-xs">
          <span className="block text-[#6B7280] font-semibold text-[11px] mb-1">
            Assigned Boss Login Identifier:
          </span>
          <span className="font-mono text-[#111827] font-semibold break-all">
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
              className="mt-0.5 rounded border-[#EAECEF] bg-[#F6F7F9] text-[#6B7280] focus:ring-[#6B7280]"
            />
            <span className="text-xs text-[#6B7280] leading-snug">
              I have safely copied, saved, or printed this Master Recovery Code. I understand that without this code, account recovery is impossible if credentials are lost.
            </span>
          </label>
        </div>

        {/* Action Button */}
        <button
          type="button"
          disabled={!confirmedBackup}
          onClick={onAcknowledge}
          className="w-full inline-flex items-center justify-center space-x-2 px-4 py-2.5 rounded-lg bg-[#111827] hover:bg-[#4338CA] text-white font-bold text-xs shadow-md transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          <span>Continue to Workspace</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
