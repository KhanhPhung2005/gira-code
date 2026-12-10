// Role views of the analysis report: what a tech lead / PM, a developer and a QA / tester each need first.
// Every number comes from the scan; nothing here is a defect probability.
import { ExternalLink, FileCode2, Sparkles } from 'lucide-react';
import { type CodeHealth, type FilePriority, healthFindingText, reviewTier } from '../explain';

export type Role = 'lead' | 'dev' | 'qa' | 'all';
export const ROLES: Array<{ key: Role; label: string; hint: string }> = [
  { key: 'lead', label: 'Tech lead / PM', hint: 'Overall state and the files to review first' },
  { key: 'dev', label: 'Developer', hint: 'Code to refactor and problems to fix' },
  { key: 'qa', label: 'QA / Tester', hint: 'Where to test first and how many cases' },
  { key: 'all', label: 'All data', hint: 'Every column and ranking' },
];
export const COMPLEX_AT = 15;  // same default as gira.complexityWarningThreshold

type File = { path: string; churn: number | null; touching_commits: number | null; contributor_count: number | null;
  recency_days?: number | null };
type Fn = { file_path: string; qualified_name: string; start_line: number; end_line: number; raw_complexity: number | null;
  priority_percentile: number | null };
type Level = 'high' | 'medium' | 'low';
type Security = { items: Array<{ path: string; line: number; severity: Level; rule_id: string; message: string; test_file: boolean }>;
  secrets: { items: Array<{ path: string; line: number; label: string; severity: 'high' | 'medium'; test_file: boolean }> } };
type Ml = { files: Record<string, { top: boolean }> };

export interface RoleData {
  files: File[]; functions: Fn[]; priority?: Record<string, FilePriority>; ml?: Ml; health?: CodeHealth; security?: Security;
  demo?: boolean;
}
export interface RoleActions {
  inspect(path: string): void; open(path: string, line: number): void; ai(fn: Fn): void; security(): void; all(): void;
}

const n = (v: number | null | undefined) => v == null ? '—' : v.toLocaleString('en-US');
const top = (p: number | null) => p == null ? '—' : `Top ${Math.max(1, Math.round((1 - p) * 100))}%`;
type Tone = 'red' | 'yellow' | 'green' | 'blue';
const toneText: Record<Tone, string> = { red: 'text-rose-300', yellow: 'text-amber-300', green: 'text-emerald-300', blue: 'text-sky-300' };
const toneBorder: Record<Tone, string> = { red: 'border-l-rose-500', yellow: 'border-l-amber-400', green: 'border-l-emerald-500', blue: 'border-l-sky-500' };

function Kpi({ label, value, note, tone }: { label: string; value: string; note: string; tone: Tone }) {
  return <div className={`rounded border border-[#303640] border-l-4 ${toneBorder[tone]} bg-[#111317] px-3 py-2`}>
    <div className="text-[10px] uppercase tracking-wider text-slate-400">{label}</div>
    <div className={`text-xl font-semibold ${toneText[tone]}`}>{value}</div>
    <div className="text-[11px] text-slate-500">{note}</div>
  </div>;
}

function Section({ title, note, children, action }: { title: string; note?: string; children: React.ReactNode; action?: React.ReactNode }) {
  return <section className="gira-card overflow-x-auto">
    <div className="flex items-center justify-between gap-2 mb-1"><h3 className="font-semibold">{title}</h3>{action}</div>
    {note && <p className="text-[11px] text-slate-400 mb-2">{note}</p>}
    {children}
  </section>;
}

const healthBadge = (h: CodeHealth['files'][string] | undefined) => h
  ? <span className={h.level === 'alert' ? 'badge badge-red' : h.level === 'warning' ? 'badge badge-yellow' : 'badge badge-blue'}>{h.score.toFixed(1)}{h.hotspot ? ' · Hotspot' : ''}</span>
  : <span className="text-slate-500">—</span>;

function derived(d: RoleData) {
  const byRank = [...d.files].sort((a, b) => (d.priority?.[a.path]?.rank ?? Infinity) - (d.priority?.[b.path]?.rank ?? Infinity) ||
    (b.churn ?? -1) - (a.churn ?? -1) || a.path.localeCompare(b.path));
  const tier = (path: string) => d.ml && d.priority ? reviewTier(d.priority[path]?.top, d.ml.files[path]?.top) : null;
  const complex = [...d.functions].filter(fn => fn.raw_complexity != null)
    .sort((a, b) => (b.raw_complexity ?? 0) - (a.raw_complexity ?? 0) || a.file_path.localeCompare(b.file_path) || a.start_line - b.start_line);
  const issues = (d.security?.items ?? []).filter(i => i.severity !== 'low' && !i.test_file);
  const secrets = (d.security?.secrets.items ?? []).filter(s => !s.test_file);
  const scores = Object.values(d.health?.files ?? {});
  const average = scores.length ? scores.reduce((sum, h) => sum + h.score, 0) / scores.length : null;
  const worstFn = new Map<string, Fn>();
  for (const fn of complex) { if (!worstFn.has(fn.file_path)) { worstFn.set(fn.file_path, fn); } }
  return { byRank, tier, complex, issues, secrets, scores, average, worstFn,
    highComplex: complex.filter(fn => (fn.raw_complexity ?? 0) >= COMPLEX_AT).length,
    // Functions worth a look: at the warning threshold or in the top 10% of the scan.
    flagged: complex.filter(fn => (fn.raw_complexity ?? 0) >= COMPLEX_AT || (fn.priority_percentile ?? 0) >= 0.9),
    topCount: d.priority ? Object.values(d.priority).filter(p => p.top).length : 0 };
}

const healthTone = (score: number | null): Tone => score == null ? 'blue' : score < 4 ? 'red' : score < 8 ? 'yellow' : 'green';

/** Plain-language reason a file is listed first. */
function concern(d: RoleData, x: ReturnType<typeof derived>, path: string): string {
  const parts: string[] = [];
  const leaked = x.secrets.filter(s => s.path === path).length;
  const issues = x.issues.filter(i => i.path === path).length;
  const h = d.health?.files[path];
  if (leaked) { parts.push(`${leaked} leaked secret${leaked > 1 ? 's' : ''}`); }
  if (h?.hotspot) { parts.push('Hotspot: changes often, hard to maintain'); }
  else if (h?.level === 'alert') { parts.push('Low code health'); }
  else if (d.priority?.[path]?.top) { parts.push('Changes often'); }
  if (issues) { parts.push(`${issues} security warning${issues > 1 ? 's' : ''}`); }
  return parts.join(' · ') || '—';
}

function LeadView({ d, a }: { d: RoleData; a: RoleActions }) {
  const x = derived(d);
  const first = x.byRank.filter(f => x.tier(f.path) === 1 || (x.tier(f.path) == null && d.priority?.[f.path]?.top));
  const levels = { healthy: 0, warning: 0, alert: 0 };
  for (const h of x.scores) { levels[h.level]++; }
  const total = x.scores.length || 1;
  return <>
    <div className="grid gap-2 grid-cols-2 md:grid-cols-3 xl:grid-cols-6">
      <Kpi label="Review first" value={n(first.length)} note={`of ${n(d.files.length)} files${d.ml ? ' (churn + ML agree)' : ' (top 20% churn)'}`} tone={first.length ? 'yellow' : 'green'} />
      <Kpi label="Hotspots" value={d.health?.hotspot_policy ? n(d.health.hotspots) : '—'} note="change often + low health" tone={d.health?.hotspots ? 'red' : 'green'} />
      <Kpi label="Avg code health" value={x.average == null ? '—' : `${x.average.toFixed(1)}/10`} note="rule-based, 10 = best" tone={healthTone(x.average)} />
      <Kpi label="Complex functions" value={n(x.highComplex)} note={`complexity ≥ ${COMPLEX_AT}, of ${n(d.functions.length)}`} tone={x.highComplex ? 'yellow' : 'green'} />
      <Kpi label="Leaked secrets" value={d.security ? n(x.secrets.length) : '—'} note="outside test files" tone={x.secrets.length ? 'red' : 'green'} />
      <Kpi label="Security warnings" value={d.security ? n(x.issues.length) : '—'} note="medium + high (Bandit)" tone={x.issues.some(i => i.severity === 'high') ? 'red' : x.issues.length ? 'yellow' : 'green'} />
    </div>
    {x.scores.length > 0 && <section className="gira-card">
      <div className="flex justify-between text-[11px] text-slate-400 mb-1"><span>Code health of {n(x.scores.length)} files</span>
        <span><span className="text-emerald-300">{levels.healthy} healthy</span> · <span className="text-amber-300">{levels.warning} warning</span> · <span className="text-rose-300">{levels.alert} alert</span></span></div>
      <div className="flex h-2 overflow-hidden rounded bg-slate-800">
        <div className="bg-emerald-500" style={{ width: `${100 * levels.healthy / total}%` }} />
        <div className="bg-amber-400" style={{ width: `${100 * levels.warning / total}%` }} />
        <div className="bg-rose-500" style={{ width: `${100 * levels.alert / total}%` }} />
      </div>
    </section>}
    <Section title="Review these files first" note="Ordered by the official review priority (change churn, evaluated on holdout v6). A suggested order, not a defect probability."
      action={<button className="btn-secondary text-xs" onClick={a.all}>All files →</button>}>
      <table className="gira-table w-full"><thead><tr><th>#</th><th>File</th><th>Main concern</th><th>Code health</th><th>Commits</th><th>Authors</th><th /></tr></thead>
        <tbody>{x.byRank.slice(0, 10).map(f => <tr key={f.path}>
          <td>{d.priority?.[f.path]?.rank ?? '—'}</td><td className="font-mono text-xs">{f.path}</td>
          <td className="text-[11px]">{concern(d, x, f.path)}</td><td>{healthBadge(d.health?.files[f.path])}</td>
          <td>{n(f.touching_commits)}</td><td>{n(f.contributor_count)}</td>
          <td><button className="text-sky-300" onClick={() => a.inspect(f.path)}>Inspect</button></td></tr>)}</tbody></table>
    </Section>
  </>;
}

function DevView({ d, a }: { d: RoleData; a: RoleActions }) {
  const x = derived(d);
  const refactor = Object.entries(d.health?.files ?? {}).filter(([, h]) => h.hotspot || h.level === 'alert')
    .sort(([pa, a1], [pb, b1]) => Number(!!b1.hotspot) - Number(!!a1.hotspot) || a1.score - b1.score || pa.localeCompare(pb)).slice(0, 10);
  const worst = Object.entries(d.health?.files ?? {}).sort(([, a1], [, b1]) => a1.score - b1.score)[0];
  const problems = [...x.secrets.map(s => ({ severity: s.severity, path: s.path, line: s.line, text: `Leaked secret: ${s.label}` })),
    ...x.issues.sort((i, j) => (i.severity === 'high' ? 0 : 1) - (j.severity === 'high' ? 0 : 1)).map(i => ({ severity: i.severity, path: i.path, line: i.line, text: `${i.rule_id}: ${i.message}` }))];
  return <>
    <div className="grid gap-2 grid-cols-2 md:grid-cols-4">
      <Kpi label="Refactor first" value={n(refactor.length)} note="hotspots + alert-level files" tone={refactor.length ? 'red' : 'green'} />
      <Kpi label="Complex functions" value={n(x.highComplex)} note={`complexity ≥ ${COMPLEX_AT}`} tone={x.highComplex ? 'yellow' : 'green'} />
      <Kpi label="Lowest code health" value={worst ? `${worst[1].score.toFixed(1)}/10` : '—'} note={worst ? worst[0] : 'not measured'} tone={healthTone(worst ? worst[1].score : null)} />
      <Kpi label="Problems to fix" value={d.security ? n(problems.length) : '—'} note="leaked secrets + medium/high security" tone={problems.length ? 'red' : 'green'} />
    </div>
    <Section title="Refactor first" note="Hotspots (change often and health below 8) first, then files with alert-level health. Each line shows what lowers the score.">
      {refactor.length ? <table className="gira-table w-full"><thead><tr><th>File</th><th>Code health</th><th>What lowers it</th><th /></tr></thead>
        <tbody>{refactor.map(([path, h]) => <tr key={path}><td className="font-mono text-xs">{path}</td><td>{healthBadge(h)}</td>
          <td className="text-[11px]">{h.findings.slice(0, 2).map(healthFindingText).join(' · ') || '—'}</td>
          <td><button className="text-sky-300" onClick={() => a.inspect(path)}>Inspect</button></td></tr>)}</tbody></table>
        : <p className="text-xs text-slate-400">No hotspots or alert-level files.</p>}
    </Section>
    <Section title="Most complex functions" note={`Complexity = decision points + 1. Listed: complexity ${COMPLEX_AT} or more, or the top 10% of the scan. Split these first.`}>
      {x.flagged.length ? <table className="gira-table w-full"><thead><tr><th>Function</th><th>File</th><th>Lines</th><th>Complexity</th><th>Rank</th><th /></tr></thead>
        <tbody>{x.flagged.slice(0, 15).map((fn, i) => <tr key={`${fn.file_path}:${fn.start_line}:${i}`}>
          <td className="font-mono text-xs">{fn.qualified_name}</td><td className="font-mono text-xs">{fn.file_path}</td><td>{fn.start_line}–{fn.end_line}</td>
          <td><span className={(fn.raw_complexity ?? 0) >= COMPLEX_AT ? 'badge badge-red' : 'badge badge-blue'}>{n(fn.raw_complexity)}</span></td>
          <td className="text-slate-400">{top(fn.priority_percentile)}</td>
          <td className="whitespace-nowrap"><button className="text-sky-300" onClick={() => a.open(fn.file_path, fn.start_line)}><ExternalLink className="inline w-3 h-3" /> Open</button>
            {!d.demo && <button className="ml-3 text-violet-300" title="Ask DeepSeek for refactoring suggestions" onClick={() => a.ai(fn)}><Sparkles className="inline w-3 h-3" /> AI suggest</button>}</td></tr>)}</tbody></table>
        : <p className="text-xs text-slate-400">No function reaches complexity {COMPLEX_AT} or the top 10%.</p>}
    </Section>
    {d.security && <Section title="Security problems to fix" action={<button className="btn-secondary text-xs" onClick={a.security}>All security →</button>}>
      {problems.length ? <table className="gira-table w-full"><thead><tr><th>Severity</th><th>File</th><th>Line</th><th>Problem</th><th /></tr></thead>
        <tbody>{problems.slice(0, 8).map((p, i) => <tr key={`${p.path}:${p.line}:${i}`}>
          <td><span className={p.severity === 'high' ? 'badge badge-red' : 'badge badge-yellow'}>{p.severity}</span></td>
          <td className="font-mono text-xs">{p.path}</td><td>{p.line}</td><td className="text-[11px] max-w-[460px]">{p.text}</td>
          <td><button className="text-sky-300" onClick={() => a.open(p.path, p.line)}>Open</button></td></tr>)}</tbody></table>
        : <p className="text-xs text-slate-400">No leaked secrets or medium/high warnings outside test files.</p>}
    </Section>}
  </>;
}

function QaView({ d, a }: { d: RoleData; a: RoleActions }) {
  const x = derived(d);
  const files = x.byRank.filter(f => d.priority ? d.priority[f.path]?.top : true).slice(0, 15);
  const recent = d.files.filter(f => f.recency_days != null && f.recency_days <= 30).length;
  const many = x.flagged;
  return <>
    <div className="grid gap-2 grid-cols-2 md:grid-cols-4">
      <Kpi label="Test first" value={n(d.priority ? x.topCount : files.length)} note="files in the top 20% by change" tone={x.topCount ? 'yellow' : 'green'} />
      <Kpi label="Changed in 30 days" value={n(recent)} note={`of ${n(d.files.length)} files`} tone={recent ? 'blue' : 'green'} />
      <Kpi label="Many-path functions" value={n(many.length)} note={`complexity ≥ ${COMPLEX_AT} or top 10%`} tone={many.length ? 'yellow' : 'green'} />
      <Kpi label="Security to verify" value={d.security ? n(x.issues.length + x.secrets.length) : '—'} note="secrets + medium/high warnings" tone={x.issues.length + x.secrets.length ? 'red' : 'green'} />
    </div>
    <Section title="Files to test first" note="The files that changed most in Git history (top 20% churn caught 58.6% of later bug fixes on holdout v6). Plan regression tests here first.">
      <table className="gira-table w-full"><thead><tr><th>#</th><th>File</th><th>Commits</th><th>Authors</th><th>Last changed</th><th>Riskiest function</th><th /></tr></thead>
        <tbody>{files.map(f => { const w = x.worstFn.get(f.path); return <tr key={f.path}>
          <td>{d.priority?.[f.path]?.rank ?? '—'}</td><td className="font-mono text-xs">{f.path}</td>
          <td>{n(f.touching_commits)}</td><td>{n(f.contributor_count)}</td>
          <td>{f.recency_days == null ? '—' : f.recency_days === 0 ? 'today' : `${n(f.recency_days)} days ago`}</td>
          <td className="text-[11px]">{w ? <><span className="font-mono">{w.qualified_name}</span> <span className="text-slate-400">({n(w.raw_complexity)} paths)</span></> : '—'}</td>
          <td><button className="text-sky-300" onClick={() => a.inspect(f.path)}>Inspect</button></td></tr>; })}</tbody></table>
    </Section>
    <Section title="Functions that need the most test cases" note="Complexity equals the number of independent paths through the function: to cover every branch at least once you need about that many test cases (basis path testing).">
      {many.length ? <table className="gira-table w-full"><thead><tr><th>Function</th><th>File</th><th>Lines</th><th>Min. test cases</th><th /></tr></thead>
        <tbody>{many.slice(0, 15).map((fn, i) => <tr key={`${fn.file_path}:${fn.start_line}:${i}`}>
          <td className="font-mono text-xs">{fn.qualified_name}</td><td className="font-mono text-xs">{fn.file_path}</td><td>{fn.start_line}–{fn.end_line}</td>
          <td><span className="badge badge-yellow">{n(fn.raw_complexity)}</span></td>
          <td><button className="text-sky-300" onClick={() => a.open(fn.file_path, fn.start_line)}>Open</button></td></tr>)}</tbody></table>
        : <p className="text-xs text-slate-400">No function reaches complexity {COMPLEX_AT} or the top 10%.</p>}
    </Section>
  </>;
}

export function RoleView({ role, data, actions }: { role: Exclude<Role, 'all'>; data: RoleData; actions: RoleActions }) {
  return <div className="space-y-3">
    {role === 'lead' && <LeadView d={data} a={actions} />}
    {role === 'dev' && <DevView d={data} a={actions} />}
    {role === 'qa' && <QaView d={data} a={actions} />}
  </div>;
}

export function RoleTabs({ role, onRole }: { role: Role; onRole(role: Role): void }) {
  return <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="View for">
    <span className="text-[11px] text-slate-400 mr-1 flex items-center gap-1"><FileCode2 className="w-3 h-3" /> View for</span>
    {ROLES.map(r => <button key={r.key} role="tab" aria-selected={role === r.key} title={r.hint} onClick={() => onRole(r.key)}
      className={role === r.key ? 'rounded bg-[#087dcc] px-3 py-1 text-white text-xs font-semibold' : 'rounded border border-[#303640] px-3 py-1 text-xs text-slate-300 hover:bg-[#1b1f26]'}>{r.label}</button>)}
  </div>;
}
