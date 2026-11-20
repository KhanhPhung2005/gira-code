import { useEffect, useRef, useState } from 'react';
import { Activity, AlertTriangle, FileCode2, RefreshCw, ShieldAlert, TrendingUp, XCircle } from 'lucide-react';
import { InspectorSetup, type RepositoryState } from './InspectorSetup';
import { CodeWarningsView, type FindingItem } from './components/CodeWarningsView';
import { ScanHistoryView, type ScanHistoryRecord } from './components/ScanHistoryView';

type TabKey = 'setup' | 'progress' | 'report' | 'inspection' | 'diagnostics' | 'warnings' | 'history';

type FileRow = {
  path: string; added_lines: number | null; deleted_lines: number | null;
  churn: number | null; touching_commits: number | null; contributor_count: number | null;
  loc?: number | null; relative_churn?: number | null; max_complexity?: number | null;
  function_count?: number | null; function_analysis_status?: string;
  missing_flags?: Record<string, string>; risk_score: null;
};
type FunctionRow = { file_path: string; qualified_name: string; start_line: number;
  end_line: number; raw_complexity: number | null; priority_percentile: number | null;
  function_policy_version?: string; eligibility?: string; reason?: string | null };
type ScanResult = { scan_id: string; revision: string; full_commit_hash: string;
  feature_schema_version?: string; result_schema_version?: string; snapshot_timestamp?: number;
  history_complete?: boolean; function_analysis?: { function_analysis_status: string; reason?: string | null;
    parsed_files: number; failed_files: number; skipped_files: number; total_functions: number };
  files: FileRow[]; functions?: FunctionRow[];
  warnings: Array<{ code?: string; message: string; file_path?: string | null; next_action?: string | null }>;
  pilot_scores?: Record<string, number>; demo?: boolean; workspace_path?: string };
type HostMessage =
  | { command: 'workspace'; path: string }
  | { command: 'navigate'; tab: string }
  | { command: 'repository'; status: RepositoryState['status']; workspacePath?: string; endpoint?: string;
      rootPath?: string; branch?: string | null; fullCommitHash?: string; shallow?: boolean;
      configuration?: RepositoryState['configuration']; warnings?: RepositoryState['warnings']; pilotModelEnabled?: boolean }
  | { command: 'scanning'; revision: string }
  | { command: 'progress'; message: string; percent: number | null }
  | { command: 'result'; result: ScanResult }
  | { command: 'source'; scanId: string; path: string; content: string }
  | { command: 'sourceError'; scanId: string; path: string; message: string }
  | { command: 'findings'; scanId: string; path: string; findings: { items: FindingItem[]; complexity_threshold: number } }
  | { command: 'allFindings'; scanId: string; threshold: number; findingsByFile: Array<{ path: string; items: FindingItem[] }> }
  | { command: 'findingsError'; scanId: string; path: string; message: string }
  | { command: 'error'; message: string };
type Host = { postMessage(message: unknown): void };
declare global { interface Window { acquireVsCodeApi?: () => Host } }
const host = window.acquireVsCodeApi?.();
const metric = (value: number | null | undefined) => value == null ? '—' : value.toLocaleString();

export function ConnectedApp() {
  const [tab, setTab] = useState<TabKey>('setup');
  const [githubUrl, setGithubUrl] = useState('');
  const [workspace, setWorkspace] = useState('');
  const [revision, setRevision] = useState('HEAD');
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState<string>('Scan not started.');
  const [percent, setPercent] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [result, setResult] = useState<ScanResult | null>(null);
  const [repository, setRepository] = useState<RepositoryState | null>(null);
  const [selectedPath, setSelectedPath] = useState('');
  const [source, setSource] = useState('');
  const [sourceError, setSourceError] = useState('');
  const [findingsByFile, setFindingsByFile] = useState<Record<string, FindingItem[]>>({});
  const [loadingFindings, setLoadingFindings] = useState(false);
  const [findingsError, setFindingsError] = useState('');
  const [complexityThreshold, setComplexityThreshold] = useState(15);
  const [scanHistory, setScanHistory] = useState<ScanHistoryRecord[]>(() => {
    try {
      const saved = localStorage.getItem('gira_scan_history');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const selectedPathRef = useRef('');
  const scanIdRef = useRef('');

  useEffect(() => {
    const receive = (event: MessageEvent<HostMessage>) => {
      const message = event.data;
      if (!message || typeof message.command !== 'string') { return; }
      if (message.command === 'workspace') { setWorkspace(message.path); }
      if (message.command === 'navigate' && ['setup', 'progress', 'report', 'inspection', 'diagnostics', 'warnings', 'history'].includes(message.tab)) {
        setTab(message.tab as TabKey);
      }
      if (message.command === 'repository') {
        setRepository(message);
        if (message.workspacePath) { setWorkspace(message.workspacePath); }
      }
      if (message.command === 'scanning') {
        setScanning(true); setError(''); setProgress('Connecting to backend…');
        setPercent(null); setTab('progress');
      }
      if (message.command === 'progress') { setProgress(message.message); setPercent(message.percent); }
      if (message.command === 'result') {
        setScanning(false); setError(''); setResult(message.result); setPercent(100); setTab('report');
        scanIdRef.current = message.result.scan_id;
        selectedPathRef.current = ''; setSelectedPath(''); setSource(''); setSourceError('');
        setFindingsByFile({}); setFindingsError('');
        if (message.result.workspace_path) { setWorkspace(message.result.workspace_path); }

        try {
          const filesArr = message.result.files ?? [];
          const funcsArr = message.result.functions ?? [];
          const rFiles = filesArr.filter(f => (f.risk_score != null && (f.risk_score as any) >= 0.5) || (f.churn != null && f.churn >= 50));
          const rFuncs = funcsArr.filter(fn => (fn.raw_complexity != null && fn.raw_complexity > 10) || (fn.priority_percentile != null && fn.priority_percentile >= 0.7));
          const totAdded = filesArr.reduce((acc, f) => acc + (f.added_lines ?? 0), 0);
          const totDeleted = filesArr.reduce((acc, f) => acc + (f.deleted_lines ?? 0), 0);
          const totChurn = filesArr.reduce((acc, f) => acc + (f.churn ?? 0), 0);

          const newRecord: ScanHistoryRecord = {
            id: message.result.scan_id || String(Date.now()),
            timestamp: new Date().toLocaleString(),
            repositoryName: (message.result as any).repository_name || (githubUrl.trim() ? githubUrl.split('/').pop() || 'github-repo' : (workspace ? workspace.split(/[\\/]/).pop() || 'repo' : 'gira-repo')),
            repositoryPath: githubUrl.trim() ? githubUrl.trim() : (message.result.workspace_path || workspace || 'local'),
            revision: revision.trim() || 'HEAD',
            fullCommitHash: message.result.full_commit_hash || 'unknown',
            isRemoteGithub: !!githubUrl.trim(),
            totalFiles: filesArr.length,
            riskyFilesCount: rFiles.length,
            riskyFunctionsCount: rFuncs.length,
            totalChurn: totChurn,
            addedLines: totAdded,
            deletedLines: totDeleted,
            result: message.result
          };

          setScanHistory(prev => {
            const next = [newRecord, ...prev.filter(p => p.id !== newRecord.id)].slice(0, 20);
            localStorage.setItem('gira_scan_history', JSON.stringify(next));
            return next;
          });
        } catch (e) {
          console.error('Failed to save scan history:', e);
        }
      }
      if (message.command === 'source' && message.scanId === scanIdRef.current && message.path === selectedPathRef.current) { setSource(message.content); setSourceError(''); }
      if (message.command === 'sourceError' && message.scanId === scanIdRef.current && message.path === selectedPathRef.current) { setSourceError(message.message); setSource(''); }
      if (message.command === 'findings' && message.scanId === scanIdRef.current) {
        setFindingsByFile(prev => ({ ...prev, [message.path]: message.findings.items }));
        setLoadingFindings(false);
      }
      if (message.command === 'allFindings' && message.scanId === scanIdRef.current) {
        const next: Record<string, FindingItem[]> = {};
        message.findingsByFile.forEach(f => { next[f.path] = f.items; });
        setFindingsByFile(next);
        setLoadingFindings(false);
      }
      if (message.command === 'findingsError') {
        setFindingsError(message.message);
        setLoadingFindings(false);
      }
      if (message.command === 'error') { setScanning(false); setError(message.message); setTab('progress'); }
    };
    window.addEventListener('message', receive);
    host?.postMessage({ command: 'ready' });
    return () => window.removeEventListener('message', receive);
  }, []);

  const scan = () => {
    if (!host) { setError('Open this view inside the VS Code extension.'); return; }
    if (!revision.trim()) { setError('Enter a valid revision or commit SHA.'); return; }
    if (githubUrl.trim()) {
      const url = githubUrl.trim();
      if (!/^https:\/\/github\.com\/[A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9_.-]+\/?$/.test(url)) {
        setError('Please enter a valid GitHub URL in the format https://github.com/owner/repo.');
        setTab('setup');
        return;
      }
    }
    setError('');
    host.postMessage({ 
      command: 'scan', 
      revision: revision.trim(),
      githubUrl: githubUrl.trim() || undefined
    });
  };
  const openFile = (path: string, line = 1) => host?.postMessage({ command: 'openFile', path, line });
  const inspect = (path: string) => {
    selectedPathRef.current = path;
    setSelectedPath(path); setSource(''); setSourceError('Loading source code at scanned commit…');
    setTab('inspection'); host?.postMessage({ command: 'source', path });
  };
  const fetchAllFindings = (thresh = complexityThreshold) => {
    setLoadingFindings(true);
    setFindingsError('');
    host?.postMessage({ command: 'allFindings', threshold: thresh });
  };
  const fetchFileFindings = (path: string, thresh = complexityThreshold) => {
    setLoadingFindings(true);
    setFindingsError('');
    host?.postMessage({ command: 'findings', path, threshold: thresh });
  };
  const files = result?.files ?? [];
  const functions = result?.functions ?? [];
  const rankedFiles = [...files].sort((a, b) => (b.churn ?? -1) - (a.churn ?? -1) || a.path.localeCompare(b.path));
  const rankedFunctions = [...functions].sort((a, b) => (b.raw_complexity ?? -1) - (a.raw_complexity ?? -1) || a.file_path.localeCompare(b.file_path));
  const selectedFile = files.find(file => file.path === selectedPath);
  const selectedFunctions = functions.filter(fn => fn.file_path === selectedPath);
  const totalChurn = files.reduce((sum, file) => sum + (file.churn ?? 0), 0);
  const hasPilot = !!result?.pilot_scores;

  const totalFindingsCount = Object.values(findingsByFile).reduce((acc, items) => acc + items.length, 0);

  const riskyFiles = files.filter(f => {
    if (result?.pilot_scores && (result.pilot_scores[f.path] ?? 0) >= 0.5) return true;
    if (f.risk_score != null && (f.risk_score as unknown as number) >= 0.5) return true;
    if (f.max_complexity != null && f.max_complexity > 10) return true;
    if (f.churn != null && f.churn >= 50) return true;
    if (findingsByFile[f.path]?.length > 0) return true;
    return false;
  });

  const riskyFunctions = functions.filter(fn => {
    if (fn.raw_complexity != null && fn.raw_complexity > (complexityThreshold || 10)) return true;
    if (fn.priority_percentile != null && fn.priority_percentile >= 0.7) return true;
    return false;
  });

  const handleLoadHistoryScan = (record: ScanHistoryRecord) => {
    setResult(record.result as any);
    scanIdRef.current = record.result.scan_id;
    if ((record.result as any).workspace_path) setWorkspace((record.result as any).workspace_path);
    setRevision(record.revision);
    if (record.isRemoteGithub) setGithubUrl(record.repositoryPath);
    setTab('report');
  };

  const handleInspectHistoryScan = (record: ScanHistoryRecord) => {
    handleLoadHistoryScan(record);
    setTab('warnings');
  };

  const handleDeleteHistoryRecord = (id: string) => {
    setScanHistory(prev => {
      const next = prev.filter(r => r.id !== id);
      localStorage.setItem('gira_scan_history', JSON.stringify(next));
      return next;
    });
  };

  const handleClearHistory = () => {
    setScanHistory([]);
    localStorage.removeItem('gira_scan_history');
  };

  const nav = [
    ['setup', '1. Setup & Scan', repository?.status === 'ready' ? 'READY' : 'CONFIG'],
    ['progress', '2. Scan Progress', scanning ? 'RUNNING' : result ? 'DONE' : '—'],
    ['report', '3. Analysis Report', result ? `${files.length} FILES` : '—'],
    ['inspection', '4. Code & Inspection', result ? `${functions.length} FUNCS` : '—'],
    ['diagnostics', '5. Diagnostics & Warnings', `${(result?.warnings.length ?? repository?.warnings?.length ?? 0)} ISSUES`],
    ['warnings', '6. Code Warnings', result ? (totalFindingsCount > 0 ? `${totalFindingsCount} HINTS` : 'ACTIVE') : '—'],
    ['history', '7. Scan History', scanHistory.length > 0 ? `${scanHistory.length} SCANS` : 'EMPTY'],
  ] as const;

  return <div className="inspector-shell min-h-screen bg-[#0b0c0e] text-slate-200 text-xs">
    <div className="flex min-h-screen">
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center gap-2 border-b border-[#303640] bg-[#111317] px-3 py-2 text-[11px]">
          <span className="bg-[#087dcc] px-2 py-1 font-bold uppercase tracking-wider text-white">◎ GIRA DEFECT INTELLIGENCE</span>
          <span className="text-slate-400">Backend {repository?.endpoint ?? 'http://127.0.0.1:8765'}</span>
          <span className={repository?.status === 'ready' ? 'text-emerald-400' : 'text-amber-300'}>● {repository?.status === 'ready' ? 'Connected' : repository?.status === 'missing_token' ? 'Token required' : 'Backend Offline'}</span>
          <span className="ml-auto text-slate-500">Git history · Python AST</span>
        </header>
        <nav className="flex flex-wrap gap-1 border-b border-[#303640] bg-[#111317] p-1 md:hidden">
          {nav.map(([key, label]) => <button key={key} onClick={() => setTab(key)}
            className={tab === key ? 'bg-[#087dcc] px-2 py-1 text-white' : 'px-2 py-1 text-slate-400'}>{label}</button>)}
        </nav>
        <main className="flex-1 min-w-0 p-2 md:p-3 space-y-3">
        {tab === 'setup' && <InspectorSetup 
          workspace={workspace} 
          onWorkspace={setWorkspace}
          revision={revision} 
          onRevision={setRevision}
          githubUrl={githubUrl}
          onGithubUrl={setGithubUrl}
          onScan={scan} 
          onToken={() => host?.postMessage({ command: 'setToken' })} 
          scanning={scanning}
          repository={repository} 
          resultFiles={result ? files.length : null} 
          resultWarnings={result?.warnings ?? []} 
        />}
        {tab === 'progress' && <section className="gira-card space-y-4">
          <div className="flex items-center gap-2 text-sky-300"><Activity className="w-5 h-5" /><h2 className="font-semibold">Scan Progress</h2></div>
          <p className="text-sm">{progress}</p>
          {percent != null && <div className="h-2 bg-slate-800 rounded"><div className="h-full bg-sky-500 rounded" style={{ width: `${percent}%` }} /></div>}
          {error && <div className="p-3 rounded border border-rose-700 bg-rose-950/30 text-rose-200 text-sm flex gap-2"><XCircle className="w-4 h-4 shrink-0" />{error}</div>}
          {scanning && <button className="btn-secondary" onClick={() => host?.postMessage({ command: 'cancel' })}>Cancel scan</button>}
          {!scanning && <button className="btn-secondary" onClick={() => setTab('setup')}>Back to Setup</button>}
        </section>}
        {tab === 'report' && (result ? <>
          <section className="gira-card space-y-3">
            <div className="flex items-center justify-between gap-2"><h2 className="font-semibold text-lg">Analysis Report</h2>
              <button className="btn-secondary text-xs" onClick={() => setTab('setup')}><RefreshCw className="w-3 h-3" /> Rescan</button></div>
            <div className="flex flex-wrap gap-2 text-xs"><span className="badge badge-blue">{result.demo ? 'DEMO DATA' : 'LIVE GIT'}</span>
              <span className="badge badge-yellow">Uncalibrated risk ranking</span>
              {hasPilot && <span className="badge badge-yellow">Pilot ML uncalibrated</span>}</div>
            <p className="font-mono text-xs break-all">Commit: {result.full_commit_hash}</p>

            {/* KPI Metric Cards: Total Files, Risky Files, Risky Functions, Total Churn */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 py-2">
              <div className="p-3 bg-slate-900/90 rounded border border-slate-800 flex flex-col justify-between">
                <span className="text-[11px] text-slate-400 font-medium flex items-center justify-between">
                  <span>Total Files</span>
                  <FileCode2 className="w-4 h-4 text-sky-400" />
                </span>
                <div className="mt-2">
                  <span className="text-2xl font-bold font-mono text-white">{files.length}</span>
                  <span className="text-[10px] text-slate-500 font-mono block mt-0.5">Scanned Python files</span>
                </div>
              </div>

              <div className="p-3 bg-amber-950/20 rounded border border-amber-800/40 flex flex-col justify-between">
                <span className="text-[11px] text-amber-300 font-medium flex items-center justify-between">
                  <span>Total Risky Files</span>
                  <AlertTriangle className="w-4 h-4 text-amber-400" />
                </span>
                <div className="mt-2">
                  <span className="text-2xl font-bold font-mono text-amber-400">{riskyFiles.length}</span>
                  <span className="text-[10px] text-amber-300/80 font-mono block mt-0.5">
                    {files.length > 0 ? `${Math.round((riskyFiles.length / files.length) * 100)}% of total files` : 'High churn / complexity'}
                  </span>
                </div>
              </div>

              <div className="p-3 bg-rose-950/20 rounded border border-rose-800/40 flex flex-col justify-between">
                <span className="text-[11px] text-rose-300 font-medium flex items-center justify-between">
                  <span>Total Risky Functions</span>
                  <ShieldAlert className="w-4 h-4 text-rose-400" />
                </span>
                <div className="mt-2">
                  <span className="text-2xl font-bold font-mono text-rose-400">{riskyFunctions.length}</span>
                  <span className="text-[10px] text-rose-300/80 font-mono block mt-0.5">
                    CC &gt; {complexityThreshold} or top priority
                  </span>
                </div>
              </div>

              <div className="p-3 bg-slate-900/90 rounded border border-slate-800 flex flex-col justify-between">
                <span className="text-[11px] text-slate-400 font-medium flex items-center justify-between">
                  <span>Total Churn Lines</span>
                  <TrendingUp className="w-4 h-4 text-emerald-400" />
                </span>
                <div className="mt-2">
                  <span className="text-2xl font-bold font-mono text-emerald-400">{metric(totalChurn)}</span>
                  <span className="text-[10px] text-slate-500 font-mono block mt-0.5">Git added &amp; deleted lines</span>
                </div>
              </div>
            </div>

            {!result.demo && (
              <div className="flex flex-wrap gap-2">
                <button className="btn-secondary text-xs" onClick={() => { setTab('warnings'); if (!Object.keys(findingsByFile).length) fetchAllFindings(); }}>
                  🛡️ View Code Warnings (Module 6)
                </button>
                <button className="btn-secondary text-xs" onClick={() => host?.postMessage({ command: 'codeWarnings' })}>
                  Open Code Warnings (VS Code)
                </button>
              </div>
            )}
            <p className="text-xs text-slate-400">Revision: {result.revision} · Schema: {result.feature_schema_version ?? 'Git prototype'} · {files.length} files · {functions.length} functions · {metric(totalChurn)} churn lines</p>
            {result.snapshot_timestamp && <p className="text-xs text-slate-400">Snapshot: {new Date(result.snapshot_timestamp * 1000).toLocaleString('en-US')}</p>}
            {result.function_analysis && <p className="text-xs text-slate-400">Function analysis: {result.function_analysis.function_analysis_status} · {result.function_analysis.parsed_files} parsed files · {result.function_analysis.failed_files} failed · {result.function_analysis.skipped_files} skipped</p>}
            {result.history_complete === false && <p className="text-xs text-amber-300">Git history is incomplete; some historical metrics may be missing.</p>}
            {result.warnings.map((warning, index) => <p key={index} className="text-xs text-amber-200 flex gap-2"><AlertTriangle className="w-4 h-4 shrink-0" />{warning.file_path ? `${warning.file_path}: ` : ''}{warning.message}</p>)}
          </section>
          <section className="gira-card overflow-x-auto"><h3 className="font-semibold mb-1 flex gap-2"><FileCode2 className="w-4 h-4 text-sky-400" /> File Churn Ranking</h3>
            <p className="text-xs text-slate-400 mb-3">Churn represents added + deleted lines in analyzed history; not defect probability.</p>
            <table className="gira-table w-full"><thead><tr><th>File</th><th>Added</th><th>Deleted</th><th>Churn</th><th>Commits</th><th>Authors</th><th>LOC</th>{hasPilot && <th>Pilot score</th>}<th>Details</th></tr></thead>
              <tbody>{rankedFiles.map(file => <tr key={file.path}><td className="font-mono text-xs">{file.path}</td>
                <td>{metric(file.added_lines)}</td><td>{metric(file.deleted_lines)}</td><td>{metric(file.churn)}</td><td>{metric(file.touching_commits)}</td><td>{metric(file.contributor_count)}</td><td>{metric(file.loc)}</td>
                {hasPilot && <td>{result.pilot_scores?.[file.path]?.toFixed(3) ?? '—'}</td>}<td><button className="text-sky-300" onClick={() => inspect(file.path)}>Inspect</button></td></tr>)}</tbody></table>
            {!files.length && <p className="text-xs text-slate-400 mt-3">No Python files in scan results.</p>}
          </section>
          <section className="gira-card overflow-x-auto"><h3 className="font-semibold mb-1">Functions by Raw Complexity</h3>
            <p className="text-xs text-slate-400 mb-3">AST metrics computed per backend policy; priority percentile blank if unranked.</p>
            <table className="gira-table w-full"><thead><tr><th>File</th><th>Function</th><th>Lines</th><th>Complexity</th><th>Priority</th><th>Details</th></tr></thead>
              <tbody>{rankedFunctions.map((fn, index) => <tr key={`${fn.file_path}:${fn.qualified_name}:${index}`}><td className="font-mono text-xs">{fn.file_path}</td>
                <td>{fn.qualified_name}</td><td>{fn.start_line}–{fn.end_line}</td><td>{metric(fn.raw_complexity)}</td>
                <td>{fn.priority_percentile == null ? '—' : `${(fn.priority_percentile * 100).toFixed(1)}%`}</td>
                <td><button className="text-sky-300" onClick={() => inspect(fn.file_path)}>Inspect</button></td></tr>)}</tbody></table>
            {!functions.length && <p className="text-xs text-slate-400 mt-3">No function analysis results.</p>}
          </section>
        </> : <section className="gira-card text-sm text-slate-400">No scan result yet. Open Setup &amp; Scan to begin.</section>)}
        {tab === 'inspection' && (result ? <div className="space-y-4">
          <section className="gira-card"><h2 className="font-semibold mb-3">Code &amp; Inspection · commit {result.full_commit_hash.slice(0, 12)}</h2>
            <div className="flex flex-wrap gap-2">{rankedFiles.map(file => <button key={file.path} className={file.path === selectedPath ? 'badge badge-blue' : 'btn-secondary'} onClick={() => inspect(file.path)}>{file.path}</button>)}</div>
            {!files.length && <p className="text-sm text-slate-400">No Python files available to inspect.</p>}
          </section>
          {selectedFile && <><section className="gira-card space-y-2"><h3 className="font-mono text-sky-300 break-all">{selectedFile.path}</h3>
            <p className="text-xs text-slate-400">LOC {metric(selectedFile.loc)} · {metric(selectedFile.function_count)} funcs · max complexity {metric(selectedFile.max_complexity)} · status {selectedFile.function_analysis_status ?? '—'}</p>
            <p className="text-xs text-slate-400">Churn {metric(selectedFile.churn)} · {metric(selectedFile.touching_commits)} commits · {metric(selectedFile.contributor_count)} authors</p>
            {Object.entries(selectedFile.missing_flags ?? {}).map(([name, reason]) => <p key={name} className="text-xs text-amber-300">{name}: {reason}</p>)}
          </section><section className="gira-card overflow-x-auto"><h3 className="font-semibold mb-2">Functions in File</h3>
            <table className="gira-table"><thead><tr><th>Function</th><th>Lines</th><th>Complexity</th><th>Policy</th><th>Editor</th></tr></thead><tbody>{selectedFunctions.map((fn, index) => <tr key={`${fn.qualified_name}:${index}`}><td>{fn.qualified_name}</td><td>{fn.start_line}–{fn.end_line}</td><td>{metric(fn.raw_complexity)}</td><td>{fn.function_policy_version ?? '—'}</td><td><button className="text-sky-300" onClick={() => openFile(fn.file_path, fn.start_line)}>Open</button></td></tr>)}</tbody></table>
            {!selectedFunctions.length && <p className="text-xs text-slate-400 mt-2">No functions extracted in this file.</p>}
          </section><section className="gira-card"><h3 className="font-semibold mb-1">Source Code at Scanned Commit</h3>
            <p className="text-xs text-slate-400 mb-3">Open button opens current workspace file; content may differ from snapshot.</p>
            {sourceError && <p className="text-xs text-amber-300">{sourceError}</p>}
            {source && <pre className="text-xs leading-5 overflow-auto max-h-[560px] bg-slate-950 p-3 rounded"><code>{source.split('\n').map((line, index) => `${index + 1}: ${line}`).join('\n')}</code></pre>}
          </section></>}
        </div> : <section className="gira-card text-sm text-slate-400">Scan repository before inspecting source code.</section>)}
        {tab === 'diagnostics' && <div className="space-y-4"><section className="gira-card space-y-2"><h2 className="font-semibold">Diagnostics</h2>
          <p className="text-sm">Workspace: <span className="font-mono break-all">{workspace || 'Not opened'}</span></p>
          <p className="text-sm">Backend: {error ? 'Connection/scan error' : result ? 'Scan result loaded' : 'Unchecked'}</p>
          <p className="text-sm">Report schema: {result?.result_schema_version ?? '—'} · Feature schema: {result?.feature_schema_version ?? '—'}</p>
          <p className="text-sm">History: {result ? result.history_complete === false ? 'Incomplete' : 'Complete per report' : '—'}</p>
          {error && <p className="text-sm text-rose-300">{error}</p>}
          <button className="btn-secondary" onClick={() => host?.postMessage({ command: 'setToken' })}>Update Session Token</button>
        </section>{result?.warnings.map((warning, index) => <section key={index} className="gira-card text-sm"><p className="text-amber-300">{warning.code ?? 'WARNING'} {warning.file_path ? `· ${warning.file_path}` : ''}</p><p>{warning.message}</p>{warning.next_action && <p className="text-slate-400">{warning.next_action}</p>}</section>)}</div>}
        {tab === 'warnings' && (result ? (
          <CodeWarningsView
            commitHash={result.full_commit_hash}
            revision={result.revision}
            files={files}
            findingsByFile={findingsByFile}
            loading={loadingFindings}
            error={findingsError}
            threshold={complexityThreshold}
            onThresholdChange={newT => {
              setComplexityThreshold(newT);
              fetchAllFindings(newT);
            }}
            onRefreshFile={fetchFileFindings}
            onRefreshAll={fetchAllFindings}
            onOpenFileInEditor={openFile}
            onFetchSource={inspect}
            sourceContent={source}
            sourcePath={selectedPath}
          />
        ) : (
          <section className="gira-card text-sm text-slate-400">
            Scan repository before viewing code warnings. Open <strong>1. Setup &amp; Scan</strong> to begin.
          </section>
        ))}
        {tab === 'history' && (
          <ScanHistoryView
            history={scanHistory}
            onLoadScan={handleLoadHistoryScan}
            onInspectScan={handleInspectHistoryScan}
            onDeleteRecord={handleDeleteHistoryRecord}
            onClearHistory={handleClearHistory}
            onNewScan={() => setTab('setup')}
          />
        )}
      </main>
    </div>
    </div>
  </div>;
}
