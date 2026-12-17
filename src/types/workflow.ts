export type CloudProviderType =
  | 'cloud_run'
  | 'aws_lambda'
  | 'webhook'
  | 'rest_api'
  | 'storage_bucket';

export type AuthType = 'none' | 'bearer_env' | 'api_key_header';

export type ConnectionMode = 'sandbox' | 'live_http';

export type ConnectionStatus = 'untested' | 'connected' | 'unreachable';

export interface CloudConnector {
  id: string;
  name: string;
  provider: CloudProviderType;
  baseUrl: string;
  region: string;
  authType: AuthType;
  authHeaderName: string;
  authTokenRef: string;
  mode: ConnectionMode;
  status: ConnectionStatus;
  lastCheckedAt?: string;
  defaultHeaders: Record<string, string>;
}

export type StepKind = 'trigger' | 'transform' | 'cloud_call' | 'patch_sync' | 'notify';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface WorkflowStep {
  id: string;
  title: string;
  kind: StepKind;
  enabled: boolean;
  connectorId?: string;
  endpointPath: string;
  method: HttpMethod;
  payloadTemplate: string;
  retryLimit: number;
  notes: string;
}

export type WorkflowEnvironment = 'local' | 'staging' | 'production';

export interface WorkflowDefinition {
  id: string;
  name: string;
  description: string;
  environment: WorkflowEnvironment;
  updatedAt: string;
  variables: Record<string, string>;
  steps: WorkflowStep[];
}

export interface StepExecutionTrace {
  stepId: string;
  stepTitle: string;
  kind: StepKind;
  mode: 'sandbox' | 'live_http' | 'skipped';
  status: 'success' | 'error' | 'skipped';
  durationMs: number;
  httpStatus?: number;
  requestUrl?: string;
  requestPayload?: string;
  responseBody: string;
}

export interface WorkflowRunRecord {
  id: string;
  workflowId: string;
  workflowName: string;
  startedAt: string;
  totalDurationMs: number;
  outcome: 'success' | 'failed';
  modeSummary: string;
  traces: StepExecutionTrace[];
}

export type WorkspaceTab = 'workflows' | 'connectors' | 'patch' | 'history';
