import React, { useState, useEffect, useCallback } from 'react';
import { Activity, RefreshCw, CheckCircle2, AlertCircle, Clock, Server, Cpu, HardDrive, Database } from 'lucide-react';
import { HealthResponse } from '../types/health.ts';

export const HealthChecker: React.FC = () => {
  const [data, setData] = useState<HealthResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [lastChecked, setLastChecked] = useState<Date | null>(null);

  const checkHealth = useCallback(async () => {
    setLoading(true);
    setError(null);
    const start = performance.now();
    try {
      const response = await fetch('/api/health');
      const roundtrip = Math.round(performance.now() - start);
      setLatencyMs(roundtrip);

      if (!response.ok) {
        throw new Error(`HTTP ${response.status} ${response.statusText}`);
      }
      const json: HealthResponse = await response.json();
      setData(json);
      setLastChecked(new Date());
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unable to connect to /api/health';
      setError(message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    checkHealth();
  }, [checkHealth]);

  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
      {/* Top action header */}
      <div className="px-5 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/50">
        <div className="flex items-center space-x-3">
          <div className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600">
            <Activity className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <h2 className="text-sm font-bold text-slate-900">Backend API Verification</h2>
              <span className="font-mono text-[11px] text-slate-600 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                GET /api/health
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Live communication test between React frontend shell and Node.js Express server
            </p>
          </div>
        </div>

        <button
          onClick={checkHealth}
          disabled={loading}
          className="self-start sm:self-auto inline-flex items-center space-x-1.5 px-3.5 py-1.5 text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded-lg transition-all shadow-xs disabled:opacity-50 active:scale-[0.98] cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-amber-400' : 'text-slate-300'}`} />
          <span>{loading ? 'Pinging...' : 'Test Connection'}</span>
        </button>
      </div>

      {/* Main body content */}
      <div className="p-5">
        {error ? (
          <div className="p-4 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 flex items-start space-x-3">
            <AlertCircle className="w-5 h-5 text-rose-600 flex-shrink-0 mt-0.5" />
            <div>
              <p className="text-xs font-bold">Connection Failed</p>
              <p className="text-xs text-rose-700 mt-0.5">{error}</p>
              <p className="text-xs text-slate-500 mt-2">
                Verify that the Express server is running via <code className="font-mono bg-white px-1 py-0.5 rounded border border-slate-200 text-slate-800">npm run dev</code>.
              </p>
            </div>
          </div>
        ) : data ? (
          <div className="space-y-4">
            {/* Primary KPI Tiles */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200/80">
                <span className="text-[11px] font-medium text-slate-500 block">Status</span>
                <div className="flex items-center space-x-1.5 text-emerald-700 font-bold text-xs mt-1">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>OPERATIONAL</span>
                </div>
              </div>

              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200/80">
                <span className="text-[11px] font-medium text-slate-500 block">Response Latency</span>
                <div className="font-mono font-bold text-slate-900 text-sm mt-0.5">
                  {latencyMs !== null ? `${latencyMs} ms` : '—'}
                </div>
              </div>

              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200/80">
                <span className="text-[11px] font-medium text-slate-500 block">Server Uptime</span>
                <div className="flex items-center space-x-1.5 text-slate-900 font-mono font-semibold text-xs mt-1">
                  <Clock className="w-3.5 h-3.5 text-slate-400" />
                  <span>{data.uptimeSeconds}s</span>
                </div>
              </div>

              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200/80">
                <span className="text-[11px] font-medium text-slate-500 block">Environment</span>
                <div className="text-slate-900 font-semibold text-xs mt-1 capitalize flex items-center space-x-1.5">
                  <span className="w-2 h-2 rounded-full bg-amber-500"></span>
                  <span>{data.environment}</span>
                </div>
              </div>
            </div>

            {/* Diagnostic Details Strip */}
            <div className="rounded-lg bg-slate-900 text-slate-200 p-3.5 border border-slate-800 text-xs font-mono">
              <div className="flex flex-wrap items-center justify-between text-[11px] text-slate-400 border-b border-slate-800 pb-2 mb-2.5">
                <span className="font-semibold text-slate-300 uppercase tracking-wider">
                  Diagnostic Payload
                </span>
                <span className="text-slate-400">
                  {lastChecked ? `Timestamp: ${lastChecked.toLocaleTimeString()}` : ''}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
                <div className="flex items-center space-x-2">
                  <Server className="w-3.5 h-3.5 text-slate-400" />
                  <span className="text-slate-400">Service:</span>
                  <span className="text-slate-100 font-medium">{data.service}</span>
                </div>
                <div className="flex items-center space-x-2">
                  <Cpu className="w-3.5 h-3.5 text-slate-400" />
                  <span className="text-slate-400">Runtime:</span>
                  <span className="text-slate-100">{data.system.nodeVersion}</span>
                </div>
                <div className="flex items-center space-x-2">
                  <HardDrive className="w-3.5 h-3.5 text-slate-400" />
                  <span className="text-slate-400">Heap:</span>
                  <span className="text-slate-100">{data.system.memoryUsedMb} MB</span>
                </div>
                <div className="flex items-center space-x-2">
                  <Database className="w-3.5 h-3.5 text-amber-400" />
                  <span className="text-slate-400">Database:</span>
                  <span className="text-slate-100">
                    {data.database?.configured ? 'Connected' : 'Phase 2A Ready'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="py-6 text-center text-xs text-slate-400">
            Connecting to health endpoint...
          </div>
        )}
      </div>
    </div>
  );
};
