import React from 'react';
import { 
  Download, 
  GitBranch, 
  GitCommit, 
  Users, 
  FileCode, 
  AlertTriangle, 
  Info, 
  CheckCircle2, 
  TrendingUp, 
  Layers
} from 'lucide-react';
import { ScanResult, FileMetric } from '../services/api';

interface Sprint1ReportProps {
  result: ScanResult;
  onNewScan: () => void;
}

export const AnalysisReportView: React.FC<Sprint1ReportProps> = ({
  result,
  onNewScan
}) => {
  // Sắp xếp các file theo Churn giảm dần (Chỉ số rủi ro biến động chính của Sprint 1)
  const sortedFiles = [...result.files].sort((a, b) => b.churn - a.churn);

  const totalAdded = result.files.reduce((acc, f) => acc + f.added_lines, 0);
  const totalDeleted = result.files.reduce((acc, f) => acc + f.deleted_lines, 0);
  const totalChurn = result.files.reduce((acc, f) => acc + f.churn, 0);

  // Xuất file CSV chuẩn yêu cầu FR-11 cho Sprint 1
  const handleExportCSV = () => {
    const headers = [
      "file_path", 
      "added_lines", 
      "deleted_lines", 
      "churn", 
      "touching_commits", 
      "contributor_count",
      "revision",
      "full_commit_hash",
      "engine_mode"
    ];
    
    const rows = sortedFiles.map(f => [
      `"${f.path}"`,
      f.added_lines,
      f.deleted_lines,
      f.churn,
      f.touching_commits,
      f.contributor_count,
      `"${result.revision}"`,
      `"${result.full_commit_hash}"`,
      `"git-metrics-prototype-s1"`
    ]);

    const csvContent = "data:text/csv;charset=utf-8," 
      + [headers.join(","), ...rows.map(e => e.join(","))].join("\n");
    
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `gira_sprint1_metrics_${result.full_commit_hash.slice(0, 7)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Header Sprint 1 Báo cáo */}
      <div className="gira-card">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-800">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="badge badge-green">
                <CheckCircle2 className="w-3 h-3" /> Sprint 1 Completed
              </span>
              <span className="text-xs font-mono text-sky-400 bg-sky-950/60 px-2 py-0.5 rounded border border-sky-800/50">
                rev: {result.revision} ({result.full_commit_hash.slice(0, 7)})
              </span>
            </div>
            <h1 className="text-xl font-bold text-white mt-2">
              Git History Metrics Report
            </h1>
            <p className="text-xs text-slate-400 mt-1 font-mono">
              Schema: {result.result_schema_version} • Engine: git-metrics-prototype • Scanned: {result.files.length} Python Files
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <button 
              onClick={handleExportCSV}
              className="btn-primary text-xs"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV (FR-11)</span>
            </button>
            <button 
              onClick={onNewScan}
              className="btn-secondary text-xs"
            >
              Scan Again
            </button>
          </div>
        </div>

        {/* 3 Thẻ thống kê tổng quan của Sprint 1 */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4">
          <div className="p-3 bg-slate-900/80 rounded-lg border border-slate-800">
            <span className="text-[11px] text-slate-400 font-medium block">Tổng dòng biến động (Churn)</span>
            <span className="text-xl font-bold text-sky-400 font-mono mt-0.5 block flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-sky-400" />
              {totalChurn.toLocaleString()} dòng
            </span>
            <span className="text-[10px] text-slate-500 font-mono mt-1 block">
              +{totalAdded} thêm / -{totalDeleted} xóa
            </span>
          </div>

          <div className="p-3 bg-slate-900/80 rounded-lg border border-slate-800">
            <span className="text-[11px] text-slate-400 font-medium block">Số File Python phân tích</span>
            <span className="text-xl font-bold text-white font-mono mt-0.5 block flex items-center gap-2">
              <FileCode className="w-4 h-4 text-emerald-400" />
              {result.files.length} files
            </span>
            <span className="text-[10px] text-slate-500 font-mono mt-1 block">
              Không tính file test/unsupported
            </span>
          </div>

          <div className="p-3 bg-slate-900/80 rounded-lg border border-slate-800">
            <span className="text-[11px] text-slate-400 font-medium block">Commit Hash (Pinned SHA)</span>
            <span className="text-xs font-bold text-slate-300 font-mono mt-1 block truncate">
              {result.full_commit_hash}
            </span>
            <span className="text-[10px] text-emerald-400 font-mono mt-1 block">
              ✓ Immutable Snapshot
            </span>
          </div>
        </div>

        {/* Chú thích phạm vi Sprint 1 minh bạch theo NFR-06 */}
        <div className="mt-4 p-3 bg-sky-950/20 rounded-lg border border-sky-800/40 flex items-start gap-2.5 text-xs text-slate-300">
          <Info className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <strong className="text-sky-300 font-semibold block">Phạm vi Sprint 1 (Git History Mining Prototype):</strong>
            <p className="text-[11px] text-slate-300 leading-relaxed">
              Dữ liệu hiển thị bên dưới là các chỉ số Git thật 100% được trích xuất trực tiếp từ Backend của Dương. Theo đúng kế hoạch đồ án, 
              <strong> Mô hình ML dự đoán rủi ro (Sprint 3)</strong> và <strong> Phân tích hàm & AST (Sprint 4)</strong> sẽ được tích hợp ở các sprint tiếp theo.
            </p>
          </div>
        </div>

        {/* Cảnh báo Dirty Working Tree nếu có */}
        {result.warnings && result.warnings.length > 0 && (
          <div className="mt-3 p-3 bg-amber-950/20 rounded-lg border border-amber-600/30 flex items-start gap-2.5 text-xs text-amber-200">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold text-amber-300 block">Cảnh báo: {result.warnings[0].code}</span>
              <p className="text-[11px] text-amber-200/90 mt-0.5">{result.warnings[0].message}</p>
            </div>
          </div>
        )}
      </div>

      {/* Bảng xếp hạng File theo Git Churn (Sprint 1 Baseline) */}
      <div className="gira-card">
        <div className="flex items-center justify-between pb-3 border-b border-slate-800 mb-4">
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-200 flex items-center gap-2">
              <Layers className="w-4 h-4 text-sky-400" />
              Bảng xếp hạng File theo mức độ biến động (Code Churn)
            </h2>
            <span className="text-[11px] text-slate-400">
              Chỉ số nền tảng của Sprint 1 theo nghiên cứu của Nagappan & Ball (ICSE 2005)
            </span>
          </div>
          <span className="badge badge-blue">Sprint 1 Real Data</span>
        </div>

        <div className="overflow-x-auto">
          <table className="gira-table">
            <thead>
              <tr>
                <th className="w-10">#</th>
                <th>Đường dẫn File (Path)</th>
                <th className="text-right">Dòng thêm (+)</th>
                <th className="text-right">Dòng xóa (-)</th>
                <th className="text-right">Độ biến động (Churn)</th>
                <th className="text-center">Số Commits</th>
                <th className="text-center">Số Tác giả</th>
              </tr>
            </thead>
            <tbody>
              {sortedFiles.map((file, idx) => (
                <tr key={file.path}>
                  <td className="font-mono text-slate-500">{idx + 1}</td>
                  <td>
                    <span className="font-mono font-medium text-slate-200 text-xs block">
                      {file.path}
                    </span>
                  </td>
                  <td className="text-right font-mono text-emerald-400 text-xs font-semibold">
                    +{file.added_lines.toLocaleString()}
                  </td>
                  <td className="text-right font-mono text-rose-400 text-xs font-semibold">
                    -{file.deleted_lines.toLocaleString()}
                  </td>
                  <td className="text-right font-mono text-sky-300 text-xs font-bold bg-sky-950/20 px-2 py-1 rounded">
                    {file.churn.toLocaleString()}
                  </td>
                  <td className="text-center font-mono text-slate-300 text-xs">
                    {file.touching_commits}
                  </td>
                  <td className="text-center font-mono text-slate-300 text-xs">
                    {file.contributor_count}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
