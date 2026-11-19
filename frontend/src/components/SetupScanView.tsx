import React, { useState } from 'react';
import { 
  FolderGit2, 
  GitBranch, 
  GitCommit, 
  AlertTriangle, 
  Play, 
  HardDrive, 
  Clock, 
  CheckCircle2, 
  ShieldCheck,
  RefreshCw
} from 'lucide-react';

interface SetupScanProps {
  onStartScan: (revision: string) => void;
  isBackendConnected: boolean;
  repoPath: string;
  revision: string;
  setRevision: (rev: string) => void;
  isScanning: boolean;
}

export const SetupScanView: React.FC<SetupScanProps> = ({
  onStartScan,
  isBackendConnected,
  repoPath,
  revision,
  setRevision,
  isScanning
}) => {
  const [dirtyNotice] = useState(true);
  const [sourceType, setSourceType] = useState<'local' | 'github'>('local');
  const [githubUrl, setGithubUrl] = useState('https://github.com/pallets/jinja');

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-sky-950/40 via-slate-900 to-indigo-950/30 border border-sky-800/30 rounded-xl p-5 shadow-lg relative overflow-hidden">
        <div className="flex items-center justify-between relative z-10">
          <div>
            <div className="flex items-center gap-3">
              <span className="badge badge-blue">Sprint 1 Target</span>
              <span className="text-xs text-sky-400 font-mono flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
                Daemon 127.0.0.1:8765 Active
              </span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-white mt-2">
              GIRA DEFECT INTELLIGENCE
            </h1>
            <p className="text-sm text-slate-400 mt-1 max-w-xl">
              Local-first Git churn & static Python defect prioritization engine. Source never leaves resident memory.
            </p>
          </div>
          <div className="hidden md:flex flex-col items-end text-right">
            <span className="text-xs uppercase tracking-wider text-slate-400 font-semibold">Zero Cloud Ingestion</span>
            <span className="text-xs text-slate-500 font-mono mt-0.5">Source stays resident on RAM/Disk</span>
            <div className="mt-2 flex items-center gap-2 text-xs text-emerald-400 bg-emerald-950/40 px-2.5 py-1 rounded border border-emerald-800/40">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>NFR-02 Loopback Authenticated</span>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* 1. Target Repository & Source */}
        <div className="gira-card">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800/80 mb-4">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
              <FolderGit2 className="w-4 h-4 text-sky-400" />
              1. Target Repository & Source
            </h2>
            <span className="badge badge-green flex items-center gap-1">
              <CheckCircle2 className="w-3 h-3" /> Ready
            </span>
          </div>

          <div className="flex gap-1 mb-3.5 bg-slate-900/90 p-1 rounded border border-slate-800">
            <button
              type="button"
              onClick={() => setSourceType('local')}
              className={`flex-1 py-1.5 px-2 text-center text-xs font-semibold rounded transition-all ${
                sourceType === 'local'
                  ? 'bg-sky-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Local Workspace
            </button>
            <button
              type="button"
              onClick={() => setSourceType('github')}
              className={`flex-1 py-1.5 px-2 text-center text-xs font-semibold rounded transition-all ${
                sourceType === 'github'
                  ? 'bg-sky-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              GitHub URL
            </button>
          </div>

          {sourceType === 'local' ? (
            <div className="space-y-3.5 text-xs">
              <div>
                <span className="text-slate-400 block font-medium mb-1">Repository Name</span>
                <div className="p-2.5 bg-slate-900/80 rounded border border-slate-800 font-mono text-slate-200">
                  fastapi-order-service (gira-code)
                </div>
              </div>

              <div>
                <span className="text-slate-400 block font-medium mb-1">Absolute Path</span>
                <div className="p-2.5 bg-slate-900/80 rounded border border-slate-800 font-mono text-slate-300 truncate text-[11px]">
                  {repoPath}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1">
                <div className="p-2.5 bg-slate-900/50 rounded border border-slate-800/70">
                  <span className="text-slate-400 text-[11px] block flex items-center gap-1.5">
                    <HardDrive className="w-3.5 h-3.5 text-slate-400" /> Local Storage Disk
                  </span>
                  <span className="font-mono text-slate-200 font-medium mt-1 block">NVMe (rw, local)</span>
                </div>
                <div className="p-2.5 bg-slate-900/50 rounded border border-slate-800/70">
                  <span className="text-slate-400 text-[11px] block flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-slate-400" /> Daemon Latency
                  </span>
                  <span className="font-mono text-emerald-400 font-medium mt-1 block">0.12 ms</span>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3 text-xs">
              <label htmlFor="ghUrlInput" className="text-slate-400 block font-medium">Public GitHub Repository URL</label>
              <div className="flex items-center gap-2 border border-slate-700 bg-slate-900/90 px-3 py-2.5 rounded">
                <FolderGit2 className="w-4 h-4 text-sky-400 shrink-0" />
                <input
                  id="ghUrlInput"
                  value={githubUrl}
                  onChange={e => setGithubUrl(e.target.value)}
                  placeholder="https://github.com/owner/repo"
                  className="w-full bg-transparent font-mono text-slate-100 outline-none text-xs"
                />
              </div>
              <p className="text-[11px] text-slate-400 leading-4">
                Backend will download the repository tree via GitHub API and extract churn & code warnings at selected revision.
              </p>
            </div>
          )}
        </div>

        {/* 2. Revision & Commit Target */}
        <div className="gira-card">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800/80 mb-4">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
              <GitBranch className="w-4 h-4 text-sky-400" />
              2. Revision & Commit Target
            </h2>
            <span className="text-xs font-mono text-sky-400 bg-sky-950/60 px-2 py-0.5 rounded border border-sky-800/50">
              HEAD: a4f89d2
            </span>
          </div>

          <div className="space-y-3.5 text-xs">
            <div>
              <label className="text-slate-400 block font-medium mb-1">Target Branch / Revision Ref</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={revision}
                  onChange={(e) => setRevision(e.target.value)}
                  placeholder="HEAD, main, or commit hash"
                  className="flex-1 bg-slate-900 border border-slate-700/80 rounded px-3 py-2 text-slate-200 font-mono text-xs focus:outline-none focus:border-sky-500"
                />
                <button 
                  onClick={() => setRevision('HEAD')}
                  className="btn-secondary px-3"
                  title="Reset to HEAD"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div>
              <span className="text-slate-400 block font-medium mb-1">Commit Message</span>
              <div className="p-2.5 bg-slate-900/80 rounded border border-slate-800 font-mono text-slate-200 truncate">
                refactor: optimize payment processing flow
              </div>
            </div>

            <div>
              <span className="text-slate-400 block font-medium mb-1">Resolved Full Commit SHA</span>
              <div className="p-2 bg-slate-900/60 rounded border border-slate-800/70 font-mono text-slate-400 text-[11px] truncate">
                a4f89d23e198b10f2c4587df10b98216ef347c90
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Working Tree Divergence Warning (Matching Figma Frame 17:2) */}
      {dirtyNotice && (
        <div className="bg-amber-950/30 border border-amber-500/40 rounded-lg p-4 flex items-start gap-3.5 text-amber-200">
          <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div className="text-xs space-y-1">
            <div className="font-semibold text-amber-300 uppercase tracking-wide flex items-center gap-2">
              Working Tree Divergence Warning (DIRTY_WORKING_TREE)
              <span className="badge badge-yellow">Advisory Flag</span>
            </div>
            <p className="text-amber-200/90 leading-relaxed">
              Working tree has 2 uncommitted changes (<code className="font-mono bg-black/40 px-1 py-0.5 rounded text-amber-200">checkout.py</code>, <code className="font-mono bg-black/40 px-1 py-0.5 rounded text-amber-200">payment_orchestrator.py</code>). 
              GIRA will analyze the pinned snapshot commit <strong className="font-mono text-white">a4f89d2</strong> and exclude uncommitted unstaged modifications.
            </p>
          </div>
        </div>
      )}

      {/* Action Footer */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-4 rounded-xl bg-slate-900/90 border border-slate-800">
        <div className="text-xs text-slate-400 flex items-center gap-2">
          <GitCommit className="w-4 h-4 text-sky-400" />
          <span>Scan Engine: <strong className="text-slate-200">git-metrics-only (python-mvp-v1)</strong></span>
        </div>

        <button
          onClick={() => onStartScan(revision)}
          disabled={isScanning}
          className="btn-primary w-full sm:w-auto px-6 py-2.5 text-sm"
        >
          {isScanning ? (
            <>
              <RefreshCw className="w-4 h-4 animate-spin" />
              <span>Analyzing Snapshot...</span>
            </>
          ) : (
            <>
              <Play className="w-4 h-4 fill-current" />
              <span>Analyze Revision (Start Scan)</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};
