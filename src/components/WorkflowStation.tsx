import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Copy,
  Play,
  Plus,
  Power,
  Trash2,
  Variable,
} from 'lucide-react';
import type {
  CloudConnector,
  HttpMethod,
  StepExecutionTrace,
  StepKind,
  WorkflowDefinition,
  WorkflowEnvironment,
  WorkflowStep,
} from '../types/workflow';
import { executeWorkflowStep } from '../services/cloudAdapter';

interface WorkflowStationProps {
  workflow: WorkflowDefinition;
  connectors: CloudConnector[];
  runtimeSecrets: Record<string, string>;
  onUpdateWorkflow: (updated: WorkflowDefinition) => void;
  latestTraces: StepExecutionTrace[] | null;
  isRunningPipeline: boolean;
  onRunPipeline: () => void;
}

const STEP_KIND_LABELS: Record<StepKind, string> = {
  trigger: 'Trigger',
  transform: 'Transform',
  cloud_call: 'Cloud Request',
  patch_sync: 'Patch Sync',
  notify: 'Notify',
};

const HTTP_METHODS: HttpMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
const ENVIRONMENTS: WorkflowEnvironment[] = ['local', 'staging', 'production'];

export function WorkflowStation({
  workflow,
  connectors,
  runtimeSecrets,
  onUpdateWorkflow,
  latestTraces,
  isRunningPipeline,
  onRunPipeline,
}: WorkflowStationProps) {
  const [selectedStepId, setSelectedStepId] = useState<string>(
    workflow.steps[0]?.id ?? ''
  );
  const [inspectorMode, setInspectorMode] = useState<'step' | 'variables'>('step');
  const [singleStepTrace, setSingleStepTrace] = useState<StepExecutionTrace | null>(null);
  const [runningStepId, setRunningStepId] = useState<string | null>(null);
  const [newVarKey, setNewVarKey] = useState('');
  const [newVarVal, setNewVarVal] = useState('');

  useEffect(() => {
    if (!workflow.steps.some((s) => s.id === selectedStepId)) {
      setSelectedStepId(workflow.steps[0]?.id ?? '');
    }
    setSingleStepTrace(null);
  }, [workflow.id, workflow.steps, selectedStepId]);

  const selectedStep = workflow.steps.find((s) => s.id === selectedStepId) ?? null;

  const updateSteps = (nextSteps: WorkflowStep[]) => {
    onUpdateWorkflow({
      ...workflow,
      updatedAt: new Date().toISOString(),
      steps: nextSteps,
    });
  };

  const handleUpdateSelectedStep = (patch: Partial<WorkflowStep>) => {
    if (!selectedStep) return;
    updateSteps(
      workflow.steps.map((s) => (s.id === selectedStep.id ? { ...s, ...patch } : s))
    );
  };

  const handleAddStep = (kind: StepKind) => {
    const defaultConnector = connectors[0]?.id;
    const isNetworkStep =
      kind === 'cloud_call' || kind === 'patch_sync' || kind === 'notify';
    const newStep: WorkflowStep = {
      id: `step_${Date.now()}`,
      title: `New ${STEP_KIND_LABELS[kind]}`,
      kind,
      enabled: true,
      connectorId: isNetworkStep ? defaultConnector : undefined,
      endpointPath: kind === 'patch_sync' ? '/v1/workflows/patch' : '/v1/events',
      method: kind === 'patch_sync' ? 'PATCH' : kind === 'cloud_call' ? 'GET' : 'POST',
      payloadTemplate: JSON.stringify(
        {
          workflowId: '{{WORKFLOW_ID}}',
          environment: '{{ENVIRONMENT}}',
        },
        null,
        2
      ),
      retryLimit: isNetworkStep ? 1 : 0,
      notes: '',
    };

    const next = [...workflow.steps, newStep];
    updateSteps(next);
    setSelectedStepId(newStep.id);
    setInspectorMode('step');
  };

  const handleMoveStep = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= workflow.steps.length) return;
    const copy = [...workflow.steps];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    updateSteps(copy);
  };

  const handleDuplicateStep = (step: WorkflowStep) => {
    const copy: WorkflowStep = {
      ...step,
      id: `step_${Date.now()}`,
      title: `${step.title} (Copy)`,
    };
    const idx = workflow.steps.findIndex((s) => s.id === step.id);
    const next = [...workflow.steps];
    next.splice(idx + 1, 0, copy);
    updateSteps(next);
    setSelectedStepId(copy.id);
  };

  const handleDeleteStep = (stepId: string) => {
    const next = workflow.steps.filter((s) => s.id !== stepId);
    updateSteps(next);
    if (selectedStepId === stepId) {
      setSelectedStepId(next[0]?.id ?? '');
    }
  };

  const handleTestSingleStep = async (step: WorkflowStep) => {
    setRunningStepId(step.id);
    setSingleStepTrace(null);
    const result = await executeWorkflowStep(
      step,
      workflow,
      connectors,
      runtimeSecrets,
      { preview: true }
    );
    setSingleStepTrace(result.trace);
    setRunningStepId(null);
  };

  const handleFormatPayload = () => {
    if (!selectedStep) return;
    try {
      const parsed = JSON.parse(selectedStep.payloadTemplate);
      handleUpdateSelectedStep({ payloadTemplate: JSON.stringify(parsed, null, 2) });
    } catch {
      // Leave invalid JSON untouched so user can fix syntax
    }
  };

  const isPayloadValidJson = (() => {
    if (!selectedStep || !selectedStep.payloadTemplate.trim()) return true;
    try {
      JSON.parse(selectedStep.payloadTemplate);
      return true;
    } catch {
      return false;
    }
  })();

  const handleAddVariable = () => {
    const key = newVarKey.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
    if (!key) return;
    onUpdateWorkflow({
      ...workflow,
      updatedAt: new Date().toISOString(),
      variables: {
        ...workflow.variables,
        [key]: newVarVal,
      },
    });
    setNewVarKey('');
    setNewVarVal('');
  };

  const handleRemoveVariable = (key: string) => {
    const nextVars = { ...workflow.variables };
    delete nextVars[key];
    onUpdateWorkflow({
      ...workflow,
      updatedAt: new Date().toISOString(),
      variables: nextVars,
    });
  };

  const getTraceForStep = (stepId: string) => {
    if (singleStepTrace && singleStepTrace.stepId === stepId) {
      return singleStepTrace;
    }
    return latestTraces?.find((t) => t.stepId === stepId) ?? null;
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
      {/* Left/Center: Pipeline Canvas */}
      <div className="flex-1 min-w-0 overflow-y-auto p-6 lg:p-8">
        <div className="max-w-3xl mx-auto">
          {/* Workflow Header */}
          <div className="pb-6 border-b border-slate-200 flex flex-col gap-4">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
              <div className="flex-1 min-w-0">
                <input
                  type="text"
                  value={workflow.name}
                  onChange={(e) =>
                    onUpdateWorkflow({
                      ...workflow,
                      name: e.target.value,
                      updatedAt: new Date().toISOString(),
                    })
                  }
                  aria-label="Workflow name"
                  className="w-full font-display text-xl font-semibold text-slate-900 bg-transparent border border-transparent hover:border-slate-200 focus:border-blue-600 focus:bg-white rounded-md px-2 py-1 -mx-2 outline-none transition-colors"
                />
                <input
                  type="text"
                  value={workflow.description}
                  onChange={(e) =>
                    onUpdateWorkflow({
                      ...workflow,
                      description: e.target.value,
                      updatedAt: new Date().toISOString(),
                    })
                  }
                  placeholder="Describe what this workflow connects and patches..."
                  aria-label="Workflow description"
                  className="w-full text-sm text-slate-600 bg-transparent border border-transparent hover:border-slate-200 focus:border-blue-600 focus:bg-white rounded-md px-2 py-1 -mx-2 mt-1 outline-none transition-colors"
                />
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <div
                  className="inline-flex items-center p-1 bg-slate-100 rounded-lg"
                  role="group"
                  aria-label="Target environment"
                >
                  {ENVIRONMENTS.map((env) => (
                    <button
                      key={env}
                      type="button"
                      onClick={() =>
                        onUpdateWorkflow({
                          ...workflow,
                          environment: env,
                          updatedAt: new Date().toISOString(),
                        })
                      }
                      className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap shrink-0 ${
                        workflow.environment === env
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {env}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setInspectorMode(inspectorMode === 'variables' ? 'step' : 'variables')
                  }
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                    inspectorMode === 'variables'
                      ? 'bg-blue-50 border-blue-200 text-blue-700'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Variable className="w-3.5 h-3.5" />
                  <span className="tabular-nums">
                    Variables ({Object.keys(workflow.variables).length})
                  </span>
                </button>
              </div>
            </div>
          </div>

          {/* Pipeline Steps */}
          <div className="py-6">
            {workflow.steps.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-lg p-8 text-center">
                <h3 className="text-sm font-semibold text-slate-900">
                  No steps in this workflow yet
                </h3>
                <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
                  Add a trigger, transform, or cloud patch step below to start building your
                  pipeline.
                </p>
                <div className="mt-4">
                  <button
                    type="button"
                    onClick={() => handleAddStep('cloud_call')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors whitespace-nowrap"
                  >
                    <Plus className="w-4 h-4" />
                    Add First Step
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-0">
                {workflow.steps.map((step, index) => {
                  const isSelected =
                    inspectorMode === 'step' && step.id === selectedStepId;
                  const connector = connectors.find((c) => c.id === step.connectorId);
                  const trace = getTraceForStep(step.id);
                  const isNetworkStep =
                    step.kind === 'cloud_call' ||
                    step.kind === 'patch_sync' ||
                    step.kind === 'notify';

                  return (
                    <div key={step.id}>
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => {
                          setSelectedStepId(step.id);
                          setInspectorMode('step');
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedStepId(step.id);
                            setInspectorMode('step');
                          }
                        }}
                        className={`w-full text-left bg-white rounded-lg border p-4 transition-colors cursor-pointer ${
                          isSelected
                            ? 'border-blue-600 ring-1 ring-blue-600'
                            : 'border-slate-200 hover:border-slate-300'
                        } ${!step.enabled ? 'opacity-60' : ''}`}
                      >
                        <div className="flex items-start justify-between gap-4">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
                              <span className="font-mono tabular-nums font-medium text-slate-700">
                                {String(index + 1).padStart(2, '0')}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{STEP_KIND_LABELS[step.kind]}</span>
                              {isNetworkStep && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono truncate">
                                    {step.method} {step.endpointPath || '/'}
                                  </span>
                                </>
                              )}
                              {connector && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="truncate text-slate-700">
                                    {connector.name}
                                  </span>
                                </>
                              )}
                            </div>

                            <div className="text-sm font-semibold text-slate-900 truncate">
                              {step.title}
                            </div>

                            {step.notes && (
                              <p className="text-xs text-slate-500 mt-1 line-clamp-1">
                                {step.notes}
                              </p>
                            )}
                          </div>

                          <div
                            className="flex items-center gap-1 shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => handleMoveStep(index, -1)}
                              disabled={index === 0}
                              aria-label="Move step up"
                              className="p-1.5 text-slate-400 hover:text-slate-700 disabled:opacity-30 rounded hover:bg-slate-100"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveStep(index, 1)}
                              disabled={index === workflow.steps.length - 1}
                              aria-label="Move step down"
                              className="p-1.5 text-slate-400 hover:text-slate-700 disabled:opacity-30 rounded hover:bg-slate-100"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateSteps(
                                  workflow.steps.map((s) =>
                                    s.id === step.id ? { ...s, enabled: !s.enabled } : s
                                  )
                                )
                              }
                              aria-label={step.enabled ? 'Disable step' : 'Enable step'}
                              title={step.enabled ? 'Enabled' : 'Disabled'}
                              className={`p-1.5 rounded hover:bg-slate-100 ${
                                step.enabled ? 'text-emerald-600' : 'text-slate-400'
                              }`}
                            >
                              <Power className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Latest execution result inline line */}
                        {trace && (
                          <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-3 text-xs">
                            <span className="inline-flex items-center gap-1.5 font-medium">
                              {trace.status === 'success' ? (
                                <>
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                  <span className="text-emerald-700">
                                    Succeeded
                                    {trace.httpStatus ? ` · HTTP ${trace.httpStatus}` : ''}
                                  </span>
                                </>
                              ) : trace.status === 'error' ? (
                                <>
                                  <AlertCircle className="w-3.5 h-3.5 text-red-600" />
                                  <span className="text-red-700">Failed</span>
                                </>
                              ) : (
                                <span className="text-slate-500">Skipped</span>
                              )}
                            </span>

                            <span className="text-slate-500 font-mono tabular-nums">
                              {trace.mode === 'live_http'
                                ? 'Live HTTP'
                                : trace.mode === 'sandbox'
                                ? 'Sandbox'
                                : 'Bypassed'}{' '}
                              · {trace.durationMs}ms
                            </span>
                          </div>
                        )}
                      </div>

                      {index < workflow.steps.length - 1 && (
                        <div className="flex justify-center py-1" aria-hidden="true">
                          <div className="w-px h-5 bg-slate-300" />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Add Step Bar */}
            <div className="mt-6 pt-5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-slate-500 mr-1">
                  Add step:
                </span>
                {(Object.keys(STEP_KIND_LABELS) as StepKind[]).map((kind) => (
                  <button
                    key={kind}
                    type="button"
                    onClick={() => handleAddStep(kind)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3 h-3 text-slate-400" />
                    {STEP_KIND_LABELS[kind]}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={onRunPipeline}
                disabled={isRunningPipeline || workflow.steps.length === 0}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <Play className="w-3.5 h-3.5" />
                {isRunningPipeline ? 'Running...' : 'Run Pipeline'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Right Pane: Step or Variables Inspector */}
      <aside className="w-full lg:w-[400px] xl:w-[430px] shrink-0 bg-white border-t lg:border-t-0 lg:border-l border-slate-200 overflow-y-auto p-6">
        {inspectorMode === 'variables' ? (
          <div>
            <div className="flex items-center justify-between pb-4 border-b border-slate-200">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Workflow Variables
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Reference in any payload as {'{{VARIABLE_NAME}}'}.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectorMode('step')}
                className="text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap"
              >
                Back to Step
              </button>
            </div>

            <div className="mt-4 space-y-2.5">
              {Object.entries(workflow.variables).map(([key, val]) => (
                <div
                  key={key}
                  className="flex items-center gap-2 border border-slate-200 rounded-md px-3 py-2"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-mono font-medium text-slate-700 truncate">
                      {key}
                    </div>
                    <input
                      type="text"
                      value={val}
                      onChange={(e) =>
                        onUpdateWorkflow({
                          ...workflow,
                          updatedAt: new Date().toISOString(),
                          variables: {
                            ...workflow.variables,
                            [key]: e.target.value,
                          },
                        })
                      }
                      aria-label={`Value for ${key}`}
                      className="w-full text-xs font-mono text-slate-900 bg-transparent border-b border-transparent focus:border-blue-600 outline-none mt-1 pb-0.5"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveVariable(key)}
                    aria-label={`Remove variable ${key}`}
                    className="p-1 text-slate-400 hover:text-red-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="mt-5 pt-4 border-t border-slate-200 space-y-2.5">
              <div className="text-xs font-medium text-slate-700">Add Variable</div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={newVarKey}
                  onChange={(e) => setNewVarKey(e.target.value)}
                  placeholder="KEY_NAME"
                  className="px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-md focus:border-blue-600 outline-none"
                />
                <input
                  type="text"
                  value={newVarVal}
                  onChange={(e) => setNewVarVal(e.target.value)}
                  placeholder="Value"
                  className="px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-md focus:border-blue-600 outline-none"
                />
              </div>
              <button
                type="button"
                onClick={handleAddVariable}
                className="w-full py-2 text-xs font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors"
              >
                Save Variable
              </button>
            </div>
          </div>
        ) : !selectedStep ? (
          <div className="text-sm text-slate-500 py-8 text-center">
            Select a step in the pipeline to inspect and configure its cloud mapping.
          </div>
        ) : (
          <div className="space-y-5">
            <div className="flex items-start justify-between gap-2 pb-4 border-b border-slate-200">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Step Configuration
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {STEP_KIND_LABELS[selectedStep.kind]} ·{' '}
                  {selectedStep.enabled ? 'Enabled' : 'Disabled'}
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => handleDuplicateStep(selectedStep)}
                  title="Duplicate step"
                  aria-label="Duplicate step"
                  className="p-1.5 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100"
                >
                  <Copy className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteStep(selectedStep.id)}
                  title="Delete step"
                  aria-label="Delete step"
                  className="p-1.5 text-slate-500 hover:text-red-600 rounded hover:bg-red-50"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Step Title
              </label>
              <input
                type="text"
                value={selectedStep.title}
                onChange={(e) => handleUpdateSelectedStep({ title: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:border-blue-600 outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Step Type
                </label>
                <select
                  value={selectedStep.kind}
                  onChange={(e) =>
                    handleUpdateSelectedStep({ kind: e.target.value as StepKind })
                  }
                  className="w-full px-2.5 py-2 text-sm border border-slate-200 rounded-md bg-white focus:border-blue-600 outline-none"
                >
                  {(Object.keys(STEP_KIND_LABELS) as StepKind[]).map((kind) => (
                    <option key={kind} value={kind}>
                      {STEP_KIND_LABELS[kind]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Retry Limit
                </label>
                <input
                  type="number"
                  min={0}
                  max={5}
                  value={selectedStep.retryLimit}
                  onChange={(e) =>
                    handleUpdateSelectedStep({
                      retryLimit: Math.max(0, Math.min(5, Number(e.target.value) || 0)),
                    })
                  }
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-md focus:border-blue-600 outline-none"
                />
              </div>
            </div>

            {(selectedStep.kind === 'cloud_call' ||
              selectedStep.kind === 'patch_sync' ||
              selectedStep.kind === 'notify') && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Cloud Connector
                  </label>
                  <select
                    value={selectedStep.connectorId ?? ''}
                    onChange={(e) =>
                      handleUpdateSelectedStep({
                        connectorId: e.target.value || undefined,
                      })
                    }
                    className="w-full px-2.5 py-2 text-sm border border-slate-200 rounded-md bg-white focus:border-blue-600 outline-none"
                  >
                    <option value="">Select a cloud connector...</option>
                    {connectors.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.mode === 'live_http' ? 'Live HTTP' : 'Sandbox'})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Method
                    </label>
                    <select
                      value={selectedStep.method}
                      onChange={(e) =>
                        handleUpdateSelectedStep({
                          method: e.target.value as HttpMethod,
                        })
                      }
                      className="w-full px-2.5 py-2 text-sm font-mono border border-slate-200 rounded-md bg-white focus:border-blue-600 outline-none"
                    >
                      {HTTP_METHODS.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Endpoint Path
                    </label>
                    <input
                      type="text"
                      value={selectedStep.endpointPath}
                      onChange={(e) =>
                        handleUpdateSelectedStep({ endpointPath: e.target.value })
                      }
                      placeholder="/v1/workflows/patch"
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md focus:border-blue-600 outline-none"
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-medium text-slate-700">
                  JSON Payload Template
                </label>
                <button
                  type="button"
                  onClick={handleFormatPayload}
                  className="text-xs text-blue-600 hover:text-blue-700 font-medium"
                >
                  Format JSON
                </button>
              </div>
              <textarea
                rows={7}
                value={selectedStep.payloadTemplate}
                onChange={(e) =>
                  handleUpdateSelectedStep({ payloadTemplate: e.target.value })
                }
                spellCheck={false}
                className={`w-full px-3 py-2 text-xs font-mono leading-relaxed border rounded-md focus:outline-none ${
                  isPayloadValidJson
                    ? 'border-slate-200 focus:border-blue-600'
                    : 'border-red-400 focus:border-red-600 bg-red-50/30'
                }`}
              />
              {!isPayloadValidJson && (
                <p className="text-xs text-red-600 mt-1 flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  Payload must be valid JSON.
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Notes
              </label>
              <input
                type="text"
                value={selectedStep.notes}
                onChange={(e) => handleUpdateSelectedStep({ notes: e.target.value })}
                placeholder="Optional step notes..."
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:border-blue-600 outline-none"
              />
            </div>

            <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => handleTestSingleStep(selectedStep)}
                disabled={runningStepId === selectedStep.id}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5" />
                {runningStepId === selectedStep.id ? 'Testing...' : 'Test Step'}
              </button>
              <span className="text-xs text-slate-500 font-mono">
                ID: {selectedStep.id}
              </span>
            </div>

            {getTraceForStep(selectedStep.id) && (
              <div className="border border-slate-200 rounded-md p-3 bg-slate-50 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800">Step Output</span>
                  <span className="font-mono tabular-nums text-slate-500">
                    {getTraceForStep(selectedStep.id)!.durationMs}ms
                  </span>
                </div>
                {getTraceForStep(selectedStep.id)!.requestUrl && (
                  <div className="text-xs font-mono text-slate-600 break-all">
                    {getTraceForStep(selectedStep.id)!.requestUrl}
                  </div>
                )}
                <pre className="text-xs font-mono text-slate-800 bg-white border border-slate-200 rounded p-2.5 overflow-x-auto max-h-48">
                  {getTraceForStep(selectedStep.id)!.responseBody}
                </pre>
              </div>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}
