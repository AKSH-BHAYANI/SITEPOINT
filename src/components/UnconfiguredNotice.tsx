import React from 'react';
import { Database } from 'lucide-react';

export const UnconfiguredNotice: React.FC = () => {
  return (
    <div className="bg-white border border-[#EAECEF] rounded-lg p-4 sm:p-5 shadow-xs text-[#111827]">
      <div className="flex items-start space-x-3.5">
        <div className="w-9 h-9 rounded-lg bg-[#F6F7F9] border border-[#4F46E5] flex items-center justify-center text-[#6B7280] shrink-0 mt-0.5">
          <Database className="w-4 h-4" />
        </div>
        <div className="space-y-2 flex-1">
          <div className="flex items-center space-x-2">
            <h3 className="text-xs font-bold text-[#111827]">
              Supabase Project Connection Configuration
            </h3>
            <span className="px-2 py-0.5 rounded-md bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-[10px] font-bold">
              Pending Credentials
            </span>
          </div>
          <p className="text-xs text-[#6B7280] leading-relaxed">
            Database migrations and server authentication endpoints are fully coded and tested. To connect your live Supabase instance, provide the project credentials in your environment:
          </p>
          <div className="bg-[#F6F7F9] text-[#111827] font-mono text-[11px] p-3 rounded-lg border border-[#EAECEF] space-y-1">
            <div><span className="text-[#6B7280] font-bold">VITE_SUPABASE_URL</span>=https://&lt;your-project-ref&gt;.supabase.co</div>
            <div><span className="text-[#6B7280] font-bold">VITE_SUPABASE_ANON_KEY</span>=&lt;your-anon-public-key&gt;</div>
            <div><span className="text-[#6B7280] font-bold">SUPABASE_URL</span>=https://&lt;your-project-ref&gt;.supabase.co</div>
            <div><span className="text-[#6B7280] font-bold">SUPABASE_SERVICE_ROLE_KEY</span>=&lt;your-service-role-key&gt;</div>
          </div>
          <p className="text-[11px] text-[#6B7280]">
            Once configured, company registrations and logins authenticate directly against Supabase Auth with RLS enforcement.
          </p>
        </div>
      </div>
    </div>
  );
};
