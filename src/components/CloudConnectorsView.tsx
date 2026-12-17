import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CircleDashed,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type {
  AuthType,
  CloudConnector,
  CloudProviderType,
  ConnectionMode,
} from '../types/workflow';
import { PROVIDER_TEMPLATES } from '../data/defaults';
import { probeConnector, type CloudProbeResult } from '../services/cloudAdapter';

interface CloudConnectorsViewProps {
  connectors: CloudConnector[];
  runtimeSecrets: Record<string, string>;
  onUpdateRuntimeSecret: (connectorId: string, secret: string) => void;
  onAddConnector: (connector: CloudConnector) => void;
  onUpdateConnector: (connector: CloudConnector) => void;
  onDeleteConnector: (connectorId: string) => void;
}

export function CloudConnectorsView({
  connectors,
  runtimeSecrets,
  onUpdateRuntimeSecret,
  onAddConnector,
  onUpdateConnector,
  onDeleteConnector,
}: CloudConnectorsViewProps) {
  const [selectedId, setSelectedId] = useState<string>(connectors[0]?.id ?? '');
  const [probingId, setProbingId] = useState<string | null>(null);
  const [probeResult, setProbeResult] = useState<Record<string, CloudProbeResult>>({});
  const [searchQuery, setSearchQuery] = useState('');

  const filteredConnectors = connectors.filter((c) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      c.baseUrl.toLowerCase().includes(q) ||
      c.region.toLowerCase().includes(q)
    );
  });

  const selected =
    connectors.find((c) => c.id === selectedId) ?? filteredConnectors[0] ?? null;

  const handleCreateFromTemplate = (provider: CloudProviderType) => {
    const tpl = PROVIDER_TEMPLATES[provider];
    const next: CloudConnector = {
      id: `conn_${Date.now()}`,
      name: `${tpl.label} Connector`,
      provider,
      baseUrl: tpl.defaultBaseUrl,
      region: tpl.defaultRegion,
      authType: tpl.authType,
      authHeaderName: tpl.authHeaderName,
      authTokenRef: tpl.authTokenRef,
      mode: 'sandbox',
      status: 'untested',
      defaultHeaders: {},
    };
    onAddConnector(next);
    setSelectedId(next.id);
  };

  const handleTestConnection = async (connector: CloudConnector) => {
    setProbingId(connector.id);
    const result = await probeConnector(connector, runtimeSecrets[connector.id]);
    setProbeResult((prev) => ({ ...prev, [connector.id]: result }));
    onUpdateConnector({
      ...connector,
      status: result.reachable ? 'connected' : 'unreachable',
      lastCheckedAt: new Date().toISOString(),
    });
    setProbingId(null);
  };

  const renderStatusLabel = (status: CloudConnector['status']) => {
    if (status === 'connected') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          Connected
        </span>
      );
    }
    if (status === 'unreachable') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700">
          <AlertCircle className="w-3.5 h-3.5 text-red-600 shrink-0" />
          Unreachable
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
        <CircleDashed className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        Untested
      </span>
    );
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
      {/* Left: Connector Directory & Templates */}
      <div className="flex-1 min-w-0 overflow-y-auto p-6 lg:p-8">
        <div className="max-w-4xl mx-auto space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-slate-200">
            <div>
              <h1 className="font-display text-xl font-semibold text-slate-900">
                Cloud Connectors
              </h1>
              <p className="text-sm text-slate-600 mt-1">
                Configure endpoints once and bind them to any workflow step or patch
                target.
              </p>
            </div>
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter connectors..."
              aria-label="Filter connectors"
              className="w-full sm:w-56 px-3 py-2 text-sm bg-white border border-slate-200 rounded-md focus:border-blue-600 outline-none"
            />
          </div>

          {/* Quick Templates */}
          <div>
            <div className="text-xs font-medium text-slate-500 mb-2.5">
              Quick-add from cloud template
            </div>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(PROVIDER_TEMPLATES) as CloudProviderType[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleCreateFromTemplate(key)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5 text-slate-400" />
                  {PROVIDER_TEMPLATES[key].label}
                </button>
              ))}
            </div>
          </div>

          {/* Connectors Table */}
          {filteredConnectors.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-lg p-8 text-center">
              <h3 className="text-sm font-semibold text-slate-900">
                No matching connectors
              </h3>
              <p className="text-sm text-slate-500 mt-1">
                Create a connector from a cloud template above or clear your search filter.
              </p>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-4">Connector</th>
                    <th className="py-2.5 px-4 hidden sm:table-cell">Provider · Region</th>
                    <th className="py-2.5 px-4">Mode</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {filteredConnectors.map((conn) => {
                    const isSelected = selected?.id === conn.id;
                    return (
                      <tr
                        key={conn.id}
                        onClick={() => setSelectedId(conn.id)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-blue-50/60' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-3 px-4 min-w-0">
                          <div className="font-medium text-slate-900 truncate">
                            {conn.name}
                          </div>
                          <div className="text-xs font-mono text-slate-500 truncate max-w-xs">
                            {conn.baseUrl}
                          </div>
                        </td>
                        <td className="py-3 px-4 hidden sm:table-cell text-xs text-slate-600 whitespace-nowrap">
                          {PROVIDER_TEMPLATES[conn.provider].label} · {conn.region}
                        </td>
                        <td className="py-3 px-4 text-xs font-mono text-slate-700 whitespace-nowrap">
                          {conn.mode === 'live_http' ? 'Live HTTP' : 'Sandbox'}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          {renderStatusLabel(conn.status)}
                        </td>
                        <td
                          className="py-3 px-4 text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => handleTestConnection(conn)}
                            disabled={probingId === conn.id}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded transition-colors"
                          >
                            <RefreshCw
                              className={`w-3 h-3 ${
                                probingId === conn.id ? 'animate-spin' : ''
                              }`}
                            />
                            {probingId === conn.id ? 'Checking' : 'Test'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Right: Connector Configuration Inspector */}
      <aside className="w-full lg:w-[400px] xl:w-[430px] shrink-0 bg-white border-t lg:border-t-0 lg:border-l border-slate-200 overflow-y-auto p-6">
        {!selected ? (
          <div className="text-sm text-slate-500 py-8 text-center">
            Select a connector to edit endpoint URLs, authentication, and mode.
          </div>
        ) : (
          <div className="space-y-5">
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-200">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Connector Settings
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {PROVIDER_TEMPLATES[selected.provider].label} · {selected.region}
                </p>
              </div>
              {connectors.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    onDeleteConnector(selected.id);
                    const remaining = connectors.filter((c) => c.id !== selected.id);
                    setSelectedId(remaining[0]?.id ?? '');
                  }}
                  aria-label={`Delete ${selected.name}`}
                  className="p-1.5 text-slate-400 hover:text-red-600 rounded hover:bg-red-50"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Connector Name
              </label>
              <input
                type="text"
                value={selected.name}
                onChange={(e) =>
                  onUpdateConnector({ ...selected, name: e.target.value })
                }
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:border-blue-600 outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Base URL
              </label>
              <input
                type="url"
                value={selected.baseUrl}
                onChange={(e) =>
                  onUpdateConnector({
                    ...selected,
                    baseUrl: e.target.value,
                    status: 'untested',
                  })
                }
                placeholder="https://your-service.a.run.app"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md focus:border-blue-600 outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Provider
                </label>
                <select
                  value={selected.provider}
                  onChange={(e) =>
                    onUpdateConnector({
                      ...selected,
                      provider: e.target.value as CloudProviderType,
                    })
                  }
                  className="w-full px-2.5 py-2 text-sm border border-slate-200 rounded-md bg-white focus:border-blue-600 outline-none"
                >
                  {(Object.keys(PROVIDER_TEMPLATES) as CloudProviderType[]).map((k) => (
                    <option key={k} value={k}>
                      {PROVIDER_TEMPLATES[k].label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Region
                </label>
                <input
                  type="text"
                  value={selected.region}
                  onChange={(e) =>
                    onUpdateConnector({ ...selected, region: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md focus:border-blue-600 outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Dispatch Mode
              </label>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                {(['sandbox', 'live_http'] as ConnectionMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onUpdateConnector({ ...selected, mode })}
                    className={`py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      selected.mode === mode
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {mode === 'sandbox' ? 'Sandbox (Dry-Run)' : 'Live HTTP'}
                  </button>
                ))}
              </div>
              <p className="text-xs text-slate-500 mt-1.5">
                Use Sandbox while designing locally; switch to Live HTTP to send real
                requests to your cloud endpoint.
              </p>
            </div>

            <div className="pt-2 border-t border-slate-200 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Auth Scheme
                  </label>
                  <select
                    value={selected.authType}
                    onChange={(e) =>
                      onUpdateConnector({
                        ...selected,
                        authType: e.target.value as AuthType,
                      })
                    }
                    className="w-full px-2.5 py-2 text-sm border border-slate-200 rounded-md bg-white focus:border-blue-600 outline-none"
                  >
                    <option value="none">None</option>
                    <option value="bearer_env">Bearer Token</option>
                    <option value="api_key_header">API Key Header</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Header Name
                  </label>
                  <input
                    type="text"
                    disabled={selected.authType === 'none'}
                    value={selected.authHeaderName}
                    onChange={(e) =>
                      onUpdateConnector({
                        ...selected,
                        authHeaderName: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md disabled:bg-slate-50 focus:border-blue-600 outline-none"
                  />
                </div>
              </div>

              {selected.authType !== 'none' && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Export Placeholder Reference
                    </label>
                    <input
                      type="text"
                      value={selected.authTokenRef}
                      onChange={(e) =>
                        onUpdateConnector({
                          ...selected,
                          authTokenRef: e.target.value,
                        })
                      }
                      placeholder="{{CLOUD_API_TOKEN}}"
                      className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-md focus:border-blue-600 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Session Token (Memory Only — Never Saved)
                    </label>
                    <input
                      type="password"
                      value={runtimeSecrets[selected.id] ?? ''}
                      onChange={(e) =>
                        onUpdateRuntimeSecret(selected.id, e.target.value)
                      }
                      placeholder="Paste temporary token for live HTTP tests"
                      className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-md focus:border-blue-600 outline-none"
                    />
                  </div>
                </>
              )}
            </div>

            <div className="pt-2 border-t border-slate-200 space-y-3">
              <button
                type="button"
                onClick={() => handleTestConnection(selected)}
                disabled={probingId === selected.id}
                className="w-full py-2 px-4 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-md transition-colors"
              >
                {probingId === selected.id
                  ? 'Testing Endpoint...'
                  : 'Test Cloud Connection'}
              </button>

              {probeResult[selected.id] && (
                <div
                  className={`p-3 rounded-md border text-xs space-y-1 ${
                    probeResult[selected.id].reachable
                      ? 'bg-emerald-50/60 border-emerald-200 text-emerald-900'
                      : 'bg-red-50/60 border-red-200 text-red-900'
                  }`}
                >
                  <div className="flex items-center justify-between font-medium">
                    <span>
                      {probeResult[selected.id].reachable
                        ? 'Connection Ready'
                        : 'Check Failed'}
                    </span>
                    <span className="font-mono tabular-nums">
                      {probeResult[selected.id].latencyMs}ms
                    </span>
                  </div>
                  <p className="text-slate-700">{probeResult[selected.id].message}</p>
                </div>
              )}
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
