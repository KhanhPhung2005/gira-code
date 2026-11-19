import React, { useState, useMemo } from 'react';
import { 
  AlertOctagon, 
  AlertTriangle, 
  CheckCircle2, 
  Code2, 
  ExternalLink, 
  Eye, 
  FileCode2, 
  Filter, 
  Layers, 
  RefreshCw, 
  Search, 
  ShieldAlert, 
  SlidersHorizontal,
  XCircle,
  HelpCircle
} from 'lucide-react';

export interface FindingItem {
  rule_id: 'GIRA_SYNTAX_ERROR' | 'GIRA_COMPLEX_FUNCTION' | 'GIRA_UNREACHABLE_CODE' | 'GIRA_NESTED_TEST' | string;
  severity: 'error' | 'warning';
  start_line: number;
  end_line: number;
  message: string;
  source: string;
  confirmed_syntax_error?: boolean;
  qualified_name?: string;
  complexity?: number;
  threshold?: number;
  terminator_line?: number;
  path?: string;
}

export interface CodeWarningsViewProps {
  commitHash: string;
  revision: string;
  files: Array<{ path: string; function_count?: number | null }>;
  findingsByFile: Record<string, FindingItem[]>;
  loading: boolean;
  error?: string;
  threshold: number;
  onThresholdChange: (threshold: number) => void;
  onRefreshFile: (path: string, threshold: number) => void;
  onRefreshAll: (threshold: number) => void;
  onOpenFileInEditor: (path: string, line: number) => void;
  onFetchSource: (path: string) => void;
  sourceContent?: string;
  sourcePath?: string;
}

export const CodeWarningsView: React.FC<CodeWarningsViewProps> = ({
  commitHash,
  revision,
  files,
  findingsByFile,
  loading,
  error,
  threshold,
  onThresholdChange,
  onRefreshFile,
  onRefreshAll,
  onOpenFileInEditor,
  onFetchSource,
  sourceContent,
  sourcePath
}) => {
  const [selectedFilePath, setSelectedFilePath] = useState<string>('all');
  const [severityFilter, setSeverityFilter] = useState<'all' | 'error' | 'warning'>('all');
  const [ruleFilter, setRuleFilter] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [previewFinding, setPreviewFinding] = useState<FindingItem | null>(null);
  const [customThreshold, setCustomThreshold] = useState<number>(threshold);

  // Flatten all findings with their file path
  const allFindings = useMemo(() => {
    const list: FindingItem[] = [];
    Object.entries(findingsByFile).forEach(([filePath, items]) => {
      items.forEach(item => {
        list.push({ ...item, path: filePath });
      });
    });
    return list;
  }, [findingsByFile]);

  // Total findings count by category
  const counts = useMemo(() => {
    let syntax = 0;
    let unreachable = 0;
    let nestedTest = 0;
    let complex = 0;
    allFindings.forEach(f => {
      if (f.rule_id === 'GIRA_SYNTAX_ERROR') syntax++;
      else if (f.rule_id === 'GIRA_UNREACHABLE_CODE') unreachable++;
      else if (f.rule_id === 'GIRA_NESTED_TEST') nestedTest++;
      else if (f.rule_id === 'GIRA_COMPLEX_FUNCTION') complex++;
    });
    return {
      total: allFindings.length,
      syntax,
      unreachable,
      nestedTest,
      complex,
      errorCount: allFindings.filter(f => f.severity === 'error').length,
      warningCount: allFindings.filter(f => f.severity === 'warning').length,
    };
  }, [allFindings]);

  // Filtered findings list
  const filteredFindings = useMemo(() => {
    return allFindings.filter(f => {
      // Filter by selected file
      if (selectedFilePath !== 'all' && f.path !== selectedFilePath) return false;
      // Filter by severity
      if (severityFilter !== 'all' && f.severity !== severityFilter) return false;
      // Filter by rule
      if (ruleFilter !== 'all' && f.rule_id !== ruleFilter) return false;
      // Filter by search query
      if (searchTerm.trim()) {
        const query = searchTerm.toLowerCase();
        const matchPath = f.path?.toLowerCase().includes(query);
        const matchMsg = f.message.toLowerCase().includes(query);
        const matchRule = f.rule_id.toLowerCase().includes(query);
        const matchFunc = f.qualified_name?.toLowerCase().includes(query);
        if (!matchPath && !matchMsg && !matchRule && !matchFunc) return false;
      }
      return true;
    });
  }, [allFindings, selectedFilePath, severityFilter, ruleFilter, searchTerm]);

  // Handler when user applies a new complexity threshold
  const handleApplyThreshold = (e: React.FormEvent) => {
    e.preventDefault();
    if (customThreshold >= 1 && customThreshold <= 1000) {
      onThresholdChange(customThreshold);
      if (selectedFilePath === 'all') {
        onRefreshAll(customThreshold);
      } else {
        onRefreshFile(selectedFilePath, customThreshold);
      }
    }
  };

  // Preview code snippet handler
  const handlePreviewFinding = (finding: FindingItem) => {
    setPreviewFinding(finding);
    if (finding.path && finding.path !== sourcePath) {
      onFetchSource(finding.path);
    }
  };

  return (
    <div className="space-y-4">
      {/* 1. Header & Context */}
      <section className="gira-card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded bg-sky-500/10 border border-sky-500/20 text-sky-400">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white flex items-center gap-2">
                6. Code Warnings (Static Review Findings)
                <span className="badge badge-blue text-[10px]">Mục 6 · Webview Modules</span>
              </h2>
              <p className="text-xs text-slate-400">
                Phân tích tĩnh cây cú pháp AST tại commit snapshot <span className="font-mono text-sky-300">{commitHash ? commitHash.slice(0, 8) : revision}</span> · Không thực thi mã nguồn.
              </p>
            </div>
          </div>

          {/* Quick Actions */}
          <div className="flex items-center gap-2">
            <button
              onClick={() => onRefreshAll(threshold)}
              disabled={loading}
              className="btn-secondary text-xs flex items-center gap-1.5"
              title="Quét phân tích tất cả các file Python trong lần quét"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-sky-400' : ''}`} />
              <span>{loading ? 'Đang phân tích...' : 'Phân tích tất cả file'}</span>
            </button>
          </div>
        </div>

        {/* Complexity Threshold Control Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#212d3d] text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-slate-400 flex items-center gap-1">
              <SlidersHorizontal className="w-3.5 h-3.5 text-sky-400" />
              Ngưỡng McCabe CC cảnh báo:
            </span>
            <form onSubmit={handleApplyThreshold} className="flex items-center gap-1.5">
              <input
                type="number"
                min={1}
                max={1000}
                value={customThreshold}
                onChange={e => setCustomThreshold(parseInt(e.target.value) || 1)}
                className="w-16 px-2 py-0.5 bg-[#0d1520] border border-[#2b394d] rounded text-center font-mono text-sky-300 focus:outline-none focus:border-sky-500"
              />
              <button
                type="submit"
                disabled={loading || customThreshold === threshold}
                className="px-2 py-0.5 rounded bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white font-medium transition-colors"
              >
                Áp dụng
              </button>
            </form>
            <span className="text-slate-500 text-[11px]">(Mặc định 15 · Càng thấp càng bắt nhiều hàm phức tạp)</span>
          </div>

          <div className="text-[11px] text-slate-400 flex items-center gap-2">
            <span className="inline-block w-2 h-2 rounded-full bg-emerald-400"></span>
            <span>Bộ quy tắc: <strong>GIRA-Python-AST v1.0</strong></span>
          </div>
        </div>

        {error && (
          <div className="p-2.5 rounded bg-rose-950/40 border border-rose-800 text-rose-200 text-xs flex items-center gap-2">
            <XCircle className="w-4 h-4 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
        )}
      </section>

      {/* 2. KPI Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {/* Total Findings */}
        <div className="gira-card p-3 flex flex-col justify-between">
          <span className="text-xs text-slate-400 font-medium">Tổng cảnh báo</span>
          <div className="flex items-baseline justify-between mt-1">
            <span className="text-2xl font-bold text-white">{counts.total}</span>
            <span className="badge badge-blue text-[10px]">Findings</span>
          </div>
          <span className="text-[11px] text-slate-500 mt-1">Trên tất cả các file đã nạp</span>
        </div>

        {/* Syntax Errors */}
        <div className="gira-card p-3 flex flex-col justify-between border-rose-900/30 bg-rose-950/10">
          <div className="flex items-center justify-between text-xs text-rose-300 font-medium">
            <span>Lỗi cú pháp</span>
            <AlertOctagon className="w-3.5 h-3.5 text-rose-400" />
          </div>
          <div className="flex items-baseline justify-between mt-1">
            <span className="text-2xl font-bold text-rose-400">{counts.syntax}</span>
            <span className="badge badge-red text-[10px]">Error</span>
          </div>
          <span className="text-[11px] text-slate-500 mt-1">GIRA_SYNTAX_ERROR</span>
        </div>

        {/* High Complexity */}
        <div className="gira-card p-3 flex flex-col justify-between border-amber-900/30 bg-amber-950/10">
          <div className="flex items-center justify-between text-xs text-amber-300 font-medium">
            <span>Độ phức tạp cao</span>
            <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
          </div>
          <div className="flex items-baseline justify-between mt-1">
            <span className="text-2xl font-bold text-amber-400">{counts.complex}</span>
            <span className="badge badge-yellow text-[10px]">CC &ge; {threshold}</span>
          </div>
          <span className="text-[11px] text-slate-500 mt-1">GIRA_COMPLEX_FUNCTION</span>
        </div>

        {/* Unreachable Code */}
        <div className="gira-card p-3 flex flex-col justify-between border-amber-900/30 bg-amber-950/10">
          <div className="flex items-center justify-between text-xs text-amber-300 font-medium">
            <span>Code không thể chạy</span>
            <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
          </div>
          <div className="flex items-baseline justify-between mt-1">
            <span className="text-2xl font-bold text-amber-300">{counts.unreachable}</span>
            <span className="badge badge-yellow text-[10px]">Dead Code</span>
          </div>
          <span className="text-[11px] text-slate-500 mt-1">GIRA_UNREACHABLE_CODE</span>
        </div>

        {/* Nested Tests */}
        <div className="gira-card p-3 flex flex-col justify-between border-amber-900/30 bg-amber-950/10">
          <div className="flex items-center justify-between text-xs text-amber-300 font-medium">
            <span>Hàm test lồng nhau</span>
            <HelpCircle className="w-3.5 h-3.5 text-amber-400" />
          </div>
          <div className="flex items-baseline justify-between mt-1">
            <span className="text-2xl font-bold text-amber-300">{counts.nestedTest}</span>
            <span className="badge badge-yellow text-[10px]">Pytest Hint</span>
          </div>
          <span className="text-[11px] text-slate-500 mt-1">GIRA_NESTED_TEST</span>
        </div>
      </div>

      {/* 3. Toolbar: File Filter & Search */}
      <section className="gira-card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* File Picker */}
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-400 font-medium">Chọn File:</span>
            <select
              value={selectedFilePath}
              onChange={e => {
                const val = e.target.value;
                setSelectedFilePath(val);
                if (val !== 'all' && !findingsByFile[val]) {
                  onRefreshFile(val, threshold);
                }
              }}
              className="px-2.5 py-1 bg-[#0d1520] border border-[#2b394d] rounded text-xs text-white focus:outline-none focus:border-sky-500 font-mono"
            >
              <option value="all">📁 Tất cả các file ({files.length} file Python)</option>
              {files.map(f => (
                <option key={f.path} value={f.path}>
                  {f.path} {findingsByFile[f.path] ? `(${findingsByFile[f.path].length} cảnh báo)` : ''}
                </option>
              ))}
            </select>
          </div>

          {/* Search Box */}
          <div className="relative min-w-[240px]">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Tìm theo file, tên hàm, mã lỗi..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="w-full pl-8 pr-3 py-1 bg-[#0d1520] border border-[#2b394d] rounded text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
            />
          </div>
        </div>

        {/* Filter Chips */}
        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[#212d3d] text-xs">
          <span className="text-slate-400 text-[11px] mr-1 flex items-center gap-1">
            <Filter className="w-3 h-3" /> Lọc:
          </span>

          {/* Severity Filters */}
          <button
            onClick={() => { setSeverityFilter('all'); setRuleFilter('all'); }}
            className={`px-2 py-0.5 rounded text-xs transition-colors ${severityFilter === 'all' && ruleFilter === 'all' ? 'bg-sky-600 text-white font-medium' : 'bg-[#172231] text-slate-300 hover:bg-[#212d3d]'}`}
          >
            Tất cả ({counts.total})
          </button>
          <button
            onClick={() => { setSeverityFilter('error'); setRuleFilter('all'); }}
            className={`px-2 py-0.5 rounded text-xs transition-colors ${severityFilter === 'error' ? 'bg-rose-600 text-white font-medium' : 'bg-[#172231] text-rose-300 hover:bg-[#212d3d]'}`}
          >
            Lỗi Cú Pháp ({counts.errorCount})
          </button>
          <button
            onClick={() => { setSeverityFilter('warning'); setRuleFilter('all'); }}
            className={`px-2 py-0.5 rounded text-xs transition-colors ${severityFilter === 'warning' && ruleFilter === 'all' ? 'bg-amber-600 text-white font-medium' : 'bg-[#172231] text-amber-300 hover:bg-[#212d3d]'}`}
          >
            Cảnh Báo ({counts.warningCount})
          </button>

          <span className="text-slate-600 mx-1">|</span>

          {/* Rule Specific Filters */}
          <button
            onClick={() => setRuleFilter(ruleFilter === 'GIRA_COMPLEX_FUNCTION' ? 'all' : 'GIRA_COMPLEX_FUNCTION')}
            className={`px-2 py-0.5 rounded text-xs transition-colors ${ruleFilter === 'GIRA_COMPLEX_FUNCTION' ? 'bg-amber-600 text-white font-medium' : 'bg-[#172231] text-slate-300 hover:bg-[#212d3d]'}`}
          >
            Độ Phức Tạp ({counts.complex})
          </button>
          <button
            onClick={() => setRuleFilter(ruleFilter === 'GIRA_UNREACHABLE_CODE' ? 'all' : 'GIRA_UNREACHABLE_CODE')}
            className={`px-2 py-0.5 rounded text-xs transition-colors ${ruleFilter === 'GIRA_UNREACHABLE_CODE' ? 'bg-amber-600 text-white font-medium' : 'bg-[#172231] text-slate-300 hover:bg-[#212d3d]'}`}
          >
            Dead Code ({counts.unreachable})
          </button>
          <button
            onClick={() => setRuleFilter(ruleFilter === 'GIRA_NESTED_TEST' ? 'all' : 'GIRA_NESTED_TEST')}
            className={`px-2 py-0.5 rounded text-xs transition-colors ${ruleFilter === 'GIRA_NESTED_TEST' ? 'bg-amber-600 text-white font-medium' : 'bg-[#172231] text-slate-300 hover:bg-[#212d3d]'}`}
          >
            Nested Tests ({counts.nestedTest})
          </button>
        </div>
      </section>

      {/* 4. Findings Data Table */}
      <section className="gira-card overflow-x-auto space-y-2">
        <div className="flex items-center justify-between pb-1">
          <h3 className="font-semibold text-white flex items-center gap-2">
            <FileCode2 className="w-4 h-4 text-sky-400" />
            Danh Sách Cảnh Báo ({filteredFindings.length} mục)
          </h3>
          <span className="text-[11px] text-slate-400">
            Click <strong>"Mở Editor"</strong> để mở vị trí vi phạm trên trình soạn thảo VS Code
          </span>
        </div>

        {filteredFindings.length > 0 ? (
          <table className="gira-table w-full text-xs">
            <thead>
              <tr>
                <th className="w-24">Mức Độ</th>
                <th className="w-44">Quy Tắc (Rule)</th>
                <th className="w-56">Vị Trí (File & Dòng)</th>
                <th>Mô Tả Cảnh Báo</th>
                <th className="w-36 text-right">Thao Tác</th>
              </tr>
            </thead>
            <tbody>
              {filteredFindings.map((finding, idx) => {
                const isError = finding.severity === 'error';
                return (
                  <tr 
                    key={`${finding.path}:${finding.rule_id}:${finding.start_line}:${idx}`}
                    className="hover:bg-[#172231]/70 transition-colors"
                  >
                    {/* Severity Badge */}
                    <td>
                      {isError ? (
                        <span className="badge badge-red flex items-center gap-1 font-semibold">
                          <AlertOctagon className="w-3 h-3 shrink-0" />
                          ERROR
                        </span>
                      ) : (
                        <span className="badge badge-yellow flex items-center gap-1 font-semibold">
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                          WARNING
                        </span>
                      )}
                    </td>

                    {/* Rule ID */}
                    <td className="font-mono text-xs">
                      <span className={isError ? 'text-rose-300' : 'text-amber-300'}>
                        {finding.rule_id}
                      </span>
                    </td>

                    {/* File & Lines */}
                    <td className="font-mono text-xs">
                      <div className="text-sky-300 truncate max-w-[210px]" title={finding.path}>
                        {finding.path}
                      </div>
                      <div className="text-slate-400 text-[11px]">
                        Dòng: <strong>{finding.start_line}</strong>
                        {finding.end_line !== finding.start_line ? ` – ${finding.end_line}` : ''}
                      </div>
                    </td>

                    {/* Message Details */}
                    <td className="text-slate-300 leading-relaxed">
                      <div>{finding.message}</div>
                      {finding.complexity != null && (
                        <div className="text-[11px] text-amber-400 mt-0.5">
                          McCabe CC: <strong>{finding.complexity}</strong> (Ngưỡng: &ge; {finding.threshold})
                        </div>
                      )}
                    </td>

                    {/* Action Buttons */}
                    <td className="text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1.5">
                        {/* Preview code snippet button */}
                        <button
                          onClick={() => handlePreviewFinding(finding)}
                          className="px-2 py-1 rounded bg-[#172231] hover:bg-[#212d3d] text-slate-300 text-xs flex items-center gap-1 transition-colors"
                          title="Xem trích đoạn mã nguồn tại vị trí này"
                        >
                          <Eye className="w-3 h-3 text-sky-400" />
                          <span>Xem</span>
                        </button>

                        {/* Open in native VS Code editor with decorations */}
                        <button
                          onClick={() => finding.path && onOpenFileInEditor(finding.path, finding.start_line)}
                          className="px-2.5 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium flex items-center gap-1 transition-colors shadow-sm"
                          title="Mở file trên trình soạn thảo VS Code tại dòng vi phạm"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>Mở Editor</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <div className="py-8 text-center text-slate-400 space-y-2">
            <CheckCircle2 className="w-8 h-8 mx-auto text-emerald-400 opacity-80" />
            <p className="text-sm font-medium text-slate-300">
              {allFindings.length === 0
                ? 'Chưa có dữ liệu cảnh báo. Hãy bấm nút "Phân tích tất cả file" phía trên để nạp cảnh báo.'
                : 'Không tìm thấy cảnh báo nào phù hợp với bộ lọc hiện tại.'}
            </p>
            {allFindings.length === 0 && (
              <button
                onClick={() => onRefreshAll(threshold)}
                className="btn-secondary text-xs mt-2"
              >
                Kích hoạt phân tích ngay
              </button>
            )}
          </div>
        )}
      </section>

      {/* 5. Code Snippet Preview (Khi người dùng click Xem) */}
      {previewFinding && (
        <section className="gira-card space-y-2 border-sky-900/40 bg-[#0d1520]">
          <div className="flex items-center justify-between border-b border-[#212d3d] pb-2">
            <div className="flex items-center gap-2">
              <Code2 className="w-4 h-4 text-sky-400" />
              <span className="font-semibold text-white">Xem trước mã nguồn:</span>
              <span className="font-mono text-sky-300 text-xs">{previewFinding.path}</span>
              <span className="text-slate-400 text-xs">
                (Dòng {previewFinding.start_line} – {previewFinding.end_line})
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => previewFinding.path && onOpenFileInEditor(previewFinding.path, previewFinding.start_line)}
                className="text-xs text-sky-300 hover:underline flex items-center gap-1"
              >
                <ExternalLink className="w-3 h-3" /> Mở toàn bộ file trên VS Code
              </button>
              <button
                onClick={() => setPreviewFinding(null)}
                className="text-xs text-slate-400 hover:text-white px-1.5 py-0.5 rounded bg-slate-800"
              >
                ✕ Đóng
              </button>
            </div>
          </div>

          <div className="p-2 rounded bg-amber-950/20 border border-amber-900/30 text-xs text-amber-200 flex items-center gap-2">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-400" />
            <span><strong>[{previewFinding.rule_id}]:</strong> {previewFinding.message}</span>
          </div>

          {sourceContent && sourcePath === previewFinding.path ? (
            <pre className="text-xs leading-5 overflow-auto max-h-[380px] bg-slate-950 p-3 rounded font-mono border border-[#212d3d]">
              <code>
                {sourceContent.split('\n').map((line, idx) => {
                  const lineNum = idx + 1;
                  const isHighlighted = lineNum >= previewFinding.start_line && lineNum <= previewFinding.end_line;
                  const isError = previewFinding.severity === 'error';
                  return (
                    <div
                      key={lineNum}
                      className={`flex ${isHighlighted ? (isError ? 'bg-rose-950/50 text-rose-200' : 'bg-amber-950/50 text-amber-200') : 'text-slate-300'}`}
                    >
                      <span className={`w-12 text-right pr-4 select-none ${isHighlighted ? (isError ? 'text-rose-400 font-bold' : 'text-amber-400 font-bold') : 'text-slate-600'}`}>
                        {lineNum}
                      </span>
                      <span className="whitespace-pre">{line}</span>
                    </div>
                  );
                })}
              </code>
            </pre>
          ) : (
            <div className="py-6 text-center text-slate-500 text-xs">
              Đang tải nội dung mã nguồn snapshot...
            </div>
          )}
        </section>
      )}
    </div>
  );
};
