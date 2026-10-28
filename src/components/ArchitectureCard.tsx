import React from 'react';
import { Layers, Terminal, Database, Cloud, CheckCircle2, Clock } from 'lucide-react';

interface Pillar {
  category: string;
  role: string;
  icon: React.ReactNode;
  iconBg: string;
  status: 'active' | 'prepared';
  specs: Array<{ label: string; value: string }>;
}

export const ArchitectureCard: React.FC = () => {
  const pillars: Pillar[] = [
    {
      category: 'Frontend Client',
      role: 'Single Page Application (SPA)',
      icon: <Layers className="w-4 h-4 text-sky-600" />,
      iconBg: 'bg-sky-50 border-sky-200',
      status: 'active',
      specs: [
        { label: 'Framework', value: 'React 19 + TypeScript' },
        { label: 'Bundler', value: 'Vite 8 + Tailwind CSS v4' },
        { label: 'Directory', value: '/src (Modular components)' },
      ],
    },
    {
      category: 'Backend Server',
      role: 'Modular REST API & Middleware',
      icon: <Terminal className="w-4 h-4 text-emerald-600" />,
      iconBg: 'bg-emerald-50 border-emerald-200',
      status: 'active',
      specs: [
        { label: 'Runtime', value: 'Node.js + Express + TypeScript' },
        { label: 'Health Route', value: 'GET /api/health' },
        { label: 'Directory', value: '/server (Modular routes)' },
      ],
    },
    {
      category: 'Database & Auth',
      role: 'PostgreSQL & Security Foundation',
      icon: <Database className="w-4 h-4 text-amber-600" />,
      iconBg: 'bg-amber-50 border-amber-200',
      status: 'active',
      specs: [
        { label: 'Client SDK', value: '@supabase/supabase-js (Isolated)' },
        { label: 'Migrations', value: '00001 (Init) & 00002 (Auth & Org)' },
        { label: 'Security Model', value: 'Strict RLS & Hashed Tokens (SHA-256)' },
      ],
    },
    {
      category: 'Deployment Target',
      role: 'Continuous Delivery & Hosting',
      icon: <Cloud className="w-4 h-4 text-indigo-600" />,
      iconBg: 'bg-indigo-50 border-indigo-200',
      status: 'active',
      specs: [
        { label: 'Platform', value: 'Render Web Service' },
        { label: 'Configuration', value: 'render.yaml Blueprint' },
        { label: 'Runner', value: 'server.ts via tsx' },
      ],
    },
  ];

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {pillars.map((pillar) => (
        <div
          key={pillar.category}
          className="bg-white border border-slate-200 rounded-xl p-4.5 shadow-xs hover:border-slate-300 transition-colors"
        >
          {/* Pillar Header */}
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div className="flex items-center space-x-2.5">
              <div className={`w-8 h-8 rounded-lg border flex items-center justify-center ${pillar.iconBg}`}>
                {pillar.icon}
              </div>
              <div>
                <h3 className="text-xs font-bold text-slate-900">{pillar.category}</h3>
                <p className="text-[11px] text-slate-500">{pillar.role}</p>
              </div>
            </div>

            <div>
              {pillar.status === 'active' ? (
                <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                  <span>Configured</span>
                </span>
              ) : (
                <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                  <Clock className="w-3 h-3 text-amber-600" />
                  <span>Phase 2+</span>
                </span>
              )}
            </div>
          </div>

          {/* Pillar Specs List */}
          <div className="mt-3 space-y-1.5 text-xs">
            {pillar.specs.map((spec) => (
              <div
                key={spec.label}
                className="flex items-center justify-between py-1 px-2 rounded bg-slate-50/70 text-slate-700 font-sans"
              >
                <span className="text-slate-500 text-[11px] font-medium">{spec.label}</span>
                <span className="font-mono text-slate-900 text-[11px] font-medium">{spec.value}</span>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
};
