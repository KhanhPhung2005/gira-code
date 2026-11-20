import React, { useState, useEffect } from 'react';
import { 
  Sparkles,
  Sliders, 
  Activity, 
  FileText, 
  FileCode,
  AlertTriangle,
  ShieldAlert,
  ShieldCheck, 
  Wifi, 
  WifiOff,
  GitBranch,
  RefreshCw,
  Info,
  Clock
} from 'lucide-react';
import { ScanHistoryView, type ScanHistoryRecord } from './components/ScanHistoryView';
import { ExtensionIntroView } from './components/ExtensionIntroView';
import { SetupScanView } from './components/SetupScanView';
import { ScanProgressView } from './components/ScanProgressView';
import { AnalysisReportView } from './components/AnalysisReportView';
import { CodeInspectionView } from './components/CodeInspectionView';
import { DiagnosticsView } from './components/DiagnosticsView';
import { CodeWarningsView, FindingItem } from './components/CodeWarningsView';
import { 
  checkHealth, 
  submitScan, 
  getScanStatus, 
  getScanResult, 
  ScanResult, 
  FIGMA_MOCK_RESULT, 
  setSessionToken
} from './services/api';

type TabType = 'intro' | 'setup' | 'progress' | 'report' | 'inspection' | 'diagnostics' | 'warnings' | 'history';

const MOCK_FINDINGS: Record<string, FindingItem[]> = {
  'backend/services/payment_orchestrator.py': [
    {
      rule_id: 'GIRA_COMPLEX_FUNCTION',
      severity: 'warning',
      message: 'Function reconcile_transaction_state has McCabe cyclomatic complexity 18 (exceeds threshold 10).',
      start_line: 142,
      end_line: 185,
      complexity: 18,
      threshold: 10,
      source: 'ast-metrics',
      qualified_name: 'PaymentOrchestrator.reconcile_transaction_state',
      path: 'backend/services/payment_orchestrator.py'
    },
    {
      rule_id: 'GIRA_UNREACHABLE_CODE',
      severity: 'warning',
      message: 'Code block following return/raise statement is unreachable.',
      start_line: 190,
      end_line: 195,
      source: 'ast-metrics',
      path: 'backend/services/payment_orchestrator.py'
    }
  ],
  'backend/services/ledger_reconciliation.py': [
    {
      rule_id: 'GIRA_SYNTAX_ERROR',
      severity: 'error',
      message: 'SyntaxError: invalid syntax in ledger state transition expression at line 84.',
      start_line: 84,
      end_line: 84,
      source: 'ast-syntax',
      confirmed_syntax_error: true,
      path: 'backend/services/ledger_reconciliation.py'
    }
  ],
  'tests/test_audit_pipeline.py': [
    {
      rule_id: 'GIRA_NESTED_TEST',
      severity: 'warning',
      message: 'Test function test_nested_verification defined inside another function or loop.',
      start_line: 52,
      end_line: 65,
      source: 'ast-testing',
      qualified_name: 'test_outer_suite.test_nested_verification',
      path: 'tests/test_audit_pipeline.py'
    }
  ]
};

const MOCK_FILES = [
  { path: 'backend/services/payment_orchestrator.py', loc: 245, function_count: 8 },
  { path: 'backend/services/ledger_reconciliation.py', loc: 182, function_count: 5 },
  { path: 'tests/test_audit_pipeline.py', loc: 95, function_count: 4 },
  { path: 'core/gateway_client.py', loc: 110, function_count: 3 },
  { path: 'core/tokens.py', loc: 42, function_count: 2 }
];

const MOCK_SOURCE = `# Payment Orchestrator Service
import logging
import asyncio
from dataclasses import dataclass
from core.telemetry import span_tracer

class PaymentOrchestrator:
    def __init__(self, provider, cache):
        self.provider = provider
        self.cache = cache

    def reconcile_transaction_state(self, order_id: str, payload: dict):
        """Execute state transition graph against external payment provider idempotency token."""
        context = self.load_session_context(order_id)
        if not context or not payload.get("signature"):
            return None
        for item in payload.get("items", []):
            if item.is_valid():
                self.process(item)
            elif item.retryable:
                self.retry(item)
            else:
                self.log(item)
        return True
        # Unreachable code block below
        self.telemetry.log_post_audit(order_id)
`;

export const App: React.FC = () => {
  // Default to Module 6 Code Warnings to showcase the requested feature
  const [activeTab, setActiveTab] = useState<TabType>('warnings');
  const [backendConnected, setBackendConnected] = useState<boolean>(false);
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [progressPercent, setProgressPercent] = useState<number>(0);
  const [currentStep, setCurrentStep] = useState<number>(1);
  const [revision, setRevision] = useState<string>('HEAD');
  const [scanResult, setScanResult] = useState<ScanResult>(FIGMA_MOCK_RESULT);
  const [complexityThreshold, setComplexityThreshold] = useState<number>(10);
  const [findingsByFile, setFindingsByFile] = useState<Record<string, FindingItem[]>>(MOCK_FINDINGS);
  const [sourcePath, setSourcePath] = useState<string>('backend/services/payment_orchestrator.py');
  const [scanHistory, setScanHistory] = useState<ScanHistoryRecord[]>(() => {
    try {
      const saved = localStorage.getItem('gira_scan_history');
      if (saved) return JSON.parse(saved);
    } catch {}
    return [
      {
        id: 'scan-sample-01',
        timestamp: 'Nov 20, 2026, 11:20:15 AM',
        repositoryName: 'gira-code',
        repositoryPath: 'D:\\CAP1 CHính\\gira-code',
        revision: 'feature/fe-code-warnings-tab6',
        fullCommitHash: '8080378e91884b23ef45',
        isRemoteGithub: false,
        totalFiles: 28,
        riskyFilesCount: 6,
        riskyFunctionsCount: 9,
        totalChurn: 1845,
        addedLines: 1240,
        deletedLines: 605,
        result: FIGMA_MOCK_RESULT
      },
      {
        id: 'scan-sample-02',
        timestamp: 'Nov 19, 2026, 04:45:00 PM',
        repositoryName: 'jinja',
        repositoryPath: 'https://github.com/pallets/jinja',
        revision: 'main',
        fullCommitHash: 'e79f2010c2847d018ef2',
        isRemoteGithub: true,
        totalFiles: 42,
        riskyFilesCount: 8,
        riskyFunctionsCount: 14,
        totalChurn: 4210,
        addedLines: 2980,
        deletedLines: 1230,
        result: FIGMA_MOCK_RESULT
      }
    ];
  });

  // Poll backend health on startup
  useEffect(() => {
    setSessionToken("demo-secret-token");
    const testConnection = async () => {
      try {
        const h = await checkHealth();
        if (h && h.status === 'ready') {
          setBackendConnected(true);
        }
      } catch (e) {
        setBackendConnected(false);
      }
    };
    testConnection();
    const interval = setInterval(testConnection, 4000);
    return () => clearInterval(interval);
  }, []);

  // Handle Scan Trigger
  const handleStartScan = async (selectedRev: string) => {
    setIsScanning(true);
    setProgressPercent(20);
    setCurrentStep(1);
    setActiveTab('progress');

    try {
      setCurrentStep(2);
      setProgressPercent(40);
      const accepted = await submitScan(selectedRev);
      
      setCurrentStep(3);
      setProgressPercent(60);

      let completed = false;
      let attempts = 0;
      while (!completed && attempts < 15) {
        attempts++;
        await new Promise(r => setTimeout(r, 600));
        const st = await getScanStatus(accepted.scan_id);
        if (st.status === 'completed') {
          completed = true;
          setProgressPercent(90);
          setCurrentStep(4);
        }
      }

      const res = await getScanResult(accepted.scan_id);
      setScanResult(res);
      setProgressPercent(100);
      setCurrentStep(7);
      setIsScanning(false);
      setActiveTab('report');
    } catch (err) {
      console.warn("Backend API error, displaying local scan snapshot:", err);
      setTimeout(() => {
        setIsScanning(false);
        setProgressPercent(100);
        setActiveTab('report');
      }, 1000);
    }
  };

  const totalFindings = Object.values(findingsByFile).reduce((acc, list) => acc + list.length, 0);

  return (
    <div className="min-h-screen flex flex-col bg-[#0b0f17] text-slate-200">
      {/* Top Application Bar */}
      <header className="h-14 border-b border-slate-800 bg-[#0d141f] px-5 flex items-center justify-between z-20">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-sky-400 to-indigo-600 flex items-center justify-center font-black text-white text-base shadow-md shadow-sky-500/20">
            G
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-sm tracking-tight text-white">GIRA DEFECT INTELLIGENCE</span>
              <span className="badge badge-blue text-[10px] py-0 px-1.5">v2.4.1</span>
              <span className="bg-sky-500/10 text-sky-400 border border-sky-500/30 text-[10px] font-mono px-2 py-0.5 rounded">
                STANDALONE PREVIEW
              </span>
            </div>
            <span className="text-[10px] text-slate-400 font-mono block">
              Duy Tan University • CMU-SE 450 (C1SE.74)
            </span>
          </div>
        </div>

        {/* Backend Connection Status Badge */}
        <div className="flex items-center gap-3">
          <div className={`flex items-center gap-1.5 text-xs font-mono px-3 py-1 rounded border ${
            backendConnected 
              ? 'bg-emerald-950/50 text-emerald-300 border-emerald-800/60' 
              : 'bg-amber-950/40 text-amber-300 border-amber-800/60'
          }`}>
            {backendConnected ? (
              <>
                <Wifi className="w-3.5 h-3.5 text-emerald-400" />
                <span>Daemon: 127.0.0.1:8765 Connected</span>
              </>
            ) : (
              <>
                <WifiOff className="w-3.5 h-3.5 text-amber-400 animate-pulse" />
                <span>Daemon: 127.0.0.1:8765 (Offline Demo)</span>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Main Workspace Layout */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left Navigation Sidebar */}
        <aside className="w-64 border-r border-slate-800 bg-[#0d141f] flex flex-col justify-between p-3.5 shrink-0 hidden md:flex">
          <div className="space-y-5">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 px-2 block mb-2">
                WEBVIEW MODULES
              </span>
              <nav className="space-y-1">
                {/* 1. Setup & Scan */}
                <button
                  onClick={() => setActiveTab('setup')}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-all ${
                    activeTab === 'setup' 
                      ? 'bg-sky-600/20 text-sky-300 border border-sky-500/30 font-bold' 
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/60'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Sliders className="w-4 h-4 text-sky-400" />
                    <span>1. Setup &amp; Scan</span>
                  </div>
                  <span className="text-[9px] font-mono text-slate-500">CONFIG</span>
                </button>

                {/* 2. Scan Progress */}
                <button
                  onClick={() => setActiveTab('progress')}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-all ${
                    activeTab === 'progress' 
                      ? 'bg-sky-600/20 text-sky-300 border border-sky-500/30 font-bold' 
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/60'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Activity className="w-4 h-4 text-indigo-400" />
                    <span>2. Scan Progress</span>
                  </div>
                  <span className="text-[9px] font-mono text-slate-500">
                    {isScanning ? 'RUNNING' : 'STATUS'}
                  </span>
                </button>

                {/* 3. Analysis Report */}
                <button
                  onClick={() => setActiveTab('report')}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-all ${
                    activeTab === 'report' 
                      ? 'bg-sky-600/20 text-sky-300 border border-sky-500/30 font-bold' 
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/60'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <FileText className="w-4 h-4 text-emerald-400" />
                    <span>3. Analysis Report</span>
                  </div>
                  <span className="text-[9px] font-mono text-emerald-400 bg-emerald-950/60 px-1 rounded">
                    CHURN
                  </span>
                </button>

                {/* 4. Code & Inspection */}
                <button
                  onClick={() => setActiveTab('inspection')}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-all ${
                    activeTab === 'inspection' 
                      ? 'bg-sky-600/20 text-sky-300 border border-sky-500/30 font-bold' 
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/60'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <FileCode className="w-4 h-4 text-cyan-400" />
                    <span>4. Code &amp; Inspection</span>
                  </div>
                  <span className="text-[9px] font-mono text-cyan-400 bg-cyan-950/60 px-1 rounded">
                    AST
                  </span>
                </button>

                {/* 5. Diagnostics & Warnings */}
                <button
                  onClick={() => setActiveTab('diagnostics')}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-all ${
                    activeTab === 'diagnostics' 
                      ? 'bg-sky-600/20 text-sky-300 border border-sky-500/30 font-bold' 
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/60'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-amber-400" />
                    <span>5. Diagnostics &amp; Logs</span>
                  </div>
                  <span className="text-[9px] font-mono text-amber-400 bg-amber-950/60 px-1 rounded">
                    LOGS
                  </span>
                </button>

                {/* 6. Code Warnings (Module 6) */}
                <button
                  onClick={() => setActiveTab('warnings')}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-all ${
                    activeTab === 'warnings' 
                      ? 'bg-sky-600/25 text-sky-200 border border-sky-400/50 shadow-sm shadow-sky-500/20 font-bold' 
                      : 'text-slate-300 hover:text-white hover:bg-slate-900/80'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <ShieldAlert className="w-4 h-4 text-rose-400" />
                    <span className="text-white font-semibold">6. Code Warnings</span>
                  </div>
                  <span className="text-[9px] font-mono font-bold text-rose-300 bg-rose-950/80 border border-rose-800/60 px-1.5 py-0.5 rounded">
                    {totalFindings} HINTS
                  </span>
                </button>

                {/* 7. Scan History */}
                <button
                  onClick={() => setActiveTab('history')}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-all ${
                    activeTab === 'history' 
                      ? 'bg-sky-600/20 text-sky-300 border border-sky-500/30 font-bold' 
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/60'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Clock className="w-4 h-4 text-sky-400" />
                    <span>7. Scan History</span>
                  </div>
                  <span className="text-[9px] font-mono text-sky-400 bg-sky-950/60 px-1 rounded">
                    {scanHistory.length} SCANS
                  </span>
                </button>
              </nav>
            </div>

            {/* Overview / Intro Link */}
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 px-2 block mb-2">
                PROJECT DOCS
              </span>
              <button
                onClick={() => setActiveTab('intro')}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-all ${
                  activeTab === 'intro' 
                    ? 'bg-purple-600/20 text-purple-300 border border-purple-500/30 font-bold' 
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/60'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Sparkles className="w-4 h-4 text-purple-400" />
                  <span>0. Extension Overview</span>
                </div>
                <span className="text-[9px] font-mono text-purple-400 bg-purple-950/60 px-1 rounded">INTRO</span>
              </button>
            </div>

            {/* Scope Box */}
            <div className="p-3 bg-slate-900/80 rounded-lg border border-slate-800 space-y-2 text-[11px] font-mono">
              <span className="text-slate-400 block uppercase font-bold text-[9px] flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-sky-400" /> Independent Module 6
              </span>
              <div className="text-slate-300 space-y-1 text-[11px]">
                <div>• Syntax error diagnostics</div>
                <div>• McCabe CC threshold (10)</div>
                <div>• Unreachable code detection</div>
                <div>• Nested test function checks</div>
                <div>• In-webview code previews</div>
              </div>
            </div>
          </div>

          {/* Member Credits */}
          <div className="pt-3 border-t border-slate-800 text-[10px] text-slate-500 space-y-1">
            <div className="font-semibold text-slate-400">Team C1SE.74 • Capstone</div>
          </div>
        </aside>

        {/* Mobile Navigation */}
        <div className="md:hidden flex overflow-x-auto gap-1.5 p-2 bg-slate-900 border-b border-slate-800 w-full shrink-0 text-xs">
          <button onClick={() => setActiveTab('warnings')} className={`px-2.5 py-1 rounded font-bold ${activeTab === 'warnings' ? 'bg-sky-600 text-white' : 'text-slate-400'}`}>6. Warnings</button>
          <button onClick={() => setActiveTab('setup')} className={`px-2.5 py-1 rounded ${activeTab === 'setup' ? 'bg-sky-600 text-white' : 'text-slate-400'}`}>1. Setup</button>
          <button onClick={() => setActiveTab('progress')} className={`px-2.5 py-1 rounded ${activeTab === 'progress' ? 'bg-sky-600 text-white' : 'text-slate-400'}`}>2. Progress</button>
          <button onClick={() => setActiveTab('report')} className={`px-2.5 py-1 rounded ${activeTab === 'report' ? 'bg-sky-600 text-white' : 'text-slate-400'}`}>3. Report</button>
          <button onClick={() => setActiveTab('inspection')} className={`px-2.5 py-1 rounded ${activeTab === 'inspection' ? 'bg-sky-600 text-white' : 'text-slate-400'}`}>4. Inspect</button>
          <button onClick={() => setActiveTab('diagnostics')} className={`px-2.5 py-1 rounded ${activeTab === 'diagnostics' ? 'bg-sky-600 text-white' : 'text-slate-400'}`}>5. Logs</button>
          <button onClick={() => setActiveTab('history')} className={`px-2.5 py-1 rounded ${activeTab === 'history' ? 'bg-sky-600 text-white' : 'text-slate-400'}`}>7. History</button>
          <button onClick={() => setActiveTab('intro')} className={`px-2.5 py-1 rounded ${activeTab === 'intro' ? 'bg-sky-600 text-white' : 'text-slate-400'}`}>0. Intro</button>
        </div>

        {/* Main Content Stage */}
        <main className="flex-1 overflow-y-auto p-4 md:p-6 bg-[#0b0f17]">
          {activeTab === 'warnings' && (
            <CodeWarningsView
              commitHash="d1184a9238e8cb4fa231e78041d8e13a8938c34"
              revision={revision}
              files={MOCK_FILES}
              findingsByFile={findingsByFile}
              loading={false}
              threshold={complexityThreshold}
              onThresholdChange={newThreshold => {
                setComplexityThreshold(newThreshold);
              }}
              onRefreshFile={(filePath, thresh) => {
                console.log("Refresh findings for file:", filePath, "threshold:", thresh);
              }}
              onRefreshAll={(thresh) => {
                console.log("Refresh all findings with threshold:", thresh);
              }}
              onOpenFileInEditor={(filePath, line) => {
                alert(`Open in VS Code Editor: ${filePath}:${line ?? 1}`);
              }}
              onFetchSource={(filePath) => {
                setSourcePath(filePath);
              }}
              sourceContent={MOCK_SOURCE}
              sourcePath={sourcePath}
            />
          )}

          {activeTab === 'intro' && (
            <ExtensionIntroView
              onOpenInspector={() => setActiveTab('setup')}
              backendConnected={backendConnected}
            />
          )}

          {activeTab === 'setup' && (
            <SetupScanView
              onStartScan={handleStartScan}
              isBackendConnected={backendConnected}
              repoPath="D:\UI1\gira-code"
              revision={revision}
              setRevision={setRevision}
              isScanning={isScanning}
            />
          )}

          {activeTab === 'progress' && (
            <ScanProgressView
              progressPercent={progressPercent}
              currentStep={currentStep}
              onCancel={() => {
                setIsScanning(false);
                setActiveTab('setup');
              }}
              onViewReport={() => setActiveTab('report')}
              isComplete={!isScanning && progressPercent === 100}
            />
          )}

          {activeTab === 'report' && (
            <AnalysisReportView
              result={scanResult}
              onNewScan={() => setActiveTab('setup')}
            />
          )}

          {activeTab === 'inspection' && (
            <CodeInspectionView
              onBackToReport={() => setActiveTab('report')}
            />
          )}

          {activeTab === 'diagnostics' && (
            <DiagnosticsView
              onRescan={() => setActiveTab('setup')}
            />
          )}

          {activeTab === 'history' && (
            <ScanHistoryView
              history={scanHistory}
              onLoadScan={record => {
                setScanResult(record.result);
                setActiveTab('report');
              }}
              onInspectScan={record => {
                setScanResult(record.result);
                setActiveTab('warnings');
              }}
              onDeleteRecord={id => {
                setScanHistory(prev => {
                  const next = prev.filter(r => r.id !== id);
                  localStorage.setItem('gira_scan_history', JSON.stringify(next));
                  return next;
                });
              }}
              onClearHistory={() => {
                setScanHistory([]);
                localStorage.removeItem('gira_scan_history');
              }}
              onNewScan={() => setActiveTab('setup')}
            />
          )}
        </main>
      </div>

      {/* Footer Status Bar */}
      <footer className="h-7 bg-[#090d14] border-t border-slate-800/80 px-4 flex items-center justify-between text-[11px] font-mono text-slate-400 select-none z-20">
        <div className="flex items-center gap-4">
          <span className="flex items-center gap-1.5 text-sky-400">
            <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
            GIRA: Ready
          </span>
          <span className="hidden sm:inline">|</span>
          <span className="flex items-center gap-1 text-slate-300">
            <GitBranch className="w-3 h-3 text-slate-400" />
            Git: feature/fe-code-warnings-tab6
          </span>
          <span className="hidden sm:inline">|</span>
          <span className="text-slate-400 hidden md:inline">
            Module 6: Code Warnings Active
          </span>
        </div>

        <div className="flex items-center gap-4">
          <span className="text-slate-500 hidden sm:inline">Python 3.14</span>
          <span className="text-slate-500">UTF-8</span>
          <span className="text-sky-400">LF</span>
        </div>
      </footer>
    </div>
  );
};
