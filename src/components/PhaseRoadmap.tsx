import React from 'react';
import { CheckCircle2, Terminal, ShieldCheck, PlayCircle } from 'lucide-react';

export const PhaseRoadmap: React.FC = () => {
  const deliverables = [
    { name: 'Multi-Tenant Schema', desc: 'Companies, user profiles, and company members with Boss, PM, and SE roles' },
    { name: 'Hashed Token Security', desc: 'SHA-256 hashed single-use tokens for member invitations and recovery' },
    { name: 'Strict RLS Policies', desc: 'Security-definer isolation, Boss authorization, and privilege escalation guards' },
    { name: 'Security Audit Trail', desc: 'Immutable security_audit_logs table tracking administrative and role actions' },
  ];

  const scripts = [
    { cmd: 'npm run dev', role: 'Full-stack development server with Vite middleware' },
    { cmd: 'npm run build', role: 'Optimized production build to /dist' },
    { cmd: 'npm start', role: 'Production Node.js server serving static assets' },
    { cmd: 'npm run typecheck', role: 'Full-codebase TypeScript compiler validation' },
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* Deliverables Checklist */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center space-x-2">
            <div className="w-6 h-6 rounded bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600">
              <CheckCircle2 className="w-3.5 h-3.5" />
            </div>
            <h3 className="text-xs font-bold text-slate-900">Phase 2B Deliverables Checklist</h3>
          </div>
          <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
            ALL VERIFIED
          </span>
        </div>

        <div className="mt-3.5 space-y-2.5">
          {deliverables.map((item) => (
            <div key={item.name} className="flex items-start space-x-2.5 text-xs">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold text-slate-900 block">{item.name}</span>
                <span className="text-slate-500 text-[11px] leading-relaxed">{item.desc}</span>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-4 pt-3 border-t border-slate-100 flex items-center space-x-2 text-[11px] text-slate-600">
          <ShieldCheck className="w-4 h-4 text-slate-700 flex-shrink-0" />
          <span>Strict scope boundary: No dummy auth or mock database tables added.</span>
        </div>
      </div>

      {/* Available CLI Commands */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center space-x-2">
            <div className="w-6 h-6 rounded bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-700">
              <Terminal className="w-3.5 h-3.5" />
            </div>
            <h3 className="text-xs font-bold text-slate-900">Development Scripts</h3>
          </div>
          <span className="text-[10px] font-mono text-slate-500 bg-slate-50 px-2 py-0.5 rounded border border-slate-200">
            package.json
          </span>
        </div>

        <div className="mt-3.5 space-y-2 text-xs">
          {scripts.map((script) => (
            <div
              key={script.cmd}
              className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-1"
            >
              <div className="flex items-center space-x-2 font-mono font-semibold text-slate-900 text-[11px]">
                <PlayCircle className="w-3 h-3 text-slate-400" />
                <span>{script.cmd}</span>
              </div>
              <span className="text-slate-500 text-[11px] font-sans">{script.role}</span>
            </div>
          ))}
        </div>

        <div className="mt-4 pt-3 border-t border-slate-100 text-[11px] text-slate-500 flex items-center justify-between">
          <span>Target Platform: Node.js 20+</span>
          <span className="font-mono text-slate-600">Port 3000 (0.0.0.0)</span>
        </div>
      </div>
    </div>
  );
};
