import React from 'react';
import { AlertTriangle, Database, ShieldAlert, Key } from 'lucide-react';

export const UnconfiguredNotice: React.FC = () => {
  return (
    <div className="bg-amber-50/70 border border-amber-300 rounded-xl p-4 sm:p-5 shadow-xs text-amber-950">
      <div className="flex items-start space-x-3">
        <div className="w-8 h-8 rounded-lg bg-amber-500/20 border border-amber-500/30 flex items-center justify-center text-amber-700 flex-shrink-0 mt-0.5">
          <Database className="w-4 h-4" />
        </div>
        <div className="space-y-2 flex-1">
          <div className="flex items-center space-x-2">
            <h3 className="text-xs font-bold text-amber-900">
              Supabase Project Connection Configuration
            </h3>
            <span className="px-2 py-0.5 rounded bg-amber-200/80 text-amber-800 text-[10px] font-bold">
              Pending Credentials
            </span>
          </div>
          <p className="text-xs text-amber-900 leading-relaxed">
            The Phase 2B SQL migrations (<code className="bg-amber-100/80 px-1 py-0.5 rounded font-mono text-[11px]">00001</code> and <code className="bg-amber-100/80 px-1 py-0.5 rounded font-mono text-[11px]">00002</code>) and server authentication endpoints are fully coded and tested. To connect your live Supabase instance, provide the project credentials in your environment:
          </p>
          <div className="bg-slate-900 text-slate-200 font-mono text-[11px] p-3 rounded-lg border border-slate-800 space-y-1">
            <div><span className="text-amber-400">VITE_SUPABASE_URL</span>=https://&lt;your-project-ref&gt;.supabase.co</div>
            <div><span className="text-amber-400">VITE_SUPABASE_ANON_KEY</span>=&lt;your-anon-public-key&gt;</div>
            <div><span className="text-amber-400">SUPABASE_URL</span>=https://&lt;your-project-ref&gt;.supabase.co</div>
            <div><span className="text-amber-400">SUPABASE_SERVICE_ROLE_KEY</span>=&lt;your-service-role-key&gt;</div>
          </div>
          <p className="text-[11px] text-amber-800">
            Once configured, company registrations and logins will authenticate directly against Supabase Auth with RLS enforcement.
          </p>
        </div>
      </div>
    </div>
  );
};
