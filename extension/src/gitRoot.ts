/**
 * Finds the Git repository that contains the open folder, before the backend is started for it.
 * The backend serves exactly one Git root and answers 422 on /api/v1/repository when it was started for a folder that
 * is not a repository, a subfolder of one, or a repository without commits; this check turns those cases into a clear
 * message and lets a subfolder use its repository root. No vscode import, so node:test can cover it.
 */
import { resolve } from 'node:path';
import { devNull } from 'node:os';
import { Runner, runProcess } from './backendLauncher';

export type GitRoot =
  | { kind: 'ok'; root: string; subfolder: boolean }
  | { kind: 'no_commits'; root: string }
  | { kind: 'not_repo' }
  | { kind: 'git_missing' };

export const GIT_ROOT_MESSAGES: Record<Exclude<GitRoot['kind'], 'ok'>, string> = {
  git_missing: 'Git was not found. Install Git (https://git-scm.com) and make sure it is on PATH, then run "GIRA: Restart Backend".',
  not_repo: 'The open folder is not inside a Git repository. Open a folder created with "git clone" (a ZIP download has no Git history), then run "GIRA: Restart Backend".',
  no_commits: 'The Git repository has no commits yet. Commit at least once, then run "GIRA: Restart Backend".',
};

/** Read-only Git calls: no hooks, no fsmonitor, no pager (the same hardening the backend uses). */
function git(folder: string, safe: string, args: string[]): string[] {
  return ['-C', folder, '-c', `core.hooksPath=${devNull}`, '-c', 'core.fsmonitor=false', '-c', 'core.pager=cat',
    '-c', `safe.directory=${safe}`, ...args];
}

function missing(result: { code: number | null; stderr: string }): boolean {
  return result.code === null && /ENOENT|not recognized|not found/i.test(result.stderr);
}

export async function findGitRoot(folder: string, runner: Runner = runProcess): Promise<GitRoot> {
  // The root is not known yet, so this one read-only call trusts any owner (a copied repository owned by another
  // Windows user would otherwise look like "not a repository"); the backend later trusts only the root itself.
  const top = await runner('git', git(folder, '*', ['rev-parse', '--show-toplevel']), 15000);
  if (missing(top)) { return { kind: 'git_missing' }; }
  const printed = top.stdout.trim();
  if (top.code !== 0 || !printed) { return { kind: 'not_repo' }; }
  const root = resolve(printed);
  const head = await runner('git', git(root, root.replace(/\\/g, '/'), ['rev-parse', '--verify', '--quiet', 'HEAD^{commit}']), 15000);
  if (missing(head)) { return { kind: 'git_missing' }; }
  if (head.code !== 0) { return { kind: 'no_commits', root }; }
  const same = process.platform === 'win32' ? root.toLowerCase() === resolve(folder).toLowerCase() : root === resolve(folder);
  return { kind: 'ok', root, subfolder: !same };
}
