import React, { useState } from 'react';
import { 
  AlertTriangle, 
  XCircle, 
  AlertCircle, 
  RefreshCw, 
  Terminal, 
  Cpu, 
  CheckCircle2, 
  Activity,
  Layers
} from 'lucide-react';

interface DiagnosticsProps {
  onRescan: () => void;
}

export const DiagnosticsView: React.FC<DiagnosticsProps> = ({ onRescan }) => {
  const [filter, setFilter] = useState<'all' | 'errors' | 'warnings' | 'cautions'>('all');

  const events = [
    {
      id: 1,
      type: 'error',
      title: 'Untracked Working Tree Divergence',
      code: 'DIRTY_WORKING_TREE',
      desc: '2 uncommitted modified files detected in workspace root. Git snapshot features pin HEAD and exclude uncommitted changes.',
      scope: 'workspace/git',
      time: '14:22:01'
    },
    {
      id: 2,
      type: 'warning',
      title: 'Shallow History Clone Depth Warning',
      code: 'SHALLOW_CLONE_DEPTH',
      desc: 'Detected Git repository with commit depth < 50. Historical churn calculations may undercount early commit metrics.',
      scope: 'git/mining',
      time: '14:22:04'
    },
    {
      id: 3,
      type: 'caution',
      title: 'Uncalibrated Model Probability Wording',
      code: 'NFR_06_UNCALIBRATED',
      desc: 'Risk score 0.84 indicates review priority ranking signal, not certified probability of defect occurrence.',
      scope: 'ml/inference',
      time: '14:22:06'
    },
    {
      id: 4,
      type: 'caution',
      title: 'Stale Function Range Suppression Check',
      code: 'STALE_DECORATION_GUARD',
      desc: 'Editor decoration verified against snapshot full SHA a4f89d2. Stale annotations automatically suppressed if source edited.',
      scope: 'vscode/codelens',
      time: '14:22:08'
    }
  ];

  const filteredEvents = events.filter(e => {
    if (filter === 'all') return true;
    if (filter === 'errors') return e.type === 'error';
    if (filter === 'warnings') return e.type === 'warning';
    if (filter === 'cautions') return e.type === 'caution';
    return true;
  });

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Header matching Figma Frame 19:2313 */}
      <div className="gira-card">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-800">
          <div>
            <div className="flex items-center gap-2">
              <span className="badge badge-purple">System Telemetry</span>
              <span className="text-xs font-mono text-slate-400">
                SESSION: diag-sess-889a-0x4
              </span>
            </div>
            <h1 className="text-xl font-bold text-white mt-1.5 flex items-center gap-2">
              <Activity className="w-5 h-5 text-sky-400" />
              Workspace Diagnostics & Telemetry
            </h1>
          </div>

          <div className="flex items-center gap-2">
            <span className="badge badge-red">1 Error</span>
            <span className="badge badge-yellow">1 Warning</span>
            <span className="badge badge-purple">2 Cautions</span>
            <button onClick={onRescan} className="btn-secondary text-xs py-1.5 ml-2">
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Re-scan</span>
            </button>
          </div>
        </div>

        {/* System Specs */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4 text-xs">
          <div className="p-2.5 bg-slate-900/60 rounded border border-slate-800">
            <span className="text-slate-400 text-[11px] block">Target Architecture</span>
            <span className="font-mono text-slate-200 font-semibold mt-0.5 block">
              Python 3.14 (AST x86_64)
            </span>
          </div>

          <div className="p-2.5 bg-slate-900/60 rounded border border-slate-800">
            <span className="text-slate-400 text-[11px] block">ML Pipeline Readiness</span>
            <span className="font-mono text-emerald-400 font-semibold mt-0.5 block flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" /> Active (Loopback)
            </span>
          </div>

          <div className="p-2.5 bg-slate-900/60 rounded border border-slate-800">
            <span className="text-slate-400 text-[11px] block">AST Cache Hit Ratio</span>
            <span className="font-mono text-sky-400 font-semibold mt-0.5 block">
              94.2% Hit Rate
            </span>
          </div>
        </div>
      </div>

      {/* Analysis Integrity Notice */}
      <div className="p-3.5 bg-gradient-to-r from-sky-950/40 via-indigo-950/30 to-slate-900 border border-sky-800/40 rounded-lg flex items-start gap-3 text-xs text-sky-200">
        <Terminal className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <span className="font-semibold text-white block">
            Analysis Integrity & CodeLens Policy
          </span>
          <p className="text-slate-300 leading-relaxed text-[11px]">
            CodeLens and AST defect risk heuristics are bound to immutable commit full SHA. When local workspace edits diverge from the scanned commit, stale annotations are automatically flagged and suppressed to avoid inaccurate review suggestions (conforming to FR-16 & NFR-03).
          </p>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex gap-2 border-b border-slate-800 pb-2 text-xs font-medium">
        <button
          onClick={() => setFilter('all')}
          className={`px-3 py-1.5 rounded transition-all ${
            filter === 'all' ? 'bg-sky-500/20 text-sky-300 border border-sky-500/30' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          All (4)
        </button>
        <button
          onClick={() => setFilter('errors')}
          className={`px-3 py-1.5 rounded transition-all ${
            filter === 'errors' ? 'bg-red-500/20 text-red-300 border border-red-500/30' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Errors (1)
        </button>
        <button
          onClick={() => setFilter('warnings')}
          className={`px-3 py-1.5 rounded transition-all ${
            filter === 'warnings' ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Warnings (1)
        </button>
        <button
          onClick={() => setFilter('cautions')}
          className={`px-3 py-1.5 rounded transition-all ${
            filter === 'cautions' ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Cautions (2)
        </button>
      </div>

      {/* Diagnostic Events List */}
      <div className="space-y-3">
        {filteredEvents.map((evt) => (
          <div key={evt.id} className="gira-card p-4 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                {evt.type === 'error' && <XCircle className="w-4 h-4 text-red-400" />}
                {evt.type === 'warning' && <AlertTriangle className="w-4 h-4 text-amber-400" />}
                {evt.type === 'caution' && <AlertCircle className="w-4 h-4 text-purple-400" />}
                <span className="text-xs font-bold text-slate-200">{evt.title}</span>
                <span className="font-mono text-[10px] text-slate-500">[{evt.code}]</span>
              </div>
              <span className="text-[11px] font-mono text-slate-500">{evt.time}</span>
            </div>

            <p className="text-xs text-slate-400 leading-relaxed pl-6">
              {evt.desc}
            </p>

            <div className="pl-6 pt-1 flex items-center gap-2 text-[10px] text-slate-500 font-mono">
              <span>Scope: <strong className="text-slate-400">{evt.scope}</strong></span>
              <span>•</span>
              <span className="text-emerald-400">Handled gracefully</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
