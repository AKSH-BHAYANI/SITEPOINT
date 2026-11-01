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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#2C3636]/50 backdrop-blur-xs">
      <div className="bg-white rounded-2xl shadow-2xl border border-[#D5E5E5] max-w-lg w-full p-6 sm:p-8 animate-in fade-in zoom-in-95 duration-200 text-[#2C3636]">
        <div className="flex items-center space-x-3 mb-4">
          <div className="w-10 h-10 rounded-xl bg-[#F1F7F7] border border-[#B0D7D8] flex items-center justify-center text-[#5D6B6B] shrink-0">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-extrabold text-[#2C3636]">
              Master Recovery Code Generated
            </h3>
            <p className="text-xs text-[#5D6B6B]">
              Company: {registrationData.company.name} ({registrationData.company.slug})
            </p>
          </div>
        </div>

        {/* Security Warning Box */}
        <div className="p-3.5 rounded-xl bg-[#FCF1F1] border border-[#F7CBCA] text-[#C84B31] text-xs mb-5 flex items-start space-x-2.5">
          <ShieldAlert className="w-4 h-4 text-[#C84B31] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-bold text-[#C84B31]">
              CRITICAL: Save this code immediately. It will NEVER be shown again.
            </p>
            <p className="text-[#C84B31]/90 text-[11px] leading-relaxed">
              SITEPOINT hashes this code with SHA-256 before storing it in your database. Because it cannot be decrypted or emailed, this code is the single emergency recovery key for the Boss account.
            </p>
          </div>
        </div>

        {/* Recovery Code Display */}
        <div className="mb-5">
          <label className="block text-[11px] font-bold text-[#5D6B6B] uppercase tracking-wider mb-1.5">
            Your Emergency Recovery Key
          </label>
          <div className="flex items-center space-x-2">
            <div className="flex-1 bg-[#F1F7F7] border border-[#D5E5E5] rounded-xl py-2.5 px-3 font-mono font-bold text-[#2C3636] text-sm tracking-wider select-all text-center">
              {registrationData.recoveryCode}
            </div>
            <button
              type="button"
              onClick={handleCopy}
              className="px-3.5 py-2.5 rounded-xl bg-[#5D6B6B] hover:bg-[#4E5B5B] text-white text-xs font-semibold flex items-center space-x-1.5 transition-colors cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4 text-[#B0D7D8]" />
                  <span className="text-[#B0D7D8]">Copied</span>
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
        <div className="mb-6 p-3 rounded-xl bg-[#F1F7F7] border border-[#D5E5E5] text-xs">
          <span className="block text-[#5D6B6B] font-semibold text-[11px] mb-1">
            Assigned Boss Login Identifier:
          </span>
          <span className="font-mono text-[#2C3636] font-semibold break-all">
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
              className="mt-0.5 rounded border-[#D5E5E5] bg-[#F1F7F7] text-[#5D6B6B] focus:ring-[#5D6B6B]"
            />
            <span className="text-xs text-[#5D6B6B] leading-snug">
              I have safely copied, saved, or printed this Master Recovery Code. I understand that without this code, account recovery is impossible if credentials are lost.
            </span>
          </label>
        </div>

        {/* Action Button */}
        <button
          type="button"
          disabled={!confirmedBackup}
          onClick={onAcknowledge}
          className="w-full inline-flex items-center justify-center space-x-2 px-4 py-2.5 rounded-xl bg-[#5D6B6B] hover:bg-[#4E5B5B] text-white font-bold text-xs shadow-md transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          <span>Continue to Workspace</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
