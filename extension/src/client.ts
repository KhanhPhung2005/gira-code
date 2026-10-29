import { realpath } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { ScanResult, ScanStatus } from './stub';

export class ServiceError extends Error {
  constructor(public readonly code: string) { super(code); }
}
export function explainError(error: unknown): string {
  const code = error instanceof ServiceError ? error.code : 'CONNECTION_FAILED';
  const messages: Record<string, string> = {
    TOKEN_INVALID: 'Token không hợp lệ. Chạy GIRA: Set Session Token rồi nhập token của backend.',
    WORKSPACE_NOT_GIT: 'Thư mục backend đang phục vụ không phải Git repository.',
    REPOSITORY_MISMATCH: 'Workspace không khớp repository của backend. Mở đúng Git root hoặc khởi động backend với --repository đúng thư mục.',
    REVISION_INVALID: 'Revision không tồn tại hoặc repository chưa có commit. Kiểm tra gira.revision.',
    VALIDATION_ERROR: 'Yêu cầu không hợp lệ. Kiểm tra revision và phiên bản backend.',
    WORKER_FAILED: 'Backend trích xuất thất bại. Kiểm tra log backend rồi quét lại.',
    SCAN_NOT_FOUND: 'Lượt quét không còn tồn tại; backend có thể đã khởi động lại. Hãy quét lại.',
    RESULT_NOT_READY: 'Kết quả chưa sẵn sàng. Hãy thử quét lại.',
    REQUEST_TIMEOUT: 'Backend phản hồi quá chậm. Kiểm tra dịch vụ rồi thử lại.',
    SCAN_TIMEOUT: 'Đã hết thời gian chờ kết quả. Backend có thể vẫn đang quét.',
    CANCELLED: 'Đã dừng chờ kết quả. Backend có thể vẫn đang quét.',
    INVALID_RESPONSE: 'Phản hồi backend không đúng contract GIRA. Kiểm tra phiên bản dịch vụ.',
    INVALID_CONFIG: 'Cấu hình không hợp lệ. Backend phải dùng http://127.0.0.1:<port> và thời gian chờ phải lớn hơn 0.',
    CONNECTION_FAILED: 'Không kết nối được backend. Kiểm tra dịch vụ local đã chạy và cổng kết nối.',
    SCAN_BUSY: 'Đã có lượt quét đang chạy cho repository này. Chờ hoàn tất rồi thử lại.',
    SCAN_INTERRUPTED: 'Dịch vụ đã dừng trước khi quét xong. Hãy bắt đầu lượt quét mới.',
    HISTORY_LIMIT: 'Lịch sử vượt giới hạn cấu hình. Kiểm tra max_commits trong cấu hình backend.',
    SOURCE_LIMIT: 'Tổng dung lượng source vượt giới hạn cấu hình.',
    FILE_LIMIT: 'Số file Python vượt giới hạn cấu hình.',
    GIT_READ_FAILED: 'Không đọc được Git object/lịch sử. Kiểm tra repository có đầy đủ dữ liệu.',
  };
  return messages[code] ?? 'Backend trả lỗi. Kiểm tra dịch vụ và thử lại.';
}
export function normalizeEndpoint(value: string): string {
  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || url.username || url.password ||
        url.pathname !== '/' || url.search || url.hash) { throw new Error(); }
    return url.origin;
  } catch { throw new ServiceError('INVALID_CONFIG'); }
}
const object = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);
const uuid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
const sha = (v: unknown): v is string => typeof v === 'string' && /^([0-9a-f]{40}|[0-9a-f]{64})$/.test(v);
const count = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
function requireValid(condition: unknown): asserts condition { if (!condition) { throw new ServiceError('INVALID_RESPONSE'); } }
function warnings(value: unknown): asserts value is Array<{code: string; message: string}> {
  requireValid(Array.isArray(value) && value.every(w => object(w) && typeof w.code === 'string' && typeof w.message === 'string'));
}
export function parseStatus(value: unknown, id: string): ScanStatus {
  requireValid(object(value) && value.scan_id === id &&
    ['accepted', 'running', 'completed', 'failed', 'timed_out'].includes(value.status) && count(value.processed_files) &&
    (value.total_files === null || (count(value.total_files) && value.processed_files <= value.total_files)) &&
    (value.progress_percent === null || (typeof value.progress_percent === 'number' && Number.isFinite(value.progress_percent) && value.progress_percent >= 0 && value.progress_percent <= 100)));
  warnings(value.warnings);
  if (['failed', 'timed_out'].includes(value.status)) { requireValid(object(value.error) && typeof value.error.code === 'string'); }
  return value as unknown as ScanStatus;
}
export function parseResult(value: unknown, id: string, repositoryId: string, hash: string): ScanResult {
  requireValid(object(value) && value.result_schema_version === 'git-report-s1-v1' && value.feature_schema_version === 'file-git-v1-draft' &&
    value.scan_id === id && value.repository_id === repositoryId && value.full_commit_hash === hash && typeof value.revision === 'string' && Array.isArray(value.files));
  warnings(value.warnings);
  for (const file of value.files) {
    requireValid(object(file) && typeof file.path === 'string' && file.path.length > 0 && !file.path.startsWith('/') && !/[\\:]/.test(file.path) && !file.path.split('/').includes('..') &&
      ['added_lines', 'deleted_lines', 'churn', 'touching_commits', 'contributor_count'].every(key => count(file[key])) &&
      file.churn === file.added_lines + file.deleted_lines && file.risk_score === null && file.functions === null);
  }
  return value as unknown as ScanResult;
}
export interface ClientOptions {
  endpoint: string; token: string; requestTimeoutMs: number; scanTimeoutMs: number; pollIntervalMs: number;
  apiVersion?: 'v1' | 'v2';
}
export function parseSprint2Result(value: unknown, id: string, repositoryId: string, hash: string): ScanResult {
  requireValid(object(value) && value.result_schema_version === 'git-report-s2-v1' && value.feature_schema_version === 'file-python-s2-v1' &&
    value.scan_id === id && value.repository_id === repositoryId && value.full_commit_hash === hash && typeof value.revision === 'string' && Array.isArray(value.files) &&
    object(value.configuration) && Number.isSafeInteger(value.configuration.lookback_days) && value.configuration.lookback_days > 0 &&
    typeof value.configuration.history_policy === 'string' && typeof value.configuration.function_policy === 'string');
  warnings(value.warnings);
  const integers = ['added_lines', 'deleted_lines', 'churn', 'touching_commits', 'contributor_count', 'loc', 'function_count', 'max_complexity'];
  const decimals = ['relative_churn', 'change_frequency', 'file_age_days', 'recency_days'];
  for (const file of value.files) {
    requireValid(object(file) && typeof file.path === 'string' && file.path.length > 0 && !file.path.startsWith('/') && !/[\\:]/.test(file.path) && !file.path.split('/').includes('..') &&
      object(file.missing_flags) && file.risk_score === null && Array.isArray(file.functions));
    for (const key of [...integers, ...decimals]) {
      const metric = file[key];
      requireValid(metric === null ? typeof file.missing_flags[key] === 'string' :
        (integers.includes(key) ? count(metric) : typeof metric === 'number' && Number.isFinite(metric) && metric >= 0) && !(key in file.missing_flags));
    }
    requireValid(file.churn === null || file.churn === file.added_lines + file.deleted_lines);
    requireValid(Object.values(file.missing_flags).every(reason => typeof reason === 'string'));
    for (const fn of file.functions) {
      requireValid(object(fn) && typeof fn.qualified_name === 'string' && count(fn.start_line) && fn.start_line >= 1 && count(fn.end_line) && fn.end_line >= fn.start_line &&
        count(fn.raw_complexity) && fn.raw_complexity >= 1 && fn.file_path === file.path);
    }
  }
  return value as unknown as ScanResult;
}
export interface Update { message: string; status?: ScanStatus }
export async function scanService(options: ClientOptions, workspacePath: string, revision: string,
  report: (update: Update) => void, signal: AbortSignal): Promise<ScanResult> {
  const endpoint = normalizeEndpoint(options.endpoint);
  const version = options.apiVersion ?? 'v1';
  if (!['v1', 'v2'].includes(version)) { throw new ServiceError('INVALID_CONFIG'); }
  const prefix = `/api/${version}`;
  if (![options.requestTimeoutMs, options.scanTimeoutMs, options.pollIntervalMs].every(v => Number.isFinite(v) && v > 0 && v <= 2147483647)) {
    throw new ServiceError('INVALID_CONFIG');
  }
  const controller = new AbortController();
  const abort = () => controller.abort(new ServiceError('CANCELLED'));
  signal.addEventListener('abort', abort, { once: true });
  if (signal.aborted) { abort(); }
  const deadline = setTimeout(() => controller.abort(new ServiceError('SCAN_TIMEOUT')), options.scanTimeoutMs);
  async function request(route: string, body?: unknown): Promise<any> {
    controller.signal.throwIfAborted();
    const current = new AbortController();
    const stop = () => current.abort(controller.signal.reason);
    controller.signal.addEventListener('abort', stop, { once: true });
    const timer = setTimeout(() => current.abort(new ServiceError('REQUEST_TIMEOUT')), options.requestTimeoutMs);
    try {
      const response = await fetch(endpoint + route, {
        method: body ? 'POST' : 'GET', redirect: 'error', signal: current.signal,
        headers: { Authorization: `Bearer ${options.token}`, 'Content-Type': 'application/json' },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      const data: unknown = await response.json().catch(() => { throw new ServiceError('INVALID_RESPONSE'); });
      if (!response.ok) {
        throw new ServiceError(object(data) && object(data.error) && typeof data.error.code === 'string' ? data.error.code : 'INVALID_RESPONSE');
      }
      return data;
    } catch (error) {
      if (current.signal.aborted) { throw current.signal.reason; }
      throw error instanceof ServiceError ? error : new ServiceError('CONNECTION_FAILED');
    } finally { clearTimeout(timer); controller.signal.removeEventListener('abort', stop); }
  }
  try {
    report({ message: 'Đang kết nối backend…' });
    const health = await request(`${prefix}/health`);
    requireValid(health?.status === 'ready' && health.api_version === version && health.engine_mode === (version === 'v2' ? 'git-python-sprint2' : 'git-metrics-prototype'));
    report({ message: 'Đang kiểm tra repository…' });
    const repository = await request(`${prefix}/repository`);
    requireValid(object(repository) && uuid(repository.repository_id) && typeof repository.root_path === 'string');
    warnings(repository.warnings);
    for (const warning of repository.warnings) { report({ message: warning.message }); }
    let selected: string, bound: string;
    try { [selected, bound] = await Promise.all([realpath(workspacePath), realpath(repository.root_path)]); }
    catch { throw new ServiceError('REPOSITORY_MISMATCH'); }
    if (process.platform === 'win32') { selected = selected.toLowerCase(); bound = bound.toLowerCase(); }
    if (selected !== bound) { throw new ServiceError('REPOSITORY_MISMATCH'); }
    report({ message: 'Repository hợp lệ. Đang kiểm tra revision và gửi yêu cầu…' });
    const accepted = await request(`${prefix}/scans`, { repository_id: repository.repository_id, revision,
      model_id: 'git-metrics-only', configuration_id: version === 'v2' ? 'python-sprint2-v1' : 'python-mvp-v1', reuse_completed: true });
    requireValid(object(accepted) && uuid(accepted.scan_id) && sha(accepted.full_commit_hash) &&
      ((accepted.status === 'accepted' && accepted.reused === false) || (accepted.status === 'completed' && accepted.reused === true)));
    // Construct routes locally; never forward the bearer token to response-provided URLs.
    const route = `${prefix}/scans/${accepted.scan_id}`;
    if (accepted.reused) { report({ message: 'Đang lấy kết quả đã có cho commit này…' }); }
    else { report({ message: 'Đã nhận yêu cầu quét.' }); }
    while (true) {
      const status = parseStatus(await request(route), accepted.scan_id);
      report({ message: progressMessage(status), status });
      if (status.status === 'completed') { break; }
      if (status.status === 'failed' || status.status === 'timed_out') { throw new ServiceError(status.error?.code ?? 'WORKER_FAILED'); }
      try { await delay(options.pollIntervalMs, undefined, { signal: controller.signal }); }
      catch { throw controller.signal.reason; }
    }
    const parse = version === 'v2' ? parseSprint2Result : parseResult;
    const result = parse(await request(`${route}/result`), accepted.scan_id, repository.repository_id, accepted.full_commit_hash);
    controller.signal.throwIfAborted();
    return result;
  } finally { clearTimeout(deadline); signal.removeEventListener('abort', abort); }
}
export function progressMessage(status: ScanStatus): string {
  const title = { accepted: 'Đã nhận yêu cầu', running: 'Đang trích xuất dữ liệu Git…', completed: 'Quét hoàn tất', failed: 'Quét thất bại', timed_out: 'Quét quá thời hạn' }[status.status];
  const percent = status.progress_percent == null ? '' : ` ${status.progress_percent}%`;
  const files = status.total_files == null ? '' : ` (${status.processed_files}/${status.total_files} file)`;
  const dirty = status.warnings?.some(w => w.code === 'DIRTY_WORKING_TREE') ? ' — Có thay đổi chưa commit; chỉ phân tích commit đã chọn.' : '';
  return title + percent + files + dirty;
}
