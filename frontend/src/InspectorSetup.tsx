import { useRef } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Database,
  FolderGit2,
  FolderOpen,
  GitCommitHorizontal,
  Globe,
  KeyRound,
  Play,
  RotateCcw,
  ShieldCheck
} from 'lucide-react';

export type RepositoryState = {
  status:
    | 'checking'
    | 'ready'
    | 'missing_token'
    | 'token_invalid'
    | 'offline'
    | 'wrong_backend'
    | 'invalid_config'
    | 'demo';
  workspacePath?: string;
  endpoint?: string;
  rootPath?: string;
  branch?: string | null;
  fullCommitHash?: string;
  shallow?: boolean;
  pilotModelEnabled?: boolean;
  configuration?: {
    exclusions?: string[];
    max_files?: number;
    max_commits?: number;
    function_policy?: string;
  };
  warnings?: Array<{
    code?: string;
    message: string;
    file_path?: string | null;
    next_action?: string | null;
  }>;
};

type Props = {
  workspace: string;
  onWorkspace?(value: string): void;
  revision: string;
  onRevision(value: string): void;
  githubUrl?: string;
  onGithubUrl?(value: string): void;
  onScan(): void;
  onToken(): void;
  scanning: boolean;
  repository: RepositoryState | null;
  resultFiles: number | null;
  resultWarnings: Array<{
    code?: string;
    message: string;
    file_path?: string | null;
    next_action?: string | null;
  }>;
};

const card = 'border border-[#1e2634] bg-[#0c0f17] p-5 rounded-lg';
const heading = 'text-[11px] font-bold tracking-[0.08em] uppercase text-slate-300 font-sans';
const label = 'text-[11px] font-semibold uppercase tracking-wider text-slate-400 font-sans';

export function statusText(status: RepositoryState['status'] | undefined): string {
  switch (status) {
    case 'ready':
      return 'Connected';
    case 'missing_token':
      return 'Session Token Required';
    case 'token_invalid':
      return 'Invalid Token';
    case 'offline':
      return 'Backend Offline';
    case 'wrong_backend':
      return 'Wrong Backend';
    case 'invalid_config':
      return 'Invalid Backend Endpoint';
    case 'demo':
      return 'Demo Mode';
    default:
      return 'Checking Connection...';
  }
}

export function InspectorSetup({
  workspace,
  onWorkspace,
  revision,
  onRevision,
  githubUrl = '',
  onGithubUrl,
  onScan,
  onToken,
  scanning,
  repository,
  resultFiles,
  resultWarnings
}: Props) {
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  const root = repository?.rootPath || workspace;
  const parts = root.split(/[\\/]/).filter(Boolean);
  const name = parts.length ? parts[parts.length - 1] : 'No Git Root Opened';
  const ready = repository?.status === 'ready';

  const warnings = [...(repository?.warnings ?? []), ...resultWarnings].filter(
    (warning, index, all) =>
      all.findIndex(
        item => item.code === warning.code && item.file_path === warning.file_path
      ) === index
  );

  const handleFolderChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      const first = files[0];
      const fullPath = (first as any).path;
      if (fullPath) {
        const normalized = fullPath.replace(/\\/g, '/');
        const dir = normalized.substring(0, normalized.lastIndexOf('/'));
        onWorkspace?.(dir.replace(/\//g, '\\'));
      } else if (first.webkitRelativePath) {
        const topDir = first.webkitRelativePath.split('/')[0];
        if (topDir && onWorkspace) {
          onWorkspace(topDir);
        }
      }
    }
  };

  /**
   * Xử lý thông minh khi người dùng dán link GitHub (Auto URL Parser)
   * Nếu người dùng dán link có nhánh: https://github.com/owner/repo/tree/main
   * Regex sẽ tự động tách link gốc vào ô GitHub và điền chữ 'main' vào ô Revision.
   */
  const handleGithubUrlChange = (value: string) => {
    const trimmed = value.trim();
    const treeMatch = trimmed.match(/^(https:\/\/github\.com\/[^/]+\/[^/]+)\/tree\/(.+)$/);
    if (treeMatch) {
      onGithubUrl?.(treeMatch[1]);
      onRevision(treeMatch[2]);
    } else {
      onGithubUrl?.(value);
    }
  };

  /**
   * Kiểm tra xem đường dẫn Workspace người dùng nhập có bị lệch với thư mục Backend đang trỏ tới không
   * Lưu ý: Nếu đang quét GitHub URL hoặc ô Workspace đang để trống thì không kích hoạt cảnh báo này.
   */
  const isLocalMismatch =
    !githubUrl.trim() &&
    ready &&
    !!repository?.rootPath &&
    !!workspace &&
    repository.rootPath.toLowerCase().replace(/\\/g, '/') !==
      workspace.toLowerCase().replace(/\\/g, '/');

  const canScan = !scanning && (!!githubUrl.trim() || !!workspace.trim() || ready);

  return (
    <div className="space-y-4 text-xs font-sans">
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.65fr)_minmax(320px,1fr)]">
        <div className="space-y-4">

          {/* ====================================================================
              KHỐI 1: LOCAL WORKSPACE TARGET (CẤU HÌNH THƯ MỤC NGUỒN CỤC BỘ)
              ==================================================================== */}
          <section className={card}>
            <div className="mb-3.5 flex items-center justify-between gap-2">
              <h2 className={heading}>▣ 1. Local workspace target</h2>
              {}
              <span
                className={ready ? 'text-emerald-400 text-xs font-semibold' : 'text-amber-300 text-xs font-semibold'}
              >
                {statusText(repository?.status)}
              </span>
            </div>

            <div className="space-y-3 bg-[#05070a] p-4 font-mono rounded-md border border-[#18202d]">
              {}
              <div className="grid grid-cols-[130px_1fr] gap-3 items-center">
                <span className={label}>Repository</span>
                <span className="text-slate-100 break-all font-semibold text-sm">{name}</span>
              </div>

              {}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className={label}>Workspace path</span>
                  <div className="flex items-center gap-2">
                    {}
                    {isLocalMismatch && onWorkspace && (
                      <button
                        type="button"
                        onClick={() => repository?.rootPath && onWorkspace(repository.rootPath)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-amber-300 hover:text-amber-200 bg-[#261f14] hover:bg-[#332a1b] border border-amber-500/30 rounded cursor-pointer transition-colors"
                        title="Reset workspace path to match Backend root"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Sync with BE</span>
                      </button>
                    )}
                    {}
                    {onWorkspace && (
                      <button
                        type="button"
                        onClick={() => folderInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-300 hover:text-sky-200 bg-[#121927] hover:bg-[#1a253a] border border-sky-500/40 rounded cursor-pointer transition-colors shadow-sm"
                        title="Choose source directory on your local machine"
                      >
                        <FolderOpen className="h-4 w-4" />
                        <span>Choose folder...</span>
                      </button>
                    )}
                  </div>
                </div>

                {}
                <input
                  type="file"
                  ref={folderInputRef}
                  onChange={handleFolderChange}
                  className="hidden"
                  {...({ webkitdirectory: '', directory: '' } as any)}
                />

                {}
                <div className="flex items-center gap-2.5 border border-[#2a3547] bg-[#000000] px-3.5 py-2.5 rounded-md focus-within:border-sky-500 transition-colors">
                  <FolderGit2 className="h-4.5 w-4.5 text-sky-400 shrink-0" />
                  <input
                    value={workspace}
                    onChange={e => onWorkspace?.(e.target.value)}
                    placeholder="Click 'Choose folder...' or enter directory path..."
                    className="w-full bg-transparent font-mono text-slate-100 text-sm outline-none placeholder:text-slate-600"
                    aria-label="Workspace folder path"
                  />
                  {}
                  {workspace && (
                    <button
                      type="button"
                      onClick={() => onWorkspace?.('')}
                      className="text-slate-500 hover:text-slate-300 text-xs px-1 cursor-pointer font-bold"
                      title="Clear folder path"
                    >
                      ✕
                    </button>
                  )}
                </div>
              </div>

              {}
              <div className="grid grid-cols-[130px_1fr] gap-3 items-center pt-2 border-t border-[#18202d]">
                <span className={label}>Backend root</span>
                <span className="text-slate-300 break-all text-xs">{repository?.rootPath ?? 'Unverified'}</span>
              </div>
            </div>

            {}
            {isLocalMismatch && (
              <p className="mt-2.5 text-amber-300 leading-relaxed font-sans text-xs">
                ⚠ Workspace path differs from Backend Git root. Click <b>Sync with BE</b> or open the matching repository before scanning.
              </p>
            )}
            {}
            {githubUrl.trim() && (
              <p className="mt-2.5 text-sky-400 leading-relaxed font-sans text-xs">
                ✓ GitHub scan mode active (Public Repo). Backend will clone and analyze this remote repository.
              </p>
            )}
          </section>

          {/* ====================================================================
              KHỐI 2: REVISION & GIT TARGET (CẤU HÌNH NHÁNH/COMMIT & LINK GITHUB)
              ==================================================================== */}
          <section className={card}>
            <div className="mb-3.5 flex items-center justify-between gap-2">
              <h2 className={heading}>⤹ 2. Revision & Git target</h2>
              {}
              <span className="font-mono text-sky-400 text-xs font-semibold">
                {repository?.fullCommitHash?.slice(0, 12) ?? 'Unverified'}
              </span>
            </div>

            <div className="space-y-3.5">
              {}
              <div>
                <label htmlFor="revision" className={label}>
                  Branch, tag or commit SHA
                </label>
                <div className="mt-1.5 flex items-center gap-2.5 border border-[#2a3547] bg-[#000000] px-3.5 py-2.5 rounded-md focus-within:border-sky-500 transition-colors">
                  <GitCommitHorizontal className="h-4.5 w-4.5 text-sky-400 shrink-0" />
                  <input
                    id="revision"
                    value={revision}
                    onChange={event => onRevision(event.target.value)}
                    placeholder="HEAD, main, master or commit SHA..."
                    className="w-full bg-transparent font-mono text-slate-100 text-sm outline-none"
                    aria-label="Git revision"
                  />
                </div>
              </div>

              {}
              {onGithubUrl && (
                <div>
                  <label htmlFor="github-url" className={label}>
                    Or scan directly from GitHub URL (Public Repository)
                  </label>
                  <div className="mt-1.5 flex items-center gap-2.5 border border-[#2a3547] bg-[#000000] px-3.5 py-2.5 rounded-md focus-within:border-emerald-500 transition-colors">
                    <Globe className="h-4.5 w-4.5 text-emerald-400 shrink-0" />
                    <input
                      id="github-url"
                      value={githubUrl}
                      onChange={event => handleGithubUrlChange(event.target.value)}
                      placeholder="https://github.com/owner/repository (leave empty for local scan)"
                      className="w-full bg-transparent font-mono text-slate-100 text-sm outline-none placeholder:text-slate-600"
                      aria-label="GitHub repository URL"
                    />
                    {githubUrl && (
                      <button
                        type="button"
                        onClick={() => onGithubUrl?.('')}
                        className="text-slate-500 hover:text-slate-300 text-xs px-1 cursor-pointer font-bold"
                        title="Clear GitHub URL to return to local scan mode"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                </div>
              )}

              {}
              <div className="mt-2 space-y-1.5 bg-[#05070a] p-3.5 font-mono rounded-md border border-[#18202d]">
                <p>
                  <span className="text-slate-500">Branch HEAD: </span>
                  <span className="text-slate-200 font-semibold">{repository?.branch ?? 'Detached or unverified'}</span>
                </p>
                <p className="break-all">
                  <span className="text-slate-500">HEAD SHA: </span>
                  <span className="text-slate-300">{repository?.fullCommitHash ?? 'Unverified'}</span>
                </p>
              </div>
            </div>
          </section>

          {}
          {warnings.some(warning => warning.code === 'DIRTY_WORKING_TREE') && (
            <section className="border-l-4 border-rose-400 bg-[#2b171a] p-4 rounded-r-md">
              <h3 className="font-bold text-rose-300 uppercase tracking-wider text-xs">
                ⚠ Working tree has uncommitted changes
              </h3>
              <p className="mt-1.5 leading-relaxed text-slate-200 text-xs">
                Scan only analyzes the selected commit snapshot. Uncommitted local changes are not included in results.
              </p>
            </section>
          )}
        </div>

        {/* ====================================================================
            KHỐI 3: SCAN SCOPE & PIPELINE (PHẠM VI & NÚT KÍCH HOẠT QUÉT)
            ==================================================================== */}
        <div className="space-y-4">
          <section className={card}>
            <div className="mb-3.5 flex items-center justify-between">
              <h2 className={heading}>▣ 3. Scan scope & pipeline</h2>
              <span className="text-[10px] text-sky-400 font-bold uppercase tracking-wider">
                {githubUrl.trim() ? 'REMOTE GITHUB' : 'LOCAL'}
              </span>
            </div>

            {}
            <div className="space-y-2.5 bg-[#05070a] p-3.5 rounded-md border border-[#18202d]">
              <div className="flex justify-between gap-3">
                <span className="text-slate-400">File Type</span>
                <span className="font-mono text-slate-200 font-semibold">Python (*.py)</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-400">Files in Report</span>
                <span className="font-mono text-slate-200">
                  {resultFiles == null ? 'Not scanned yet' : `${resultFiles} files`}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-400">File Limit</span>
                <span className="font-mono text-slate-200">
                  {repository?.configuration?.max_files ?? '—'}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-400">Commit Limit</span>
                <span className="font-mono text-slate-200">
                  {repository?.configuration?.max_commits ?? '—'}
                </span>
              </div>
              <div className="pt-1.5 border-t border-[#18202d] text-slate-400 text-xs">
                Excluded directories:{' '}
                <span className="font-mono text-slate-300">
                  {repository?.configuration?.exclusions?.join(', ') ?? 'Default exclusions'}
                </span>
              </div>
            </div>

            {}
            <div className="mt-3.5 space-y-2">
              <div className="flex items-center justify-between border border-[#1e2634] bg-[#080b11] px-3.5 py-2.5 rounded-md">
                <span className="flex items-center gap-2 text-slate-200 font-medium">
                  <FolderGit2 className="h-4 w-4 text-sky-400" />
                  Git history + Python AST
                </span>
                <span className="text-[10px] text-slate-400 font-semibold">{ready ? 'READY' : 'WAITING BE'}</span>
              </div>
              <div className="flex items-center justify-between border border-[#1e2634] bg-[#080b11] px-3.5 py-2.5 rounded-md">
                <span className="flex items-center gap-2 text-slate-200 font-medium">
                  <Cpu className="h-4 w-4 text-sky-400" />
                  ML pilot
                </span>
                <span className="text-[10px] text-amber-300 font-semibold">
                  {repository?.pilotModelEnabled ? 'EXPERIMENTAL' : 'DISABLED'}
                </span>
              </div>
            </div>
          </section>

          {}
          <section className={card}>
            <button
              className="w-full bg-[#0284c7] hover:bg-[#0369a1] px-5 py-3.5 font-bold uppercase tracking-wider text-white text-sm disabled:opacity-50 transition-colors cursor-pointer rounded-md shadow-lg"
              disabled={!canScan}
              onClick={onScan}
            >
              <span className="inline-flex items-center justify-center gap-2.5">
                <Play className="h-4.5 w-4.5 fill-current" />
                {scanning ? 'Scanning…' : 'Scan repository'}
              </span>
            </button>
            <p className="mt-2.5 text-[11px] leading-relaxed text-slate-400 font-sans">
              {githubUrl.trim()
                ? 'Backend will clone the public GitHub repository and analyze the selected snapshot.'
                : 'Backend analyzes Git blobs at the selected commit; does not execute repository code.'}
            </p>
          </section>

          {}
          <section className={card}>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-sky-400" />
              <h3 className={heading}>Local connection</h3>
            </div>
            <p className="mt-2.5 leading-5 text-slate-300">
              {repository?.endpoint ?? '127.0.0.1:8765'} ·{' '}
              <span className={ready ? 'text-emerald-400 font-semibold' : 'text-amber-300 font-semibold'}>
                {statusText(repository?.status)}
              </span>
            </p>
            <p className="text-slate-400 mt-1 text-xs">
              {ready
                ? 'Successfully authenticated via session token.'
                : 'Token stored in browser or VS Code SecretStorage.'}
            </p>
            <button
              className="mt-3.5 inline-flex items-center gap-1.5 text-xs text-sky-400 hover:text-sky-300 cursor-pointer font-semibold"
              onClick={onToken}
            >
              <KeyRound className="h-3.5 w-3.5" />
              Enter / change session token
            </button>
          </section>
        </div>
      </div>

      {/* ====================================================================
          KHỐI 4: DIAGNOSTIC RESILIENCE & WARNINGS (CẢNH BÁO PHỤC HỒI LỖI)
          ==================================================================== */}
      <section className={card}>
        <div className="mb-3 flex items-center justify-between">
          <h2 className={heading}>✦ 4. Diagnostic resilience & warnings</h2>
          <span className="text-[10px] text-slate-400 font-semibold">{warnings.length} warning{warnings.length !== 1 ? 's' : ''}</span>
        </div>
        {warnings.length ? (
          <div className="grid gap-2.5 lg:grid-cols-2">
            {warnings.map((warning, index) => (
              <div
                key={`${warning.code}:${warning.file_path}:${index}`}
                className="flex items-start gap-2.5 border border-[#2d2218] bg-[#1a140d] p-3 rounded-md"
              >
                <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-1 min-w-0">
                  <div className="font-mono text-[11px] text-amber-300 font-semibold">
                    {warning.code ?? 'DIAGNOSTIC_WARNING'}
                    {warning.file_path && ` · ${warning.file_path}`}
                  </div>
                  <div className="text-slate-200 text-xs leading-relaxed">{warning.message}</div>
                  {warning.next_action && (
                    <div className="text-slate-400 text-[11px]">{warning.next_action}</div>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex items-center gap-2 text-slate-400 text-xs bg-[#05070a] p-3.5 rounded-md border border-[#18202d]">
            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
            <span>No diagnostic warnings recorded.</span>
          </div>
        )}
      </section>
    </div>
  );
}
