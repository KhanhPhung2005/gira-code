import React, { useState, useEffect } from 'react';
import { 
  CheckCircle2, 
  Loader2, 
  Clock, 
  XCircle, 
  ArrowRight,
  GitCommit,
  Cpu,
  Binary,
  Layers,
  FileCheck,
  Terminal
} from 'lucide-react';

interface ScanProgressProps {
  progressPercent: number;
  currentStep: number;
  onCancel: () => void;
  onViewReport: () => void;
  isComplete: boolean;
}

export const ScanProgressView: React.FC<ScanProgressProps> = ({
  progressPercent,
  currentStep,
  onCancel,
  onViewReport,
  isComplete
}) => {
  const [elapsed, setElapsed] = useState(14);

  useEffect(() => {
    if (isComplete) return;
    const interval = setInterval(() => {
      setElapsed((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [isComplete]);

  const formatElapsed = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const s = sec % 60;
    return `${mins.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}s`;
  };

  const steps = [
    {
      id: 1,
      title: "1. Validate repository & Git tree",
      duration: "0.4s",
      desc: "Repository clean state verified, HEAD detached safely.",
      icon: GitCommit,
    },
    {
      id: 2,
      title: "2. Extract Git history & commit churn",
      duration: "3.2s",
      desc: "42 commits analyzed, 18 churn events, 3 contributor lineages parsed.",
      icon: Binary,
    },
    {
      id: 3,
      title: "3. Analyze Python source statically",
      duration: "4.1s",
      desc: "AST metrics extracted, cyclomatic complexity parsed across 42 modules.",
      icon: Cpu,
    },
    {
      id: 4,
      title: "4. Build versioned feature vectors",
      duration: isComplete ? "2.8s" : "2.8s...",
      desc: "Feature Schema v1.2: mapping churn baseline, additions, deletions, age metrics.",
      icon: Layers,
    },
    {
      id: 5,
      title: "5. Rank Files & Compute Code Health",
      duration: isComplete ? "1.9s" : "queued",
      desc: "Churn ranking, experimental rank_v6 ML ranking and rule-based Code Health levels.",
      icon: Terminal,
    },
    {
      id: 6,
      title: "6. Calculate Function Review Priorities",
      duration: isComplete ? "1.2s" : "queued",
      desc: "McCabe percentile ranking, start_line/end_line ranges, evidence notes.",
      icon: FileCheck,
    },
    {
      id: 7,
      title: "7. Publish Report Artifact & Telemetry",
      duration: isComplete ? "0.6s" : "queued",
      desc: "Compile git-report-s1-v1 artifact, validate schema integrity, cache to disk.",
      icon: CheckCircle2,
    }
  ];

  const effectivePercent = isComplete ? 100 : Math.max(progressPercent, 48);

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* Header matching Figma Frame 17:385 */}
      <div className="gira-card border-sky-800/40">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <span className={`badge ${isComplete ? 'badge-green' : 'badge-blue animate-pulse'}`}>
              {isComplete ? 'Scan Completed' : 'Pipeline Active'}
            </span>
            <span className="font-mono text-sm text-slate-200 font-semibold">fastapi-order-service</span>
            <span className="font-mono text-xs text-sky-400 bg-sky-950/60 px-2 py-0.5 rounded border border-sky-800/50">
              a4f89d2
            </span>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5 text-xs text-slate-300 font-mono bg-slate-900 px-3 py-1.5 rounded border border-slate-800">
              <Clock className="w-3.5 h-3.5 text-sky-400" />
              <span>Elapsed: {formatElapsed(elapsed)}</span>
            </div>

            {!isComplete ? (
              <button onClick={onCancel} className="btn-danger text-xs py-1.5">
                <XCircle className="w-3.5 h-3.5" />
                <span>Cancel Scan</span>
              </button>
            ) : (
              <button onClick={onViewReport} className="btn-primary text-xs py-1.5">
                <span>View Full Report</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Progress Bar */}
        <div className="pt-4 space-y-2">
          <div className="flex justify-between items-center text-xs">
            <span className="font-semibold text-slate-300 uppercase tracking-wide">
              Job Execution Progress
            </span>
            <span className="font-mono font-bold text-sky-400">
              {effectivePercent}% [{isComplete ? 'Step 7/7' : `Step ${Math.min(currentStep || 4, 7)}/7`}]
            </span>
          </div>

          <div className="w-full h-3 bg-slate-900 rounded-full overflow-hidden border border-slate-800 p-0.5">
            <div 
              className="h-full bg-gradient-to-r from-sky-500 via-cyan-400 to-indigo-500 rounded-full transition-all duration-500 shadow-sm shadow-sky-500/50"
              style={{ width: `${effectivePercent}%` }}
            ></div>
          </div>
        </div>
      </div>

      {/* Execution Plan DAG */}
      <div className="gira-card">
        <div className="flex items-center justify-between pb-3 border-b border-slate-800/80 mb-4">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-300">
            Analysis Execution Plan
          </h2>
          <span className="font-mono text-[11px] text-slate-400">
            DAG: sequential_local_v2
          </span>
        </div>

        <div className="space-y-3">
          {steps.map((step) => {
            const isDone = isComplete || step.id < currentStep;
            const isCurrent = !isComplete && step.id === currentStep;
            const Icon = step.icon;

            return (
              <div 
                key={step.id} 
                className={`p-3 rounded-lg border transition-all ${
                  isCurrent 
                    ? 'bg-sky-950/20 border-sky-500/50 shadow-sm shadow-sky-500/10' 
                    : isDone 
                      ? 'bg-slate-900/50 border-slate-800/70' 
                      : 'bg-slate-950/40 border-slate-900/50 opacity-60'
                }`}
              >
                <div className="flex items-start justify-between">
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5">
                      {isDone ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                      ) : isCurrent ? (
                        <Loader2 className="w-4 h-4 text-sky-400 animate-spin" />
                      ) : (
                        <Icon className="w-4 h-4 text-slate-500" />
                      )}
                    </div>
                    <div>
                      <span className={`text-xs font-semibold ${isCurrent ? 'text-sky-300' : isDone ? 'text-slate-200' : 'text-slate-400'}`}>
                        {step.title}
                      </span>
                      <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                        {step.desc}
                      </p>
                    </div>
                  </div>

                  <span className="text-[11px] font-mono text-slate-500 shrink-0 ml-3">
                    {step.duration}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
