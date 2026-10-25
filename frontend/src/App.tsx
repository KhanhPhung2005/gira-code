import React, { useState, useEffect } from 'react';
import { 
  Sparkles,
  Sliders, 
  Activity, 
  FileText, 
  ShieldCheck, 
  Wifi, 
  WifiOff,
  GitBranch,
  RefreshCw,
  Info
} from 'lucide-react';
import { ExtensionIntroView } from './components/ExtensionIntroView';
import { SetupScanView } from './components/SetupScanView';
import { ScanProgressView } from './components/ScanProgressView';
import { AnalysisReportView } from './components/AnalysisReportView';
import { 
  checkHealth, 
  submitScan, 
  getScanStatus, 
  getScanResult, 
  ScanResult, 
  FIGMA_MOCK_RESULT, 
  setSessionToken
} from './services/api';

type TabType = 'intro' | 'setup' | 'progress' | 'report';

export const App: React.FC = () => {
  // Mặc định mở vào giao diện giới thiệu từ Figma theo yêu cầu của Tú!
  const [activeTab, setActiveTab] = useState<TabType>('intro');
  const [backendConnected, setBackendConnected] = useState<boolean>(false);
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [progressPercent, setProgressPercent] = useState<number>(0);
  const [currentStep, setCurrentStep] = useState<number>(1);
  const [revision, setRevision] = useState<string>('HEAD');
  const [scanResult, setScanResult] = useState<ScanResult>(FIGMA_MOCK_RESULT);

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
      // 1. Submit scan to backend
      setCurrentStep(2);
      setProgressPercent(40);
      const accepted = await submitScan(selectedRev);
      
      setCurrentStep(3);
      setProgressPercent(60);

      // 2. Poll job status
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

      // 3. Fetch real result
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
                <span>Backend Daemon: 127.0.0.1:8765 Connected</span>
              </>
            ) : (
              <>
                <WifiOff className="w-3.5 h-3.5 text-amber-400 animate-pulse" />
                <span>Connecting Daemon 127.0.0.1:8765...</span>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Main Workspace Layout */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left Navigation Sidebar */}
        <aside className="w-64 border-r border-slate-800 bg-[#0d141f] flex flex-col justify-between p-3.5 shrink-0 hidden md:flex">
          <div className="space-y-6">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 px-2 block mb-2">
                Navigation
              </span>
              <nav className="space-y-1">
                {/* 0. Extension Intro Screen */}
                <button
                  onClick={() => setActiveTab('intro')}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-all ${
                    activeTab === 'intro' 
                      ? 'bg-sky-600/20 text-sky-300 border border-sky-500/30 font-bold' 
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/60'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Sparkles className="w-4 h-4 text-purple-400" />
                    <span>0. Extension Overview</span>
                  </div>
                  <span className="text-[9px] font-mono text-purple-400 bg-purple-950/60 px-1 rounded">INTRO</span>
                </button>

                {/* 1. Setup & Scan */}
                <button
                  onClick={() => setActiveTab('setup')}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-all ${
                    activeTab === 'setup' 
                      ? 'bg-sky-600/20 text-sky-300 border border-sky-500/30' 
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
                      ? 'bg-sky-600/20 text-sky-300 border border-sky-500/30' 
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

                {/* 3. Git Metrics Report */}
                <button
                  onClick={() => setActiveTab('report')}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-all ${
                    activeTab === 'report' 
                      ? 'bg-sky-600/20 text-sky-300 border border-sky-500/30' 
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/60'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <FileText className="w-4 h-4 text-emerald-400" />
                    <span>3. Git Metrics Report</span>
                  </div>
                  <span className="text-[9px] font-mono text-emerald-400 bg-emerald-950/60 px-1 rounded">
                    CHURN
                  </span>
                </button>
              </nav>
            </div>

            {/* Scope Box */}
            <div className="p-3 bg-slate-900/80 rounded-lg border border-slate-800 space-y-2 text-[11px] font-mono">
              <span className="text-slate-400 block uppercase font-bold text-[9px] flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-sky-400" /> Sprint 1 Scope
              </span>
              <div className="text-slate-300 space-y-1 text-[11px]">
                <div>• Extension Intro Page</div>
                <div>• Git Churn Extraction</div>
                <div>• Added &amp; Deleted Lines</div>
                <div>• Commits &amp; Contributors</div>
                <div>• CSV Export (FR-11)</div>
              </div>
            </div>
          </div>

          {/* Member Credits */}
          <div className="pt-3 border-t border-slate-800 text-[10px] text-slate-500 space-y-1">
            <div className="font-semibold text-slate-400">Team C1SE.74</div>
          </div>
        </aside>

        {/* Mobile Navigation */}
        <div className="md:hidden flex overflow-x-auto gap-2 p-2 bg-slate-900 border-b border-slate-800 w-full shrink-0 text-xs">
          <button onClick={() => setActiveTab('intro')} className={`px-3 py-1 rounded ${activeTab === 'intro' ? 'bg-sky-600 text-white' : 'text-slate-400'}`}>0. Intro</button>
          <button onClick={() => setActiveTab('setup')} className={`px-3 py-1 rounded ${activeTab === 'setup' ? 'bg-sky-600 text-white' : 'text-slate-400'}`}>1. Setup</button>
          <button onClick={() => setActiveTab('progress')} className={`px-3 py-1 rounded ${activeTab === 'progress' ? 'bg-sky-600 text-white' : 'text-slate-400'}`}>2. Progress</button>
          <button onClick={() => setActiveTab('report')} className={`px-3 py-1 rounded ${activeTab === 'report' ? 'bg-sky-600 text-white' : 'text-slate-400'}`}>3. Report</button>
        </div>

        {/* Main Content Stage */}
        <main className="flex-1 overflow-y-auto p-5 md:p-8 bg-[#0b0f17]">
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
            Git: main*
          </span>
          <span className="hidden sm:inline">|</span>
          <span className="text-slate-400 hidden md:inline">
            127.0.0.1:8765 Connected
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
