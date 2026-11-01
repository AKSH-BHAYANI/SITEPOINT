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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0B0F0D]/80 backdrop-blur-xs">
      <div className="bg-[#1F2A1F] rounded-xl shadow-2xl border border-[#8CA98C]/30 max-w-lg w-full p-6 sm:p-8 animate-in fade-in zoom-in-95 duration-200 text-[#F5F2EB]">
        <div className="flex items-center space-x-3 mb-4">
          <div className="w-10 h-10 rounded-lg bg-[#3E5A3F] border border-[#B08D57]/40 flex items-center justify-center text-[#D9C7A3] shrink-0">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-extrabold text-[#F5F2EB]">
              Master Recovery Code Generated
            </h3>
            <p className="text-xs text-[#8CA98C]">
              Company: {registrationData.company.name} ({registrationData.company.slug})
            </p>
          </div>
        </div>

        {/* Security Warning Box */}
        <div className="p-3.5 rounded-lg bg-[#3B281B] border border-[#B08D57]/40 text-[#D9C7A3] text-xs mb-5 flex items-start space-x-2.5">
          <ShieldAlert className="w-4 h-4 text-[#B08D57] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-bold text-[#F5F2EB]">
              CRITICAL: Save this code immediately. It will NEVER be shown again.
            </p>
            <p className="text-[#D9C7A3] text-[11px] leading-relaxed">
              SITEPOINT hashes this code with SHA-256 before storing it in your database. Because it cannot be decrypted or emailed, this code is the single emergency recovery key for the Boss account.
            </p>
          </div>
        </div>

        {/* Recovery Code Display */}
        <div className="mb-5">
          <label className="block text-[11px] font-bold text-[#8CA98C] uppercase tracking-wider mb-1.5">
            Your Emergency Recovery Key
          </label>
          <div className="flex items-center space-x-2">
            <div className="flex-1 bg-[#0B0F0D] border border-[#B08D57]/50 rounded-lg py-2.5 px-3 font-mono font-bold text-[#D9C7A3] text-sm tracking-wider select-all text-center">
              {registrationData.recoveryCode}
            </div>
            <button
              type="button"
              onClick={handleCopy}
              className="px-3 py-2.5 rounded-lg bg-[#3E5A3F] hover:bg-[#4B6D4C] active:bg-[#344C35] border border-[#8CA98C]/30 text-[#F5F2EB] text-xs font-semibold flex items-center space-x-1 transition-colors cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4 text-[#A3D9A5]" />
                  <span className="text-[#A3D9A5]">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 text-[#D9C7A3]" />
                  <span>Copy</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Assigned Synthetic Identifier */}
        <div className="mb-6 p-3 rounded-lg bg-[#162017] border border-[#8CA98C]/20 text-xs">
          <span className="block text-[#8CA98C] font-semibold text-[11px] mb-1">
            Assigned Boss Login Identifier:
          </span>
          <span className="font-mono text-[#F5F2EB] font-semibold break-all">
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
              className="mt-0.5 rounded border-[#8CA98C]/40 bg-[#162017] text-[#B08D57] focus:ring-[#B08D57]"
            />
            <span className="text-xs text-[#C9D6C9] leading-snug">
              I have safely copied, saved, or printed this Master Recovery Code. I understand that without this code, account recovery is impossible if credentials are lost.
            </span>
          </label>
        </div>

        {/* Action Button */}
        <button
          type="button"
          disabled={!confirmedBackup}
          onClick={onAcknowledge}
          className="w-full inline-flex items-center justify-center space-x-2 px-4 py-2.5 rounded-lg bg-[#B08D57] hover:bg-[#C4A066] active:bg-[#9B7946] text-[#0B0F0D] font-bold text-xs shadow-md transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          <span>Continue to Workspace</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
