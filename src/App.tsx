import React from 'react';
import { Header } from './components/Header.tsx';
import { HealthChecker } from './components/HealthChecker.tsx';
import { ArchitectureCard } from './components/ArchitectureCard.tsx';
import { PhaseRoadmap } from './components/PhaseRoadmap.tsx';
import { Construction, CheckCircle2, ShieldCheck, GitBranch } from 'lucide-react';

export default function App() {
  return (
    <div className="min-h-screen bg-slate-100/70 text-slate-800 flex flex-col font-sans antialiased">
      {/* Refined Navigation Bar */}
      <Header />

      {/* Main Container */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Hero Banner with Distinctive Construction-Tech Identity */}
        <section className="bg-slate-900 text-white rounded-xl p-6 sm:p-7 border border-slate-800 shadow-sm relative overflow-hidden">
          <div className="relative z-10 max-w-3xl">
            <div className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-semibold mb-3.5">
              <Construction className="w-3.5 h-3.5" />
              <span>Phase 1 Active · Foundation Setup</span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white mb-2">
              SITEPOINT
            </h1>
            <p className="text-slate-300 text-xs sm:text-sm leading-relaxed mb-5">
              A high-reliability construction site management SaaS. This foundation establishes a clean, decoupled architecture with React + Vite on the frontend, Node.js + Express on the backend, comprehensive health telemetry, and strict environment configuration for Supabase and Render.
            </p>

            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <div className="flex items-center space-x-1.5 px-2.5 py-1 rounded bg-slate-800/90 border border-slate-700/80 text-slate-200">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                <span>Frontend & Backend Decoupled</span>
              </div>
              <div className="flex items-center space-x-1.5 px-2.5 py-1 rounded bg-slate-800/90 border border-slate-700/80 text-slate-200">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                <span>Strict TypeScript Typings</span>
              </div>
              <div className="flex items-center space-x-1.5 px-2.5 py-1 rounded bg-slate-800/90 border border-slate-700/80 text-slate-200">
                <ShieldCheck className="w-3.5 h-3.5 text-sky-400" />
                <span>Zero Secret Leakage Boundary</span>
              </div>
            </div>
          </div>
        </section>

        {/* Live Backend Health Check */}
        <section aria-labelledby="health-title" className="space-y-2">
          <HealthChecker />
        </section>

        {/* System Architecture Specification */}
        <section aria-labelledby="architecture-title" className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 id="architecture-title" className="text-sm font-bold text-slate-900 tracking-tight">
              System Architecture & Configuration
            </h2>
            <span className="text-[11px] text-slate-500 font-medium">Stack Overview</span>
          </div>
          <ArchitectureCard />
        </section>

        {/* Phase Deliverables and Command Scripts */}
        <section aria-labelledby="roadmap-title" className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 id="roadmap-title" className="text-sm font-bold text-slate-900 tracking-tight">
              Phase 1 Deliverables & CLI Operations
            </h2>
            <span className="text-[11px] text-slate-500 font-medium">Scope Verification</span>
          </div>
          <PhaseRoadmap />
        </section>
      </main>

      {/* Clean Compact Footer */}
      <footer className="border-t border-slate-200 bg-white py-4 text-xs text-slate-500">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-2">
          <div className="flex items-center space-x-2">
            <span className="font-semibold text-slate-700">SITEPOINT</span>
            <span>·</span>
            <span>Construction Site Management SaaS</span>
          </div>
          <div className="flex items-center space-x-2 text-slate-600">
            <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block"></span>
            <span className="text-[11px] font-medium text-slate-700">Foundation Ready</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
