import { useEffect, useRef, useState } from 'react';
import { Activity, AlertTriangle, Bug, Download, FileCode2, KeyRound, RefreshCw, ShieldAlert, XCircle } from 'lucide-react';
import { InspectorSetup, type RepositoryState } from './InspectorSetup';
import { RoleTabs, RoleView, type Role } from './components/RoleViews';
import { type FilePriority, FUNCTION_TOP, functionPriorityText, reasonSummary, reviewTier, reviewTierText, warningText, healthFindingText, type CodeHealth } from './explain';

type FileRow = {
  path: string; added_lines: number | null; deleted_lines: number | null;
  churn: number | null; touching_commits: number | null; contributor_count: number | null;
  loc?: number | null; relative_churn?: number | null; max_complexity?: number | null;
  function_count?: number | null; function_analysis_status?: string;
  missing_flags?: Record<string, string>;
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
  pilot_scores?: Record<string, number>; review_priority?: Record<string, FilePriority>;
  ml_ranking?: MlRanking; code_health?: CodeHealth; security?: SecurityOutcome; demo?: boolean; workspace_path?: string };
type SecurityLevel = 'high' | 'medium' | 'low';
const LEVELS: SecurityLevel[] = ['high', 'medium', 'low'];
type SecurityItem = { path: string; line: number; end_line: number; rule_id: string; rule_name: string; severity: SecurityLevel;
  confidence: SecurityLevel; message: string; cwe: number | null; more_info: string | null; test_file: boolean };
type SecretItem = { path: string; line: number; kind: string; label: string; severity: 'high' | 'medium'; hint: string; test_file: boolean };
type Secrets = { files_scanned: number; total: number; truncated: boolean; summary: { high: number; medium: number };
  env_files: string[]; items: SecretItem[]; skipped: number };
type SecurityOutcome = { tool_version: string | null; bandit_error: string | null; secrets: Secrets; files_scanned: number; summary: Record<SecurityLevel, number>; total: number;
  truncated: boolean; items: SecurityItem[]; unavailable: Record<string, string> } | { error: string };
const levelBadge = (level: SecurityLevel) => level === 'high' ? 'badge badge-red' : level === 'medium' ? 'badge badge-yellow' : 'badge badge-blue';
type MlFeature = 'churn' | 'executable_loc' | 'commits_365d';
type MlRanking = { model: string; flagged: number; total: number; unscored: string[];
  evidence: { recall_at_20pct: number; churn_recall_at_20pct: number; delta_ci95: [number, number]; verdict: string };
  files: Record<string, { rank: number; top: boolean; score: number; top_factor: MlFeature;
    features: Record<MlFeature, number | null>; contributions: Record<MlFeature, number> }> };
const ML_LABEL: Record<MlFeature, string> = { churn: 'churn', executable_loc: 'code size', commits_365d: 'commits in the last year' };
const mlWhy = (item: MlRanking['files'][string]) => (Object.keys(ML_LABEL) as MlFeature[])
  .sort((a, b) => item.contributions[b] - item.contributions[a])
  .map(name => `${ML_LABEL[name]} ${item.features[name] == null ? '—' : item.features[name]!.toLocaleString('en-US')}`).join(' · ');
type HostMessage =
  | { command: 'workspace'; path: string }
  | { command: 'navigate'; tab: string }
  | { command: 'repository'; status: RepositoryState['status']; message?: string; workspacePath?: string; endpoint?: string;
      rootPath?: string; branch?: string | null; fullCommitHash?: string; shallow?: boolean;
      configuration?: RepositoryState['configuration']; warnings?: RepositoryState['warnings']; pilotModelEnabled?: boolean;
      probabilityEnabled?: boolean | null; mlRankingAvailable?: boolean }
  | { command: 'scanning'; revision: string }
  | { command: 'configuredRevision'; revision: string }
  | { command: 'progress'; message: string; percent: number | null }
  | { command: 'result'; result: ScanResult }
  | { command: 'source'; scanId: string; path: string; content: string }
  | { command: 'sourceError'; scanId: string; path: string; message: string }
  | { command: 'error'; message: string }
  | { command: 'exportDone'; path: string; rows: number }
  | { command: 'exportError'; message: string }
  | { command: 'exportCancelled' }
  | LabelMessage;
type CommitLabel = 'bugfix' | 'not_bugfix';
type Candidate = { commit: string; subject: string; committed_at: number; reason: 'keyword' | 'random_sample';
  product_files_touched: number; files_preview: string[]; label: CommitLabel | null; labeled_by: string | null };
type Candidates = { github_repository: string | null; lookback_days: number; required: number; labeled: number;
  complete: boolean; commits: Candidate[] };
type Probability = { reproduction_h5: string; horizon_days: number; labels_used: number; product_files: number; excluded_files: number;
  repository_rate: { estimate: number; interval90: [number, number]; past_quarter_rates: number[]; missed_fix_rate: number };
  files: Array<{ path: string; churn: number | null; probability: number; interval90: [number, number] }> };
type LabelMessage =
  | { command: 'bugfixCandidates'; scanId: string; candidates: Candidates }
  | { command: 'labelsError'; scanId?: string; message: string }
  | { command: 'labelSaved'; scanId: string; commit: string; label: CommitLabel | null; labeled_by: string }
  | { command: 'labelError'; commit: string; message: string }
  | { command: 'defectProbability'; scanId: string; probability: Probability }
  | { command: 'defectProbabilityError'; scanId: string; code: string; message: string; details: Record<string, unknown> };
type Host = { postMessage(message: unknown): void; getState?(): unknown; setState?(state: unknown): void };
const pct = (value: number) => `${(value * 100).toFixed(1)}%`;
declare global { interface Window { acquireVsCodeApi?: () => Host } }
const host = window.acquireVsCodeApi?.();
const metric = (value: number | null | undefined) => value == null ? '—' : value.toLocaleString('en-US');

export function ConnectedApp() {
  const [tab, setTab] = useState<'setup' | 'progress' | 'report' | 'inspection' | 'diagnostics' | 'labels' | 'security'>('setup');
  const [rankingMode, setRankingMode] = useState<'churn' | 'ml' | 'tier' | 'hotspot'>('churn');  // churn stays the official default
  const [workspace, setWorkspace] = useState('');
  const [revision, setRevision] = useState('HEAD');
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState<string>('');
  const [percent, setPercent] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [result, setResult] = useState<ScanResult | null>(null);
  const [repository, setRepository] = useState<RepositoryState | null>(null);
  const [selectedPath, setSelectedPath] = useState('');
  const [source, setSource] = useState('');
  const [sourceError, setSourceError] = useState('');
  const selectedPathRef = useRef('');
  const scanIdRef = useRef('');
  // gira.revision from VS Code settings; a changed setting replaces what was typed, an unchanged one does not.
  const configuredRevisionRef = useRef<string | null>(null);
  const revisionEditedRef = useRef(false);
  const [candidates, setCandidates] = useState<Candidates | null>(null);
  const [labelsError, setLabelsError] = useState('');
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const [probability, setProbability] = useState<Probability | null>(null);
  const [probabilityError, setProbabilityError] = useState('');
  const [exportStatus, setExportStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [minLevel, setMinLevel] = useState<SecurityLevel>('medium');  // Low is mostly noise (assert, imports)
  const [showTests, setShowTests] = useState(false);
  // The report opens in the view chosen last time (kept in the webview state); the overview for a tech lead by default.
  const [role, setRoleState] = useState<Role>(() => {
    const saved = (host?.getState?.() as { role?: Role } | undefined)?.role;
    return saved && ['lead', 'dev', 'qa', 'all'].includes(saved) ? saved : 'lead';
  });
  const setRole = (value: Role) => { setRoleState(value); host?.setState?.({ ...(host.getState?.() as object | undefined ?? {}), role: value }); };

  useEffect(() => {
    const receive = (event: MessageEvent<HostMessage>) => {
      const message = event.data;
      if (!message || typeof message.command !== 'string') { return; }
      if (message.command === 'workspace') { setWorkspace(message.path); }
      if (message.command === 'navigate' && ['setup', 'progress', 'report', 'inspection', 'diagnostics', 'labels', 'security'].includes(message.tab)) {
        setTab(message.tab as 'setup' | 'progress' | 'report' | 'inspection' | 'diagnostics' | 'labels' | 'security');
        if (message.tab === 'labels') { host?.postMessage({ command: 'bugfixCandidates' }); }
      }
      if (message.command === 'configuredRevision') {
        if (!revisionEditedRef.current || message.revision !== configuredRevisionRef.current) {
          setRevision(message.revision); revisionEditedRef.current = false;
        }
        configuredRevisionRef.current = message.revision;
      }
      if (message.command === 'repository') {
        setRepository(message);
        if (message.workspacePath) { setWorkspace(message.workspacePath); }
      }
      if (message.command === 'scanning') {
        setScanning(true); setError(''); setProgress('Connecting to the backend…');
        setPercent(null); setTab('progress');
      }
      if (message.command === 'progress') { setProgress(message.message); setPercent(message.percent); }
      if (message.command === 'result') {
        setScanning(false); setError(''); setResult(message.result); setPercent(100); setTab('report');
        scanIdRef.current = message.result.scan_id;
        selectedPathRef.current = ''; setSelectedPath(''); setSource(''); setSourceError('');
        setCandidates(null); setLabelsError(''); setPending({}); setProbability(null); setProbabilityError(''); setExportStatus(null);
        if (message.result.workspace_path) { setWorkspace(message.result.workspace_path); }
      }
      if (message.command === 'source' && message.scanId === scanIdRef.current && message.path === selectedPathRef.current) { setSource(message.content); setSourceError(''); }
      if (message.command === 'sourceError' && message.scanId === scanIdRef.current && message.path === selectedPathRef.current) { setSourceError(message.message); setSource(''); }
      if (message.command === 'error') { setScanning(false); setError(message.message); setTab('progress'); }
      if (message.command === 'exportDone') { setExportStatus({ ok: true, text: `Saved ${message.rows} rows to ${message.path}` }); }
      if (message.command === 'exportError') { setExportStatus({ ok: false, text: message.message }); }
      if (message.command === 'exportCancelled') { setExportStatus(null); }
      if (message.command === 'bugfixCandidates' && message.scanId === scanIdRef.current) { setCandidates(message.candidates); setLabelsError(''); }
      if (message.command === 'labelsError') { setLabelsError(message.message); }
      if (message.command === 'labelSaved' && message.scanId === scanIdRef.current) {
        setPending(old => ({ ...old, [message.commit]: false })); setLabelsError('');
        setProbability(null); setProbabilityError('');
        setCandidates(old => {
          if (!old) { return old; }
          const commits = old.commits.map(c => c.commit === message.commit ? { ...c, label: message.label, labeled_by: message.label ? message.labeled_by : null } : c);
          const labeled = commits.filter(c => c.label !== null).length;
          return { ...old, commits, labeled, complete: labeled === old.required };
        });
      }
      if (message.command === 'labelError') { setPending(old => ({ ...old, [message.commit]: false })); setLabelsError(message.message); }
      if (message.command === 'defectProbability' && message.scanId === scanIdRef.current) { setProbability(message.probability); setProbabilityError(''); }
      if (message.command === 'defectProbabilityError' && message.scanId === scanIdRef.current) { setProbability(null); setProbabilityError(message.message); }
    };
    window.addEventListener('message', receive);
    host?.postMessage({ command: 'ready' });
    return () => window.removeEventListener('message', receive);
  }, []);

  const scan = () => {
    if (!host) { setError('Open this view inside the VS Code extension.'); return; }
    if (!revision.trim()) { setError('Enter a revision or commit SHA.'); return; }
    host.postMessage({ command: 'scan', revision: revision.trim() });
  };
  const openFile = (path: string, line = 1) => host?.postMessage({ command: 'openFile', path, line });
  const inspect = (path: string) => {
    selectedPathRef.current = path;
    setSelectedPath(path); setSource(''); setSourceError('Loading the source at the scanned commit…');
    setTab('inspection'); host?.postMessage({ command: 'source', path });
  };
  const openLabels = () => {
    setTab('labels');
    if (result && !result.demo) { setLabelsError(''); host?.postMessage({ command: 'bugfixCandidates' }); }
  };
  const label = (commit: string, value: CommitLabel | null) => {
    setPending(old => ({ ...old, [commit]: true })); host?.postMessage({ command: 'labelCommit', commit, label: value });
  };
  const requestProbability = () => { setProbabilityError('Computing…'); host?.postMessage({ command: 'defectProbability' }); };
  const files = result?.files ?? [];
  const functions = result?.functions ?? [];
  const priority = result?.review_priority;
  const ml = result?.ml_ranking;
  const byMl = rankingMode === 'ml' && !!ml;
  const hasTiers = !!ml && !!priority;
  const tierOf = (path: string) => hasTiers ? reviewTier(priority![path]?.top, ml!.files[path]?.top) : null;
  const byTier = rankingMode === 'tier' && hasTiers;
  const tierCount = (tier: number) => hasTiers ? files.filter(file => tierOf(file.path) === tier).length : 0;
  const health = result?.code_health;
  const byHotspot = rankingMode === 'hotspot' && !!health;
  // Hotspots first (official churn order among them), then the rest by health, worst first.
  const hotspotKey = (path: string) => health?.files[path]?.hotspot ? 0 : health?.files[path] ? 1 : 2;
  const rankedFiles = byHotspot
    ? [...files].sort((a, b) => hotspotKey(a.path) - hotspotKey(b.path) ||
        (hotspotKey(a.path) === 0 ? (priority?.[a.path]?.rank ?? Infinity) - (priority?.[b.path]?.rank ?? Infinity)
          : (health!.files[a.path]?.score ?? 11) - (health!.files[b.path]?.score ?? 11)) || a.path.localeCompare(b.path))
    : byTier
    ? [...files].sort((a, b) => (tierOf(a.path) ?? 4) - (tierOf(b.path) ?? 4) ||
        (priority![a.path]?.rank ?? Infinity) - (priority![b.path]?.rank ?? Infinity) || a.path.localeCompare(b.path))
    : byMl
    ? [...files].sort((a, b) => (ml!.files[a.path]?.rank ?? Infinity) - (ml!.files[b.path]?.rank ?? Infinity) || a.path.localeCompare(b.path))
    : priority
    ? [...files].sort((a, b) => (priority[a.path]?.rank ?? Infinity) - (priority[b.path]?.rank ?? Infinity))
    : [...files].sort((a, b) => (b.churn ?? -1) - (a.churn ?? -1) || a.path.localeCompare(b.path));
  const priorityCount = priority ? Object.values(priority).filter(item => item.top).length : 0;
  // Rule-based function priority (function-complexity-percentile-v1), independent of the file ranking.
  const rankedFunctions = [...functions].sort((a, b) => (b.priority_percentile ?? -1) - (a.priority_percentile ?? -1) ||
    (b.raw_complexity ?? -1) - (a.raw_complexity ?? -1) || a.file_path.localeCompare(b.file_path) || a.start_line - b.start_line);
  const topFunctions = functions.filter(fn => (fn.priority_percentile ?? 0) >= FUNCTION_TOP).length;
  const selectedPriority = priority?.[selectedPath];
  const selectedFile = files.find(file => file.path === selectedPath);
  const selectedFunctions = functions.filter(fn => fn.file_path === selectedPath);
  const totalChurn = files.reduce((sum, file) => sum + (file.churn ?? 0), 0);
  const hasPilot = !!result?.pilot_scores;
  const security = result?.security && 'items' in result.security ? result.security : undefined;
  const securityError = result?.security && 'error' in result.security ? result.security.error : security?.bandit_error ?? '';
  const secrets = security?.secrets;
  const shownSecrets = (secrets?.items ?? []).filter(i => showTests || !i.test_file);
  const leaked = (secrets?.items ?? []).filter(i => !i.test_file).length;
  const shownSecurity = (security?.items ?? []).filter(i => LEVELS.indexOf(i.severity) <= LEVELS.indexOf(minLevel) && (showTests || !i.test_file));
  const securityByFile = new Map<string, number>();  // medium and high warnings per file
  for (const i of security?.items ?? []) { if (i.severity !== 'low') { securityByFile.set(i.path, (securityByFile.get(i.path) ?? 0) + 1); } }

  const nav = [
    ['setup', '1. Setup & Scan', repository?.status === 'ready' ? 'READY' : 'CONFIG'],
    ['progress', '2. Scan Progress', scanning ? 'RUNNING' : result ? 'DONE' : '—'],
    ['report', '3. Analysis Report', result ? `${files.length} FILES` : '—'],
    ['inspection', '4. Code & Inspection', result ? `${functions.length} FUNCS` : '—'],
    ['diagnostics', '5. Diagnostics & Warnings', `${(result?.warnings.length ?? repository?.warnings?.length ?? 0)} ISSUES`],
    ['labels', '6. Confirm bug fixes', candidates ? `${candidates.labeled}/${candidates.required}` : '—'],
    ['security', '7. Security warnings', security ? `${leaked} SECRETS · ${security.summary.high} HIGH` : '—'],
  ] as const;

  return <div className="inspector-shell min-h-screen bg-[#0b0c0e] text-slate-200 text-xs">
    <div className="flex min-h-screen">
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center gap-2 border-b border-[#303640] bg-[#111317] px-3 py-2 text-[11px]">
          <span className="bg-[#087dcc] px-2 py-1 font-bold uppercase tracking-wider text-white">◎ GIRA DEFECT INTELLIGENCE</span>
          <span className={repository?.status === 'ready' ? 'text-emerald-400' : 'text-amber-300'}
            title={`Local backend at ${repository?.endpoint ?? 'http://127.0.0.1:8765'}`}>
            GIRA {repository?.status === 'ready' ? '✓ Connected' : repository?.status === 'missing_token' || repository?.status === 'token_invalid' ? '● Token not accepted' : '● Not connected'}
          </span>
          <span className="ml-auto text-slate-500">Git snapshot · Python AST</span>
        </header>
        <nav className="flex flex-wrap gap-1 border-b border-[#303640] bg-[#111317] p-1 md:hidden">
          {nav.map(([key, label]) => <button key={key} onClick={() => key === 'labels' ? openLabels() : setTab(key)}
            className={tab === key ? 'bg-[#087dcc] px-2 py-1 text-white' : 'px-2 py-1 text-slate-400'}>{label}</button>)}
        </nav>
        <main className="flex-1 min-w-0 p-2 md:p-3 space-y-3">
        {tab === 'setup' && <InspectorSetup workspace={workspace} revision={revision} onRevision={value => { revisionEditedRef.current = true; setRevision(value); }}
          onScan={scan} onToken={() => host?.postMessage({ command: 'setToken' })} scanning={scanning}
          repository={repository} resultFiles={result ? files.length : null} resultWarnings={result?.warnings ?? []} />}
        {tab === 'progress' && <section className="gira-card space-y-4">
          <div className="flex items-center gap-2 text-sky-300"><Activity className="w-5 h-5" /><h2 className="font-semibold">Scan Progress</h2></div>
          <p className="text-sm">{progress || 'No scan started yet.'}</p>
          {percent != null && <div className="h-2 bg-slate-800 rounded"><div className="h-full bg-sky-500 rounded" style={{ width: `${percent}%` }} /></div>}
          {error && <div className="p-3 rounded border border-rose-700 bg-rose-950/30 text-rose-200 text-sm flex gap-2"><XCircle className="w-4 h-4 shrink-0" />{error}</div>}
          {scanning && <button className="btn-secondary" onClick={() => host?.postMessage({ command: 'cancel' })}>{'Stop waiting'}</button>}
          {!scanning && <button className="btn-secondary" onClick={() => setTab('setup')}>{'Back to Setup'}</button>}
        </section>}
        {tab === 'report' && (result ? <>
          <section className="gira-card space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div><h2 className="font-semibold text-lg">{'Analysis result'} {result.demo && <span className="badge badge-yellow align-middle">SAMPLE DATA</span>}</h2>
                <p className="text-[11px] text-slate-400">{`Commit ${result.full_commit_hash.slice(0, 12)} · ${result.revision} · ${files.length} files · ${functions.length} functions`}
                  {result.snapshot_timestamp ? ` · ${new Date(result.snapshot_timestamp * 1000).toLocaleDateString('en-US')}` : ''}</p></div>
              <div className="flex gap-2"><button className="btn-secondary text-xs" title={role === 'all' ? 'Every column, for traceability' : 'Only the columns this view needs'}
                onClick={() => { setExportStatus({ ok: true, text: 'Opening the save dialog…' }); host?.postMessage({ command: 'exportCsv', role: role === 'all' ? 'full' : role }); }}>
                <Download className="w-3 h-3" /> {role === 'all' ? 'Export CSV (all data)' : 'Export CSV (this view)'}</button>
              {!result.demo && <button className="btn-secondary text-xs" onClick={() => host?.postMessage({ command: 'codeWarnings' })}><AlertTriangle className="w-3 h-3" /> {'Code warnings'}</button>}
              <button className="btn-secondary text-xs" onClick={() => setTab('setup')}><RefreshCw className="w-3 h-3" /> {'Rescan'}</button></div></div>
            {exportStatus && <p className={`text-xs break-all ${exportStatus.ok ? 'text-emerald-300' : 'text-rose-300'}`}>{exportStatus.text}</p>}
            {(result.history_complete === false || result.warnings.length > 0) && <details className="text-xs">
              <summary className="cursor-pointer text-amber-300">{`${result.warnings.length + (result.history_complete === false ? 1 : 0)} scan note(s)`}</summary>
              {result.history_complete === false && <p className="text-amber-200 mt-1">{'Git history is incomplete; some history metrics may be missing.'}</p>}
              {result.warnings.map((warning, index) => <p key={index} className="text-amber-200 flex gap-2 mt-1"><AlertTriangle className="w-4 h-4 shrink-0" />{warning.file_path ? `${warning.file_path}: ` : ''}{warning.message}</p>)}
            </details>}
            <RoleTabs role={role} onRole={setRole} />
          </section>
          {role !== 'all' && <RoleView role={role} data={{ files, functions, priority, ml, health, demo: result.demo, security: security ? security : undefined }}
            actions={{ inspect, open: openFile, security: () => setTab('security'), all: () => setRole('all'),
              ai: fn => host?.postMessage({ command: 'aiSuggestions', path: fn.file_path, name: fn.qualified_name, line: fn.start_line }) }} />}
          {role === 'all' && <>
          <section className="gira-card space-y-2">
            <div className="flex flex-wrap gap-2 text-xs">
              {hasPilot && <span className="badge badge-yellow">{'Unvalidated ML pilot'}</span>}
              {priority && <span className="badge badge-blue">{`Review priority (holdout v6): ${priorityCount} files in top 20%`}</span>}
              {ml && <span className="badge badge-yellow">{`ML ranking (experimental): ${ml.flagged} files in ML top 20%`}</span>}
              {health && <span className={health.hotspots ? 'badge badge-yellow' : 'badge badge-blue'}>{`Code health (rule-based): ${health.hotspot_policy ? `${health.hotspots} hotspots` : 'hotspots need full history'}`}</span>}
              {secrets && <button className={leaked ? 'badge badge-red' : 'badge badge-blue'} onClick={() => setTab('security')}>{leaked ? `Leaked secrets: ${leaked}` : 'No leaked secrets found'}</button>}
              {security && <button className={security.summary.high ? 'badge badge-red' : 'badge badge-blue'} onClick={() => setTab('security')}>{`Security (Bandit): ${security.summary.high} high · ${security.summary.medium} medium · ${security.summary.low} low`}</button>}
              {hasTiers && <span className="badge badge-yellow">{`Review tiers: ${tierCount(1)} churn + ML agree · ${tierCount(2)} flagged by one`}</span>}</div>
            <p className="font-mono text-[11px] break-all text-slate-400">{`Commit ${result.full_commit_hash} · schema ${result.feature_schema_version ?? 'Git prototype'} · ${metric(totalChurn)} churn lines`}</p>
            {result.function_analysis && <p className="text-[11px] text-slate-400">{`Function analysis: ${result.function_analysis.function_analysis_status} · ${result.function_analysis.parsed_files} files parsed · ${result.function_analysis.failed_files} failed · ${result.function_analysis.skipped_files} skipped`}</p>}
          </section>
          <section className="gira-card overflow-x-auto"><h3 className="font-semibold mb-1 flex gap-2"><FileCode2 className="w-4 h-4 text-sky-400" /> {'File review priority'} <span className="badge badge-blue">{'Churn statistics · validated on holdout'}</span></h3>
            {(ml || health) && <div className="flex flex-wrap items-center gap-2 text-xs mb-2"><span className="text-slate-400">{'Order by:'}</span>
              <button className={rankingMode === 'churn' ? 'badge badge-blue' : 'btn-secondary text-xs'} onClick={() => setRankingMode('churn')}>{'Churn (official)'}</button>
              {ml && <button className={rankingMode === 'ml' ? 'badge badge-yellow' : 'btn-secondary text-xs'} onClick={() => setRankingMode('ml')}>{'ML rank_v6 (experimental)'}</button>}
              {hasTiers && <button className={rankingMode === 'tier' ? 'badge badge-yellow' : 'btn-secondary text-xs'} onClick={() => setRankingMode('tier')}>{'Review tiers (churn + ML)'}</button>}
              {health && <button className={rankingMode === 'hotspot' ? 'badge badge-yellow' : 'btn-secondary text-xs'} onClick={() => setRankingMode('hotspot')}>{'Hotspots (churn + code health)'}</button>}</div>}
            <details className="mb-2 text-xs"><summary className="cursor-pointer text-slate-400">How to read these rankings</summary>
            {byHotspot && <p className="text-xs text-amber-200 mb-2">{`Code health is a rule-based 1–10 maintainability score (code-health-rules-v1): it starts at 10 and loses points for complex, long or deeply nested functions, many parameters, large files and many complex functions. A hotspot is a file in the official churn top 20% whose health is below 8: it changes often and is hard to maintain, so refactor or review it first. Code health is not a defect probability and was not validated against bug fixes; it replaces no official ranking.`}</p>}
            {byTier && <p className="text-xs text-amber-200 mb-2">{`Review tiers combine the two rankings: Tier 1 = in both the churn top 20% and the ML top 20% (review first), Tier 2 = in only one of them, Tier 3 = in neither; inside a tier files follow the churn order. The tiers are a way to read the two rankings together, not a validated model: they were not tested on a holdout, and churn stays the official order. ${ml!.unscored.length} test/docs/script files have no tier.`}</p>}
            {byMl && <p className="text-xs text-amber-200 mb-2">{`Experimental ML order from the frozen learning-to-rank model rank_v6 (code size, commits in the last year, churn; trained on bug fixes of 20 open-source Python projects). On holdout v6 its top 20% caught ${(ml!.evidence.recall_at_20pct * 100).toFixed(1)}% of later-fixed files versus ${(ml!.evidence.churn_recall_at_20pct * 100).toFixed(1)}% for churn, but the gain is not statistically proven (95% CI ${ml!.evidence.delta_ci95[0] >= 0 ? '+' : ''}${(ml!.evidence.delta_ci95[0] * 100).toFixed(1)} to +${(ml!.evidence.delta_ci95[1] * 100).toFixed(1)} points), so churn stays the official order. ${ml!.unscored.length} test/docs/script files are not ranked by the model.`}</p>}
            <p className="text-xs text-slate-400 mb-3">{'Churn is lines added + deleted in the analyzed history; it is not a defect probability.'}
              {priority && ' The "Review priority" column marks the 20% of files with the highest churn in this repository (evaluated on holdout v6: it caught 58.6% of files with a bug fix within 90 days, versus about 20% at random). It is a suggested order, not a probability.'}</p>
            </details>
            <table className="gira-table w-full"><thead><tr><th>File</th><th>Added</th><th>Deleted</th><th>Churn</th><th>Commits</th><th>Authors</th><th>LOC</th>{priority && <th>{'Review priority'}</th>}{priority && <th>{'Reasons / warnings'}</th>}{ml && <th>{'ML rank (exp.)'}</th>}{hasTiers && <th>{'Review tier'}</th>}{health && <th>{'Code health'}</th>}{security && <th title="Bandit warnings of medium or high severity">{'Security'}</th>}{byMl && <th>{'ML: main factors'}</th>}{hasPilot && <th>Pilot score</th>}<th>{'Details'}</th></tr></thead>
              <tbody>{rankedFiles.map(file => <tr key={file.path}><td className="font-mono text-xs">{file.path}</td>
                <td>{metric(file.added_lines)}</td><td>{metric(file.deleted_lines)}</td><td>{metric(file.churn)}</td><td>{metric(file.touching_commits)}</td><td>{metric(file.contributor_count)}</td><td>{metric(file.loc)}</td>
                {priority && <td>{priority[file.path]?.top ? <span className="badge badge-yellow">#{priority[file.path].rank} · Top 20%</span> : <span className="text-slate-500">#{priority[file.path]?.rank ?? '—'}</span>}</td>}
                {priority && <td className="text-[11px] max-w-[360px]">{reasonSummary(priority[file.path]).join(' · ') || <span className="text-slate-500">—</span>}
                  {(priority[file.path]?.warnings ?? []).map(w => <div key={w.code} className="text-amber-300 flex gap-1"><AlertTriangle className="w-3 h-3 shrink-0" />{warningText(w)}</div>)}</td>}
                {ml && <td>{ml.files[file.path] ? (ml.files[file.path].top ? <span className="badge badge-yellow">#{ml.files[file.path].rank} · ML top 20%</span>
                  : <span className="text-slate-500">#{ml.files[file.path].rank}</span>) : <span className="text-slate-500" title="Not ranked by the model (test, docs or script file)">—</span>}</td>}
                {hasTiers && <td>{(tier => <span className={tier === 1 ? 'badge badge-yellow' : tier === 2 ? 'badge badge-blue' : 'text-slate-500'}>{reviewTierText(tier, priority![file.path]?.top)}</span>)(tierOf(file.path))}</td>}
                {health && <td>{health.files[file.path] ? <span className={health.files[file.path].level === 'alert' ? 'badge badge-red' : health.files[file.path].level === 'warning' ? 'badge badge-yellow' : 'badge badge-blue'}>{health.files[file.path].score.toFixed(1)}{health.files[file.path].hotspot ? ' · Hotspot' : ''}</span> : <span className="text-slate-500" title={health.unavailable[file.path] ?? 'Not scored'}>—</span>}</td>}
                {security && <td>{securityByFile.get(file.path) ? <button className="badge badge-red" onClick={() => setTab('security')}>{securityByFile.get(file.path)}</button> : <span className="text-slate-500">—</span>}</td>}
                {byMl && <td className="text-[11px] max-w-[300px]">{ml!.files[file.path] ? mlWhy(ml!.files[file.path]) : <span className="text-slate-500">—</span>}</td>}
                {hasPilot && <td>{result.pilot_scores?.[file.path]?.toFixed(3) ?? '—'}</td>}<td><button className="text-sky-300" onClick={() => inspect(file.path)}>Inspect</button></td></tr>)}</tbody></table>
            {!files.length && <p className="text-xs text-slate-400 mt-3">{'No Python files in the result.'}</p>}
          </section>
          <section className="gira-card overflow-x-auto"><h3 className="font-semibold mb-1 flex gap-2">{'Function review priority'} <span className="badge badge-yellow">{'Complexity rule · not ML'}</span></h3>
            <p className="text-xs text-slate-400 mb-3">{`Ranked separately from files. Each function's complexity (decision points + 1) is compared with every function in the scan: "≥ 95%" means as complex as or more than 95% of functions. ${topFunctions} functions are in the top 10%. GIRA has no function-level defect labels, so this is not a defect prediction.`}</p>
            <table className="gira-table w-full"><thead><tr><th>File</th><th>{'Function'}</th><th>{'Lines'}</th><th>Complexity</th><th>{'Priority (rule)'}</th><th>{'Details'}</th></tr></thead>
              <tbody>{rankedFunctions.map((fn, index) => <tr key={`${fn.file_path}:${fn.qualified_name}:${index}`}><td className="font-mono text-xs">{fn.file_path}</td>
                <td>{fn.qualified_name}</td><td>{fn.start_line}–{fn.end_line}</td><td>{metric(fn.raw_complexity)}</td>
                <td>{(fn.priority_percentile ?? 0) >= FUNCTION_TOP ? <span className="badge badge-yellow">{functionPriorityText(fn.priority_percentile)}</span> : functionPriorityText(fn.priority_percentile)}</td>
                <td><button className="text-sky-300" onClick={() => inspect(fn.file_path)}>Inspect</button></td></tr>)}</tbody></table>
            {!functions.length && <p className="text-xs text-slate-400 mt-3">{'No function analysis results.'}</p>}
          </section>
          </>}
        </> : <section className="gira-card text-sm text-slate-400">{'No real scan result yet. Open Setup & Scan to start.'}</section>)}
        {tab === 'inspection' && (result ? <div className="space-y-4">
          <section className="gira-card"><h2 className="font-semibold mb-3">Code & Inspection · commit {result.full_commit_hash.slice(0, 12)}</h2>
            <div className="flex flex-wrap gap-2">{rankedFiles.map(file => <button key={file.path} className={file.path === selectedPath ? 'badge badge-blue' : 'btn-secondary'} onClick={() => inspect(file.path)}>{file.path}</button>)}</div>
            {!files.length && <p className="text-sm text-slate-400">{'No Python files to inspect.'}</p>}
          </section>
          {selectedFile && <><section className="gira-card space-y-2"><h3 className="font-mono text-sky-300 break-all">{selectedFile.path}</h3>
            <p className="text-xs text-slate-400">{`LOC ${metric(selectedFile.loc)} · ${metric(selectedFile.function_count)} functions · max complexity ${metric(selectedFile.max_complexity)} · status ${selectedFile.function_analysis_status ?? '—'}`}</p>
            <p className="text-xs text-slate-400">{`Churn ${metric(selectedFile.churn)} · ${metric(selectedFile.touching_commits)} commits · ${metric(selectedFile.contributor_count)} authors`}</p>
            {selectedPriority && <p className="text-xs"><span className={selectedPriority.top ? 'badge badge-yellow' : 'badge badge-blue'}>{'Review priority'} #{selectedPriority.rank}/{files.length}{selectedPriority.top ? ' · Top 20%' : ''}</span> {reasonSummary(selectedPriority).join(' · ')}</p>}
            {(selectedPriority?.warnings ?? []).map(w => <p key={w.code} className="text-xs text-amber-300">{warningText(w)}</p>)}
            {health?.files[selectedPath] && <div className="text-xs"><span className="badge badge-blue">{`Code health ${health.files[selectedPath].score.toFixed(1)}/10 · ${health.files[selectedPath].level}${health.files[selectedPath].hotspot ? ' · Hotspot' : ''} (rule-based, not a probability)`}</span>{health.files[selectedPath].findings.map(f => <p key={f.rule_id} className="text-amber-200">{healthFindingText(f)}</p>)}</div>}
            {Object.entries(selectedFile.missing_flags ?? {}).map(([name, reason]) => <p key={name} className="text-xs text-amber-300">{name}: {reason}</p>)}
          </section><section className="gira-card overflow-x-auto"><h3 className="font-semibold mb-2">{'Functions in this file'}</h3>
            <table className="gira-table"><thead><tr><th>{'Function'}</th><th>{'Lines'}</th><th>Complexity</th><th>{'Priority (rule)'}</th><th>Editor</th></tr></thead><tbody>{selectedFunctions.map((fn, index) => <tr key={`${fn.qualified_name}:${index}`}><td>{fn.qualified_name}</td><td>{fn.start_line}–{fn.end_line}</td><td>{metric(fn.raw_complexity)}</td><td>{functionPriorityText(fn.priority_percentile)}</td><td><button className="text-sky-300" onClick={() => openFile(fn.file_path, fn.start_line)}>{'Open'}</button></td></tr>)}</tbody></table>
            {!selectedFunctions.length && <p className="text-xs text-slate-400 mt-2">{'No functions were extracted from this file.'}</p>}
          </section><section className="gira-card"><h3 className="font-semibold mb-1">{'Source at the scanned commit'}</h3>
            <p className="text-xs text-slate-400 mb-3">{'Open uses the current file in the workspace. The editor shows GIRA annotations (file rank, function complexity) only when the file matches the scanned commit; if the file was edited, annotations are hidden so they never point at the wrong line. Toggle with the command "GIRA: Toggle Editor Annotations".'}</p>
            {sourceError && <p className="text-xs text-amber-300">{sourceError}</p>}
            {source && <pre className="text-xs leading-5 overflow-auto max-h-[560px] bg-slate-950 p-3 rounded"><code>{source.split('\n').map((line, index) => `${index + 1}: ${line}`).join('\n')}</code></pre>}
          </section></>}
        </div> : <section className="gira-card text-sm text-slate-400">{'Scan a repository before inspecting source.'}</section>)}
        {tab === 'labels' && (result && !result.demo ? <div className="space-y-4">
          <section className="gira-card space-y-2">
            <div className="flex items-center justify-between gap-2"><h2 className="font-semibold text-lg flex gap-2 items-center"><Bug className="w-4 h-4 text-sky-400" /> {'Confirm bug-fix commits'}</h2>
              <button className="btn-secondary text-xs" onClick={openLabels}><RefreshCw className="w-3 h-3" /> {'Reload'}</button></div>
            <p className="text-xs text-slate-400"><>Mark which commits in the {candidates?.lookback_days ?? 360} days before the snapshot are <b>real bug fixes</b>.
              GIRA uses these labels to estimate this repository's own defect rate, then splits it across files by churn.
              Only GitHub accounts with <b>push</b> permission on the repository can label; VS Code asks you to sign in to GitHub the first time.</></p>
            <p className="text-xs text-slate-400">{'The list holds every commit mentioning fix/bug plus 20 random commits. The random group estimates bug fixes that do not say "fix".'}</p>
            {candidates && <><div className="h-2 bg-slate-800 rounded"><div className="h-full bg-emerald-500 rounded" style={{ width: `${candidates.required ? 100 * candidates.labeled / candidates.required : 100}%` }} /></div>
              <p className="text-xs">{`Labeled ${candidates.labeled}/${candidates.required} commits`}{candidates.github_repository ? ` · GitHub: ${candidates.github_repository}` : ' · The repository has no github.com remote, so permission cannot be verified'}</p></>}
            {labelsError && <p className="text-xs text-amber-300 flex gap-2"><AlertTriangle className="w-4 h-4 shrink-0" />{labelsError}</p>}
            {!candidates && !labelsError && <p className="text-xs text-slate-400">{'Loading commits…'}</p>}
          </section>
          {candidates && <section className="gira-card overflow-x-auto">
            <table className="gira-table w-full"><thead><tr><th>Commit</th><th>{'Date'}</th><th>{'Subject'}</th><th>{'Reason'}</th><th>{'Product files'}</th><th>{'Label'}</th></tr></thead>
              <tbody>{candidates.commits.map(c => <tr key={c.commit}>
                <td className="font-mono text-xs">{candidates.github_repository ? <a className="text-sky-300" href={`https://github.com/${candidates.github_repository}/commit/${c.commit}`}>{c.commit.slice(0, 9)}</a> : c.commit.slice(0, 9)}</td>
                <td>{new Date(c.committed_at * 1000).toLocaleDateString('en-US')}</td>
                <td className="max-w-[420px]">{c.subject}<div className="text-[10px] text-slate-500 font-mono">{c.files_preview.join(', ')}{c.product_files_touched > c.files_preview.length ? ` +${c.product_files_touched - c.files_preview.length}` : ''}</div></td>
                <td>{c.reason === 'keyword' ? 'Mentions fix/bug' : 'Random sample'}</td><td>{c.product_files_touched}</td>
                <td className="whitespace-nowrap">
                  <button disabled={pending[c.commit]} className={c.label === 'bugfix' ? 'badge badge-yellow' : 'btn-secondary text-xs'} onClick={() => label(c.commit, 'bugfix')}>{'Bug fix'}</button>{' '}
                  <button disabled={pending[c.commit]} className={c.label === 'not_bugfix' ? 'badge badge-blue' : 'btn-secondary text-xs'} onClick={() => label(c.commit, 'not_bugfix')}>{'Not a fix'}</button>{' '}
                  {c.label && <button disabled={pending[c.commit]} className="text-slate-500 text-xs" onClick={() => label(c.commit, null)}>{'Clear'}</button>}
                  {c.labeled_by && <div className="text-[10px] text-slate-500">{'by'} {c.labeled_by}</div>}
                </td></tr>)}</tbody></table>
            {!candidates.commits.length && <p className="text-xs text-slate-400 mt-2">{'No commits changed product files in this period.'}</p>}
          </section>}
          {candidates && <section className="gira-card space-y-2 overflow-x-auto">
            <div className="flex items-center justify-between gap-2"><h3 className="font-semibold">{'Probability of a bug fix in the next 90 days'}</h3>
              <button className="btn-secondary text-xs" disabled={!candidates.complete} onClick={requestProbability}>{'Compute probability'}</button></div>
            {!candidates.complete && <p className="text-xs text-slate-400">{`Label all ${candidates.required} commits to unlock.`}</p>}
            {probabilityError && <p className="text-xs text-amber-300">{probabilityError}</p>}
            {probability && <>
              <p className="text-xs"><span className="badge badge-blue">{'VALIDATED ON HOLDOUT v5'}</span><span className="badge badge-yellow">{'NOT CALIBRATED IN HUMAN-LABEL PILOT A1'}</span>{probability.reproduction_h5 !== 'passed' && <span className="badge badge-yellow">{'Awaiting reproduction on team machine'}</span>} {`Share of this repository's files expected to get a bug fix within ${probability.horizon_days} days:`} <b>{pct(probability.repository_rate.estimate)}</b> ({'90% interval'}: {pct(probability.repository_rate.interval90[0])} – {pct(probability.repository_rate.interval90[1])}).
                {'Rates in the last 4 quarters'}: {probability.repository_rate.past_quarter_rates.map(pct).join(' · ')}. {'Share of bug fixes not saying "fix"'}: {pct(probability.repository_rate.missed_fix_rate)}.</p>
              <p className="text-xs text-slate-400">{`With automatic bug-fix labels on 13 unseen repositories (holdout v5) the probabilities matched reality (ECE 0.018) and the 90% interval contained the true rate in all 13. With human labels on 4 public repositories (pilot amendment A1, November 2026) they did not: ECE 0.155, and in one repository 44% of files needed a fix while the estimate was 5%. Treat these numbers as rough estimates, not a diagnosis; the interval is wide because a repository's defect rate varies a lot between quarters. ${probability.excluded_files} test/docs/script files are excluded.`}</p>
              <table className="gira-table w-full"><thead><tr><th>File</th><th>Churn</th><th>{'Probability'}</th><th>{'90% interval'}</th></tr></thead>
                <tbody>{probability.files.map(f => <tr key={f.path}><td className="font-mono text-xs">{f.path}</td><td>{metric(f.churn)}</td>
                  <td><b>{pct(f.probability)}</b></td><td className="text-slate-400">{pct(f.interval90[0])} – {pct(f.interval90[1])}</td></tr>)}</tbody></table></>}
          </section>}
        </div> : <section className="gira-card text-sm text-slate-400">{'Scan a real repository (not sample data) before confirming bug fixes.'}</section>)}
        {tab === 'security' && (result && !result.demo ? <div className="space-y-4">
          {secrets && <section className="gira-card space-y-2 overflow-x-auto">
            <h2 className="font-semibold text-lg flex gap-2 items-center"><KeyRound className="w-4 h-4 text-rose-300" /> {'Leaked secrets'} <span className="badge badge-yellow">{'Pattern check · every file of the commit'}</span></h2>
            <p className="text-xs text-slate-400">{'GIRA looks in every file of the scanned commit (code, .env, YAML, JSON…) for API keys of known providers (OpenAI, Anthropic, AWS, GitHub, Google, Stripe, Slack, Hugging Face), private keys, database URLs with a password, secrets in committed .env files and random-looking strings assigned to names such as api_key or client_secret. The secret itself is never shown or sent anywhere, only its kind and length. Fake keys in tests can match, and secrets in unknown formats can be missed. Mark a line that is not a secret with the comment "pragma: allowlist secret".'}</p>
            <div className="flex flex-wrap items-center gap-2 text-xs"><span className={secrets.summary.high ? 'badge badge-red' : 'badge badge-blue'}>{`${secrets.summary.high} high`}</span><span className={secrets.summary.medium ? 'badge badge-yellow' : 'badge badge-blue'}>{`${secrets.summary.medium} medium`}</span>
              <span className="text-slate-400">{`${secrets.files_scanned} files checked${secrets.skipped ? ` · ${secrets.skipped} skipped (lock, generated or larger than 512 KB)` : ''}${secrets.truncated ? ` · showing the first ${secrets.items.length} of ${secrets.total}` : ''}`}</span></div>
            {secrets.env_files.length > 0 && <p className="text-xs text-amber-300 flex gap-2"><AlertTriangle className="w-4 h-4 shrink-0" />{`Committed .env file${secrets.env_files.length > 1 ? 's' : ''}: ${secrets.env_files.join(', ')}. .env files usually hold secrets: add them to .gitignore and commit a .env.example without values instead.`}</p>}
            {shownSecrets.length > 0 && <p className="text-xs text-rose-200">{'If a key is real: revoke or rotate it at the provider first, then move it to an environment variable or a secret manager. Deleting the line is not enough, because the key stays in the Git history.'}</p>}
            {shownSecrets.length > 0 && <table className="gira-table w-full"><thead><tr><th>{'Severity'}</th><th>{'Kind'}</th><th>File</th><th>{'Line'}</th><th>{'Hint'}</th><th>Editor</th></tr></thead>
              <tbody>{shownSecrets.map((i, index) => <tr key={`${i.path}:${i.line}:${i.kind}:${index}`}>
                <td><span className={i.severity === 'high' ? 'badge badge-red' : 'badge badge-yellow'}>{i.severity}</span></td><td>{i.label}</td>
                <td className="font-mono text-xs">{i.path}{i.test_file && <span className="text-slate-500">{' (test)'}</span>}</td><td>{i.line}</td>
                <td className="font-mono text-xs text-slate-400">{i.hint}</td>
                <td><button className="text-sky-300" onClick={() => openFile(i.path, i.line)}>{'Open'}</button></td></tr>)}</tbody></table>}
            {!shownSecrets.length && <p className="text-xs text-slate-400">{secrets.total ? 'Only test files have matches; tick "Include test files" below to see them.' : 'No leaked secrets found. This does not prove there are none.'}</p>}
          </section>}
          <section className="gira-card space-y-2">
            <h2 className="font-semibold text-lg flex gap-2 items-center"><ShieldAlert className="w-4 h-4 text-violet-300" /> {'Security warnings'} <span className="badge badge-yellow">{'Bandit · static analysis · not validated'}</span></h2>
            <p className="text-xs text-slate-400">{'Bandit reads the Python files of the scanned commit and flags known insecure patterns, such as eval, shell=True, pickle, weak hashes, hard-coded passwords or requests without a timeout. It never runs the code. Each warning is a possible problem to check, not a confirmed vulnerability: there can be false positives, and Bandit finds neither logic bugs nor vulnerable dependencies. Security warnings are not part of the review priority or any probability.'}</p>
            {securityError && <p className="text-xs text-amber-300 flex gap-2"><AlertTriangle className="w-4 h-4 shrink-0" />{securityError}</p>}
            {!result.security && <p className="text-xs text-slate-400">{'The security check is off (setting gira.security.enabled) or has not run for this scan.'}</p>}
            {security && <><div className="flex flex-wrap items-center gap-2 text-xs">{LEVELS.map(level => <span key={level} className={levelBadge(level)}>{`${security.summary[level]} ${level}`}</span>)}
              <span className="text-slate-400">{`Bandit ${security.tool_version ?? '—'} · ${security.files_scanned} files checked${Object.keys(security.unavailable).length ? ` · ${Object.keys(security.unavailable).length} could not be read` : ''}${security.truncated ? ` · showing the first ${security.items.length} of ${security.total}` : ''}`}</span></div>
              <div className="flex flex-wrap items-center gap-2 text-xs"><span className="text-slate-400">{'Show:'}</span>
                {LEVELS.map(level => <button key={level} className={minLevel === level ? 'badge badge-blue' : 'btn-secondary text-xs'} onClick={() => setMinLevel(level)}>{level === 'high' ? 'High only' : level === 'medium' ? 'Medium and high' : 'All'}</button>)}
                <label className="flex items-center gap-1 text-slate-300"><input type="checkbox" checked={showTests} onChange={event => setShowTests(event.target.checked)} /> {'Include test files'}</label></div></>}
          </section>
          {security && <section className="gira-card overflow-x-auto">
            <table className="gira-table w-full"><thead><tr><th>{'Severity'}</th><th>{'Confidence'}</th><th>File</th><th>{'Line'}</th><th>{'Rule'}</th><th>{'Problem'}</th><th>Editor</th></tr></thead>
              <tbody>{shownSecurity.map((i, index) => <tr key={`${i.path}:${i.line}:${i.rule_id}:${index}`}>
                <td><span className={levelBadge(i.severity)}>{i.severity}</span></td><td className="text-slate-400">{i.confidence}</td>
                <td className="font-mono text-xs">{i.path}{i.test_file && <span className="text-slate-500">{' (test)'}</span>}</td><td>{i.line === i.end_line ? i.line : `${i.line}–${i.end_line}`}</td>
                <td className="whitespace-nowrap">{i.more_info ? <a className="text-sky-300" href={i.more_info}>{i.rule_id}</a> : i.rule_id} <span className="text-slate-500">{i.rule_name}</span></td>
                <td className="max-w-[460px]">{i.message}{i.cwe && <span className="text-slate-500">{` (CWE-${i.cwe})`}</span>}</td>
                <td><button className="text-sky-300" onClick={() => openFile(i.path, i.line)}>{'Open'}</button></td></tr>)}</tbody></table>
            {!shownSecurity.length && <p className="text-xs text-slate-400 mt-2">{security.total ? 'No warnings match the current filter.' : 'Bandit found no warnings. This does not prove the code is secure.'}</p>}
          </section>}
        </div> : <section className="gira-card text-sm text-slate-400">{'Scan a real repository (not sample data) to check security warnings.'}</section>)}
        {tab === 'diagnostics' && <div className="space-y-4"><section className="gira-card space-y-2"><h2 className="font-semibold">Diagnostics</h2>
          <p className="text-sm">Workspace: <span className="font-mono break-all">{workspace || 'Not open'}</span></p>
          <p className="text-sm">Backend: {error ? 'Connection/scan error' : result ? 'Scan result received' : 'Not checked'}</p>
          <p className="text-sm">Report schema: {result?.result_schema_version ?? '—'} · Feature schema: {result?.feature_schema_version ?? '—'}</p>
          <p className="text-sm">History: {result ? result.history_complete === false ? 'Incomplete' : 'Complete per report' : '—'}</p>
          {error && <p className="text-sm text-rose-300">{error}</p>}
          {(repository?.status === 'missing_token' || repository?.status === 'token_invalid' || /token/i.test(error ?? '')) &&
            <button className="btn-secondary" onClick={() => host?.postMessage({ command: 'setToken' })}>{'Enter session token'}</button>}
        </section>{result?.warnings.map((warning, index) => <section key={index} className="gira-card text-sm"><p className="text-amber-300">{warning.code ?? 'WARNING'} {warning.file_path ? `· ${warning.file_path}` : ''}</p><p>{warning.message}</p>{warning.next_action && <p className="text-slate-400">{warning.next_action}</p>}</section>)}</div>}
      </main>
    </div>
    </div>
  </div>;
}
