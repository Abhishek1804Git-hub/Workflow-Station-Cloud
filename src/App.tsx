import { useEffect, useState } from 'react';
import { Download, Menu, Play } from 'lucide-react';
import {
  INITIAL_CONNECTORS,
  INITIAL_RUN_HISTORY,
  INITIAL_WORKFLOWS,
} from './data/defaults';
import { runWorkflowPipeline } from './services/cloudAdapter';
import type {
  CloudConnector,
  StepExecutionTrace,
  WorkflowDefinition,
  WorkflowRunRecord,
  WorkspaceTab,
} from './types/workflow';
import { Sidebar } from './components/Sidebar';
import { WorkflowStation } from './components/WorkflowStation';
import { CloudConnectorsView } from './components/CloudConnectorsView';
import { PatchConsoleView } from './components/PatchConsoleView';
import { RunHistoryView } from './components/RunHistoryView';

const STORAGE_KEYS = {
  workflows: 'relaystation_workflows_v1',
  connectors: 'relaystation_connectors_v1',
  runs: 'relaystation_runs_v1',
  activeWorkflowId: 'relaystation_active_wf_v1',
};

function readStored<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('workflows');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [workflows, setWorkflows] = useState<WorkflowDefinition[]>(() =>
    readStored(STORAGE_KEYS.workflows, INITIAL_WORKFLOWS)
  );
  const [connectors, setConnectors] = useState<CloudConnector[]>(() =>
    readStored(STORAGE_KEYS.connectors, INITIAL_CONNECTORS)
  );
  const [runHistory, setRunHistory] = useState<WorkflowRunRecord[]>(() =>
    readStored(STORAGE_KEYS.runs, INITIAL_RUN_HISTORY)
  );
  const [activeWorkflowId, setActiveWorkflowId] = useState<string>(() =>
    readStored(STORAGE_KEYS.activeWorkflowId, INITIAL_WORKFLOWS[0].id)
  );

  // Kept in memory only so users can test live endpoints without writing tokens to storage
  const [runtimeSecrets, setRuntimeSecrets] = useState<Record<string, string>>({});
  const [isRunningPipeline, setIsRunningPipeline] = useState(false);
  const [latestTracesByWorkflow, setLatestTracesByWorkflow] = useState<
    Record<string, StepExecutionTrace[]>
  >({});

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.workflows, JSON.stringify(workflows));
    } catch {
      // Ignore storage quota errors
    }
  }, [workflows]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.connectors, JSON.stringify(connectors));
    } catch {
      // Ignore storage quota errors
    }
  }, [connectors]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.runs, JSON.stringify(runHistory));
    } catch {
      // Ignore storage quota errors
    }
  }, [runHistory]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEYS.activeWorkflowId,
        JSON.stringify(activeWorkflowId)
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [activeWorkflowId]);

  const activeWorkflow =
    workflows.find((w) => w.id === activeWorkflowId) ?? workflows[0];

  const handleCreateWorkflow = () => {
    const newWf: WorkflowDefinition = {
      id: `wf_${Date.now()}`,
      name: `Workflow ${workflows.length + 1}`,
      description: 'New workflow station ready for cloud connector mapping.',
      environment: 'local',
      updatedAt: new Date().toISOString(),
      variables: {
        PROJECT_ID: 'my-cloud-project',
      },
      steps: [
        {
          id: `step_${Date.now()}`,
          title: 'Trigger Event',
          kind: 'trigger',
          enabled: true,
          endpointPath: '',
          method: 'POST',
          payloadTemplate: JSON.stringify({ event: 'manual.trigger' }, null, 2),
          retryLimit: 0,
          notes: '',
        },
      ],
    };
    setWorkflows((prev) => [...prev, newWf]);
    setActiveWorkflowId(newWf.id);
    setActiveTab('workflows');
  };

  const handleDeleteWorkflow = (id: string) => {
    if (workflows.length <= 1) return;
    const remaining = workflows.filter((w) => w.id !== id);
    setWorkflows(remaining);
    if (activeWorkflowId === id) {
      setActiveWorkflowId(remaining[0].id);
    }
  };

  const handleUpdateWorkflow = (updated: WorkflowDefinition) => {
    setWorkflows((prev) =>
      prev.map((w) => (w.id === updated.id ? updated : w))
    );
  };

  const handleRunActiveWorkflow = async () => {
    if (!activeWorkflow || isRunningPipeline) return;
    setIsRunningPipeline(true);
    const record = await runWorkflowPipeline(
      activeWorkflow,
      connectors,
      runtimeSecrets
    );
    setLatestTracesByWorkflow((prev) => ({
      ...prev,
      [activeWorkflow.id]: record.traces,
    }));
    setRunHistory((prev) => [record, ...prev].slice(0, 50));
    setIsRunningPipeline(false);
    if (activeTab !== 'workflows' && activeTab !== 'history') {
      setActiveTab('workflows');
    }
  };

  const handleExportActiveWorkflow = () => {
    if (!activeWorkflow) return;
    const payload = {
      exportedAt: new Date().toISOString(),
      workflow: activeWorkflow,
      connectors,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeWorkflow.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportBundle = (
    importedWorkflows: WorkflowDefinition[],
    importedConnectors?: CloudConnector[]
  ) => {
    if (importedWorkflows.length > 0) {
      setWorkflows((prev) => {
        const existingIds = new Set(prev.map((w) => w.id));
        const normalized = importedWorkflows.map((w) =>
          existingIds.has(w.id) ? { ...w, id: `${w.id}_${Date.now()}` } : w
        );
        setActiveWorkflowId(normalized[0].id);
        return [...normalized, ...prev];
      });
    }
    if (importedConnectors && importedConnectors.length > 0) {
      setConnectors((prev) => {
        const byId = new Map(prev.map((c) => [c.id, c]));
        for (const conn of importedConnectors) {
          if (!byId.has(conn.id)) {
            byId.set(conn.id, conn);
          }
        }
        return Array.from(byId.values());
      });
    }
    setActiveTab('workflows');
  };

  const breadcrumbSection =
    activeTab === 'workflows'
      ? activeWorkflow?.name ?? 'Workflow Station'
      : activeTab === 'connectors'
      ? 'Cloud Connectors'
      : activeTab === 'patch'
      ? `Patch Console · ${activeWorkflow?.name ?? ''}`
      : 'Run History';

  return (
    <div className="h-screen w-full overflow-hidden flex bg-slate-50 text-slate-900">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        workflows={workflows}
        activeWorkflowId={activeWorkflow?.id ?? ''}
        onSelectWorkflow={setActiveWorkflowId}
        onCreateWorkflow={handleCreateWorkflow}
        onDeleteWorkflow={handleDeleteWorkflow}
        connectorCount={connectors.length}
        runCount={runHistory.length}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col h-full">
        {/* Top Workspace Header */}
        <header className="h-14 shrink-0 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-1.5 text-slate-600 hover:text-slate-900 rounded-md hover:bg-slate-100"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-500 whitespace-nowrap">Workspace</span>
              <span className="text-slate-300" aria-hidden="true">
                /
              </span>
              <span className="font-medium text-slate-900 truncate">
                {breadcrumbSection}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleExportActiveWorkflow}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Export JSON
            </button>
            <button
              type="button"
              onClick={handleRunActiveWorkflow}
              disabled={isRunningPipeline || !activeWorkflow}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Play className="w-3.5 h-3.5" />
              {isRunningPipeline ? 'Running...' : 'Run Workflow'}
            </button>
          </div>
        </header>

        {/* Active View */}
        <main className="flex-1 min-h-0 flex flex-col">
          {activeTab === 'workflows' && activeWorkflow && (
            <WorkflowStation
              workflow={activeWorkflow}
              connectors={connectors}
              runtimeSecrets={runtimeSecrets}
              onUpdateWorkflow={handleUpdateWorkflow}
              latestTraces={latestTracesByWorkflow[activeWorkflow.id] ?? null}
              isRunningPipeline={isRunningPipeline}
              onRunPipeline={handleRunActiveWorkflow}
            />
          )}

          {activeTab === 'connectors' && (
            <CloudConnectorsView
              connectors={connectors}
              runtimeSecrets={runtimeSecrets}
              onUpdateRuntimeSecret={(id, secret) =>
                setRuntimeSecrets((prev) => ({ ...prev, [id]: secret }))
              }
              onAddConnector={(conn) => setConnectors((prev) => [...prev, conn])}
              onUpdateConnector={(updated) =>
                setConnectors((prev) =>
                  prev.map((c) => (c.id === updated.id ? updated : c))
                )
              }
              onDeleteConnector={(id) =>
                setConnectors((prev) => prev.filter((c) => c.id !== id))
              }
            />
          )}

          {activeTab === 'patch' && activeWorkflow && (
            <PatchConsoleView
              workflow={activeWorkflow}
              connectors={connectors}
              runtimeSecrets={runtimeSecrets}
              onUpdateWorkflow={handleUpdateWorkflow}
              onImportBundle={handleImportBundle}
            />
          )}

          {activeTab === 'history' && (
            <RunHistoryView
              runs={runHistory}
              onClearHistory={() => setRunHistory([])}
            />
          )}
        </main>
      </div>
    </div>
  );
}
