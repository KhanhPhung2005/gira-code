import React, { useState } from 'react';
import { 
  FileCode, 
  GitCommit, 
  AlertCircle, 
  Layers, 
  Eye, 
  ChevronRight, 
  ExternalLink,
  Code2,
  Cpu,
  ShieldAlert,
  HelpCircle
} from 'lucide-react';
import { FunctionMetric } from '../services/api';

interface CodeInspectionProps {
  onBackToReport: () => void;
  selectedFunction?: FunctionMetric | null;
}

export const CodeInspectionView: React.FC<CodeInspectionProps> = ({
  onBackToReport,
  selectedFunction
}) => {
  const [selectedFile, setSelectedFile] = useState("payment_orchestrator.py");
  const [showEvidenceModal, setShowEvidenceModal] = useState(false);

  const triageFiles = [
    { name: "payment_orchestrator.py", score: "3.2", tag: "P0", level: "alert", churn: 452 },
    { name: "ledger_reconciliation.py", score: "6.5", tag: "P1", level: "warning", churn: 280 },
    { name: "gateway_client.py", score: "8.8", tag: "P2", level: "healthy", churn: 110 },
    { name: "tokens.py", score: "9.6", tag: "P3", level: "healthy", churn: 24 },
  ];

  const codeLines = [
    { num: 136, text: "import logging, asyncio" },
    { num: 137, text: "from dataclasses import dataclass" },
    { num: 138, text: "from core.telemetry import span_tracer" },
    { num: 139, text: "" },
    { num: 140, text: "# State sync dispatch mechanism with rollback protection" },
    { num: 141, text: "class PaymentOrchestrator:" },
    { 
      num: 142, 
      text: "    def reconcile_transaction_state(self, order_id: str, payload: dict) -> TransactionResult:",
      highlight: true
    },
    { num: 143, text: '        """Execute state transition graph against external payment provider idempotency token."""' },
    { num: 144, text: "        context = self.load_session_context(order_id)" },
    { num: 145, text: '        if not context or not payload.get("signature"):' },
    { num: 146, text: "            raise InvalidTransactionSignatureError(order_id)" },
    { num: 147, text: "" },
    { num: 148, text: "        # Complex state evaluation pipeline" },
    { num: 149, text: '        with span_tracer.start_active_span("reconcile_state"):' },
    { num: 150, text: "            state_vector = self.derive_state_vector(context, payload)" },
    { num: 151, text: "            for gate in self.compliance_gates:" },
    { num: 152, text: "                if gate.is_blocking(state_vector):" },
    { num: 153, text: "                    return self.abort_to_dead_letter(order_id, reason=gate.reason)" },
    { num: 154, text: "                # Evaluated state branches (depth 5)..." },
    { num: 155, text: "                await self.dispatch_webhook_callbacks(context)" },
    { num: 156, text: "        # Lines 157-238 omitted for concise display..." },
  ];

  return (
    <div className="space-y-4 max-w-7xl mx-auto">
      {/* Breadcrumb Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-3 bg-slate-900 border border-slate-800 rounded-lg text-xs font-mono">
        <div className="flex items-center gap-1.5 text-slate-300">
          <span className="text-slate-500">services</span>
          <ChevronRight className="w-3.5 h-3.5 text-slate-600" />
          <span className="text-sky-300 font-semibold">{selectedFile}</span>
          <ChevronRight className="w-3.5 h-3.5 text-slate-600" />
          <span className="text-purple-300">reconcile_transaction_state (lines 142–238)</span>
        </div>

        <div className="flex items-center gap-3">
          <span className="badge badge-blue text-[10px]">Snapshot: a4f89d2</span>
          <span className="badge badge-purple text-[10px]">Local Advisory Mode</span>
          <button onClick={onBackToReport} className="btn-secondary text-[11px] py-1">
            Back to Report
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Workspace Triage (Col 3) */}
        <div className="lg:col-span-3 gira-card space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-slate-800">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-sky-400" />
              Workspace Triage
            </h3>
            <span className="badge badge-red text-[10px]">2 Hotspots</span>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-mono text-slate-500 px-1">services/</div>
            {triageFiles.map((file) => (
              <button
                key={file.name}
                onClick={() => setSelectedFile(file.name)}
                className={`w-full flex items-center justify-between p-2 rounded text-xs font-mono transition-all text-left ${
                  selectedFile === file.name 
                    ? 'bg-sky-950/60 border border-sky-500/50 text-white' 
                    : 'bg-slate-900/50 border border-slate-800/60 text-slate-400 hover:bg-slate-900'
                }`}
              >
                <div className="truncate pr-2">
                  <span className="text-slate-200">{file.name}</span>
                  <span className="block text-[10px] text-slate-500">{file.churn} LOC churn</span>
                </div>
                <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                  file.level === 'alert' ? 'bg-red-950 text-red-400 border border-red-800' :
                  file.level === 'warning' ? 'bg-amber-950 text-amber-400 border border-amber-800' :
                  'bg-slate-800 text-slate-400'
                }`}>
                  {file.score}
                </span>
              </button>
            ))}
          </div>

          <div className="pt-3 border-t border-slate-800 text-[11px] space-y-2">
            <div className="flex justify-between text-slate-400">
              <span>File McCabe Aggregate:</span>
              <span className="font-mono font-bold text-white">64</span>
            </div>
            <div className="flex justify-between text-slate-400">
              <span>High Churn Ratio:</span>
              <span className="font-mono font-bold text-amber-400">65% High Churn</span>
            </div>
            <div className="flex justify-between text-slate-400">
              <span>Avg Cyclomatic CC:</span>
              <span className="font-mono font-bold text-sky-400">14.2</span>
            </div>
          </div>
        </div>

        {/* Center: Code Editor with CodeLens Banner (Col 6) */}
        <div className="lg:col-span-6 gira-card p-0 overflow-hidden flex flex-col bg-[#0d1117] border-slate-800">
          {/* Editor Tab Bar */}
          <div className="bg-[#161b22] px-4 py-2 border-b border-slate-800 flex items-center justify-between text-xs font-mono">
            <div className="flex items-center gap-2 text-slate-200">
              <FileCode className="w-4 h-4 text-sky-400" />
              <span>payment_orchestrator.py</span>
            </div>
            <span className="text-slate-500 text-[11px]">Ln 142, Col 5 • UTF-8 • Python 3.14</span>
          </div>

          {/* Editor Body */}
          <div className="p-3 font-mono text-[11px] leading-relaxed overflow-x-auto space-y-0.5">
            {codeLines.map((line) => (
              <React.Fragment key={line.num}>
                {/* CodeLens Insert above Line 142 (Exact matching Figma Frame 19:1307!) */}
                {line.num === 142 && (
                  <div className="my-2 p-2.5 bg-gradient-to-r from-red-950/70 via-indigo-950/60 to-slate-900 border-l-4 border-l-red-500 border-y border-r border-red-500/30 rounded-r text-[11px] shadow-lg">
                    <div className="flex items-center justify-between pb-1.5 border-b border-red-500/20">
                      <div className="flex items-center gap-2 font-bold text-red-300">
                        <ShieldAlert className="w-3.5 h-3.5 text-red-400" />
                        <span>GIRA Urgent Review Focus: Line 142</span>
                      </div>
                      <span className="badge badge-red text-[9px]">98th Percentile</span>
                    </div>

                    <div className="pt-1.5 flex flex-wrap items-center justify-between gap-2 text-slate-300">
                      <div className="flex items-center gap-2">
                        <span>McCabe CC: <strong className="text-amber-300">28 (Extreme)</strong></span>
                        <span>|</span>
                        <span>Cognitive: <strong className="text-sky-300">19</strong></span>
                        <span>|</span>
                        <span className="text-slate-400">Policy: v1.0</span>
                      </div>

                      <div className="flex items-center gap-2">
                        <button 
                          onClick={onBackToReport}
                          className="text-[10px] bg-slate-800 hover:bg-slate-700 text-sky-300 px-2 py-0.5 rounded border border-slate-700"
                        >
                          [View Report]
                        </button>
                        <button 
                          onClick={() => setShowEvidenceModal(true)}
                          className="text-[10px] bg-slate-800 hover:bg-slate-700 text-purple-300 px-2 py-0.5 rounded border border-slate-700"
                        >
                          [Explain Evidence]
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                <div className={`flex items-start ${line.highlight ? 'bg-red-950/30 -mx-3 px-3 py-0.5 border-l-2 border-red-500' : ''}`}>
                  <span className="w-10 text-slate-600 select-none shrink-0 text-right pr-4">
                    {line.num}
                  </span>
                  <span className={`whitespace-pre ${line.highlight ? 'text-red-200 font-bold' : 'text-slate-300'}`}>
                    {line.text}
                  </span>
                </div>
              </React.Fragment>
            ))}
          </div>
        </div>

        {/* Right: AST Complexity Profile (Col 3) */}
        <div className="lg:col-span-3 gira-card space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-slate-800">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5 text-sky-400" />
              AST Complexity Profile
            </h3>
            <span className="badge badge-purple text-[10px]">Tier Core</span>
          </div>

          <div className="p-3 bg-slate-900/80 rounded-lg border border-slate-800 space-y-2">
            <div className="text-xs font-bold text-slate-200">
              reconcile_transaction_state
            </div>
            <div className="text-[11px] text-sky-400 font-mono">
              lines 142–238 (97 LOC)
            </div>
            <div className="text-xs text-slate-400 pt-1">
              Review Priority Index: <strong className="text-red-400 font-mono font-bold">98th Percentile</strong>
            </div>
            <div className="text-[11px] text-slate-500">
              Complexity Policy v1.0 (Production Core Tier)
            </div>
          </div>

          <div className="space-y-2.5 text-xs">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
              AST Metric Breakdown
            </span>

            <div className="p-2 bg-slate-900/60 rounded border border-slate-800 flex justify-between items-center">
              <span className="text-slate-300">McCabe Cyclomatic:</span>
              <span className="font-mono font-bold text-red-400">28 (Extreme)</span>
            </div>

            <div className="p-2 bg-slate-900/60 rounded border border-slate-800 flex justify-between items-center">
              <span className="text-slate-300">Cognitive Complexity:</span>
              <span className="font-mono font-bold text-amber-400">19</span>
            </div>

            <div className="p-2 bg-slate-900/60 rounded border border-slate-800 flex justify-between items-center">
              <span className="text-slate-300">Branching Depth:</span>
              <span className="font-mono font-bold text-sky-400">Depth 5</span>
            </div>

            <div className="p-2 bg-slate-900/60 rounded border border-slate-800 flex justify-between items-center">
              <span className="text-slate-300">Historical Bug-Fixes:</span>
              <span className="font-mono font-bold text-purple-400">3 Associated Fixes</span>
            </div>
          </div>

          <div className="p-3 bg-indigo-950/30 rounded-lg border border-indigo-800/40 text-[11px] text-slate-300 leading-relaxed">
            <strong className="text-indigo-300 block mb-1">Recommendation:</strong>
            Decompose into smaller helper handlers (e.g. state transition dispatch, gate verification) to lower Cyclomatic CC under 15.
          </div>
        </div>
      </div>

      {/* Evidence Modal */}
      {showEvidenceModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
          <div className="bg-slate-900 border border-slate-700 rounded-xl max-w-lg w-full p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <HelpCircle className="w-4 h-4 text-sky-400" />
                Explanation Evidence: Line 142
              </h3>
              <button 
                onClick={() => setShowEvidenceModal(false)}
                className="text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            <div className="text-xs text-slate-300 space-y-2.5 leading-relaxed">
              <p>
                Hàm <code className="text-sky-300 bg-black/40 px-1 py-0.5 rounded">reconcile_transaction_state</code> nằm trong <strong>Top 2% (98th Percentile)</strong> các hàm có độ rủi ro và độ phức tạp cao nhất trong toàn bộ repository:
              </p>
              <ul className="list-disc pl-5 space-y-1 text-slate-400">
                <li>Độ phức tạp Cyclomatic (McCabe CC) = 28 vượt ngưỡng an toàn (ngưỡng khuyến nghị &le; 10).</li>
                <li>Hàm kéo dài 97 dòng code (từ dòng 142 đến dòng 238) với 5 cấp lồng nhau.</li>
                <li>Lịch sử Git ghi nhận 14 lần commit sửa đổi file này và 3 lần bug-fix liên quan.</li>
              </ul>
            </div>

            <div className="flex justify-end pt-2">
              <button onClick={() => setShowEvidenceModal(false)} className="btn-primary text-xs">
                Đã hiểu
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
