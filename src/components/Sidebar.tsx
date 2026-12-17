import {
  Cloud,
  GitBranch,
  History,
  Plus,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import type { WorkflowDefinition, WorkspaceTab } from '../types/workflow';

interface SidebarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  workflows: WorkflowDefinition[];
  activeWorkflowId: string;
  onSelectWorkflow: (id: string) => void;
  onCreateWorkflow: () => void;
  onDeleteWorkflow: (id: string) => void;
  connectorCount: number;
  runCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: {
  id: WorkspaceTab;
  label: string;
  icon: typeof GitBranch;
}[] = [
  { id: 'workflows', label: 'Workflow Station', icon: GitBranch },
  { id: 'connectors', label: 'Cloud Connectors', icon: Cloud },
  { id: 'patch', label: 'Patch Console', icon: SlidersHorizontal },
  { id: 'history', label: 'Run History', icon: History },
];

export function Sidebar({
  activeTab,
  onSelectTab,
  workflows,
  activeWorkflowId,
  onSelectWorkflow,
  onCreateWorkflow,
  onDeleteWorkflow,
  connectorCount,
  runCount,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const sidebarBody = (
    <div className="flex h-full flex-col bg-white border-r border-slate-200 w-64 shrink-0">
      <div className="flex h-14 items-center justify-between px-5 border-b border-slate-200">
        <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
          RelayStation
        </span>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation"
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="px-3 py-4 space-y-1 border-b border-slate-200" aria-label="Primary">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          const countLabel =
            item.id === 'connectors'
              ? connectorCount
              : item.id === 'history'
              ? runCount
              : null;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectTab(item.id);
                onCloseMobile();
              }}
              className={`w-full flex items-center justify-between px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-slate-100 text-slate-900'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive ? 'text-blue-600' : 'text-slate-400'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </span>
              {countLabel !== null && (
                <span className="text-xs text-slate-500 tabular-nums ml-2">
                  {countLabel}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="flex-1 overflow-y-auto px-3 py-4">
        <div className="flex items-center justify-between px-2 mb-2">
          <span className="text-xs font-medium text-slate-500">
            Saved Workflows
          </span>
          <button
            type="button"
            onClick={onCreateWorkflow}
            className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap shrink-0 px-1.5 py-1 rounded hover:bg-blue-50 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            New
          </button>
        </div>

        <ul className="space-y-1">
          {workflows.map((wf) => {
            const isSelected = wf.id === activeWorkflowId;
            return (
              <li key={wf.id} className="group flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    onSelectWorkflow(wf.id);
                    if (activeTab !== 'workflows' && activeTab !== 'patch') {
                      onSelectTab('workflows');
                    }
                    onCloseMobile();
                  }}
                  className={`flex-1 text-left px-2.5 py-2 rounded-md text-sm transition-colors min-w-0 ${
                    isSelected
                      ? 'bg-blue-50/70 text-blue-700 font-medium'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div className="truncate">{wf.name}</div>
                  <div className="text-xs text-slate-500 truncate mt-0.5 tabular-nums">
                    {wf.environment} · {wf.steps.length} steps
                  </div>
                </button>
                {workflows.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onDeleteWorkflow(wf.id)}
                    aria-label={`Delete ${wf.name}`}
                    className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1.5 text-slate-400 hover:text-red-600 rounded transition-opacity"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block h-full shrink-0">{sidebarBody}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/30"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-50 h-full">{sidebarBody}</div>
        </div>
      )}
    </>
  );
}
