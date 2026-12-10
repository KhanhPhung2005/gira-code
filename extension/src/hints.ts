/**
 * Short editor hints: a title line and a few bullets in plain words. Pure (no `vscode` import) so it can be unit tested.
 * Used by the Problems panel / squiggle message (plain text) and the editor hovers (Markdown).
 */

export interface Hint { title: string; bullets: string[] }

/** Facts about the containing file that a hint may mention. */
export interface FileFacts { changesOften?: boolean; health?: number; healthLevel?: string; hotspot?: boolean | null }

/** "File: changes often and has low code health." or undefined when nothing stands out. */
export function fileBullet(file: FileFacts | undefined): string | undefined {
  if (!file) { return undefined; }
  const low = file.hotspot || (file.healthLevel !== undefined && file.healthLevel !== 'healthy');
  const parts = [file.changesOften || file.hotspot ? 'changes often' : '',
    low ? `has low code health${file.health !== undefined ? ` (${file.health.toFixed(1)}/10)` : ''}` : ''].filter(Boolean);
  return parts.length ? `File: ${parts.join(' and ')}.` : undefined;
}

export function complexityHint(complexity: number | null, threshold: number, file?: FileFacts): Hint {
  const note = fileBullet(file);
  if (complexity == null) { return { title: 'Complexity not measured', bullets: note ? [note] : [] }; }
  if (complexity >= threshold) {
    return { title: `Complex function: ${complexity} (limit ${threshold})`,
      bullets: ['Hard to read and test. Review it and write tests first.', 'This does not mean it has a bug.', ...(note ? [note] : [])] };
  }
  return { title: `Simple function: complexity ${complexity} (limit ${threshold})`, bullets: note ? [note] : [] };
}

type Finding = { rule_id: string; message: string; complexity?: number; threshold?: number };

/** Hint for one code-findings item (code-findings-v1). */
export function findingHint(finding: Finding, threshold: number, file?: FileFacts): Hint {
  const note = fileBullet(file);
  const extra = note ? [note] : [];
  switch (finding.rule_id) {
    case 'GIRA_COMPLEX_FUNCTION': {
      const parsed = /complexity (\d+) >= (\d+)/.exec(finding.message);
      const value = finding.complexity ?? (parsed ? Number(parsed[1]) : null);
      if (value == null) { return { title: 'Complex function', bullets: [finding.message, ...extra] }; }
      return complexityHint(value, finding.threshold ?? (parsed ? Number(parsed[2]) : threshold), file);
    }
    case 'GIRA_UNREACHABLE_CODE':
      return { title: 'Unreachable code', bullets: [finding.message.replace(/ Review the early exit.*$/, ''), 'Check the early return or raise above it.', ...extra] };
    case 'GIRA_NESTED_TEST':
      return { title: 'Test will not run', bullets: [finding.message.replace(/; consider moving.*$/, '.'), 'Move it to module or class level.', ...extra] };
    case 'GIRA_SYNTAX_ERROR':
      return { title: 'Syntax error', bullets: [finding.message, ...extra] };
    default:
      return { title: finding.rule_id, bullets: [finding.message, ...extra] };
  }
}

/** Plain text for the Problems panel and squiggle tooltips. */
export function hintText(hint: Hint): string {
  return [hint.title, ...hint.bullets.map(b => `• ${b}`)].join('\n');
}

// Text sits after "**" or "- ", so only inline markers can change the rendering.
const escapeMarkdown = (text: string) => text.replace(/[\\`*_[\]<>]/g, c => `\\${c}`);

/** Markdown for editor hovers: bold title, then a bullet list. */
export function hintMarkdown(hint: Hint): string {
  return [`**${escapeMarkdown(hint.title)}**`, ...(hint.bullets.length ? ['', ...hint.bullets.map(b => `- ${escapeMarkdown(b)}`)] : [])].join('\n');
}
