import type { RepositoryState } from '../../InspectorSetup';
import type { TabKey } from '../../types/gira';

export type NavItem = readonly [TabKey, string, string];

type SidebarProps = {
  nav: readonly NavItem[];
  activeTab: TabKey;
  isVsCode: boolean;
  onSelect: (tab: TabKey) => void;
};

export function SidebarNav({ nav, activeTab, isVsCode, onSelect }: SidebarProps) {
  if (isVsCode) return null;

  return (
    <aside className="hidden md:flex w-64 shrink-0 flex-col border-r border-[#303640] bg-[#111317] p-2.5 gap-1">
      <div className="px-2 py-2 mb-1 border-b border-[#252b34] text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">
        GIRA WORKFLOW
      </div>
      {nav.map(([key, label, badge]) => (
        <button
          key={key}
          onClick={() => onSelect(key)}
          className={`flex items-center justify-between gap-2 rounded px-2.5 py-2 text-left transition-colors ${
            activeTab === key
              ? 'bg-[#087dcc] text-white font-semibold'
              : 'text-slate-300 hover:bg-[#1a1f27] hover:text-white'
          }`}
        >
          <span className="truncate">{label}</span>
          <span className={`shrink-0 text-[10px] font-mono ${activeTab === key ? 'text-sky-100' : 'text-slate-500'}`}>
            {badge}
          </span>
        </button>
      ))}
    </aside>
  );
}

type HeaderProps = {
  repository: RepositoryState | null;
  nav: readonly NavItem[];
  activeTab: TabKey;
  isVsCode: boolean;
  onSelect: (tab: TabKey) => void;
};

export function TopHeader({ repository, nav, activeTab, isVsCode, onSelect }: HeaderProps) {
  const statusLabel =
    repository?.status === 'ready'
      ? 'Connected'
      : repository?.status === 'missing_token'
      ? 'Token needed'
      : 'Not connected';

  return (
    <>
      <header className="flex flex-wrap items-center gap-2 border-b border-[#303640] bg-[#111317] px-3 py-2 text-[11px]">
        <span className="bg-[#087dcc] px-2 py-1 font-bold uppercase tracking-wider text-white">
          ◎ GIRA DEFECT INTELLIGENCE
        </span>
        <span className="text-slate-400">▣ Backend local {repository?.endpoint ?? '127.0.0.1:8765'}</span>
        <span className={repository?.status === 'ready' ? 'text-emerald-400' : 'text-amber-300'}>
          ● {statusLabel}
        </span>
        <span className="ml-auto text-slate-500">Git snapshot · Python AST</span>
      </header>
      <nav className={`flex flex-wrap gap-1 border-b border-[#303640] bg-[#111317] p-1.5 ${isVsCode ? 'md:hidden' : 'md:hidden'}`}>
        {nav.map(([key, label, badge]) => (
          <button
            key={key}
            onClick={() => onSelect(key)}
            className={
              activeTab === key
                ? 'bg-[#087dcc] px-2.5 py-1 text-white font-semibold'
                : 'px-2.5 py-1 text-slate-400 hover:text-slate-200'
            }
          >
            {label} {!isVsCode && <span className="ml-1 text-[10px] opacity-75">({badge})</span>}
          </button>
        ))}
      </nav>
    </>
  );
}
