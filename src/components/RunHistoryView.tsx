import { useState } from 'react';
import { AlertCircle, CheckCircle2, Trash2 } from 'lucide-react';
import type { WorkflowRunRecord } from '../types/workflow';

interface RunHistoryViewProps {
  runs: WorkflowRunRecord[];
  onClearHistory: () => void;
}

export function RunHistoryView({ runs, onClearHistory }: RunHistoryViewProps) {
  const [filter, setFilter] = useState<'all' | 'success' | 'failed'>('all');
  const [search, setSearch] = useState('');
  const [selectedRunId, setSelectedRunId] = useState<string>(runs[0]?.id ?? '');

  const filteredRuns = runs.filter((run) => {
    if (filter !== 'all' && run.outcome !== filter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      run.workflowName.toLowerCase().includes(q) ||
      run.modeSummary.toLowerCase().includes(q)
    );
  });

  const selectedRun =
    runs.find((r) => r.id === selectedRunId) ?? filteredRuns[0] ?? null;

  return (
    <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
      <div className="flex-1 min-w-0 overflow-y-auto p-6 lg:p-8">
        <div className="max-w-4xl mx-auto space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-slate-200">
            <div>
              <h1 className="font-display text-xl font-semibold text-slate-900">
                Run History
              </h1>
              <p className="text-sm text-slate-600 mt-1">
                Execution traces for local dry-runs and live cloud HTTP dispatches.
              </p>
            </div>
            {runs.length > 0 && (
              <button
                type="button"
                onClick={onClearHistory}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear Log
              </button>
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="inline-flex p-1 bg-slate-100 rounded-lg self-start">
              {(['all', 'success', 'failed'] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setFilter(status)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap ${
                    filter === status
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {status === 'all' ? 'All Runs' : status}
                </button>
              ))}
            </div>

            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search workflow runs..."
              aria-label="Search workflow runs"
              className="w-full sm:w-56 px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-md focus:border-blue-600 outline-none"
            />
          </div>

          {filteredRuns.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-lg p-8 text-center">
              <h3 className="text-sm font-semibold text-slate-900">
                No execution records found
              </h3>
              <p className="text-sm text-slate-500 mt-1">
                Run a workflow from the Workflow Station to record step-by-step cloud
                traces here.
              </p>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-4">Workflow</th>
                    <th className="py-2.5 px-4">Mode</th>
                    <th className="py-2.5 px-4">Outcome</th>
                    <th className="py-2.5 px-4 text-right">Duration</th>
                    <th className="py-2.5 px-4 text-right hidden sm:table-cell">
                      Timestamp
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {filteredRuns.map((run) => {
                    const isSelected = selectedRun?.id === run.id;
                    return (
                      <tr
                        key={run.id}
                        onClick={() => setSelectedRunId(run.id)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-blue-50/60' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-2.5 px-4 font-medium text-slate-900 truncate max-w-[200px]">
                          {run.workflowName}
                        </td>
                        <td className="py-2.5 px-4 text-xs font-mono text-slate-600 whitespace-nowrap">
                          {run.modeSummary}
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          {run.outcome === 'success' ? (
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                              Succeeded
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700">
                              <AlertCircle className="w-3.5 h-3.5 text-red-600" />
                              Failed
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right text-xs font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {run.totalDurationMs}ms
                        </td>
                        <td className="py-2.5 px-4 text-right text-xs font-mono tabular-nums text-slate-500 hidden sm:table-cell whitespace-nowrap">
                          {new Date(run.startedAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit',
                          })}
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

      {/* Right: Step-by-Step Trace Details */}
      <aside className="w-full lg:w-[400px] xl:w-[430px] shrink-0 bg-white border-t lg:border-t-0 lg:border-l border-slate-200 overflow-y-auto p-6">
        {!selectedRun ? (
          <div className="text-sm text-slate-500 py-8 text-center">
            Select a run record to inspect step traces and payloads.
          </div>
        ) : (
          <div className="space-y-4">
            <div className="pb-4 border-b border-slate-200">
              <h2 className="text-sm font-semibold text-slate-900">
                {selectedRun.workflowName}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                {selectedRun.modeSummary} · {selectedRun.totalDurationMs}ms ·{' '}
                {selectedRun.traces.length} steps
              </p>
            </div>

            <div className="space-y-3">
              {selectedRun.traces.map((trace, idx) => (
                <div
                  key={`${trace.stepId}_${idx}`}
                  className="border border-slate-200 rounded-md p-3 space-y-2 bg-slate-50/60"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-900 truncate">
                      {String(idx + 1).padStart(2, '0')}. {trace.stepTitle}
                    </span>
                    <span className="font-mono tabular-nums text-slate-500 shrink-0">
                      {trace.durationMs}ms
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-xs text-slate-600">
                    <span>
                      {trace.status === 'success'
                        ? 'Succeeded'
                        : trace.status === 'error'
                        ? 'Failed'
                        : 'Skipped'}
                      {trace.httpStatus ? ` · HTTP ${trace.httpStatus}` : ''}
                    </span>
                    <span className="font-mono">{trace.mode}</span>
                  </div>

                  {trace.requestUrl && (
                    <div className="text-xs font-mono text-slate-500 break-all">
                      {trace.requestUrl}
                    </div>
                  )}

                  <pre className="text-xs font-mono text-slate-800 bg-white border border-slate-200 rounded p-2 overflow-x-auto max-h-40">
                    {trace.responseBody}
                  </pre>
                </div>
              ))}
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
