import type {
  CloudConnector,
  CloudProviderType,
  WorkflowDefinition,
  WorkflowRunRecord,
} from '../types/workflow';

export const PROVIDER_TEMPLATES: Record<
  CloudProviderType,
  {
    label: string;
    defaultBaseUrl: string;
    defaultRegion: string;
    authType: CloudConnector['authType'];
    authHeaderName: string;
    authTokenRef: string;
    samplePath: string;
  }
> = {
  cloud_run: {
    label: 'Google Cloud Run',
    defaultBaseUrl: 'https://workflow-gateway-uc.a.run.app',
    defaultRegion: 'us-central1',
    authType: 'bearer_env',
    authHeaderName: 'Authorization',
    authTokenRef: '{{CLOUD_RUN_TOKEN}}',
    samplePath: '/v1/workflows/patch',
  },
  aws_lambda: {
    label: 'AWS API Gateway',
    defaultBaseUrl: 'https://api.example-cloud.execute-api.us-east-1.amazonaws.com/prod',
    defaultRegion: 'us-east-1',
    authType: 'api_key_header',
    authHeaderName: 'x-api-key',
    authTokenRef: '{{AWS_API_KEY}}',
    samplePath: '/workflows/sync',
  },
  webhook: {
    label: 'Webhook Receiver',
    defaultBaseUrl: 'https://hooks.example-project.dev',
    defaultRegion: 'global',
    authType: 'bearer_env',
    authHeaderName: 'Authorization',
    authTokenRef: '{{WEBHOOK_SECRET}}',
    samplePath: '/ingest/workflow-event',
  },
  rest_api: {
    label: 'Custom REST API',
    defaultBaseUrl: 'https://api.my-cloud-project.com',
    defaultRegion: 'eu-west-1',
    authType: 'bearer_env',
    authHeaderName: 'Authorization',
    authTokenRef: '{{API_BEARER_TOKEN}}',
    samplePath: '/api/v1/state',
  },
  storage_bucket: {
    label: 'Object Storage API',
    defaultBaseUrl: 'https://storage.googleapis.com/upload/storage/v1',
    defaultRegion: 'multi-region',
    authType: 'bearer_env',
    authHeaderName: 'Authorization',
    authTokenRef: '{{STORAGE_OAUTH_TOKEN}}',
    samplePath: '/b/my-workflow-bucket/o',
  },
};

export const INITIAL_CONNECTORS: CloudConnector[] = [
  {
    id: 'conn_cloud_run_primary',
    name: 'Primary Cloud Gateway',
    provider: 'cloud_run',
    baseUrl: 'https://workflow-gateway-uc.a.run.app',
    region: 'us-central1',
    authType: 'bearer_env',
    authHeaderName: 'Authorization',
    authTokenRef: '{{CLOUD_RUN_TOKEN}}',
    mode: 'sandbox',
    status: 'connected',
    lastCheckedAt: new Date(Date.now() - 1000 * 60 * 12).toISOString(),
    defaultHeaders: {
      'X-Client-Source': 'relay-station',
    },
  },
  {
    id: 'conn_webhook_alerts',
    name: 'Deployment Webhook',
    provider: 'webhook',
    baseUrl: 'https://hooks.example-project.dev',
    region: 'global',
    authType: 'api_key_header',
    authHeaderName: 'x-webhook-secret',
    authTokenRef: '{{WEBHOOK_SECRET}}',
    mode: 'sandbox',
    status: 'untested',
    defaultHeaders: {},
  },
];

export const INITIAL_WORKFLOWS: WorkflowDefinition[] = [
  {
    id: 'wf_cloud_sync',
    name: 'Cloud Service Sync',
    description:
      'Validates incoming payload, transforms schema keys, and patches target cloud service state.',
    environment: 'staging',
    updatedAt: new Date().toISOString(),
    variables: {
      PROJECT_ID: 'my-cloud-project',
      SERVICE_NAME: 'worker-ingest',
      SCHEMA_VERSION: '2026.1',
    },
    steps: [
      {
        id: 'step_trigger_1',
        title: 'Manual / Event Trigger',
        kind: 'trigger',
        enabled: true,
        endpointPath: '',
        method: 'POST',
        payloadTemplate: JSON.stringify(
          {
            event: 'workflow.dispatch',
            project: '{{PROJECT_ID}}',
            schemaVersion: '{{SCHEMA_VERSION}}',
          },
          null,
          2
        ),
        retryLimit: 0,
        notes: 'Entry payload passed into downstream cloud steps.',
      },
      {
        id: 'step_transform_2',
        title: 'Normalize Payload Shape',
        kind: 'transform',
        enabled: true,
        endpointPath: '',
        method: 'POST',
        payloadTemplate: JSON.stringify(
          {
            service: '{{SERVICE_NAME}}',
            environment: '{{ENVIRONMENT}}',
            active: true,
          },
          null,
          2
        ),
        retryLimit: 0,
        notes: 'Maps local variables into the cloud contract structure.',
      },
      {
        id: 'step_patch_3',
        title: 'Patch Cloud Config',
        kind: 'patch_sync',
        enabled: true,
        connectorId: 'conn_cloud_run_primary',
        endpointPath: '/v1/workflows/patch',
        method: 'PATCH',
        payloadTemplate: JSON.stringify(
          {
            targetService: '{{SERVICE_NAME}}',
            concurrency: 80,
            timeoutSeconds: 30,
          },
          null,
          2
        ),
        retryLimit: 2,
        notes: 'Dispatches RFC 7396 JSON Merge Patch to your cloud endpoint.',
      },
      {
        id: 'step_notify_4',
        title: 'Emit Completion Webhook',
        kind: 'notify',
        enabled: true,
        connectorId: 'conn_webhook_alerts',
        endpointPath: '/ingest/workflow-event',
        method: 'POST',
        payloadTemplate: JSON.stringify(
          {
            status: 'synced',
            workflowId: '{{WORKFLOW_ID}}',
            project: '{{PROJECT_ID}}',
          },
          null,
          2
        ),
        retryLimit: 1,
        notes: 'Notifies downstream listeners once cloud patch succeeds.',
      },
    ],
  },
  {
    id: 'wf_health_probe',
    name: 'Endpoint Health & Schema Check',
    description: 'Pings a cloud REST endpoint and verifies contract readiness before rollout.',
    environment: 'local',
    updatedAt: new Date(Date.now() - 1000 * 60 * 60).toISOString(),
    variables: {
      PROJECT_ID: 'my-cloud-project',
    },
    steps: [
      {
        id: 'step_health_1',
        title: 'Query Cloud Health Endpoint',
        kind: 'cloud_call',
        enabled: true,
        connectorId: 'conn_cloud_run_primary',
        endpointPath: '/healthz',
        method: 'GET',
        payloadTemplate: '{}',
        retryLimit: 1,
        notes: 'Switch connector mode to Live HTTP once your cloud server is deployed.',
      },
    ],
  },
];

export const INITIAL_RUN_HISTORY: WorkflowRunRecord[] = [
  {
    id: 'run_seed_01',
    workflowId: 'wf_cloud_sync',
    workflowName: 'Cloud Service Sync',
    startedAt: new Date(Date.now() - 1000 * 60 * 18).toISOString(),
    totalDurationMs: 392,
    outcome: 'success',
    modeSummary: 'Sandbox',
    traces: [
      {
        stepId: 'step_trigger_1',
        stepTitle: 'Manual / Event Trigger',
        kind: 'trigger',
        mode: 'sandbox',
        status: 'success',
        durationMs: 92,
        requestUrl: 'local://pipeline-runtime',
        requestPayload: '{\n  "event": "workflow.dispatch",\n  "project": "my-cloud-project"\n}',
        responseBody: '{\n  "step": "Manual / Event Trigger",\n  "environment": "staging"\n}',
      },
      {
        stepId: 'step_patch_3',
        stepTitle: 'Patch Cloud Config',
        kind: 'patch_sync',
        mode: 'sandbox',
        status: 'success',
        durationMs: 148,
        httpStatus: 200,
        requestUrl: 'https://workflow-gateway-uc.a.run.app/v1/workflows/patch',
        requestPayload: '{\n  "targetService": "worker-ingest",\n  "concurrency": 80\n}',
        responseBody: '{\n  "targetService": "worker-ingest",\n  "concurrency": 80,\n  "timeoutSeconds": 30\n}',
      },
    ],
  },
];
