import React, { useState } from 'react';
import {
  Clock,
  FolderGit2,
  GitBranch,
  GitCommit,
  Globe,
  Trash2,
  ExternalLink,
  Search,
  FileCode2,
  AlertTriangle,
  ShieldAlert,
  TrendingUp,
  RotateCcw,
  PlusCircle,
  Eye,
  CheckCircle2
} from 'lucide-react';
import type { ScanResult } from '../services/api';

export interface ScanHistoryRecord {
  id: string;
  timestamp: string;
  repositoryName: string;
  repositoryPath: string;
  revision: string;
  fullCommitHash: string;
  isRemoteGithub: boolean;
  totalFiles: number;
  riskyFilesCount: number;
  riskyFunctionsCount: number;
  totalChurn: number;
  addedLines: number;
  deletedLines: number;
  result: any;
}

export interface ScanHistoryViewProps {
  history: ScanHistoryRecord[];
  onLoadScan: (record: ScanHistoryRecord) => void;
  onInspectScan: (record: ScanHistoryRecord) => void;
  onDeleteRecord: (id: string) => void;
  onClearHistory: () => void;
  onNewScan: () => void;
}

export const ScanHistoryView: React.FC<ScanHistoryViewProps> = ({
  history,
  onLoadScan,
  onInspectScan,
  onDeleteRecord,
  onClearHistory,
  onNewScan,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'local' | 'github'>('all');

  const filteredHistory = history.filter(item => {
    const matchesSearch =
      item.repositoryName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      item.repositoryPath.toLowerCase().includes(searchTerm.toLowerCase()) ||
      item.revision.toLowerCase().includes(searchTerm.toLowerCase()) ||
      item.fullCommitHash.toLowerCase().includes(searchTerm.toLowerCase());

    if (!matchesSearch) return false;
    if (filterType === 'local') return !item.isRemoteGithub;
    if (filterType === 'github') return item.isRemoteGithub;
    return true;
  });

  const totalScannedRepos = new Set(history.map(h => h.repositoryPath)).size;
  const totalRiskyAcrossHistory = history.reduce((sum, h) => sum + h.riskyFilesCount, 0);

  return (
    <div className="space-y-4 max-w-6xl mx-auto font-sans">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-4 bg-[#111622] rounded-lg border border-[#1e2634]">
        <div>
          <div className="flex items-center gap-2 text-sky-400 text-xs font-semibold uppercase tracking-wider">
            <Clock className="w-4 h-4" />
            <span>Repository Scan Audit & History</span>
            <span className="text-[10px] bg-sky-950/80 text-sky-300 border border-sky-800/60 px-1.5 py-0.5 rounded font-mono">
              AUDIT LOG
            </span>
          </div>
          <h1 className="text-xl font-bold text-white mt-1">7. Repository Scan History</h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Historical audit log of local repositories and GitHub snapshots analyzed by GIRA Defect Intelligence.
          </p>
        </div>

        <div className="flex items-center gap-2 self-end sm:self-auto">
          {history.length > 0 && (
            <button
              onClick={onClearHistory}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs text-rose-300 hover:text-rose-100 bg-rose-950/30 hover:bg-rose-900/40 border border-rose-800/40 rounded transition-colors"
              title="Clear all stored scan history"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear History</span>
            </button>
          )}
          <button
            onClick={onNewScan}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0284c7] hover:bg-[#0369a1] rounded transition-colors shadow-sm"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>Start New Scan</span>
          </button>
        </div>
      </div>

      {/* KPI Overview Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3 bg-[#0c0f17] rounded-lg border border-[#1e2634]">
          <span className="text-[11px] text-slate-400 font-medium flex items-center justify-between">
            <span>Total Historical Scans</span>
            <RotateCcw className="w-4 h-4 text-sky-400" />
          </span>
          <span className="text-2xl font-bold text-white font-mono mt-1 block">
            {history.length}
          </span>
          <span className="text-[10px] text-slate-500 font-mono mt-0.5 block">
            Saved audit snapshots
          </span>
        </div>

        <div className="p-3 bg-[#0c0f17] rounded-lg border border-[#1e2634]">
          <span className="text-[11px] text-slate-400 font-medium flex items-center justify-between">
            <span>Repositories Analyzed</span>
            <FolderGit2 className="w-4 h-4 text-emerald-400" />
          </span>
          <span className="text-2xl font-bold text-emerald-400 font-mono mt-1 block">
            {totalScannedRepos}
          </span>
          <span className="text-[10px] text-emerald-300/80 font-mono mt-0.5 block">
            Distinct workspaces &amp; URLs
          </span>
        </div>

        <div className="p-3 bg-amber-950/20 rounded-lg border border-amber-800/40">
          <span className="text-[11px] text-amber-300 font-medium flex items-center justify-between">
            <span>Total Risky Hotspots Detected</span>
            <AlertTriangle className="w-4 h-4 text-amber-400" />
          </span>
          <span className="text-2xl font-bold text-amber-400 font-mono mt-1 block">
            {totalRiskyAcrossHistory}
          </span>
          <span className="text-[10px] text-amber-300/80 font-mono mt-0.5 block">
            High churn / complexity files
          </span>
        </div>

        <div className="p-3 bg-[#0c0f17] rounded-lg border border-[#1e2634]">
          <span className="text-[11px] text-slate-400 font-medium flex items-center justify-between">
            <span>Quality Gate Compliance</span>
            <CheckCircle2 className="w-4 h-4 text-sky-400" />
          </span>
          <span className="text-2xl font-bold text-sky-400 font-mono mt-1 block">
            100%
          </span>
          <span className="text-[10px] text-slate-500 font-mono mt-0.5 block">
            Zero cloud code leak (local-first)
          </span>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="p-3 bg-[#0c0f17] rounded-lg border border-[#1e2634] flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            placeholder="Search history by repo name, path, branch, or commit SHA..."
            className="w-full bg-[#05070a] border border-[#2a3547] rounded pl-9 pr-3 py-1.5 text-xs text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-sky-500 font-mono"
          />
        </div>

        <div className="flex items-center gap-1 bg-[#05070a] p-1 rounded border border-[#2a3547] text-xs">
          <button
            onClick={() => setFilterType('all')}
            className={`px-3 py-1 rounded transition-colors ${filterType === 'all' ? 'bg-[#0284c7] text-white font-semibold' : 'text-slate-400 hover:text-slate-200'}`}
          >
            All ({history.length})
          </button>
          <button
            onClick={() => setFilterType('local')}
            className={`px-3 py-1 rounded transition-colors ${filterType === 'local' ? 'bg-[#0284c7] text-white font-semibold' : 'text-slate-400 hover:text-slate-200'}`}
          >
            Local Workspace
          </button>
          <button
            onClick={() => setFilterType('github')}
            className={`px-3 py-1 rounded transition-colors ${filterType === 'github' ? 'bg-[#0284c7] text-white font-semibold' : 'text-slate-400 hover:text-slate-200'}`}
          >
            GitHub URLs
          </button>
        </div>
      </div>

      {/* History Items List */}
      {filteredHistory.length === 0 ? (
        <div className="text-center py-12 px-4 bg-[#0c0f17] rounded-lg border border-[#1e2634] space-y-3">
          <div className="w-12 h-12 rounded-full bg-slate-900 border border-slate-800 flex items-center justify-center mx-auto text-slate-500">
            <Clock className="w-6 h-6" />
          </div>
          <h3 className="text-sm font-semibold text-slate-200">No Scan History Found</h3>
          <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
            {history.length === 0
              ? 'You have not scanned any repositories yet. Scan a local repository or public GitHub URL to automatically record audit snapshots here.'
              : 'No historical scans match your current filter criteria.'}
          </p>
          <button
            onClick={onNewScan}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0284c7] hover:bg-[#0369a1] rounded transition-colors shadow-sm mt-2"
          >
            <FolderGit2 className="w-4 h-4" />
            <span>Go to Setup &amp; Scan</span>
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredHistory.map(record => (
            <div
              key={record.id}
              className="p-4 bg-[#0c0f17] rounded-lg border border-[#1e2634] hover:border-sky-700/50 transition-all space-y-3"
            >
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 border-b border-[#18202d] pb-2.5">
                <div className="flex items-center gap-2.5">
                  {record.isRemoteGithub ? (
                    <span className="p-1.5 rounded bg-purple-950/50 border border-purple-800/40 text-purple-300" title="Remote GitHub Repository">
                      <Globe className="w-4 h-4" />
                    </span>
                  ) : (
                    <span className="p-1.5 rounded bg-sky-950/50 border border-sky-800/40 text-sky-300" title="Local Git Repository">
                      <FolderGit2 className="w-4 h-4" />
                    </span>
                  )}
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-white font-mono">{record.repositoryName}</span>
                      <span className={`text-[10px] font-semibold px-1.5 py-0.2 rounded border font-mono ${record.isRemoteGithub ? 'bg-purple-950/60 text-purple-300 border-purple-800/50' : 'bg-sky-950/60 text-sky-300 border-sky-800/50'}`}>
                        {record.isRemoteGithub ? 'GITHUB' : 'LOCAL'}
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-400 font-mono block truncate max-w-lg mt-0.5">
                      {record.repositoryPath}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 self-end sm:self-auto text-xs text-slate-400 font-mono">
                  <Clock className="w-3.5 h-3.5 text-slate-500" />
                  <span>{record.timestamp}</span>
                </div>
              </div>

              {/* Revision & Metrics Summary */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                <div className="p-2 bg-[#05070a] rounded border border-[#18202d]">
                  <span className="text-[10px] text-slate-500 uppercase block font-semibold">Revision &amp; SHA</span>
                  <div className="flex items-center gap-1 font-mono text-slate-200 mt-0.5 truncate">
                    <GitBranch className="w-3 h-3 text-sky-400 shrink-0" />
                    <span className="truncate">{record.revision}</span>
                    <span className="text-slate-500">({record.fullCommitHash.slice(0, 7)})</span>
                  </div>
                </div>

                <div className="p-2 bg-[#05070a] rounded border border-[#18202d]">
                  <span className="text-[10px] text-slate-500 uppercase block font-semibold">Scanned Files</span>
                  <div className="flex items-center gap-1 font-mono text-white mt-0.5">
                    <FileCode2 className="w-3 h-3 text-sky-400" />
                    <span>{record.totalFiles} files</span>
                  </div>
                </div>

                <div className="p-2 bg-amber-950/15 rounded border border-amber-900/30">
                  <span className="text-[10px] text-amber-400 uppercase block font-semibold">Risky Files</span>
                  <div className="flex items-center gap-1 font-mono text-amber-300 font-semibold mt-0.5">
                    <AlertTriangle className="w-3 h-3 text-amber-400" />
                    <span>{record.riskyFilesCount} files</span>
                  </div>
                </div>

                <div className="p-2 bg-rose-950/15 rounded border border-rose-900/30">
                  <span className="text-[10px] text-rose-400 uppercase block font-semibold">Risky Functions</span>
                  <div className="flex items-center gap-1 font-mono text-rose-300 font-semibold mt-0.5">
                    <ShieldAlert className="w-3 h-3 text-rose-400" />
                    <span>{record.riskyFunctionsCount} funcs</span>
                  </div>
                </div>

                <div className="p-2 bg-[#05070a] rounded border border-[#18202d] col-span-2 sm:col-span-1">
                  <span className="text-[10px] text-slate-500 uppercase block font-semibold">Total Churn</span>
                  <div className="flex items-center gap-1 font-mono text-emerald-400 font-semibold mt-0.5">
                    <TrendingUp className="w-3 h-3 text-emerald-400" />
                    <span>{record.totalChurn.toLocaleString()} lines</span>
                  </div>
                </div>
              </div>

              {/* Actions Footer */}
              <div className="flex items-center justify-between pt-2 border-t border-[#18202d] text-xs">
                <div className="text-[11px] text-slate-500 font-mono">
                  Scan ID: <span className="text-slate-400">{record.result.scan_id ? record.result.scan_id.slice(0, 16) : record.id}</span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => onLoadScan(record)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-sky-300 hover:text-white bg-sky-950/50 hover:bg-sky-800/60 border border-sky-700/50 rounded transition-colors"
                    title="Load this scan result into Analysis Report"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Load Report</span>
                  </button>

                  <button
                    onClick={() => onInspectScan(record)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-slate-300 hover:text-white bg-slate-900 hover:bg-slate-800 border border-slate-700/60 rounded transition-colors"
                    title="Inspect code and warnings for this scan"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Inspect Code</span>
                  </button>

                  <button
                    onClick={() => onDeleteRecord(record.id)}
                    className="p-1.5 text-slate-500 hover:text-rose-400 transition-colors rounded hover:bg-rose-950/30"
                    title="Delete this record from history"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
