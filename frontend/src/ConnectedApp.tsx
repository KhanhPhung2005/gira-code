import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Download,
  Filter,
  KeyRound,
  ShieldAlert,
  XCircle
} from 'lucide-react';
import { InspectorSetup, statusText, type RepositoryState } from './InspectorSetup';
import {
  fetchRepositoryContext,
  fetchSourceAtCommit,
  loadStoredToken,
  runSprint2Scan,
  saveStoredToken,
  type BackendScanResult
} from './services/sprint2Client';

type TabKey = 'setup' | 'progress' | 'report' | 'inspection' | 'diagnostics';

/**
 * Các loại thông điệp IPC (Inter-Process Communication) trao đổi
 * giữa VS Code Extension Host (Node.js) và Webview Giao diện (React)
 */
type HostMessage =
  | { command: 'workspace'; path: string }
  | { command: 'navigate'; tab: string }
  | {
      command: 'repository';
      status: RepositoryState['status'];
      workspacePath?: string;
      endpoint?: string;
      rootPath?: string;
      branch?: string | null;
      fullCommitHash?: string;
      shallow?: boolean;
      configuration?: RepositoryState['configuration'];
      warnings?: RepositoryState['warnings'];
      pilotModelEnabled?: boolean;
    }
  | { command: 'scanning'; revision: string }
  | { command: 'progress'; message: string; percent: number | null }
  | { command: 'result'; result: BackendScanResult }
  | { command: 'source'; scanId: string; path: string; content: string }
  | { command: 'sourceError'; scanId: string; path: string; message: string }
  | { command: 'error'; message: string };

type Host = { postMessage(message: unknown): void };
declare global {
  interface Window {
    acquireVsCodeApi?: () => Host;
  }
}

const host = window.acquireVsCodeApi?.();

const metric = (value: number | null | undefined) =>
  value == null ? '—' : value.toLocaleString();

export function ConnectedApp() {
  const [tab, setTab] = useState<TabKey>('setup');
  const [workspace, setWorkspace] = useState('');
  const [revision, setRevision] = useState('HEAD');
  const [githubUrl, setGithubUrl] = useState('');
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState<string>('Scan not started.');
  const [percent, setPercent] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [result, setResult] = useState<BackendScanResult | null>(null);
  const [repository, setRepository] = useState<RepositoryState | null>(null);
  const [selectedPath, setSelectedPath] = useState('');
  const [source, setSource] = useState('');
  const [sourceError, setSourceError] = useState('');
  const [filterRiskyOnly, setFilterRiskyOnly] = useState(false);

  const [token, setToken] = useState<string>(() => loadStoredToken());
  const [tokenDraft, setTokenDraft] = useState<string>(() => loadStoredToken());
  const [showTokenModal, setShowTokenModal] = useState(false);
  const [apiPrefix, setApiPrefix] = useState('/api/v1');

  const selectedPathRef = useRef('');
  const scanIdRef = useRef('');
  const abortRef = useRef<AbortController | null>(null);

  const refreshBrowserRepo = useCallback(async (activeToken: string) => {
    const state = await fetchRepositoryContext(activeToken);
    setRepository(state);
  }, []);

  useEffect(() => {
    if (host) {
      const receive = (event: MessageEvent<HostMessage>) => {
        const message = event.data;
        if (!message || typeof message.command !== 'string') return;

        if (
          message.command === 'navigate' &&
          ['setup', 'progress', 'report', 'inspection', 'diagnostics'].includes(message.tab)
        ) {
          setTab(message.tab as TabKey);
        }

        if (message.command === 'repository') {
          setRepository(message);
        }

        if (message.command === 'scanning') {
          setScanning(true);
          setError('');
          setProgress('Connecting to backend…');
          setPercent(null);
          setTab('progress');
        }

        if (message.command === 'progress') {
          setProgress(message.message);
          setPercent(message.percent);
        }

        if (message.command === 'result') {
          setScanning(false);
          setError('');
          setResult(message.result);
          setPercent(100);
          setTab('report');
          scanIdRef.current = message.result.scan_id;
          selectedPathRef.current = '';
          setSelectedPath('');
          setSource('');
          setSourceError('');
          if (message.result.workspace_path) setWorkspace(message.result.workspace_path);
        }

        if (
          message.command === 'source' &&
          message.scanId === scanIdRef.current &&
          message.path === selectedPathRef.current
        ) {
          setSource(message.content);
          setSourceError('');
        }

        if (
          message.command === 'sourceError' &&
          message.scanId === scanIdRef.current &&
          message.path === selectedPathRef.current
        ) {
          setSourceError(message.message);
          setSource('');
        }

        if (message.command === 'error') {
          setScanning(false);
          setError(message.message);
          setTab('progress');
        }
      };

      window.addEventListener('message', receive);
      host.postMessage({ command: 'ready' });
      return () => window.removeEventListener('message', receive);
    }

    void refreshBrowserRepo(token);
    const interval = setInterval(() => {
      void refreshBrowserRepo(token);
    }, 6000);
    return () => clearInterval(interval);
  }, [token, refreshBrowserRepo]);

  const handleOpenTokenPrompt = () => {
    if (host) {
      host.postMessage({ command: 'setToken' });
      return;
    }
    setTokenDraft(token);
    setShowTokenModal(true);
  };

  const handleSaveToken = () => {
    const clean = tokenDraft.trim();
    saveStoredToken(clean);
    setToken(clean);
    setShowTokenModal(false);
    void refreshBrowserRepo(clean);
  };

  const scan = async () => {
    if (!revision.trim()) {
      setError('Enter branch, tag or commit SHA.');
      return;
    }

    if (host) {
      host.postMessage({
        command: 'scan',
        revision: revision.trim(),
        githubUrl: githubUrl.trim() || undefined,
      });
      return;
    }

    if (!token.trim()) {
      setTokenDraft('gira-test-token');
      setShowTokenModal(true);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setScanning(true);
    setError('');
    setProgress('Connecting to backend…');
    setPercent(10);
    setTab('progress');

    try {
      const { result: scanResult, apiPrefix: usedPrefix } = await runSprint2Scan({
        token,
        revision: revision.trim(),
        githubUrl: githubUrl.trim() || undefined,
        onProgress: (msg, pct) => {
          setProgress(msg);
          setPercent(pct);
        },
        signal: controller.signal,
      });
      setApiPrefix(usedPrefix);
      setResult(scanResult);
      scanIdRef.current = scanResult.scan_id;
      selectedPathRef.current = '';
      setSelectedPath('');
      setSource('');
      setSourceError('');
      if (scanResult.workspace_path) setWorkspace(scanResult.workspace_path);
      setPercent(100);
      setScanning(false);
      setTab('report');
    } catch (err: any) {
      setScanning(false);
      setError(err?.message || 'Scan failed.');
      setTab('progress');
    } finally {
      abortRef.current = null;
    }
  };

  const handleCancel = () => {
    if (host) {
      host.postMessage({ command: 'cancel' });
      return;
    }
    abortRef.current?.abort();
    setScanning(false);
    setProgress('Scan cancelled.');
  };

  const openFile = (path: string, line = 1) => {
    host?.postMessage({ command: 'openFile', path, line });
  };

  const inspect = async (path: string) => {
    selectedPathRef.current = path;
    setSelectedPath(path);
    setSource('');
    setSourceError('Loading source code at scanned commit…');
    setTab('inspection');

    if (host) {
      host.postMessage({ command: 'source', path });
      return;
    }

    if (!scanIdRef.current) {
      setSourceError('No scan ID available. Please run a scan first.');
      return;
    }
    try {
      const content = await fetchSourceAtCommit({
        token,
        apiPrefix,
        scanId: scanIdRef.current,
        path,
      });
      if (selectedPathRef.current === path) {
        setSource(content);
        setSourceError('');
      }
    } catch (err: any) {
      if (selectedPathRef.current === path) {
        setSourceError(err?.message || 'Could not load source code at scanned commit.');
        setSource('');
      }
    }
  };

  const handleExportCSV = () => {
    if (!result) return;
    const headers = [
      'file_path',
      'risk_level',
      'added_lines',
      'deleted_lines',
      'churn',
      'touching_commits',
      'contributor_count',
      'loc',
      'max_complexity',
      'function_count',
      'pilot_score',
    ];
    const rows = rankedFiles.map(f => [
      `"${f.path}"`,
      `"${getFileRiskLevel(f).label}"`,
      f.added_lines ?? '',
      f.deleted_lines ?? '',
      f.churn ?? '',
      f.touching_commits ?? '',
      f.contributor_count ?? '',
      f.loc ?? '',
      f.max_complexity ?? '',
      f.function_count ?? '',
      result.pilot_scores?.[f.path]?.toFixed(4) ?? '',
    ]);
    const csv = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const link = document.createElement('a');
    link.href = encodeURI(csv);
    link.download = `gira_report_${result.full_commit_hash.slice(0, 7)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const files = result?.files ?? [];
  const functions = result?.functions ?? [];

  /**
   * Function rủi ro (Risky Function):
   * Dựa theo chuẩn Thomas McCabe Cyclomatic Complexity (CC >= 10)
   * hoặc Phân vị ưu tiên rủi ro cao (priority_percentile >= 0.7)
   */
  const isRiskyFunction = (fn: (typeof functions)[0]) =>
    (fn.raw_complexity != null && fn.raw_complexity >= 10) ||
    (fn.priority_percentile != null && fn.priority_percentile >= 0.7);

  /**
   * File rủi ro (Risky File):
   * 1. Điểm dự đoán lỗi từ mô hình ML pilot >= 0.5 (khi backend bật ML)
   * 2. Hoặc chứa hàm có độ phức tạp cao (max_complexity >= 10)
   * 3. Hoặc có biến động mã nguồn lớn (churn >= 100 dòng)
   */
  const isRiskyFile = (file: (typeof files)[0]) => {
    const pilot = result?.pilot_scores?.[file.path];
    if (pilot != null && pilot >= 0.5) return true;
    if (file.max_complexity != null && file.max_complexity >= 10) return true;
    if (file.churn != null && file.churn >= 100) return true;
    return false;
  };

  const getFileRiskLevel = (file: (typeof files)[0]) => {
    const pilot = result?.pilot_scores?.[file.path];
    if ((pilot != null && pilot >= 0.5) || (file.max_complexity != null && file.max_complexity >= 10) || (file.churn != null && file.churn >= 100)) {
      return { label: 'HIGH RISK', badge: 'badge-red' };
    }
    if ((pilot != null && pilot >= 0.25) || (file.max_complexity != null && file.max_complexity >= 6) || (file.churn != null && file.churn >= 30)) {
      return { label: 'MODERATE', badge: 'badge-yellow' };
    }
    return { label: 'LOW RISK', badge: 'badge-green' };
  };

  const getFunctionRiskLevel = (fn: (typeof functions)[0]) => {
    if ((fn.raw_complexity != null && fn.raw_complexity >= 10) || (fn.priority_percentile != null && fn.priority_percentile >= 0.7)) {
      return { label: 'CC ≥ 10 (HIGH)', badge: 'badge-red' };
    }
    if ((fn.raw_complexity != null && fn.raw_complexity >= 6) || (fn.priority_percentile != null && fn.priority_percentile >= 0.4)) {
      return { label: 'MODERATE', badge: 'badge-yellow' };
    }
    return { label: 'LOW', badge: 'badge-green' };
  };

  const riskyFiles = files.filter(isRiskyFile);
  const riskyFunctions = functions.filter(isRiskyFunction);

  const rankedFiles = [...files].sort(
    (a, b) => (b.churn ?? -1) - (a.churn ?? -1) || a.path.localeCompare(b.path)
  );

  const rankedFunctions = [...functions].sort(
    (a, b) => (b.raw_complexity ?? -1) - (a.raw_complexity ?? -1) || a.file_path.localeCompare(b.file_path)
  );

  const displayedFiles = filterRiskyOnly ? rankedFiles.filter(isRiskyFile) : rankedFiles;
  const displayedFunctions = filterRiskyOnly ? rankedFunctions.filter(isRiskyFunction) : rankedFunctions;

  const selectedFile = files.find(file => file.path === selectedPath);
  const selectedFunctions = functions.filter(fn => fn.file_path === selectedPath);
  const totalChurn = files.reduce((sum, file) => sum + (file.churn ?? 0), 0);
  const hasPilot = !!result?.pilot_scores;
  const issueCount = result?.warnings.length ?? repository?.warnings?.length ?? 0;

  const nav = [
    ['setup', '1. Setup & Scan', repository?.status === 'ready' ? 'READY' : 'CONFIG'],
    ['progress', '2. Scan Progress', scanning ? 'RUNNING' : result ? 'COMPLETED' : 'IDLE'],
    ['report', '3. Analysis Report', result ? `${files.length} FILES` : '—'],
    ['inspection', '4. Code & Inspection', result ? `${functions.length} FUNCS` : '—'],
    ['diagnostics', '5. Diagnostics & Warnings', `${issueCount} WARNINGS`]
  ] as const;

  return (
    <div className="inspector-shell min-h-screen bg-[#000000] text-slate-200 text-xs flex flex-col font-sans">
      
      {}
      <header className="flex flex-wrap items-center gap-3 border-b border-[#18202d] bg-[#05070a] px-4 py-2.5 text-xs">
        <span className="font-bold text-sky-400 tracking-wider">◎ GIRA DEFECT INTELLIGENCE</span>
        <span className="text-slate-400 font-mono">Backend {repository?.endpoint ?? '127.0.0.1:8765'}</span>
        
        {}
        <button
          onClick={handleOpenTokenPrompt}
          className={`${repository?.status === 'ready' ? 'text-emerald-400' : 'text-amber-300 hover:underline'} font-medium inline-flex items-center gap-1.5 cursor-pointer bg-transparent border-0 p-0`}
          title={repository?.status !== 'ready' ? 'Click to enter / change session token' : 'Backend connected'}
        >
          <span>● {statusText(repository?.status)}</span>
          {repository?.status === 'missing_token' && (
            <span className="text-[10px] bg-amber-400/20 px-1.5 py-0.5 rounded text-amber-300">
              (Click to enter token)
            </span>
          )}
        </button>
        <span className="ml-auto text-slate-500 font-mono">Git history · Python AST</span>
      </header>

      <div className="flex flex-1 min-w-0">
        
        {}
        {!host && (
          <aside className="hidden md:flex w-64 flex-col justify-between border-r border-[#18202d] bg-[#05070a] p-3.5 shrink-0">
            <div className="space-y-4">
              <div className="px-1">
                <div className="text-[12px] font-bold tracking-wider uppercase text-slate-200 font-sans">
                  GIRA INSPECTOR
                </div>
              </div>

              <div>
                <div className="px-1 mb-2 text-[10px] uppercase tracking-wider text-slate-500 font-bold font-sans">
                  WEBVIEW MODULES
                </div>
                <nav className="space-y-1">
                  {nav.map(([key, labelText, badgeText]) => (
                    <button
                      key={key}
                      onClick={() => setTab(key)}
                      className={`w-full flex items-center justify-between px-3 py-2.5 rounded-md text-xs transition-all text-left cursor-pointer ${
                        tab === key
                          ? 'bg-[#121927] text-sky-300 font-semibold border border-sky-500/30'
                          : 'text-slate-400 hover:text-slate-200 hover:bg-[#10141d]'
                      }`}
                    >
                      <span className="truncate">{labelText}</span>
                      <small className="text-[9px] font-mono opacity-80 ml-2 shrink-0">{badgeText}</small>
                    </button>
                  ))}
                </nav>
              </div>
            </div>

            {}
            <div className="border-t border-[#18202d] pt-3 text-[10px] text-slate-500 space-y-1.5">
              <div className="flex justify-between">
                <span>ENGINE</span>
                <span className="text-slate-300 font-mono">Git + Python AST</span>
              </div>
              <div className="flex justify-between">
                <span>ML PILOT</span>
                <span className="text-slate-300 font-mono">
                  {repository?.pilotModelEnabled ? 'Experimental' : 'Disabled'}
                </span>
              </div>
            </div>
          </aside>
        )}

        <div className="flex min-w-0 flex-1 flex-col">
          
          {}
          <nav className="flex flex-wrap gap-1 border-b border-[#18202d] bg-[#05070a] p-2 md:hidden">
            {nav.map(([key, labelText]) => (
              <button
                key={key}
                onClick={() => setTab(key)}
                className={
                  tab === key
                    ? 'badge badge-blue'
                    : 'btn-secondary text-[11px] py-1 px-2.5'
                }
              >
                {labelText}
              </button>
            ))}
          </nav>

          {}
          <main className="flex-1 min-w-0 p-4 md:p-6 space-y-4 bg-[#000000] overflow-y-auto">
            
            {}
            {tab === 'setup' && (
              <InspectorSetup
                workspace={workspace}
                onWorkspace={setWorkspace}
                revision={revision}
                onRevision={setRevision}
                githubUrl={githubUrl}
                onGithubUrl={setGithubUrl}
                onScan={() => void scan()}
                onToken={handleOpenTokenPrompt}
                scanning={scanning}
                repository={repository}
                resultFiles={result ? files.length : null}
                resultWarnings={result?.warnings ?? []}
              />
            )}

            {}
            {tab === 'progress' && (
              <section className="gira-card space-y-4 max-w-2xl border border-[#1e2634] bg-[#0c0f17] p-5 rounded-lg">
                <div className="flex items-center gap-2 text-slate-200">
                  <Activity className="h-4.5 w-4.5 text-sky-400" />
                  <h2 className="font-semibold text-sm">Git Snapshot Analysis Progress</h2>
                </div>
                <p className="text-sm text-slate-300 font-mono">{progress}</p>
                {percent != null && (
                  <div className="h-2.5 bg-[#05070a] border border-[#18202d] overflow-hidden rounded">
                    <div
                      className="h-full bg-sky-500 transition-all duration-300"
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                )}
                {error && (
                  <div className="p-3.5 border-l-4 border-rose-500 bg-[#2b171a] text-rose-200 text-xs flex gap-2.5 rounded-r">
                    <XCircle className="h-4.5 w-4.5 shrink-0 text-rose-400" />
                    <span className="leading-relaxed">{error}</span>
                  </div>
                )}
                <div className="flex gap-2.5 pt-2">
                  {scanning ? (
                    <button className="btn-danger" onClick={handleCancel}>
                      Cancel Scan
                    </button>
                  ) : (
                    <button className="btn-secondary" onClick={() => setTab('setup')}>
                      Back to Setup
                    </button>
                  )}
                </div>
              </section>
            )}

            {}
            {tab === 'report' &&
              (result ? (
                <div className="space-y-4">
                  {}
                  <section className="gira-card space-y-3.5 border border-[#1e2634] bg-[#0c0f17] p-5 rounded-lg">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="text-base font-semibold text-slate-200">Analysis Report</h2>
                        <p className="text-xs text-slate-400 font-mono mt-0.5">
                          Snapshot commit: <span className="text-sky-300 font-semibold">{result.full_commit_hash.slice(0, 12)}</span> · Branch/Ref: <span className="text-slate-300">{result.revision}</span>
                        </p>
                      </div>
                      <button className="btn-secondary text-xs" onClick={handleExportCSV}>
                        <Download className="h-4 w-4" /> Export CSV
                      </button>
                    </div>

                    {}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 font-mono text-xs">
                      {}
                      <div className="bg-[#05070a] border border-[#18202d] p-3.5 rounded-md">
                        <span className="text-slate-500 text-[10px] uppercase block tracking-wider font-sans">
                          1. Tổng số File
                        </span>
                        <span className="text-slate-100 text-lg font-bold">{files.length}</span>
                        <span className="text-[10px] text-slate-500 block mt-0.5 font-sans">
                          Python files in snapshot
                        </span>
                      </div>

                      {}
                      <button
                        type="button"
                        onClick={() => setFilterRiskyOnly(prev => !prev)}
                        className={`text-left p-3.5 rounded-md transition-all cursor-pointer border ${
                          riskyFiles.length > 0
                            ? 'bg-[#1b0d10] border-rose-500/40 hover:border-rose-400'
                            : 'bg-[#05070a] border-[#18202d]'
                        }`}
                        title="Click để bật/tắt bộ lọc chỉ xem các file rủi ro"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-rose-400 text-[10px] uppercase block tracking-wider font-sans font-semibold">
                            2. File Rủi Ro
                          </span>
                          {riskyFiles.length > 0 && (
                            <span className="text-[9px] bg-rose-500/20 text-rose-300 px-1.5 py-0.2 rounded font-sans">
                              {filterRiskyOnly ? 'Lọc ON' : 'Lọc'}
                            </span>
                          )}
                        </div>
                        <div className="flex items-baseline gap-1.5 mt-0.5">
                          <span className="text-rose-300 text-lg font-bold">{riskyFiles.length}</span>
                          <span className="text-xs text-rose-400/80 font-normal">
                            ({files.length ? ((riskyFiles.length / files.length) * 100).toFixed(1) : 0}%)
                          </span>
                        </div>
                        <span className="text-[10px] text-slate-400 block mt-0.5 font-sans truncate">
                          Churn ≥ 100 / CC ≥ 10 / ML
                        </span>
                      </button>

                      {}
                      <div className="bg-[#05070a] border border-[#18202d] p-3.5 rounded-md">
                        <span className="text-slate-500 text-[10px] uppercase block tracking-wider font-sans">
                          3. Tổng Function
                        </span>
                        <span className="text-slate-100 text-lg font-bold">{functions.length}</span>
                        <span className="text-[10px] text-slate-500 block mt-0.5 font-sans">
                          AST extracted functions
                        </span>
                      </div>

                      {}
                      <button
                        type="button"
                        onClick={() => setFilterRiskyOnly(prev => !prev)}
                        className={`text-left p-3.5 rounded-md transition-all cursor-pointer border ${
                          riskyFunctions.length > 0
                            ? 'bg-[#1f1707] border-amber-500/40 hover:border-amber-400'
                            : 'bg-[#05070a] border-[#18202d]'
                        }`}
                        title="Click để bật/tắt bộ lọc chỉ xem các function rủi ro"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-amber-400 text-[10px] uppercase block tracking-wider font-sans font-semibold">
                            4. Function Rủi Ro
                          </span>
                          {riskyFunctions.length > 0 && (
                            <span className="text-[9px] bg-amber-500/20 text-amber-300 px-1.5 py-0.2 rounded font-sans">
                              {filterRiskyOnly ? 'Lọc ON' : 'Lọc'}
                            </span>
                          )}
                        </div>
                        <div className="flex items-baseline gap-1.5 mt-0.5">
                          <span className="text-amber-300 text-lg font-bold">{riskyFunctions.length}</span>
                          <span className="text-xs text-amber-400/80 font-normal">
                            ({functions.length ? ((riskyFunctions.length / functions.length) * 100).toFixed(1) : 0}%)
                          </span>
                        </div>
                        <span className="text-[10px] text-slate-400 block mt-0.5 font-sans truncate">
                          McCabe Complexity ≥ 10
                        </span>
                      </button>
                    </div>

                    {}
                    <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1 border-t border-[#18202d]">
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-slate-400 font-sans flex items-center gap-1 font-medium">
                          <Filter className="h-3.5 w-3.5 text-sky-400" /> Xem danh sách:
                        </span>
                        <button
                          type="button"
                          onClick={() => setFilterRiskyOnly(false)}
                          className={`px-2.5 py-1 text-xs rounded transition-all cursor-pointer ${
                            !filterRiskyOnly
                              ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40 font-semibold'
                              : 'bg-[#05070a] text-slate-400 border border-[#18202d] hover:text-slate-200'
                          }`}
                        >
                          Tất cả ({files.length} files / {functions.length} funcs)
                        </button>
                        <button
                          type="button"
                          onClick={() => setFilterRiskyOnly(true)}
                          className={`px-2.5 py-1 text-xs rounded transition-all cursor-pointer flex items-center gap-1.5 ${
                            filterRiskyOnly
                              ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40 font-semibold'
                              : 'bg-[#05070a] text-slate-400 border border-[#18202d] hover:text-rose-300'
                          }`}
                        >
                          <AlertTriangle className="h-3 w-3 text-rose-400" />
                          <span>Chỉ xem rủi ro ({riskyFiles.length} files / {riskyFunctions.length} funcs)</span>
                        </button>
                      </div>
                      {filterRiskyOnly && (
                        <span className="text-[11px] text-rose-400 font-sans italic">
                          ● Đang kích hoạt chế độ khoanh vùng rủi ro cao (McCabe CC ≥ 10 &amp; Git Churn lớn)
                        </span>
                      )}
                    </div>
                  </section>

                  {}
                  <section className="gira-card overflow-x-auto border border-[#1e2634] bg-[#0c0f17] p-5 rounded-lg">
                    <div className="flex items-center justify-between mb-1">
                      <h3 className="font-semibold text-slate-200 text-sm">
                        Python Files in Snapshot Commit {filterRiskyOnly && <span className="text-rose-400">(Chỉ hiển thị rủi ro)</span>}
                      </h3>
                      <span className="text-xs font-mono text-slate-400">
                        {displayedFiles.length} / {files.length} files
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mb-3">
                      Sorted by descending churn; commit metrics based on Git history provided by backend.
                    </p>
                    <table className="gira-table w-full">
                      <thead>
                        <tr>
                          <th>File</th>
                          <th>Risk Level</th>
                          <th>Added</th>
                          <th>Deleted</th>
                          <th>Churn</th>
                          <th>Commits</th>
                          <th>Authors</th>
                          <th>LOC</th>
                          {hasPilot && <th>Pilot Score</th>}
                          <th>Details</th>
                        </tr>
                      </thead>
                      <tbody>
                        {displayedFiles.map(file => {
                          const risk = getFileRiskLevel(file);
                          return (
                            <tr key={file.path}>
                              <td className="font-mono text-xs text-slate-200">{file.path}</td>
                              <td>
                                <span className={`badge ${risk.badge} text-[10px] font-mono py-0.5 px-2`}>
                                  {risk.label}
                                </span>
                              </td>
                              <td className="font-mono text-emerald-400">{metric(file.added_lines)}</td>
                              <td className="font-mono text-rose-400">{metric(file.deleted_lines)}</td>
                              <td className="font-mono font-semibold text-slate-200">{metric(file.churn)}</td>
                              <td className="font-mono text-slate-300">{metric(file.touching_commits)}</td>
                              <td className="font-mono text-slate-300">{metric(file.contributor_count)}</td>
                              <td className="font-mono text-slate-300">{metric(file.loc)}</td>
                              {hasPilot && (
                                <td className="font-mono text-amber-300 font-semibold">
                                  {result.pilot_scores?.[file.path]?.toFixed(3) ?? '—'}
                                </td>
                              )}
                              <td>
                                <button
                                  className="text-sky-300 hover:text-sky-200 font-semibold text-xs cursor-pointer"
                                  onClick={() => inspect(file.path)}
                                >
                                  Inspect
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                    {!displayedFiles.length && (
                      <p className="text-xs text-slate-400 mt-3">
                        {filterRiskyOnly ? 'Không có file nào thuộc nhóm rủi ro cao theo tiêu chí hiện tại.' : 'No Python files found in scan results.'}
                      </p>
                    )}
                  </section>

                  {}
                  <section className="gira-card overflow-x-auto border border-[#1e2634] bg-[#0c0f17] p-5 rounded-lg">
                    <div className="flex items-center justify-between mb-1">
                      <h3 className="font-semibold text-slate-200 text-sm">
                        High-Complexity Functions {filterRiskyOnly && <span className="text-amber-400">(Chỉ hiển thị rủi ro)</span>}
                      </h3>
                      <span className="text-xs font-mono text-slate-400">
                        {displayedFunctions.length} / {functions.length} functions
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mb-3">
                      AST complexity metrics per backend policy; priority percentile left blank when uncomputed.
                    </p>
                    <table className="gira-table w-full">
                      <thead>
                        <tr>
                          <th>File</th>
                          <th>Function</th>
                          <th>Risk Level</th>
                          <th>Lines</th>
                          <th>Complexity</th>
                          <th>Priority</th>
                          <th>Details</th>
                        </tr>
                      </thead>
                      <tbody>
                        {displayedFunctions.map((fn, index) => {
                          const risk = getFunctionRiskLevel(fn);
                          return (
                            <tr key={`${fn.file_path}:${fn.qualified_name}:${index}`}>
                              <td className="font-mono text-xs text-slate-300">{fn.file_path}</td>
                              <td className="font-mono text-sky-300 font-medium">{fn.qualified_name}</td>
                              <td>
                                <span className={`badge ${risk.badge} text-[10px] font-mono py-0.5 px-2`}>
                                  {risk.label}
                                </span>
                              </td>
                              <td className="font-mono text-slate-400">{fn.start_line}–{fn.end_line}</td>
                              <td className="font-mono font-semibold text-slate-200">{metric(fn.raw_complexity)}</td>
                              <td className="font-mono text-slate-300">
                                {fn.priority_percentile == null ? '—' : `${(fn.priority_percentile * 100).toFixed(1)}%`}
                              </td>
                              <td>
                                <button
                                  className="text-sky-300 hover:text-sky-200 font-semibold text-xs cursor-pointer"
                                  onClick={() => inspect(fn.file_path)}
                                >
                                  Inspect
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                    {!displayedFunctions.length && (
                      <p className="text-xs text-slate-400 mt-3">
                        {filterRiskyOnly ? 'Không có function nào thuộc nhóm rủi ro cao (McCabe CC ≥ 10).' : 'No function analysis results available.'}
                      </p>
                    )}
                  </section>
                </div>
              ) : (
                <section className="gira-card text-sm text-slate-400 border border-[#1e2634] bg-[#0c0f17] p-5 rounded-lg">
                  No scan results available yet. Open Setup & Scan to begin.
                </section>
              ))}

            {}
            {tab === 'inspection' &&
              (result ? (
                <div className="space-y-4">
                  {}
                  <section className="gira-card border border-[#1e2634] bg-[#0c0f17] p-5 rounded-lg">
                    <h2 className="font-semibold mb-3 text-slate-200 text-sm">
                      Code & Inspection · commit {result.full_commit_hash.slice(0, 12)}
                    </h2>
                    <div className="flex flex-wrap gap-2">
                      {rankedFiles.map(file => (
                        <button
                          key={file.path}
                          className={file.path === selectedPath ? 'badge badge-blue' : 'btn-secondary text-xs'}
                          onClick={() => inspect(file.path)}
                        >
                          {file.path}
                        </button>
                      ))}
                    </div>
                    {!files.length && <p className="text-sm text-slate-400">No Python files available to inspect.</p>}
                  </section>

                  {selectedFile && (
                    <>
                      {}
                      <section className="gira-card space-y-2 border border-[#1e2634] bg-[#0c0f17] p-5 rounded-lg">
                        <h3 className="font-mono text-sky-300 break-all text-sm font-semibold">{selectedFile.path}</h3>
                        <p className="text-xs text-slate-400 font-mono">
                          LOC {metric(selectedFile.loc)} · {metric(selectedFile.function_count)} functions · max complexity {metric(selectedFile.max_complexity)} · status {selectedFile.function_analysis_status ?? '—'}
                        </p>
                        <p className="text-xs text-slate-400 font-mono">
                          Churn {metric(selectedFile.churn)} · {metric(selectedFile.touching_commits)} commits · {metric(selectedFile.contributor_count)} authors
                        </p>
                        {Object.entries(selectedFile.missing_flags ?? {}).map(([name, reason]) => (
                          <p key={name} className="text-xs text-amber-300 font-mono">
                            {name}: {reason}
                          </p>
                        ))}
                      </section>

                      {}
                      <section className="gira-card overflow-x-auto border border-[#1e2634] bg-[#0c0f17] p-5 rounded-lg">
                        <h3 className="font-semibold mb-2.5 text-slate-200 text-sm">Functions in File</h3>
                        <table className="gira-table w-full">
                          <thead>
                            <tr>
                              <th>Function</th>
                              <th>Lines</th>
                              <th>Complexity</th>
                              <th>Policy</th>
                              <th>Editor</th>
                            </tr>
                          </thead>
                          <tbody>
                            {selectedFunctions.map((fn, index) => (
                              <tr key={`${fn.qualified_name}:${index}`}>
                                <td className="font-mono text-sky-300 font-medium">{fn.qualified_name}</td>
                                <td className="font-mono text-slate-400">{fn.start_line}–{fn.end_line}</td>
                                <td className="font-mono font-semibold text-slate-200">{metric(fn.raw_complexity)}</td>
                                <td className="font-mono text-slate-400">{fn.function_policy_version ?? '—'}</td>
                                <td>
                                  <button
                                    className="text-sky-300 hover:text-sky-200 font-semibold text-xs cursor-pointer"
                                    onClick={() => openFile(fn.file_path, fn.start_line)}
                                  >
                                    Open
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        {!selectedFunctions.length && (
                          <p className="text-xs text-slate-400 mt-2">No functions extracted in this file.</p>
                        )}
                      </section>

                      {}
                      <section className="gira-card border border-[#1e2634] bg-[#0c0f17] p-5 rounded-lg">
                        <h3 className="font-semibold mb-1 text-slate-200 text-sm">Source Code at Scanned Commit</h3>
                        <p className="text-xs text-slate-400 mb-3">
                          The Open button navigates to the local file in the editor; local content may differ from snapshot.
                        </p>
                        {sourceError && <p className="text-xs text-amber-300 font-mono">{sourceError}</p>}
                        {source && (
                          <pre className="text-xs leading-5 overflow-auto max-h-[560px] bg-[#05070a] p-3.5 rounded-md font-mono border border-[#18202d] text-slate-200">
                            <code>
                              {source.split('\n').map((line, index) => `${String(index + 1).padStart(4, ' ')} | ${line}`).join('\n')}
                            </code>
                          </pre>
                        )}
                      </section>
                    </>
                  )}
                </div>
              ) : (
                <section className="gira-card text-sm text-slate-400 border border-[#1e2634] bg-[#0c0f17] p-5 rounded-lg">
                  Please scan repository before viewing source code.
                </section>
              ))}

            {}
            {tab === 'diagnostics' && (
              <div className="space-y-4">
                {}
                <section className="gira-card space-y-2.5 border border-[#1e2634] bg-[#0c0f17] p-5 rounded-lg">
                  <h2 className="font-semibold text-slate-200 text-sm">Diagnostics</h2>
                  <p className="text-sm">Workspace: <span className="font-mono text-slate-300 break-all">{workspace || 'Not opened'}</span></p>
                  <p className="text-sm">Backend: <span className="font-mono text-slate-300">{error ? 'Connection error / scan failed' : result ? 'Scan result received' : 'Not verified'}</span></p>
                  <p className="text-sm">Report schema: <span className="font-mono text-slate-300">{result?.result_schema_version ?? '—'}</span> · Feature schema: <span className="font-mono text-slate-300">{result?.feature_schema_version ?? '—'}</span></p>
                  <p className="text-sm">History: <span className="font-mono text-slate-300">{result ? result.history_complete === false ? 'Incomplete' : 'Complete per report' : '—'}</span></p>
                  {error && <p className="text-sm text-rose-300 font-mono">{error}</p>}
                  <div className="pt-2">
                    <button className="btn-secondary text-xs" onClick={handleOpenTokenPrompt}>
                      Update Session Token
                    </button>
                  </div>
                </section>

                {}
                {result?.warnings.map((warning, index) => (
                  <section key={index} className="gira-card text-sm border-l-4 border-amber-500 bg-[#0c0f17] p-4 rounded-r-lg">
                    <p className="font-mono text-amber-300 font-semibold">{warning.code ?? 'WARNING'} {warning.file_path ? `· ${warning.file_path}` : ''}</p>
                    <p className="mt-1 text-slate-200 text-xs leading-relaxed">{warning.message}</p>
                    {warning.next_action && <p className="mt-1 text-slate-400 text-xs">{warning.next_action}</p>}
                  </section>
                ))}
              </div>
            )}
          </main>
        </div>
      </div>

      {}
      {showTokenModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-md border border-[#1e2634] bg-[#0c0f17] p-6 shadow-2xl rounded-lg space-y-3.5">
            <h3 className="text-sm font-bold text-slate-100 uppercase tracking-wider font-sans">
              Enter GIRA Session Token
            </h3>
            <p className="text-xs text-slate-400 leading-relaxed font-sans">
              Enter session token to authenticate with the local Backend (127.0.0.1:8765). The token is configured on backend startup via the <code className="text-sky-300 font-mono">GIRA_SESSION_TOKEN</code> environment variable.
            </p>
            <input
              type="text"
              value={tokenDraft}
              onChange={e => setTokenDraft(e.target.value)}
              placeholder="Enter session token (default: gira-test-token)..."
              className="w-full border border-[#2a3547] bg-[#05070a] px-3.5 py-2.5 text-sm font-mono text-slate-100 outline-none focus:border-sky-500 rounded-md"
            />
            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={() => setTokenDraft('gira-test-token')}
                className="text-xs text-sky-400 hover:text-sky-300 hover:underline cursor-pointer font-sans"
              >
                ⚡ Quick fill: gira-test-token
              </button>
            </div>
            <div className="flex justify-end gap-2.5 pt-3 border-t border-[#18202d]">
              <button className="btn-secondary" onClick={() => setShowTokenModal(false)}>
                Cancel
              </button>
              <button className="btn-primary" onClick={handleSaveToken}>
                Save Token
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
