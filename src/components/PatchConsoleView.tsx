import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Send,
  Upload,
} from 'lucide-react';
import type { CloudConnector, WorkflowDefinition } from '../types/workflow';
import {
  applyJsonMergePatch,
  generateCurlSnippet,
  generateTypeScriptAdapterSnippet,
  pushWorkflowPatch,
  type PatchDispatchResult,
} from '../services/cloudAdapter';

interface PatchConsoleViewProps {
  workflow: WorkflowDefinition;
  connectors: CloudConnector[];
  runtimeSecrets: Record<string, string>;
  onUpdateWorkflow: (updated: WorkflowDefinition) => void;
  onImportBundle: (workflows: WorkflowDefinition[], connectors?: CloudConnector[]) => void;
}

const PATCH_PRESETS: { label: string; patch: Record<string, unknown> }[] = [
  {
    label: 'Switch to Production',
    patch: {
      environment: 'production',
      variables: {
        SCHEMA_VERSION: '2026.2',
      },
    },
  },
  {
    label: 'Update Project ID',
    patch: {
      variables: {
        PROJECT_ID: 'prod-cloud-cluster-01',
        REGION: 'us-central1',
      },
    },
  },
  {
    label: 'Rename & Tag',
    patch: {
      description: 'Patched via RelayStation cloud sync manifest.',
    },
  },
];

export function PatchConsoleView({
  workflow,
  connectors,
  runtimeSecrets,
  onUpdateWorkflow,
  onImportBundle,
}: PatchConsoleViewProps) {
  const [patchText, setPatchText] = useState<string>(() =>
    JSON.stringify(
      {
        environment: workflow.environment,
        variables: {
          ...workflow.variables,
        },
      },
      null,
      2
    )
  );
  const [targetConnectorId, setTargetConnectorId] = useState<string>(
    connectors[0]?.id ?? ''
  );
  const [endpointPath, setEndpointPath] = useState<string>('/v1/workflows/patch');
  const [dispatching, setDispatching] = useState(false);
  const [dispatchResult, setDispatchResult] = useState<PatchDispatchResult | null>(null);
  const [localApplyBanner, setLocalApplyBanner] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [snippetTab, setSnippetTab] = useState<'curl' | 'typescript'>('typescript');
  const [copiedSnippet, setCopiedSnippet] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const selectedConnector =
    connectors.find((c) => c.id === targetConnectorId) ?? connectors[0] ?? null;

  const parsedPatch = useMemo(() => {
    try {
      const value = JSON.parse(patchText);
      return { valid: true as const, value };
    } catch (err) {
      return {
        valid: false as const,
        error: err instanceof Error ? err.message : 'Invalid JSON',
      };
    }
  }, [patchText]);

  const previewMergedWorkflow = useMemo(() => {
    if (!parsedPatch.valid) return null;
    return applyJsonMergePatch(workflow, parsedPatch.value) as WorkflowDefinition;
  }, [workflow, parsedPatch]);

  const handleApplyLocally = () => {
    if (!previewMergedWorkflow) return;
    onUpdateWorkflow({
      ...previewMergedWorkflow,
      id: workflow.id,
      steps: Array.isArray(previewMergedWorkflow.steps)
        ? previewMergedWorkflow.steps
        : workflow.steps,
      variables:
        typeof previewMergedWorkflow.variables === 'object' &&
        previewMergedWorkflow.variables !== null
          ? previewMergedWorkflow.variables
          : workflow.variables,
      updatedAt: new Date().toISOString(),
    });
    setLocalApplyBanner('Merge patch applied to active workflow.');
    setTimeout(() => setLocalApplyBanner(null), 3000);
  };

  const handleDispatchToCloud = async () => {
    if (!selectedConnector || !parsedPatch.valid) return;
    setDispatching(true);
    setDispatchResult(null);
    const payload = {
      workflowId: workflow.id,
      workflowName: workflow.name,
      environment: workflow.environment,
      patch: parsedPatch.value,
      manifest: previewMergedWorkflow,
    };
    const result = await pushWorkflowPatch(
      selectedConnector,
      endpointPath,
      payload,
      runtimeSecrets[selectedConnector.id]
    );
    setDispatchResult(result);
    setDispatching(false);
  };

  const handleExportManifest = () => {
    const bundle = {
      exportedAt: new Date().toISOString(),
      workflow,
      connectors: connectors.map((c) => ({
        ...c,
        // Never export in-memory secrets; keep placeholder references only
        authTokenRef: c.authTokenRef,
      })),
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${workflow.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      if (json.workflow && Array.isArray(json.workflow.steps)) {
        onImportBundle([json.workflow], Array.isArray(json.connectors) ? json.connectors : undefined);
      } else if (Array.isArray(json.workflows)) {
        onImportBundle(json.workflows, Array.isArray(json.connectors) ? json.connectors : undefined);
      } else if (Array.isArray(json.steps) && typeof json.name === 'string') {
        onImportBundle([json]);
      } else {
        setImportError('Unrecognized JSON format. Expecting a workflow manifest.');
      }
    } catch {
      setImportError('Failed to parse uploaded JSON file.');
    }
    e.target.value = '';
  };

  const activeSnippet = useMemo(() => {
    if (!selectedConnector) return '';
    const payload = parsedPatch.valid
      ? { workflowId: workflow.id, patch: parsedPatch.value }
      : { workflowId: workflow.id, patch: {} };

    return snippetTab === 'curl'
      ? generateCurlSnippet(selectedConnector, endpointPath, payload)
      : generateTypeScriptAdapterSnippet(selectedConnector, endpointPath);
  }, [selectedConnector, endpointPath, parsedPatch, snippetTab, workflow.id]);

  const handleCopySnippet = async () => {
    if (!activeSnippet) return;
    try {
      await navigator.clipboard.writeText(activeSnippet);
      setCopiedSnippet(true);
      setTimeout(() => setCopiedSnippet(false), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-6 lg:p-8">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-slate-200">
          <div>
            <h1 className="font-display text-xl font-semibold text-slate-900">
              Patch Console
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Author RFC 7396 JSON Merge Patches, apply updates locally, or push patches
              directly to your cloud endpoint.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleImportFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              Import JSON
            </button>
            <button
              type="button"
              onClick={handleExportManifest}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Export Bundle
            </button>
          </div>
        </div>

        {importError && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-800 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
            <span>{importError}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          {/* Left: Patch Authoring & Local Merge */}
          <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">
                JSON Merge Patch Payload
              </h2>
              <span className="text-xs font-mono text-slate-500">
                Target: {workflow.name}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-slate-500">Presets:</span>
              {PATCH_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setPatchText(JSON.stringify(preset.patch, null, 2))}
                  className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded transition-colors whitespace-nowrap"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <textarea
              rows={11}
              value={patchText}
              onChange={(e) => setPatchText(e.target.value)}
              spellCheck={false}
              aria-label="JSON Merge Patch editor"
              className={`w-full px-3 py-2.5 text-xs font-mono leading-relaxed border rounded-md focus:outline-none ${
                parsedPatch.valid
                  ? 'border-slate-200 focus:border-blue-600'
                  : 'border-red-400 bg-red-50/30 focus:border-red-600'
              }`}
            />

            {!parsedPatch.valid && (
              <div className="text-xs text-red-600 flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{parsedPatch.error}</span>
              </div>
            )}

            <div className="flex items-center justify-between gap-3 pt-1">
              <button
                type="button"
                onClick={handleApplyLocally}
                disabled={!parsedPatch.valid}
                className="px-4 py-2 text-xs font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap"
              >
                Apply Patch Locally
              </button>
              {localApplyBanner && (
                <span className="text-xs font-medium text-emerald-700 inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  {localApplyBanner}
                </span>
              )}
            </div>

            {previewMergedWorkflow && (
              <div className="pt-4 border-t border-slate-200">
                <div className="text-xs font-medium text-slate-600 mb-2">
                  Merged Manifest Preview (Environment & Variables)
                </div>
                <pre className="text-xs font-mono text-slate-700 bg-slate-50 border border-slate-200 rounded-md p-3 overflow-x-auto max-h-48">
                  {JSON.stringify(
                    {
                      id: previewMergedWorkflow.id,
                      name: previewMergedWorkflow.name,
                      environment: previewMergedWorkflow.environment,
                      description: previewMergedWorkflow.description,
                      variables: previewMergedWorkflow.variables,
                      stepCount: previewMergedWorkflow.steps?.length ?? 0,
                    },
                    null,
                    2
                  )}
                </pre>
              </div>
            )}
          </section>

          {/* Right: Cloud Push & Integration Code */}
          <section className="space-y-6">
            <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Push Patch to Cloud Endpoint
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Send this workflow patch via HTTP PATCH to any configured connector.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Target Connector
                  </label>
                  <select
                    value={selectedConnector?.id ?? ''}
                    onChange={(e) => setTargetConnectorId(e.target.value)}
                    className="w-full px-2.5 py-2 text-sm border border-slate-200 rounded-md bg-white focus:border-blue-600 outline-none"
                  >
                    {connectors.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.mode === 'live_http' ? 'Live' : 'Sandbox'})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Patch Endpoint Path
                  </label>
                  <input
                    type="text"
                    value={endpointPath}
                    onChange={(e) => setEndpointPath(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md focus:border-blue-600 outline-none"
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={handleDispatchToCloud}
                disabled={dispatching || !selectedConnector || !parsedPatch.valid}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-md transition-colors"
              >
                <Send className="w-3.5 h-3.5" />
                {dispatching
                  ? 'Dispatching Patch...'
                  : `Send PATCH (${
                      selectedConnector?.mode === 'live_http' ? 'Live HTTP' : 'Sandbox'
                    })`}
              </button>

              {dispatchResult && (
                <div className="border border-slate-200 rounded-md p-3 bg-slate-50 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span
                      className={`inline-flex items-center gap-1.5 font-medium ${
                        dispatchResult.ok ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {dispatchResult.ok ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <AlertCircle className="w-3.5 h-3.5 text-red-600" />
                      )}
                      {dispatchResult.ok ? 'Patch Dispatched' : 'Dispatch Failed'}
                      {dispatchResult.statusCode
                        ? ` · HTTP ${dispatchResult.statusCode}`
                        : ''}
                    </span>
                    <span className="font-mono tabular-nums text-slate-500">
                      {dispatchResult.latencyMs}ms
                    </span>
                  </div>
                  <div className="text-xs font-mono text-slate-600 break-all">
                    {dispatchResult.targetUrl}
                  </div>
                  <pre className="text-xs font-mono text-slate-800 bg-white border border-slate-200 rounded p-2.5 overflow-x-auto max-h-44">
                    {dispatchResult.responsePreview}
                  </pre>
                </div>
              )}
            </div>

            {/* Copyable Cloud Integration Snippets */}
            <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-slate-900">
                  Cloud Adapter Snippet
                </h2>
                <div className="flex items-center gap-2">
                  <div className="inline-flex p-0.5 bg-slate-100 rounded-md">
                    <button
                      type="button"
                      onClick={() => setSnippetTab('typescript')}
                      className={`px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                        snippetTab === 'typescript'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      TypeScript
                    </button>
                    <button
                      type="button"
                      onClick={() => setSnippetTab('curl')}
                      className={`px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                        snippetTab === 'curl'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      cURL
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopySnippet}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-md"
                  >
                    {copiedSnippet ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Copy
                      </>
                    )}
                  </button>
                </div>
              </div>
              <pre className="text-xs font-mono text-slate-800 bg-slate-50 border border-slate-200 rounded-md p-3 overflow-x-auto leading-relaxed">
                {activeSnippet}
              </pre>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
