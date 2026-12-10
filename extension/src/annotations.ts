import { createHash } from 'node:crypto';
import * as path from 'node:path';
import { complexityHint, hintMarkdown } from './hints';

/**
 * PB16 editor annotations. Pure helpers (no `vscode` import) so they can be unit tested.
 *
 * Annotations are only shown when the file on disk is byte-identical to the blob GIRA scanned
 * (Git blob id), so stale line numbers never point at the wrong code.
 */
export type SnapshotState = 'match' | 'stale' | 'unknown';

/** Git object id of `bytes` as a blob: sha1 (40 hex) or sha256 (64 hex) repositories. */
export function gitBlobId(bytes: Uint8Array, algorithm: 'sha1' | 'sha256' = 'sha1'): string {
  return createHash(algorithm).update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
}

function crlfToLf(bytes: Uint8Array): Uint8Array {
  const out = Buffer.allocUnsafe(bytes.length);
  let n = 0;
  for (let i = 0; i < bytes.length; i++) {
    if (bytes[i] === 13 && bytes[i + 1] === 10) { continue; }
    out[n++] = bytes[i];
  }
  return out.subarray(0, n);
}

/**
 * Compare disk bytes with the scanned blob. A CRLF working tree (Git for Windows autocrlf)
 * of an LF blob is still the same snapshot. `dirty` editors are always stale.
 */
export function snapshotState(bytes: Uint8Array | undefined, blobId: string | undefined, dirty = false): SnapshotState {
  if (!blobId || !/^([0-9a-f]{40}|[0-9a-f]{64})$/.test(blobId) || bytes === undefined) { return 'unknown'; }
  if (dirty) { return 'stale'; }
  const algorithm = blobId.length === 64 ? 'sha256' : 'sha1';
  if (gitBlobId(bytes, algorithm) === blobId) { return 'match'; }
  if (bytes.includes(13) && gitBlobId(crlfToLf(bytes), algorithm) === blobId) { return 'match'; }
  return 'stale';
}

/** Repository-relative POSIX path of `fsPath` under `root`, or undefined when outside it. */
export function relativeScanPath(root: string, fsPath: string, impl: typeof path = path): string | undefined {
  const relative = impl.relative(root, fsPath);
  if (!relative || impl.isAbsolute(relative)) { return undefined; }
  const parts = relative.split(impl.sep);
  if (parts.some(part => part === '..' || part === '')) { return undefined; }
  return parts.join('/');
}

export interface AnnotatedFile {
  path: string; blob_id?: string; churn: number | null; touching_commits: number | null;
  contributor_count: number | null; missing_flags?: Record<string, string>;
}
export interface AnnotatedFunction {
  file_path: string; qualified_name: string; start_line: number; end_line: number;
  raw_complexity: number | null; priority_percentile: number | null; eligibility?: string;
}
export interface FilePriority { rank: number; top: boolean }
export interface LineAnnotation {
  line: number; endLine: number; label: string; hover: string; emphasis: boolean;
  /** At or above the complexity threshold: the GIRA warning on this line already explains it, so no second hover. */
  warned?: boolean;
}
export interface FileAnnotations { file: LineAnnotation; functions: LineAnnotation[] }

export const HIGH_FUNCTION_PRIORITY = 0.9;
const n = (value: number | null | undefined) => value == null ? '—' : value.toLocaleString('en-US');

export interface FileHealthNote { score: number; level: string }

/** Short bullet hover for one function (see hints.ts). */
export function functionHover(complexity: number | null, threshold: number, priority?: FilePriority, health?: FileHealthNote): string {
  return hintMarkdown(complexityHint(complexity, threshold, { changesOften: priority?.top, health: health?.score, healthLevel: health?.level }));
}

/** Labels and hover text for one scanned file. Lines are 0-based. */
export function buildAnnotations(file: AnnotatedFile, functions: AnnotatedFunction[], priority: FilePriority | undefined,
  totalFiles: number, commit: string, options: { health?: FileHealthNote; threshold?: number } = {}): FileAnnotations {
  const threshold = options.threshold ?? 15;
  const rankText = priority ? `#${priority.rank}/${totalFiles}${priority.top ? ' · Top 20%, review first' : ''}` : 'not ranked';
  const missing = Object.keys(file.missing_flags ?? {}).some(name => ['churn', 'touching_commits', 'recency_days'].includes(name));
  const fileHover = hintMarkdown({
    title: priority ? `File review rank: #${priority.rank} of ${totalFiles}` : 'File not ranked',
    bullets: [
      priority?.top ? 'Changes often: review it first.' : '',
      options.health ? `Code health ${options.health.score.toFixed(1)}/10${options.health.level !== 'healthy' ? ' (low)' : ''}.` : '',
      missing ? `Some Git history is missing (scanned commit ${commit.slice(0, 12)}).` : '',
    ].filter(Boolean),
  });
  const fileLabel = `GIRA ${rankText} · churn ${n(file.churn)}`;
  const items = functions
    .filter(fn => fn.file_path === file.path && fn.start_line >= 1)
    .sort((a, b) => a.start_line - b.start_line)
    .map(fn => {
      const p = fn.priority_percentile;
      const high = p != null && p >= HIGH_FUNCTION_PRIORITY;
      return {
        line: fn.start_line - 1, endLine: Math.max(fn.start_line, fn.end_line) - 1, emphasis: high,
        label: fn.raw_complexity == null ? 'GIRA: complexity not measured' : `GIRA: complexity ${fn.raw_complexity}${high ? ' · top 10% of functions' : ''}`,
        hover: functionHover(fn.raw_complexity, threshold, priority, options.health),
        warned: fn.raw_complexity != null && fn.raw_complexity >= threshold,
      };
    });
  return { file: { line: 0, endLine: 0, label: fileLabel, hover: fileHover, emphasis: !!priority?.top }, functions: items };
}

export function staleMessage(commit: string): string {
  return `GIRA: this file differs from scanned commit ${commit.slice(0, 12)}; annotations are hidden. Save the file or scan again to update.`;
}
