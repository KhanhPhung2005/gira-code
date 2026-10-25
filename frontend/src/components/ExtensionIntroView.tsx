import React, { useState } from 'react';
import { 
  Play, 
  ShieldCheck, 
  Star, 
  Download, 
  Settings, 
  GitBranch, 
  Cpu, 
  Layers, 
  Code2, 
  CheckCircle2, 
  Terminal, 
  ExternalLink,
  BookOpen,
  Info,
  Lock,
  Sparkles,
  ArrowRight
} from 'lucide-react';

interface ExtensionIntroProps {
  onOpenInspector: () => void;
  backendConnected: boolean;
}

export const ExtensionIntroView: React.FC<ExtensionIntroProps> = ({
  onOpenInspector,
  backendConnected
}) => {
  const [activeTab, setActiveTab] = useState<'details' | 'contributions' | 'security'>('details');

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-8">
      {/* Extension Header Banner matching Figma Frame 51:551 */}
      <div className="bg-[#121924] border border-slate-800 rounded-xl p-6 shadow-xl relative overflow-hidden">
        <div className="flex flex-col sm:flex-row items-start gap-5">
          {/* Extension Icon */}
          <div className="w-24 h-24 rounded-2xl bg-gradient-to-br from-sky-400 via-indigo-600 to-purple-700 flex items-center justify-center text-4xl font-black text-white shadow-lg shadow-sky-500/20 shrink-0 border border-sky-400/30">
            G
          </div>

          {/* Extension Info */}
          <div className="flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-bold tracking-tight text-white">
                GIRA — Git History-Based Defect Prediction
              </h1>
              <span className="badge badge-blue">v2.4.1</span>
            </div>

            <div className="text-xs font-mono text-slate-400 flex items-center gap-2">
              <span className="text-sky-400 font-semibold">gira-intelligence.gira-defect-predictor</span>
              <span>•</span>
              <span className="text-emerald-400">Duy Tan University (C1SE.74)</span>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed max-w-3xl">
              Local-first machine learning defect surface area prioritization for Python repositories. Merges historical Git commit churn DAG with static AST cyclomatic complexity to score inspection priority.
            </p>

            {/* Quick Metadata Stats */}
            <div className="flex flex-wrap items-center gap-4 text-xs font-mono pt-1 text-slate-400">
              <span className="flex items-center gap-1 text-slate-200">
                <Download className="w-3.5 h-3.5 text-sky-400" />
                <strong>14,820</strong> installs
              </span>
              <span>•</span>
              <span className="flex items-center gap-1 text-amber-300">
                <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                <strong>5.0</strong> (48 reviews)
              </span>
              <span>•</span>
              <span className="badge badge-purple text-[10px]">100% Local-First (Zero Cloud Ingestion)</span>
              <span>•</span>
              <span className="text-slate-400">MIT License</span>
            </div>

            {/* Primary Action Buttons */}
            <div className="flex flex-wrap items-center gap-3 pt-3">
              <button
                onClick={onOpenInspector}
                className="btn-primary text-xs px-5 py-2 flex items-center gap-2"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Open GIRA Inspector (Vào giao diện quét)</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>

              <button className="btn-secondary text-xs py-2 px-3">
                Disable
              </button>
              <button className="btn-secondary text-xs py-2 px-3">
                Uninstall
              </button>
              <button className="btn-secondary text-xs py-2 px-2.5">
                <Settings className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Requirements status pills */}
        <div className="mt-5 pt-4 border-t border-slate-800/80 flex flex-wrap items-center gap-4 text-xs font-mono">
          <div className="flex items-center gap-1.5 text-emerald-400 bg-emerald-950/40 px-2.5 py-1 rounded border border-emerald-800/40">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Python &ge; 3.8 (Detected 3.14)</span>
          </div>
          <div className="flex items-center gap-1.5 text-emerald-400 bg-emerald-950/40 px-2.5 py-1 rounded border border-emerald-800/40">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Git &ge; 2.25 (Detected Local CLI)</span>
          </div>
          <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded border font-mono ${
            backendConnected
              ? 'bg-sky-950/40 text-sky-300 border-sky-800/40'
              : 'bg-amber-950/40 text-amber-300 border-amber-800/40'
          }`}>
            <span className={`w-2 h-2 rounded-full ${backendConnected ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`}></span>
            <span>Daemon: 127.0.0.1:8765 {backendConnected ? 'Ready' : 'Connecting...'}</span>
          </div>
        </div>
      </div>

      {/* Tabs Navigation matching Figma Frame 51:551 */}
      <div className="flex gap-2 border-b border-slate-800 text-xs font-medium">
        <button
          onClick={() => setActiveTab('details')}
          className={`px-4 py-2 border-b-2 transition-all flex items-center gap-2 ${
            activeTab === 'details'
              ? 'border-sky-500 text-sky-400 font-bold bg-sky-950/10'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span>Details</span>
        </button>

        <button
          onClick={() => setActiveTab('contributions')}
          className={`px-4 py-2 border-b-2 transition-all flex items-center gap-2 ${
            activeTab === 'contributions'
              ? 'border-sky-500 text-sky-400 font-bold bg-sky-950/10'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          <span>Feature Contributions (8)</span>
        </button>

        <button
          onClick={() => setActiveTab('security')}
          className={`px-4 py-2 border-b-2 transition-all flex items-center gap-2 ${
            activeTab === 'security'
              ? 'border-sky-500 text-sky-400 font-bold bg-sky-950/10'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>Runtime Security & Privacy</span>
        </button>
      </div>

      {/* TAB 1: DETAILS */}
      {activeTab === 'details' && (
        <div className="space-y-6">
          {/* Predictive Advisory Intelligence Banner */}
          <div className="p-4 bg-slate-900 border border-slate-800 rounded-xl space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-sky-400 flex items-center gap-2">
              <Info className="w-4 h-4" />
              Predictive Advisory Intelligence — Not Defect Proof
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              GIRA provides advisory review priorities for code review and QA testing, <strong>NOT proof that a file definitely has a bug</strong>. 
              In fast-moving development, 80% of regressions hide in 20% of high-churn, complex modules. GIRA prioritizes human inspection where risk density is statistically highest.
            </p>
          </div>

          {/* Core Architectural Pillars matching Figma Frame 51:551 */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-sky-400" />
              Core Architectural Pillars
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Pillar 1 */}
              <div className="gira-card p-4 space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-sky-300">
                  <GitBranch className="w-4 h-4 text-sky-400" />
                  <span>1. Git History & Churn DAG</span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Applies the SZZ algorithm over local commit graphs. Measures code addition/deletion churn velocity, author entropy, and historical defect fix recidivism.
                </p>
                <span className="text-[10px] font-mono text-slate-500 block">
                  libgit2 DAG • 0 cloud transfers
                </span>
              </div>

              {/* Pillar 2 */}
              <div className="gira-card p-4 space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-emerald-300">
                  <Cpu className="w-4 h-4 text-emerald-400" />
                  <span>2. Python Static AST Engine</span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  High-speed parser inspecting McCabe cyclomatic complexity, cognitive branching depth, and halstead volume without running untrusted test code.
                </p>
                <span className="text-[10px] font-mono text-slate-500 block">
                  libcst / ast parse • safe sandbox
                </span>
              </div>

              {/* Pillar 3 */}
              <div className="gira-card p-4 space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-purple-300">
                  <Terminal className="w-4 h-4 text-purple-400" />
                  <span>3. ML Risk Prioritization</span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Computes calibrated file-level regression probability (0.00 to 1.00) using local model weights trained on open-source bug benchmark corpuses.
                </p>
                <span className="text-[10px] font-mono text-slate-500 block">
                  Risk Index 0.00 (Minimal) → 1.00 (Severe)
                </span>
              </div>

              {/* Pillar 4 */}
              <div className="gira-card p-4 space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
                  <Code2 className="w-4 h-4 text-amber-400" />
                  <span>4. Native CodeLens & In-Editor Annotations</span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Decorates your active editor with inline risk metrics right above function signatures, highlighting P0 Critical paths directly in editor gutters.
                </p>
                <span className="text-[10px] font-mono text-slate-500 block">
                  P0 Critical → P3 Routine triage
                </span>
              </div>
            </div>
          </div>

          {/* Native In-Editor CodeLens Preview matching Figma Frame 51:551 */}
          <div className="gira-card p-4 space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
                <Code2 className="w-4 h-4 text-sky-400" />
                Native In-Editor CodeLens Preview
              </h3>
              <span className="text-[11px] font-mono text-slate-500">Simulated VS Code Buffer</span>
            </div>

            <div className="bg-[#0d1117] border border-slate-800 rounded-lg p-3 font-mono text-xs space-y-1.5 overflow-x-auto">
              <div className="p-2 bg-gradient-to-r from-red-950/60 to-slate-900 border-l-2 border-red-500 rounded-r text-[11px] text-red-300 flex flex-wrap items-center gap-2">
                <span className="font-bold">GIRA: P0 CRITICAL</span>
                <span>[ 89% Defect Risk ]</span>
                <span>[ Churn: 18 Commits / 6 Authors ]</span>
                <span className="text-amber-300">[ CC: 28 McCabe ]</span>
                <span className="text-sky-300 underline cursor-pointer">[ AST Inspector ]</span>
              </div>

              <div className="flex items-start text-slate-400">
                <span className="w-8 text-slate-600 select-none text-right pr-3">38</span>
                <span className="text-purple-300">async def <span className="text-sky-300">process_payment_webhook</span>(payload: WebhookPayload) -&gt; TxResult:</span>
              </div>
              <div className="flex items-start text-slate-400">
                <span className="w-8 text-slate-600 select-none text-right pr-3">39</span>
                <span className="text-slate-500 italic">    # High complexity branch condition evaluated in past 4 bugfix commits</span>
              </div>
              <div className="flex items-start text-slate-400">
                <span className="w-8 text-slate-600 select-none text-right pr-3">40</span>
                <span className="text-slate-300">    if not payload.verify_hmac_signature() or payload.is_replay():</span>
              </div>
            </div>
          </div>

          {/* Getting Started Guide */}
          <div className="gira-card p-4 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Getting Started in 30 Seconds
            </h3>
            <ol className="list-decimal pl-5 space-y-1.5 text-xs text-slate-300 leading-relaxed">
              <li>Mở bất kỳ local Python repository nào đã khởi tạo Git trong VS Code.</li>
              <li>Kiểm tra trạng thái kết nối daemon nội bộ tại <code className="bg-black/40 text-sky-300 px-1 py-0.5 rounded">127.0.0.1:8765</code>.</li>
              <li>Bấm nút <strong>"Open GIRA Inspector"</strong> để vào màn hình cấu hình và bấm <strong>Analyze Revision</strong>.</li>
              <li>Xem bảng xếp hạng rủi ro file và xuất báo cáo CSV theo chuẩn FR-11!</li>
            </ol>
          </div>
        </div>
      )}

      {/* TAB 2: CONTRIBUTIONS */}
      {activeTab === 'contributions' && (
        <div className="gira-card space-y-4">
          <div className="pb-3 border-b border-slate-800">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">
              The following feature contributions are registered by this extension (8 contributions)
            </h3>
          </div>

          <div className="space-y-4 text-xs font-mono">
            {/* Commands */}
            <div>
              <span className="font-bold text-sky-400 uppercase tracking-wide block mb-2">Commands (4)</span>
              <div className="space-y-1.5">
                <div className="p-2 bg-slate-900/60 rounded border border-slate-800 flex justify-between">
                  <span className="text-slate-300 font-bold">gira.scanProject</span>
                  <span className="text-slate-400">GIRA: Run Defect Prediction Scan (Full Churn &amp; AST)</span>
                </div>
                <div className="p-2 bg-slate-900/60 rounded border border-slate-800 flex justify-between">
                  <span className="text-slate-300 font-bold">gira.openInspector</span>
                  <span className="text-slate-400">GIRA: Open Defect Intelligence Inspector</span>
                </div>
                <div className="p-2 bg-slate-900/60 rounded border border-slate-800 flex justify-between">
                  <span className="text-slate-300 font-bold">gira.diagnostics</span>
                  <span className="text-slate-400">GIRA: Show Local Daemon Diagnostics &amp; Warnings</span>
                </div>
                <div className="p-2 bg-slate-900/60 rounded border border-slate-800 flex justify-between">
                  <span className="text-slate-300 font-bold">gira.generateReport</span>
                  <span className="text-slate-400">GIRA: Export Defect Risk Assessment (CSV / JSON)</span>
                </div>
              </div>
            </div>

            {/* Views Containers */}
            <div className="pt-2">
              <span className="font-bold text-indigo-400 uppercase tracking-wide block mb-2">Views Containers (2)</span>
              <div className="space-y-1.5">
                <div className="p-2 bg-slate-900/60 rounded border border-slate-800 flex justify-between">
                  <span className="text-slate-300 font-bold">gira-sidebar</span>
                  <span className="text-slate-400">Activity Bar icon registered with ID gira-activitybar</span>
                </div>
                <div className="p-2 bg-slate-900/60 rounded border border-slate-800 flex justify-between">
                  <span className="text-slate-300 font-bold">gira.defectExplorer</span>
                  <span className="text-slate-400">Explorer / GIRA Container — Defect Heatmap &amp; High-Churn Files</span>
                </div>
              </div>
            </div>

            {/* Settings */}
            <div className="pt-2">
              <span className="font-bold text-purple-400 uppercase tracking-wide block mb-2">Configuration Settings</span>
              <div className="space-y-1.5">
                <div className="p-2 bg-slate-900/60 rounded border border-slate-800 flex justify-between">
                  <span className="text-slate-300">gira.daemon.port (number)</span>
                  <span className="text-slate-400">Default: 8765 — Port for local Python daemon</span>
                </div>
                <div className="p-2 bg-slate-900/60 rounded border border-slate-800 flex justify-between">
                  <span className="text-slate-300">gira.ast.maxComplexity (number)</span>
                  <span className="text-slate-400">Default: 15 — McCabe threshold for P0 critical review</span>
                </div>
                <div className="p-2 bg-slate-900/60 rounded border border-slate-800 flex justify-between">
                  <span className="text-slate-300">gira.editor.showCodeLens (boolean)</span>
                  <span className="text-slate-400">Default: true — Show predictive risk CodeLens</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: RUNTIME SECURITY */}
      {activeTab === 'security' && (
        <div className="gira-card space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-800">
            <Lock className="w-4 h-4 text-emerald-400" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">
              Runtime Security &amp; Data Privacy (NFR-02 &amp; NFR-07)
            </h3>
          </div>

          <div className="space-y-3 text-xs text-slate-300 leading-relaxed">
            <div className="p-3 bg-slate-900/80 rounded border border-slate-800 space-y-1">
              <strong className="text-emerald-400 font-bold block">1. 100% Local-First Execution:</strong>
              <p>Mã nguồn dự án không bao giờ gửi ra ngoài mạng internet hay các dịch vụ đám mây công cộng. Phân tích hoàn toàn cục bộ trên máy lập trình viên.</p>
            </div>

            <div className="p-3 bg-slate-900/80 rounded border border-slate-800 space-y-1">
              <strong className="text-sky-400 font-bold block">2. Loopback Service &amp; Session Token:</strong>
              <p>Daemon chỉ bind cổng cục bộ <code className="font-mono bg-black/40 px-1 py-0.5 rounded text-sky-300">127.0.0.1:8765</code>. Mọi request đều kiểm tra Bearer token ngẫu nhiên theo session.</p>
            </div>

            <div className="p-3 bg-slate-900/80 rounded border border-slate-800 space-y-1">
              <strong className="text-purple-400 font-bold block">3. Static Read-Only Safety:</strong>
              <p>GIRA chỉ đọc lịch sử Git và phân tích AST tĩnh, tuyệt đối không thực thi các file build, hooks, tests hoặc script nguy hiểm trong repository.</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
