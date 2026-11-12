import { AlertTriangle, CheckCircle2, Cpu, Database, FolderGit2, GitCommitHorizontal, KeyRound, Play, ShieldCheck } from 'lucide-react';

export type RepositoryState = {
  status: 'checking' | 'ready' | 'missing_token' | 'token_invalid' | 'offline' | 'wrong_backend' | 'invalid_config' | 'demo';
  workspacePath?: string; endpoint?: string; rootPath?: string; branch?: string | null;
  fullCommitHash?: string; shallow?: boolean; pilotModelEnabled?: boolean;
  configuration?: { exclusions?: string[]; max_files?: number; max_commits?: number; function_policy?: string };
  warnings?: Array<{ code?: string; message: string; file_path?: string | null; next_action?: string | null }>;
};

type Props = {
  workspace: string; revision: string; onRevision(value: string): void; onScan(): void;
  onToken(): void; scanning: boolean; repository: RepositoryState | null;
  resultFiles: number | null; resultWarnings: Array<{ code?: string; message: string; file_path?: string | null; next_action?: string | null }>;
};

const card = 'border border-[#2a3039] bg-[#14171c] p-4';
const heading = 'text-[11px] font-bold tracking-[0.08em] uppercase text-slate-300';
const label = 'text-[10px] uppercase tracking-widest text-slate-500';

function statusText(status: RepositoryState['status'] | undefined): string {
  switch (status) {
    case 'ready': return 'Đã kết nối';
    case 'missing_token': return 'Cần nhập token';
    case 'token_invalid': return 'Token không hợp lệ';
    case 'offline': return 'Không kết nối được BE';
    case 'wrong_backend': return 'Sai backend';
    case 'invalid_config': return 'Địa chỉ BE không hợp lệ';
    case 'demo': return 'Chế độ dữ liệu mẫu';
    default: return 'Đang kiểm tra';
  }
}

export function InspectorSetup({ workspace, revision, onRevision, onScan, onToken, scanning,
  repository, resultFiles, resultWarnings }: Props) {
  const root = repository?.rootPath || workspace;
  const parts = root.split(/[\\/]/).filter(Boolean);
  const name = parts.length ? parts[parts.length - 1] : 'Chưa mở Git root';
  const ready = repository?.status === 'ready';
  const warnings = [...(repository?.warnings ?? []), ...resultWarnings].filter((warning, index, all) =>
    all.findIndex(item => item.code === warning.code && item.file_path === warning.file_path) === index);

  return <div className="space-y-3 text-xs">
    <div className="grid gap-3 xl:grid-cols-[minmax(0,1.65fr)_minmax(300px,1fr)]">
      <div className="space-y-3">
        <section className={card}>
          <div className="mb-3 flex items-center justify-between gap-2"><h2 className={heading}>▣ 1. Local workspace target</h2>
            <span className={ready ? 'text-emerald-400 text-[10px]' : 'text-amber-300 text-[10px]'}>{statusText(repository?.status)}</span></div>
          <div className="space-y-2 bg-[#0e1013] p-3 font-mono">
            <div className="grid grid-cols-[120px_1fr] gap-3"><span className={label}>Repository</span><span className="text-slate-200 break-all">{name}</span></div>
            <div className="grid grid-cols-[120px_1fr] gap-3"><span className={label}>Workspace path</span><span className="text-slate-300 break-all">{workspace || 'Chưa mở'}</span></div>
            <div className="grid grid-cols-[120px_1fr] gap-3"><span className={label}>Backend root</span><span className="text-slate-300 break-all">{repository?.rootPath ?? 'Chưa xác minh'}</span></div>
          </div>
          {ready && repository.rootPath && workspace && repository.rootPath.toLowerCase().replace(/\\/g, '/') !== workspace.toLowerCase().replace(/\\/g, '/') &&
            <p className="mt-2 text-amber-300">Workspace và Git root của BE khác nhau. Mở đúng repository trước khi quét.</p>}
        </section>

        <section className={card}>
          <div className="mb-3 flex items-center justify-between gap-2"><h2 className={heading}>⌁ 2. Revision & commit target</h2>
            <span className="font-mono text-sky-400 text-[10px]">{repository?.fullCommitHash?.slice(0, 12) ?? 'Chưa xác minh'}</span></div>
          <label htmlFor="revision" className={label}>Branch, tag hoặc commit SHA</label>
          <div className="mt-1 flex items-center gap-2 border border-[#343b48] bg-[#0e1013] px-3 py-2">
            <GitCommitHorizontal className="h-4 w-4 text-sky-400 shrink-0" />
            <input id="revision" value={revision} onChange={event => onRevision(event.target.value)}
              className="w-full bg-transparent font-mono text-slate-100 outline-none" aria-label="Git revision" />
          </div>
          <div className="mt-3 space-y-1 bg-[#0e1013] p-3 font-mono">
            <p><span className="text-slate-500">Branch HEAD: </span>{repository?.branch ?? 'Detached hoặc chưa xác minh'}</p>
            <p className="break-all"><span className="text-slate-500">HEAD SHA: </span>{repository?.fullCommitHash ?? 'Chưa xác minh'}</p>
          </div>
        </section>

        {warnings.some(warning => warning.code === 'DIRTY_WORKING_TREE') && <section className="border-l-4 border-rose-400 bg-[#332b2c] p-4">
          <h3 className="font-bold text-rose-300 uppercase tracking-wider">⚠ Working tree có thay đổi chưa commit</h3>
          <p className="mt-2 leading-5 text-slate-200">Scan chỉ phân tích mã tại commit đã chọn. Các thay đổi chưa commit sẽ không nằm trong kết quả.</p>
        </section>}
      </div>

      <div className="space-y-3">
        <section className={card}>
          <div className="mb-3 flex items-center justify-between"><h2 className={heading}>▣ 3. Scan scope & pipeline</h2><span className="text-[10px] text-sky-400">LOCAL</span></div>
          <div className="space-y-2 bg-[#0e1013] p-3">
            <div className="flex justify-between gap-3"><span className="text-slate-400">Loại file</span><span className="font-mono">Python (*.py)</span></div>
            <div className="flex justify-between gap-3"><span className="text-slate-400">File trong báo cáo</span><span className="font-mono">{resultFiles == null ? 'Chưa quét' : resultFiles}</span></div>
            <div className="flex justify-between gap-3"><span className="text-slate-400">Giới hạn file</span><span className="font-mono">{repository?.configuration?.max_files ?? '—'}</span></div>
            <div className="flex justify-between gap-3"><span className="text-slate-400">Giới hạn commit</span><span className="font-mono">{repository?.configuration?.max_commits ?? '—'}</span></div>
            <div className="pt-1 text-slate-400">Thư mục loại trừ: <span className="font-mono text-slate-300">{repository?.configuration?.exclusions?.join(', ') ?? 'Chưa tải cấu hình'}</span></div>
          </div>
          <div className="mt-3 space-y-2">
            <div className="flex items-center justify-between border border-[#272d36] bg-[#1b1f25] px-3 py-2"><span className="flex items-center gap-2"><FolderGit2 className="h-4 w-4 text-sky-400" />Git history + Python AST</span><span className="text-[10px] text-slate-400">{ready ? 'SẴN SÀNG' : 'CHỜ BE'}</span></div>
            <div className="flex items-center justify-between border border-[#272d36] bg-[#1b1f25] px-3 py-2"><span className="flex items-center gap-2"><Cpu className="h-4 w-4 text-sky-400" />ML pilot</span><span className="text-[10px] text-amber-300">{repository?.pilotModelEnabled ? 'THỬ NGHIỆM' : 'CHƯA BẬT'}</span></div>
          </div>
        </section>
        <section className={card}>
          <button className="w-full bg-[#087dcc] px-4 py-3 font-bold uppercase tracking-wider text-white disabled:opacity-50"
            disabled={scanning || !workspace || !revision.trim()} onClick={onScan}><span className="inline-flex items-center gap-2"><Play className="h-4 w-4" />{scanning ? 'Đang quét…' : 'Scan repository'}</span></button>
          <p className="mt-2 text-[11px] leading-4 text-slate-400">BE quét Git blob ở commit đã chọn; không chạy mã của repository.</p>
        </section>
        <section className={card}>
          <div className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-sky-400" /><h3 className={heading}>Kết nối local</h3></div>
          <p className="mt-2 leading-5 text-slate-300">{repository?.endpoint ?? 'Chưa có địa chỉ BE'} · {statusText(repository?.status)}</p>
          <p className="text-slate-400">Token được giữ trong VS Code SecretStorage.</p>
          <button className="mt-3 inline-flex items-center gap-2 text-sky-300" onClick={onToken}><KeyRound className="h-4 w-4" />Nhập / đổi session token</button>
        </section>
      </div>
    </div>

    <section className={card}>
      <div className="mb-3 flex items-center justify-between"><h2 className={heading}>◈ 4. Diagnostic resilience & warnings</h2><span className="text-[10px] text-slate-500">{warnings.length} cảnh báo</span></div>
      {warnings.length ? <div className="grid gap-2 lg:grid-cols-2">{warnings.map((warning, index) => <div key={`${warning.code}:${warning.file_path}:${index}`} className="border border-[#353037] bg-[#211c20] p-3">
        <p className="flex items-center gap-2 font-mono text-rose-300"><AlertTriangle className="h-3 w-3" />{warning.code ?? 'WARNING'}</p>
        <p className="mt-1 text-slate-200">{warning.file_path ? `${warning.file_path}: ` : ''}{warning.message}</p>
        {warning.next_action && <p className="mt-2 text-slate-400">{warning.next_action}</p>}
      </div>)}</div> : <div className="flex items-center gap-2 text-slate-400"><CheckCircle2 className="h-4 w-4 text-emerald-500" />Chưa có cảnh báo từ BE hoặc kết quả quét.</div>}
      {repository?.shallow && <p className="mt-2 flex gap-2 text-amber-300"><Database className="h-4 w-4" />Repository là shallow clone; metric lịch sử có thể thiếu.</p>}
    </section>
  </div>;
}
