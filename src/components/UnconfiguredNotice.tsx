import React from 'react';
import { Database } from 'lucide-react';

export const UnconfiguredNotice: React.FC = () => {
  return (
    <div className="bg-[#1F2A1F] border border-[#B08D57]/40 rounded-xl p-4 sm:p-5 shadow-lg text-[#F5F2EB]">
      <div className="flex items-start space-x-3">
        <div className="w-8 h-8 rounded-lg bg-[#3E5A3F] border border-[#B08D57]/40 flex items-center justify-center text-[#D9C7A3] shrink-0 mt-0.5">
          <Database className="w-4 h-4" />
        </div>
        <div className="space-y-2 flex-1">
          <div className="flex items-center space-x-2">
            <h3 className="text-xs font-bold text-[#F5F2EB]">
              Supabase Project Connection Configuration
            </h3>
            <span className="px-2 py-0.5 rounded bg-[#B08D57]/20 border border-[#B08D57]/40 text-[#D9C7A3] text-[10px] font-bold">
              Pending Credentials
            </span>
          </div>
          <p className="text-xs text-[#8CA98C] leading-relaxed">
            Database migrations and server authentication endpoints are fully coded and tested. To connect your live Supabase instance, provide the project credentials in your environment:
          </p>
          <div className="bg-[#0B0F0D] text-[#C9D6C9] font-mono text-[11px] p-3 rounded-lg border border-[#8CA98C]/20 space-y-1">
            <div><span className="text-[#D9C7A3]">VITE_SUPABASE_URL</span>=https://&lt;your-project-ref&gt;.supabase.co</div>
            <div><span className="text-[#D9C7A3]">VITE_SUPABASE_ANON_KEY</span>=&lt;your-anon-public-key&gt;</div>
            <div><span className="text-[#D9C7A3]">SUPABASE_URL</span>=https://&lt;your-project-ref&gt;.supabase.co</div>
            <div><span className="text-[#D9C7A3]">SUPABASE_SERVICE_ROLE_KEY</span>=&lt;your-service-role-key&gt;</div>
          </div>
          <p className="text-[11px] text-[#8CA98C]">
            Once configured, company registrations and logins authenticate directly against Supabase Auth with RLS enforcement.
          </p>
        </div>
      </div>
    </div>
  );
};
