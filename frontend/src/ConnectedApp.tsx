import { useEffect, useRef, useState } from 'react';
import { InspectorSetup, type RepositoryState } from './InspectorSetup';
import { DiagnosticsTab } from './components/connected/DiagnosticsTab';
import { InspectionTab } from './components/connected/InspectionTab';
import { LabelsTab } from './components/connected/LabelsTab';
import { ProgressTab } from './components/connected/ProgressTab';
import { ReportTab } from './components/connected/ReportTab';
import { SidebarNav, TopHeader, type NavItem } from './components/connected/SidebarNav';
import { reviewTier } from './explain';
import { createWebHostBridge } from './services/webHostBridge';
import type {
  Candidates,
  CommitLabel,
  ExportStatus,
  HostMessage,
  Probability,
  RankingMode,
  ScanResult,
  SourceFinding,
  TabKey,
} from './types/gira';

type Host = { postMessage(message: unknown): void };
declare global {
  interface Window {
    acquireVsCodeApi?: () => Host;
  }
}

const isVsCode = typeof window !== 'undefined' && typeof window.acquireVsCodeApi === 'function';
const host = window.acquireVsCodeApi?.() ?? createWebHostBridge();

export function ConnectedApp() {
  const [tab, setTab] = useState<TabKey>('setup');
  const [rankingMode, setRankingMode] = useState<RankingMode>('churn');
  const [workspace, setWorkspace] = useState('');
  const [revision, setRevision] = useState('HEAD');
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState('');
  const [percent, setPercent] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [result, setResult] = useState<ScanResult | null>(null);
  const [repository, setRepository] = useState<RepositoryState | null>(null);
  const [selectedPath, setSelectedPath] = useState('');
  const [focusLine, setFocusLine] = useState<number | null>(null);
  const [source, setSource] = useState('');
  const [sourceFindings, setSourceFindings] = useState<SourceFinding[]>([]);
  const [sourceError, setSourceError] = useState('');
  const [candidates, setCandidates] = useState<Candidates | null>(null);
  const [labelsError, setLabelsError] = useState('');
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const [probability, setProbability] = useState<Probability | null>(null);
  const [probabilityError, setProbabilityError] = useState('');
  const [exportStatus, setExportStatus] = useState<ExportStatus | null>(null);

  const selectedPathRef = useRef('');
  const scanIdRef = useRef('');
  const configuredRevisionRef = useRef<string | null>(null);
  const revisionEditedRef = useRef(false);

  useEffect(() => {
    const receive = (event: MessageEvent<HostMessage>) => {
      const message = event.data;
      if (!message || typeof message.command !== 'string') return;

      if (message.command === 'workspace') {
        setWorkspace(message.path);
      } else if (
        message.command === 'navigate' &&
        ['setup', 'progress', 'report', 'inspection', 'diagnostics', 'labels'].includes(message.tab)
      ) {
        setTab(message.tab as TabKey);
        if (message.tab === 'inspection' && message.path) {
          const sameFile = selectedPathRef.current === message.path;
          selectedPathRef.current = message.path;
          setSelectedPath(message.path);
          setFocusLine(typeof message.line === 'number' ? message.line : null);
          if (!sameFile) {
            setSource('');
            setSourceFindings([]);
            setSourceError('Loading the source at the scanned commit…');
          }
        }
        if (message.tab === 'labels') host?.postMessage({ command: 'bugfixCandidates' });
      } else if (message.command === 'configuredRevision') {
        if (!revisionEditedRef.current || message.revision !== configuredRevisionRef.current) {
          setRevision(message.revision);
          revisionEditedRef.current = false;
        }
        configuredRevisionRef.current = message.revision;
      } else if (message.command === 'repository') {
        setRepository(message);
        if (message.workspacePath) setWorkspace(message.workspacePath);
      } else if (message.command === 'scanning') {
        setScanning(true);
        setError('');
        setProgress('Connecting to the backend…');
        setPercent(null);
        setTab('progress');
      } else if (message.command === 'progress') {
        setProgress(message.message);
        setPercent(message.percent);
      } else if (message.command === 'result') {
        setScanning(false);
        setError('');
        setResult(message.result);
        setPercent(100);
        setTab('report');
        scanIdRef.current = message.result.scan_id;
        selectedPathRef.current = '';
        setSelectedPath('');
        setSource('');
        setSourceFindings([]);
        setSourceError('');
        setCandidates(null);
        setLabelsError('');
        setPending({});
        setProbability(null);
        setProbabilityError('');
        setExportStatus(null);
        if (message.result.workspace_path) setWorkspace(message.result.workspace_path);
      } else if (
        message.command === 'source' &&
        message.scanId === scanIdRef.current &&
        message.path === selectedPathRef.current
      ) {
        setSource(message.content);
        setSourceFindings(message.findings ?? []);
        setSourceError('');
      } else if (
        message.command === 'sourceError' &&
        message.scanId === scanIdRef.current &&
        message.path === selectedPathRef.current
      ) {
        setSourceError(message.message);
        setSource('');
        setSourceFindings([]);
      } else if (message.command === 'error') {
        setScanning(false);
        setError(message.message);
        setTab('progress');
      } else if (message.command === 'exportDone') {
        setExportStatus({ ok: true, text: `Saved ${message.rows} rows to ${message.path}` });
      } else if (message.command === 'exportError') {
        setExportStatus({ ok: false, text: message.message });
      } else if (message.command === 'exportCancelled') {
        setExportStatus(null);
      } else if (message.command === 'bugfixCandidates' && message.scanId === scanIdRef.current) {
        setCandidates(message.candidates);
        setLabelsError('');
      } else if (message.command === 'labelsError') {
        setLabelsError(message.message);
      } else if (message.command === 'labelSaved' && message.scanId === scanIdRef.current) {
        setPending((old) => ({ ...old, [message.commit]: false }));
        setLabelsError('');
        setProbability(null);
        setProbabilityError('');
        setCandidates((old) => {
          if (!old) return old;
          const commits = old.commits.map((c) =>
            c.commit === message.commit
              ? { ...c, label: message.label, labeled_by: message.label ? message.labeled_by : null }
              : c,
          );
          const labeled = commits.filter((c) => c.label !== null).length;
          return { ...old, commits, labeled, complete: labeled === old.required };
        });
      } else if (message.command === 'labelError') {
        setPending((old) => ({ ...old, [message.commit]: false }));
        setLabelsError(message.message);
      } else if (message.command === 'defectProbability' && message.scanId === scanIdRef.current) {
        setProbability(message.probability);
        setProbabilityError('');
      } else if (message.command === 'defectProbabilityError' && message.scanId === scanIdRef.current) {
        setProbability(null);
        setProbabilityError(message.message);
      }
    };

    window.addEventListener('message', receive);
    host?.postMessage({ command: 'ready' });
    return () => window.removeEventListener('message', receive);
  }, []);

  useEffect(() => {
    if (!isVsCode && source && focusLine != null) {
      requestAnimationFrame(() => {
        document.getElementById(`code-line-${focusLine}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    }
  }, [source, focusLine]);

  const scan = () => {
    if (!host) {
      setError('Open this view inside the VS Code extension.');
      return;
    }
    if (!revision.trim()) {
      setError('Enter a revision or commit SHA.');
      return;
    }
    host.postMessage({ command: 'scan', revision: revision.trim() });
  };

  const openFile = (path: string, line = 1) => {
    if (!isVsCode) {
      setFocusLine(line);
      if (path === selectedPathRef.current && source) {
        setTab('inspection');
        requestAnimationFrame(() => {
          document.getElementById(`code-line-${line}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        });
        return;
      }
    }
    host?.postMessage({ command: 'openFile', path, line });
  };

  const inspect = (path: string) => {
    selectedPathRef.current = path;
    setFocusLine(null);
    setSelectedPath(path);
    setSource('');
    setSourceFindings([]);
    setSourceError('Loading the source at the scanned commit…');
    setTab('inspection');
    host?.postMessage({ command: 'source', path });
  };

  const openLabels = () => {
    setTab('labels');
    if (result && !result.demo) {
      setLabelsError('');
      host?.postMessage({ command: 'bugfixCandidates' });
    }
  };

  const handleSelectTab = (next: TabKey) => {
    if (next === 'labels') openLabels();
    else setTab(next);
  };

  const label = (commit: string, value: CommitLabel | null) => {
    setPending((old) => ({ ...old, [commit]: true }));
    host?.postMessage({ command: 'labelCommit', commit, label: value });
  };

  const requestProbability = () => {
    setProbabilityError('Computing…');
    host?.postMessage({ command: 'defectProbability' });
  };

  const files = result?.files ?? [];
  const functions = result?.functions ?? [];
  const priority = result?.review_priority;
  const ml = result?.ml_ranking;
  const health = result?.code_health;
  const hasTiers = !!ml && !!priority;
  const tierOf = (path: string) => (hasTiers ? reviewTier(priority![path]?.top, ml!.files[path]?.top) : null);
  const hotspotKey = (path: string) => (health?.files[path]?.hotspot ? 0 : health?.files[path] ? 1 : 2);

  const rankedFiles =
    rankingMode === 'hotspot' && health
      ? [...files].sort(
          (a, b) =>
            hotspotKey(a.path) - hotspotKey(b.path) ||
            (hotspotKey(a.path) === 0
              ? (priority?.[a.path]?.rank ?? Infinity) - (priority?.[b.path]?.rank ?? Infinity)
              : (health.files[a.path]?.score ?? 11) - (health.files[b.path]?.score ?? 11)) ||
            a.path.localeCompare(b.path),
        )
      : rankingMode === 'tier' && hasTiers
      ? [...files].sort(
          (a, b) =>
            (tierOf(a.path) ?? 4) - (tierOf(b.path) ?? 4) ||
            (priority![a.path]?.rank ?? Infinity) - (priority![b.path]?.rank ?? Infinity) ||
            a.path.localeCompare(b.path),
        )
      : rankingMode === 'ml' && ml
      ? [...files].sort(
          (a, b) =>
            (ml.files[a.path]?.rank ?? Infinity) - (ml.files[b.path]?.rank ?? Infinity) || a.path.localeCompare(b.path),
        )
      : priority
      ? [...files].sort((a, b) => (priority[a.path]?.rank ?? Infinity) - (priority[b.path]?.rank ?? Infinity))
      : [...files].sort((a, b) => (b.churn ?? -1) - (a.churn ?? -1) || a.path.localeCompare(b.path));

  const rankedFunctions = [...functions].sort(
    (a, b) =>
      (b.priority_percentile ?? -1) - (a.priority_percentile ?? -1) ||
      (b.raw_complexity ?? -1) - (a.raw_complexity ?? -1) ||
      a.file_path.localeCompare(b.file_path) ||
      a.start_line - b.start_line,
  );

  const nav: readonly NavItem[] = [
    ['setup', '1. Setup & Scan', repository?.status === 'ready' ? 'READY' : 'CONFIG'],
    ['progress', '2. Scan Progress', scanning ? 'RUNNING' : result ? 'DONE' : '—'],
    ['report', '3. Analysis Report', result ? `${files.length} FILES` : '—'],
    ['inspection', '4. Code & Inspection', result ? `${functions.length} FUNCS` : '—'],
    ['diagnostics', '5. Diagnostics & Warnings', `${result?.warnings.length ?? repository?.warnings?.length ?? 0} ISSUES`],
    ['labels', '6. Confirm bug fixes', candidates ? `${candidates.labeled}/${candidates.required}` : '—'],
  ] as const;

  return (
    <div className="inspector-shell min-h-screen bg-[#0b0c0e] text-slate-200 text-xs">
      <div className="flex min-h-screen">
        <SidebarNav nav={nav} activeTab={tab} isVsCode={isVsCode} onSelect={handleSelectTab} />
        <div className="flex min-w-0 flex-1 flex-col">
          <TopHeader repository={repository} nav={nav} activeTab={tab} isVsCode={isVsCode} onSelect={handleSelectTab} />
          <main className="flex-1 min-w-0 p-2 md:p-3 space-y-3">
            {tab === 'setup' && (
              <InspectorSetup
                workspace={workspace}
                revision={revision}
                onRevision={(value) => {
                  revisionEditedRef.current = true;
                  setRevision(value);
                }}
                onScan={scan}
                onToken={() => host?.postMessage({ command: 'setToken' })}
                onGithubImport={!isVsCode ? (url) => host?.postMessage({ command: 'importGithub', url }) : undefined}
                onBrowseFolder={!isVsCode ? () => host?.postMessage({ command: 'browseFolder' }) : undefined}
                onSelectFolder={!isVsCode ? (path) => host?.postMessage({ command: 'selectLocalFolder', path }) : undefined}
                onUploadZip={!isVsCode ? (file) => host?.postMessage({ command: 'uploadZip', file }) : undefined}
                scanning={scanning}
                repository={repository}
                resultFiles={result ? files.length : null}
                resultWarnings={result?.warnings ?? []}
              />
            )}
            {tab === 'progress' && (
              <ProgressTab
                scanning={scanning}
                progress={progress}
                percent={percent}
                error={error}
                onCancel={() => host?.postMessage({ command: 'cancel' })}
                onBackToSetup={() => setTab('setup')}
              />
            )}
            {tab === 'report' && (
              <ReportTab
                result={result}
                rankedFiles={rankedFiles}
                rankedFunctions={rankedFunctions}
                rankingMode={rankingMode}
                exportStatus={exportStatus}
                onRankingMode={setRankingMode}
                onExportCsv={() => {
                  setExportStatus({ ok: true, text: 'Opening the save dialog…' });
                  host?.postMessage({ command: 'exportCsv' });
                }}
                onCodeWarnings={() => host?.postMessage({ command: 'codeWarnings' })}
                onRescan={() => setTab('setup')}
                onInspect={inspect}
              />
            )}
            {tab === 'inspection' && (
              <InspectionTab
                result={result}
                rankedFiles={rankedFiles}
                selectedPath={selectedPath}
                focusLine={focusLine}
                source={source}
                sourceFindings={sourceFindings}
                sourceError={sourceError}
                onInspect={inspect}
                onOpenFile={openFile}
              />
            )}
            {tab === 'labels' && (
              <LabelsTab
                result={result}
                candidates={candidates}
                labelsError={labelsError}
                pending={pending}
                probability={probability}
                probabilityError={probabilityError}
                onReload={openLabels}
                onLabel={label}
                onRequestProbability={requestProbability}
              />
            )}
            {tab === 'diagnostics' && (
              <DiagnosticsTab
                workspace={workspace}
                error={error}
                result={result}
                health={health}
                onUpdateToken={() => host?.postMessage({ command: 'setToken' })}
                onInspect={inspect}
                onOpenLine={openFile}
              />
            )}
          </main>
        </div>
      </div>
    </div>
  );
}
