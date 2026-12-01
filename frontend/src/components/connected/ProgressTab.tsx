import { Activity, XCircle } from 'lucide-react';

type Props = {
  scanning: boolean;
  progress: string;
  percent: number | null;
  error: string;
  onCancel: () => void;
  onBackToSetup: () => void;
};

export function ProgressTab({ scanning, progress, percent, error, onCancel, onBackToSetup }: Props) {
  return (
    <section className="gira-card space-y-4">
      <div className="flex items-center gap-2 text-sky-300">
        <Activity className="w-5 h-5" />
        <h2 className="font-semibold">Scan Progress</h2>
      </div>
      <p className="text-sm">{progress || 'No scan started yet.'}</p>
      {percent != null && (
        <div className="h-2 bg-slate-800 rounded">
          <div className="h-full bg-sky-500 rounded" style={{ width: `${percent}%` }} />
        </div>
      )}
      {error && (
        <div className="p-3 rounded border border-rose-700 bg-rose-950/30 text-rose-200 text-sm flex gap-2">
          <XCircle className="w-4 h-4 shrink-0" />
          {error}
        </div>
      )}
      {scanning ? (
        <button className="btn-secondary" onClick={onCancel}>
          Stop waiting
        </button>
      ) : (
        <button className="btn-secondary" onClick={onBackToSetup}>
          Back to Setup
        </button>
      )}
    </section>
  );
}
