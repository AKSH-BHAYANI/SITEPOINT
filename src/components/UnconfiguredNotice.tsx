import React from 'react';
import { Database } from 'lucide-react';

export const UnconfiguredNotice: React.FC = () => {
  return (
    <div className="bg-white border border-[#D5E5E5] rounded-2xl p-4 sm:p-5 shadow-xs text-[#2C3636]">
      <div className="flex items-start space-x-3.5">
        <div className="w-9 h-9 rounded-xl bg-[#F1F7F7] border border-[#B0D7D8] flex items-center justify-center text-[#5D6B6B] shrink-0 mt-0.5">
          <Database className="w-4 h-4" />
        </div>
        <div className="space-y-2 flex-1">
          <div className="flex items-center space-x-2">
            <h3 className="text-xs font-bold text-[#2C3636]">
              Supabase Project Connection Configuration
            </h3>
            <span className="px-2 py-0.5 rounded-md bg-[#FCF1F1] border border-[#F7CBCA] text-[#C84B31] text-[10px] font-bold">
              Pending Credentials
            </span>
          </div>
          <p className="text-xs text-[#5D6B6B] leading-relaxed">
            Database migrations and server authentication endpoints are fully coded and tested. To connect your live Supabase instance, provide the project credentials in your environment:
          </p>
          <div className="bg-[#F1F7F7] text-[#2C3636] font-mono text-[11px] p-3 rounded-xl border border-[#D5E5E5] space-y-1">
            <div><span className="text-[#5D6B6B] font-bold">VITE_SUPABASE_URL</span>=https://&lt;your-project-ref&gt;.supabase.co</div>
            <div><span className="text-[#5D6B6B] font-bold">VITE_SUPABASE_ANON_KEY</span>=&lt;your-anon-public-key&gt;</div>
            <div><span className="text-[#5D6B6B] font-bold">SUPABASE_URL</span>=https://&lt;your-project-ref&gt;.supabase.co</div>
            <div><span className="text-[#5D6B6B] font-bold">SUPABASE_SERVICE_ROLE_KEY</span>=&lt;your-service-role-key&gt;</div>
          </div>
          <p className="text-[11px] text-[#5D6B6B]">
            Once configured, company registrations and logins authenticate directly against Supabase Auth with RLS enforcement.
          </p>
        </div>
      </div>
    </div>
  );
};
