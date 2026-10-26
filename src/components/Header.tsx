import React from 'react';
import { HardHat, Server, ShieldCheck } from 'lucide-react';

export const Header: React.FC = () => {
  return (
    <header className="bg-slate-900 border-b border-slate-800 sticky top-0 z-50 shadow-sm">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
        {/* Brand identity with construction-tech mark */}
        <div className="flex items-center space-x-3">
          <div className="w-8 h-8 rounded-md bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
            <HardHat className="w-4 h-4" />
          </div>
          <div className="flex items-center space-x-2">
            <span className="font-extrabold text-base tracking-wider text-white">SITEPOINT</span>
          </div>
          <span className="text-slate-600 hidden md:inline">|</span>
          <span className="text-xs text-slate-400 font-medium hidden md:inline">
            Construction Site Management
          </span>
        </div>

        {/* Status Indicators */}
        <div className="flex items-center space-x-2.5 text-xs">
          <div className="flex items-center space-x-1.5 bg-slate-800/90 text-slate-200 px-2.5 py-1 rounded-md border border-slate-700/80">
            <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block"></span>
            <span className="font-semibold text-emerald-400">Phase 1: Foundation</span>
          </div>

          <div className="hidden sm:flex items-center space-x-1.5 bg-slate-800/60 text-slate-400 px-2.5 py-1 rounded-md border border-slate-700/50">
            <Server className="w-3.5 h-3.5 text-slate-400" />
            <span>Target: Render</span>
          </div>

          <div className="hidden lg:flex items-center space-x-1.5 bg-slate-800/60 text-slate-400 px-2.5 py-1 rounded-md border border-slate-700/50">
            <ShieldCheck className="w-3.5 h-3.5 text-sky-400" />
            <span>Zero-Secret Boundary</span>
          </div>
        </div>
      </div>
    </header>
  );
};
