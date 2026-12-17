import type {
  CloudConnector,
  StepExecutionTrace,
  WorkflowDefinition,
  WorkflowRunRecord,
  WorkflowStep,
} from '../types/workflow';

/**
 * Pluggable CloudAdapter contract.
 * Implement or extend these helpers when connecting a dedicated cloud SDK
 * (e.g., Google Cloud Run, AWS SDK, Supabase, or custom gRPC/REST gateway).
 */
export interface CloudProbeResult {
  reachable: boolean;
  statusCode?: number;
  latencyMs: number;
  message: string;
}

export interface PatchDispatchResult {
  ok: boolean;
  mode: 'sandbox' | 'live_http';
  statusCode?: number;
  latencyMs: number;
  targetUrl: string;
  responsePreview: string;
}

function resolveTemplateVariables(
  raw: string,
  variables: Record<string, string>
): string {
  return raw.replace(/\{\{([A-Z0-9_]+)\}\}/gi, (fullMatch, key: string) => {
    if (Object.prototype.hasOwnProperty.call(variables, key)) {
      return variables[key];
    }
    return fullMatch;
  });
}

function buildConnectorHeaders(
  connector: CloudConnector,
  runtimeSecret?: string
): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...connector.defaultHeaders,
  };

  if (connector.authType === 'bearer_env') {
    const tokenValue = runtimeSecret?.trim() || connector.authTokenRef || 'UNSET_TOKEN';
    headers[connector.authHeaderName || 'Authorization'] = tokenValue.startsWith('Bearer ')
      ? tokenValue
      : `Bearer ${tokenValue}`;
  } else if (connector.authType === 'api_key_header') {
    const tokenValue = runtimeSecret?.trim() || connector.authTokenRef || 'UNSET_KEY';
    headers[connector.authHeaderName || 'x-api-key'] = tokenValue;
  }

  return headers;
}

function joinEndpointUrl(baseUrl: string, path: string): string {
  const cleanBase = baseUrl.trim().replace(/\/+$/, '');
  const cleanPath = path.trim();
  if (!cleanPath) {
    return cleanBase;
  }
  if (cleanPath.startsWith('http://') || cleanPath.startsWith('https://')) {
    return cleanPath;
  }
  return `${cleanBase}/${cleanPath.replace(/^\/+/, '')}`;
}

export async function probeConnector(
  connector: CloudConnector,
  runtimeSecret?: string
): Promise<CloudProbeResult> {
  const start = performance.now();

  if (connector.mode === 'sandbox') {
    await new Promise((resolve) => setTimeout(resolve, 140));
    const hasValidUrl = /^https?:\/\/.+/.test(connector.baseUrl.trim());
    return {
      reachable: hasValidUrl,
      statusCode: hasValidUrl ? 200 : undefined,
      latencyMs: Math.round(performance.now() - start),
      message: hasValidUrl
        ? `Sandbox check passed for ${connector.baseUrl}`
        : 'Enter a valid http:// or https:// base URL before switching to Live HTTP.',
    };
  }

  try {
    const headers = buildConnectorHeaders(connector, runtimeSecret);
    const response = await fetch(connector.baseUrl.trim(), {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(6000),
    });
    const latencyMs = Math.round(performance.now() - start);
    return {
      reachable: response.ok,
      statusCode: response.status,
      latencyMs,
      message: response.ok
        ? `Endpoint responded with HTTP ${response.status}`
        : `Endpoint reachable but returned HTTP ${response.status}`,
    };
  } catch (err) {
    const latencyMs = Math.round(performance.now() - start);
    const reason = err instanceof Error ? err.message : 'Network error';
    return {
      reachable: false,
      latencyMs,
      message: `Live probe failed (${reason}). Check CORS policy or use Sandbox mode while developing.`,
    };
  }
}

export async function executeWorkflowStep(
  step: WorkflowStep,
  workflow: WorkflowDefinition,
  connectors: CloudConnector[],
  runtimeSecrets: Record<string, string>,
  previousOutput: unknown
): Promise<{ trace: StepExecutionTrace; output: unknown }> {
  if (!step.enabled) {
    return {
      trace: {
        stepId: step.id,
        stepTitle: step.title,
        kind: step.kind,
        mode: 'skipped',
        status: 'skipped',
        durationMs: 0,
        responseBody: 'Step disabled; bypassed during execution.',
      },
      output: previousOutput,
    };
  }

  const start = performance.now();
  const connector = connectors.find((c) => c.id === step.connectorId);
  const interpolatedBody = resolveTemplateVariables(step.payloadTemplate, {
    ...workflow.variables,
    WORKFLOW_ID: workflow.id,
    ENVIRONMENT: workflow.environment,
  });

  // Validate JSON payload when method sends a body or step is local transform
  let parsedPayload: unknown = {};
  if (interpolatedBody.trim()) {
    try {
      parsedPayload = JSON.parse(interpolatedBody);
    } catch (parseErr) {
      const msg = parseErr instanceof Error ? parseErr.message : 'Invalid JSON';
      return {
        trace: {
          stepId: step.id,
          stepTitle: step.title,
          kind: step.kind,
          mode: connector?.mode ?? 'sandbox',
          status: 'error',
          durationMs: Math.round(performance.now() - start),
          requestPayload: interpolatedBody,
          responseBody: `Payload JSON syntax error: ${msg}`,
        },
        output: previousOutput,
      };
    }
  }

  // Local non-network steps (Trigger / Transform) or Sandbox connectors
  const shouldUseLiveHttp =
    connector !== undefined &&
    connector.mode === 'live_http' &&
    (step.kind === 'cloud_call' || step.kind === 'patch_sync' || step.kind === 'notify');

  if (!shouldUseLiveHttp) {
    await new Promise((resolve) => setTimeout(resolve, 90));
    const targetUrl = connector
      ? joinEndpointUrl(connector.baseUrl, step.endpointPath)
      : 'local://pipeline-runtime';

    const mergedOutput =
      step.kind === 'patch_sync' &&
      typeof previousOutput === 'object' &&
      previousOutput !== null &&
      typeof parsedPayload === 'object' &&
      parsedPayload !== null
        ? applyJsonMergePatch(previousOutput, parsedPayload)
        : {
            step: step.title,
            environment: workflow.environment,
            payload: parsedPayload,
            previous: previousOutput ?? null,
          };

    return {
      trace: {
        stepId: step.id,
        stepTitle: step.title,
        kind: step.kind,
        mode: 'sandbox',
        status: 'success',
        durationMs: Math.round(performance.now() - start),
        httpStatus: connector ? 200 : undefined,
        requestUrl: targetUrl,
        requestPayload: JSON.stringify(parsedPayload, null, 2),
        responseBody: JSON.stringify(mergedOutput, null, 2),
      },
      output: mergedOutput,
    };
  }

  // Live HTTP execution against connected cloud endpoint
  const targetUrl = joinEndpointUrl(connector.baseUrl, step.endpointPath);
  const headers = buildConnectorHeaders(connector, runtimeSecrets[connector.id]);

  try {
    const fetchInit: RequestInit = {
      method: step.method,
      headers,
      signal: AbortSignal.timeout(8000),
    };

    if (step.method !== 'GET' && step.method !== 'DELETE') {
      fetchInit.body = JSON.stringify(parsedPayload);
    }

    const response = await fetch(targetUrl, fetchInit);
    const text = await response.text();
    let parsedResponse: unknown = text;
    try {
      parsedResponse = JSON.parse(text);
    } catch {
      // Keep plain text response if non-JSON
    }

    return {
      trace: {
        stepId: step.id,
        stepTitle: step.title,
        kind: step.kind,
        mode: 'live_http',
        status: response.ok ? 'success' : 'error',
        durationMs: Math.round(performance.now() - start),
        httpStatus: response.status,
        requestUrl: targetUrl,
        requestPayload:
          step.method !== 'GET' ? JSON.stringify(parsedPayload, null, 2) : undefined,
        responseBody:
          typeof parsedResponse === 'string'
            ? parsedResponse || `HTTP ${response.status}`
            : JSON.stringify(parsedResponse, null, 2),
      },
      output: parsedResponse,
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Request failed';
    return {
      trace: {
        stepId: step.id,
        stepTitle: step.title,
        kind: step.kind,
        mode: 'live_http',
        status: 'error',
        durationMs: Math.round(performance.now() - start),
        requestUrl: targetUrl,
        requestPayload:
          step.method !== 'GET' ? JSON.stringify(parsedPayload, null, 2) : undefined,
        responseBody: `Live HTTP error: ${reason}. Verify endpoint availability and CORS headers.`,
      },
      output: previousOutput,
    };
  }
}

export async function runWorkflowPipeline(
  workflow: WorkflowDefinition,
  connectors: CloudConnector[],
  runtimeSecrets: Record<string, string>
): Promise<WorkflowRunRecord> {
  const startedAt = new Date().toISOString();
  const pipelineStart = performance.now();
  const traces: StepExecutionTrace[] = [];
  let currentOutput: unknown = {
    workflowId: workflow.id,
    environment: workflow.environment,
    startedAt,
  };
  let hasError = false;

  for (const step of workflow.steps) {
    if (hasError) {
      traces.push({
        stepId: step.id,
        stepTitle: step.title,
        kind: step.kind,
        mode: 'skipped',
        status: 'skipped',
        durationMs: 0,
        responseBody: 'Skipped because a preceding step failed.',
      });
      continue;
    }

    const result = await executeWorkflowStep(
      step,
      workflow,
      connectors,
      runtimeSecrets,
      currentOutput
    );
    traces.push(result.trace);
    currentOutput = result.output;

    if (result.trace.status === 'error') {
      hasError = true;
    }
  }

  const liveCount = traces.filter((t) => t.mode === 'live_http').length;
  const modeSummary =
    liveCount === 0
      ? 'Sandbox'
      : liveCount === traces.filter((t) => t.mode !== 'skipped').length
      ? 'Live HTTP'
      : 'Hybrid';

  return {
    id: `run_${Date.now()}`,
    workflowId: workflow.id,
    workflowName: workflow.name,
    startedAt,
    totalDurationMs: Math.round(performance.now() - pipelineStart),
    outcome: hasError ? 'failed' : 'success',
    modeSummary,
    traces,
  };
}

/**
 * RFC 7396 JSON Merge Patch implementation.
 * Recursively merges patch fields onto target, deleting keys set to null.
 */
export function applyJsonMergePatch(target: unknown, patch: unknown): unknown {
  if (typeof patch !== 'object' || patch === null || Array.isArray(patch)) {
    return patch;
  }

  const base: Record<string, unknown> =
    typeof target === 'object' && target !== null && !Array.isArray(target)
      ? { ...(target as Record<string, unknown>) }
      : {};

  for (const [key, value] of Object.entries(patch as Record<string, unknown>)) {
    if (value === null) {
      delete base[key];
    } else {
      base[key] = applyJsonMergePatch(base[key], value);
    }
  }

  return base;
}

export async function pushWorkflowPatch(
  connector: CloudConnector,
  endpointPath: string,
  patchPayload: unknown,
  runtimeSecret?: string
): Promise<PatchDispatchResult> {
  const start = performance.now();
  const targetUrl = joinEndpointUrl(connector.baseUrl, endpointPath);

  if (connector.mode === 'sandbox') {
    await new Promise((resolve) => setTimeout(resolve, 120));
    return {
      ok: true,
      mode: 'sandbox',
      statusCode: 200,
      latencyMs: Math.round(performance.now() - start),
      targetUrl,
      responsePreview: JSON.stringify(
        {
          acknowledged: true,
          mode: 'sandbox',
          target: targetUrl,
          appliedPatch: patchPayload,
        },
        null,
        2
      ),
    };
  }

  try {
    const response = await fetch(targetUrl, {
      method: 'PATCH',
      headers: buildConnectorHeaders(connector, runtimeSecret),
      body: JSON.stringify(patchPayload),
      signal: AbortSignal.timeout(8000),
    });
    const text = await response.text();
    return {
      ok: response.ok,
      mode: 'live_http',
      statusCode: response.status,
      latencyMs: Math.round(performance.now() - start),
      targetUrl,
      responsePreview: text || `HTTP ${response.status}`,
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Network error';
    return {
      ok: false,
      mode: 'live_http',
      latencyMs: Math.round(performance.now() - start),
      targetUrl,
      responsePreview: `Dispatch failed: ${reason}`,
    };
  }
}

export function generateCurlSnippet(
  connector: CloudConnector,
  endpointPath: string,
  payload: unknown
): string {
  const url = joinEndpointUrl(connector.baseUrl, endpointPath);
  const authLine =
    connector.authType === 'bearer_env'
      ? `  -H "${connector.authHeaderName || 'Authorization'}: Bearer $CLOUD_TOKEN" \\\n`
      : connector.authType === 'api_key_header'
      ? `  -H "${connector.authHeaderName || 'x-api-key'}: $CLOUD_API_KEY" \\\n`
      : '';

  return `curl -X PATCH "${url}" \\\n  -H "Content-Type: application/json" \\\n${authLine}  -d '${JSON.stringify(
    payload,
    null,
    2
  )}'`;
}

export function generateTypeScriptAdapterSnippet(
  connector: CloudConnector,
  endpointPath: string
): string {
  const url = joinEndpointUrl(connector.baseUrl, endpointPath);
  return `export async function patchCloudWorkflow(patch: Record<string, unknown>, token: string) {
  const response = await fetch("${url}", {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      "${connector.authHeaderName || 'Authorization'}": ${
    connector.authType === 'bearer_env' ? '`Bearer ${token}`' : 'token'
  },
    },
    body: JSON.stringify(patch),
  });

  if (!response.ok) {
    throw new Error(\`Cloud patch failed: HTTP \${response.status}\`);
  }
  return response.json();
}`;
}
