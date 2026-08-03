export type ConnectionStatus = 'connected' | 'connecting' | 'disconnected' | 'error';

export interface ConnectionConfig {
  name?: string;
  host: string;
  port: number;
  database: string;
  user: string;
  password?: string;
  sslMode: 'disable' | 'prefer' | 'require' | 'verify-ca' | 'verify-full';
  connectionString?: string;
  ssh?: SshTunnelConfig;
}

export type SshAuthMethod = 'password' | 'private_key';

export interface SshTunnelConfig {
  host: string;
  port: number;
  user: string;
  authMethod: SshAuthMethod;
  password?: string;
  privateKey?: string;
  passphrase?: string;
  hostKeyFingerprint?: string;
}

export interface SavedConnectionConfig {
  id: string;
  name: string;
  config: ConnectionConfig;
}

export interface MaskedConnectionConfig {
  id: string;
  name: string;
  host: string;
  port: number;
  database: string;
  user: string;
  sslMode: ConnectionConfig['sslMode'];
  hasPassword: boolean;
  hasConnectionString: boolean;
  sshHost?: string;
  sshPort?: number;
  sshUser?: string;
  sshAuthMethod?: SshAuthMethod;
  sshHostKeyFingerprint?: string;
  hasSshPassword: boolean;
  hasSshPrivateKey: boolean;
  hasSshPassphrase: boolean;
}

export interface ConnectionResult {
  connectionId: string;
  name: string;
  status: ConnectionStatus;
  latencyMs: number;
  postgresVersion?: string;
  sshHostKeyFingerprint?: string;
}

export interface PageInfo {
  limit: number;
  offset: number;
  hasMore: boolean;
}

export type CellValue =
  | { kind: 'null' }
  | { kind: 'bool'; value: boolean }
  | { kind: 'int'; value: number }
  | { kind: 'bigint'; value: string }
  | { kind: 'numeric'; value: string }
  | { kind: 'float'; value: number }
  | { kind: 'text'; value: string }
  | { kind: 'bytes'; value: string; byteLength: number }
  | { kind: 'date'; value: string }
  | { kind: 'timestamp'; value: string; timezone?: string }
  | { kind: 'json'; value: unknown }
  | { kind: 'array'; value: CellValue[] }
  | { kind: 'record'; value: Record<string, CellValue> }
  | { kind: 'unsupported'; typeName: string; value: string };

export interface QueryColumn {
  name: string;
  typeName: string;
  typeOid?: number;
  nullable?: boolean;
}

export interface QueryResult {
  queryId: string;
  columns: QueryColumn[];
  rows: CellValue[][];
  rowCount: number;
  affectedRows?: number;
  elapsedMs: number;
  notices: string[];
  truncated: boolean;
  pageInfo: PageInfo;
}

export interface QueryRequest {
  connectionId: string;
  sql: string;
  queryId?: string;
  limit?: number;
  offset?: number;
}

export type InsertCellMode = 'value' | 'null' | 'default';

export interface InsertCellInput {
  mode: InsertCellMode;
  value?: string;
}

export interface InsertRowPreviewRequest {
  connectionId: string;
  schema: string;
  table: string;
  values: Record<string, InsertCellInput>;
}

export interface InsertRowPreviewResponse {
  sqlPreview: string;
  columns: string[];
  omittedColumns: string[];
}

export interface InsertRowRequest extends InsertRowPreviewRequest {
  approved: boolean;
}

export interface MutationResult {
  affectedRows: number;
  elapsedMs: number;
  notices: string[];
}

export interface DatabaseMetrics {
  databaseSize: string;
  activeConnections: number;
  idleConnections: number;
  waitingQueries: number;
  longRunningQueries: number;
  cacheHitRatio: number | null;
  commits: number;
  rollbacks: number;
  deadlocks: number;
  tempBytes: string;
  poolSize?: number;
  poolIdle?: number;
  topTables: DatabaseMetricTable[];
  unusedIndexes: DatabaseMetricIndex[];
  locks: DatabaseLockSummary[];
  unavailable: string[];
}

export interface DatabaseMetricTable {
  schema: string;
  table: string;
  size: string;
  estimatedRows: number;
  seqScans: number;
  indexScans: number;
}

export interface DatabaseMetricIndex {
  schema: string;
  table: string;
  index: string;
  scans: number;
  size: string;
}

export interface DatabaseLockSummary {
  mode: string;
  granted: boolean;
  count: number;
}

export interface SlowQueryAnalyzeRequest {
  connectionId: string;
  sql: string;
  analyze?: boolean;
}

export type SlowQueryScore = 'fast' | 'watch' | 'slow' | 'critical';

export interface SlowQueryAnalyzeResponse {
  score: SlowQueryScore;
  estimatedCost?: number;
  executionTimeMs?: number;
  planningTimeMs?: number;
  warnings: string[];
  suggestions: string[];
  suggestedIndexes: string[];
  plan: unknown;
}

export type JobStatus = 'pending' | 'running' | 'success' | 'failed';

export interface JasuJob {
  id: string;
  kind: 'backup' | 'restore' | 'safe_change';
  status: JobStatus;
  message: string;
  createdAt: string;
  updatedAt: string;
  progressPercent?: number;
  artifactPath?: string;
}

export interface BackupTableSelection {
  schema: string;
  table: string;
}

export interface BackupCreateRequest {
  connectionId: string;
  schema?: string;
  table?: string;
  tables?: BackupTableSelection[];
}

export interface BackupImportRequest {
  connectionId: string;
  path: string;
}

export interface BackupRestoreRequest {
  connectionId: string;
  path: string;
  approved: boolean;
}

export type SafeChangeRisk = 'low' | 'medium' | 'high' | 'blocked';

export interface SafeChangeAnalyzeRequest {
  connectionId: string;
  ddl: string;
}

export interface SafeChangeAnalyzeResponse {
  risk: SafeChangeRisk;
  summary: string;
  requiresBackup: boolean;
  canExecute: boolean;
  recommendedSteps: string[];
  warnings: string[];
}

export interface SafeChangeExecuteRequest extends SafeChangeAnalyzeRequest {
  approved: boolean;
}

export interface SchemaSummary {
  name: string;
  owner?: string;
}

export interface TableSummary {
  schema: string;
  name: string;
  kind: 'table' | 'view' | 'materialized_view' | 'foreign_table';
  estimatedRows: number;
  totalSize: string;
}

export interface ColumnSummary {
  schema: string;
  table: string;
  name: string;
  ordinal: number;
  typeName: string;
  nullable: boolean;
  defaultValue?: string;
  isPrimaryKey: boolean;
  isForeignKey: boolean;
  isUnique: boolean;
}

export interface ForeignKeySummary {
  name: string;
  fromSchema: string;
  fromTable: string;
  fromColumn: string;
  toSchema: string;
  toTable: string;
  toColumn: string;
  updateRule: string;
  deleteRule: string;
}

export interface IndexSummary {
  schema: string;
  table: string;
  name: string;
  columns: string[];
  indexType: string;
  isUnique: boolean;
  isPrimary: boolean;
  definition: string;
}

export type AiProviderKind = 'open_ai' | 'anthropic' | 'open_ai_compatible';

export interface AiProviderConfig {
  id: string;
  name: string;
  kind: AiProviderKind;
  model: string;
  baseUrl?: string;
  apiKey?: string;
  enabled: boolean;
}

export interface MaskedAiProviderConfig {
  id: string;
  name: string;
  kind: AiProviderKind;
  model: string;
  baseUrl?: string;
  hasApiKey: boolean;
  apiKeyPreview?: string;
  enabled: boolean;
}

export interface AiSchemaContext {
  schemas: SchemaSummary[];
  tables: TableSummary[];
  columns: ColumnSummary[];
  foreignKeys: ForeignKeySummary[];
  indexes: IndexSummary[];
}

export interface AiSqlRequest {
  connectionId: string;
  providerId?: string;
  prompt: string;
  context: AiSchemaContext;
}

export interface AiSqlResponse {
  sql: string;
  explanation: string;
  warnings: string[];
  estimatedCost?: number;
  usesIndexes?: boolean;
  rawPlan?: unknown;
}

export interface AiImprovementPlanRequest {
  connectionId: string;
  providerId?: string;
  prompt: string;
  context: AiSchemaContext;
}

export interface AiImprovementPlanResponse {
  summary: string;
  rationale: string[];
  diagnosticSql: string[];
  improvementSql: string[];
  rollbackSql: string[];
  risks: string[];
}

export interface AiApplyImprovementRequest {
  connectionId: string;
  approved: boolean;
  improvementSql: string[];
  rollbackSql: string[];
}

export interface AiApplyImprovementResponse {
  executed: string[];
  rollbackSql: string[];
}

export interface AiTestResponse {
  ok: boolean;
  message: string;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
    requestId?: string;
  };
}

export interface JasuClient {
  connect(config: ConnectionConfig): Promise<ConnectionResult>;
  disconnect(connectionId: string): Promise<void>;
  ping(connectionId: string): Promise<{ latencyMs: number }>;
  executeQuery(request: QueryRequest): Promise<QueryResult>;
  executeQueryStream(request: QueryRequest): AsyncGenerator<CellValue[]>;
  cancelQuery(queryId: string): Promise<void>;
  previewInsertRow(request: InsertRowPreviewRequest): Promise<InsertRowPreviewResponse>;
  insertRow(request: InsertRowRequest): Promise<MutationResult>;
  getSchemas(connectionId: string): Promise<SchemaSummary[]>;
  getTables(connectionId: string, schema?: string): Promise<TableSummary[]>;
  getColumns(connectionId: string, schema: string, table: string): Promise<ColumnSummary[]>;
  getIndexes(connectionId: string, schema: string, table: string): Promise<IndexSummary[]>;
  getForeignKeys(connectionId: string): Promise<ForeignKeySummary[]>;
  getAiSettings(): Promise<MaskedAiProviderConfig[]>;
  saveAiSettings(providers: AiProviderConfig[]): Promise<MaskedAiProviderConfig[]>;
  testAiSettings(provider: AiProviderConfig): Promise<AiTestResponse>;
  getSavedConnections(): Promise<MaskedConnectionConfig[]>;
  saveConnection(config: ConnectionConfig): Promise<MaskedConnectionConfig>;
  connectSavedConnection(savedConnectionId: string): Promise<ConnectionResult>;
  generateAiSql(request: AiSqlRequest): Promise<AiSqlResponse>;
  executeAiSql(request: AiSqlRequest): Promise<QueryResult>;
  planAiImprovements(request: AiImprovementPlanRequest): Promise<AiImprovementPlanResponse>;
  applyAiImprovements(request: AiApplyImprovementRequest): Promise<AiApplyImprovementResponse>;
  getMetrics(connectionId: string): Promise<DatabaseMetrics>;
  analyzeSlowQuery(request: SlowQueryAnalyzeRequest): Promise<SlowQueryAnalyzeResponse>;
  createBackup(request: BackupCreateRequest): Promise<JasuJob>;
  listBackups(): Promise<JasuJob[]>;
  downloadBackup(id: string): Promise<Blob>;
  importBackup(request: BackupImportRequest): Promise<JasuJob>;
  restoreBackup(id: string, request: BackupRestoreRequest): Promise<JasuJob>;
  analyzeSafeChange(request: SafeChangeAnalyzeRequest): Promise<SafeChangeAnalyzeResponse>;
  executeSafeChange(request: SafeChangeExecuteRequest): Promise<JasuJob>;
  getJob(id: string): Promise<JasuJob>;
}

const runtimeEnv = (import.meta as ImportMeta & {
  env?: Record<string, string | boolean | undefined>;
}).env;
// El servidor inyecta esto en el `index.html` cuando la aplicación cuelga de un
// prefijo. Manda sobre lo compilado a propósito: la misma imagen tiene que poder
// servirse en la raíz o bajo `/jasu` sin volver a compilarse.
const injectedApiBase =
  typeof window === 'undefined'
    ? undefined
    : (window as Window & { __JASU_API_BASE__?: string }).__JASU_API_BASE__;
const defaultApiBase =
  injectedApiBase ?? runtimeEnv?.VITE_JASU_API_BASE ?? runtimeEnv?.VITE_PGVAULT_API_BASE ?? '/api';
const defaultToken =
  runtimeEnv?.DEV === true || runtimeEnv?.MODE === 'development'
    ? String(runtimeEnv?.VITE_JASU_API_TOKEN ?? runtimeEnv?.VITE_PGVAULT_API_TOKEN ?? 'dev-token')
    : undefined;
const tokenStorageKey = 'jasu.apiToken';
const legacyTokenStorageKey = 'pgvault.apiToken';
const unauthorizedEvent = 'jasu:unauthorized';

export function getJasuApiToken(): string | undefined {
  if (typeof window === 'undefined') return defaultToken;
  return window.sessionStorage.getItem(tokenStorageKey) || window.sessionStorage.getItem(legacyTokenStorageKey) || defaultToken;
}

export function setJasuApiToken(token: string): void {
  if (typeof window === 'undefined') return;
  window.sessionStorage.setItem(tokenStorageKey, token);
  window.sessionStorage.removeItem(legacyTokenStorageKey);
}

export function clearJasuApiToken(): void {
  if (typeof window === 'undefined') return;
  window.sessionStorage.removeItem(tokenStorageKey);
  window.sessionStorage.removeItem(legacyTokenStorageKey);
}

export function hasJasuApiToken(): boolean {
  return Boolean(getJasuApiToken());
}

/**
 * Cierto cuando quien sirve la aplicación ya autentica por su cuenta y añade la
 * credencial a cada petición.
 *
 * Es el caso de un panel que la aloja detrás de su propia sesión: pedirle además
 * un token al usuario sería pedirle dos veces lo mismo, y obligaría a que ese
 * token —que da ejecución de SQL— viajara hasta el navegador sin necesidad.
 */
function proxyHandlesAuth(): boolean {
  return (
    typeof window !== 'undefined' &&
    (window as Window & { __JASU_PROXY_AUTH__?: boolean }).__JASU_PROXY_AUTH__ === true
  );
}

export function requiresJasuApiToken(): boolean {
  return !defaultToken && !proxyHandlesAuth();
}

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function onJasuUnauthorized(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  window.addEventListener(unauthorizedEvent, listener);
  return () => window.removeEventListener(unauthorizedEvent, listener);
}

async function parseResponse<T>(response: Response): Promise<T> {
  if (response.ok) {
    if (response.status === 204) {
      return undefined as T;
    }

    return (await response.json()) as T;
  }

  let body: ApiErrorBody | undefined;
  try {
    body = (await response.json()) as ApiErrorBody;
  } catch {
    body = undefined;
  }

  if (response.status === 401 && typeof window !== 'undefined') {
    clearJasuApiToken();
    window.dispatchEvent(new Event(unauthorizedEvent));
  }

  const message = body?.error.message ?? `Request failed with ${response.status}`;
  throw new Error(message);
}

export function createHttpClient(apiBase = defaultApiBase, token?: string): JasuClient {
  const headers = (contentType = true): HeadersInit => ({
    ...(contentType ? { 'content-type': 'application/json' } : {}),
    ...(token || getJasuApiToken() ? { authorization: `Bearer ${token ?? getJasuApiToken()}` } : {}),
  });

  const post = async <T>(path: string, body?: unknown): Promise<T> => {
    const init: RequestInit = {
      method: 'POST',
      headers: headers(),
    };

    if (body !== undefined) {
      init.body = JSON.stringify(body);
    }

    const response = await fetch(`${apiBase}${path}`, {
      ...init,
    });
    return parseResponse<T>(response);
  };

  const get = async <T>(path: string): Promise<T> => {
    const response = await fetch(`${apiBase}${path}`, { headers: headers(false) });
    return parseResponse<T>(response);
  };

  return {
    connect: config => post('/connections', config),
    disconnect: connectionId => post(`/connections/${encodeURIComponent(connectionId)}/disconnect`),
    ping: connectionId => get(`/connections/${encodeURIComponent(connectionId)}/ping`),
    executeQuery: request => post('/query', request),
    async *executeQueryStream(request) {
      const params = new URLSearchParams({
        connectionId: request.connectionId,
        sql: request.sql,
        ...(request.queryId ? { queryId: request.queryId } : {}),
        limit: String(request.limit ?? 1000),
        offset: String(request.offset ?? 0),
      });
      const response = await fetch(`${apiBase}/query/stream?${params}`, { headers: headers(false) });
      if (!response.ok || !response.body) {
        await parseResponse(response);
        return;
      }

      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        const events = buffer.split('\n\n');
        buffer = events.pop() ?? '';

        for (const event of events) {
          const data = event
            .split('\n')
            .find(line => line.startsWith('data: '))
            ?.slice(6);
          if (data) {
            yield JSON.parse(data) as CellValue[];
          }
        }
      }
    },
    cancelQuery: queryId => post(`/query/cancel/${encodeURIComponent(queryId)}`),
    previewInsertRow: request => post('/insert/preview', request),
    insertRow: request => post('/insert', request),
    getSchemas: connectionId => get(`/schema/${encodeURIComponent(connectionId)}`),
    getTables: (connectionId, schema) =>
      get(`/schema/${encodeURIComponent(connectionId)}/tables${schema ? `/${encodeURIComponent(schema)}` : ''}`),
    getColumns: (connectionId, schema, table) =>
      get(
        `/schema/${encodeURIComponent(connectionId)}/columns/${encodeURIComponent(schema)}/${encodeURIComponent(table)}`,
      ),
    getIndexes: (connectionId, schema, table) =>
      get(
        `/schema/${encodeURIComponent(connectionId)}/indexes/${encodeURIComponent(schema)}/${encodeURIComponent(table)}`,
      ),
    getForeignKeys: connectionId => get(`/schema/${encodeURIComponent(connectionId)}/fkeys`),
    getAiSettings: () => get('/settings/ai'),
    saveAiSettings: providers => post('/settings/ai', providers),
    testAiSettings: provider => post('/settings/ai/test', provider),
    getSavedConnections: () => get('/settings/connections'),
    saveConnection: config => post('/settings/connections', config),
    connectSavedConnection: savedConnectionId => post(`/settings/connections/${encodeURIComponent(savedConnectionId)}/connect`),
    generateAiSql: request => post('/ai/query', request),
    executeAiSql: request => post('/ai/query/execute', request),
    planAiImprovements: request => post('/ai/improvements/plan', request),
    applyAiImprovements: request => post('/ai/improvements/apply', request),
    getMetrics: connectionId => get(`/metrics/${encodeURIComponent(connectionId)}`),
    analyzeSlowQuery: request => post('/slow-query/analyze', request),
    createBackup: request => post('/backups', request),
    listBackups: () => get('/backups'),
    downloadBackup: async id => {
      const response = await fetch(`${apiBase}/backups/${encodeURIComponent(id)}/download`, {
        headers: headers(false),
      });
      if (!response.ok) {
        await parseResponse(response);
      }
      return response.blob();
    },
    importBackup: request => post('/backups/import', request),
    restoreBackup: (id, request) => post(`/backups/${encodeURIComponent(id)}/restore`, request),
    analyzeSafeChange: request => post('/safe-change/analyze', request),
    executeSafeChange: request => post('/safe-change/execute', request),
    getJob: id => get(`/jobs/${encodeURIComponent(id)}`),
  };
}

export function createTauriClient(): JasuClient {
  return {
    connect: async config => {
      const { invoke } = await import('@tauri-apps/api/core');
      return invoke<ConnectionResult>('connect', { config });
    },
    disconnect: async connectionId => {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('disconnect', { connectionId });
    },
    ping: async connectionId => {
      const { invoke } = await import('@tauri-apps/api/core');
      return invoke<{ latencyMs: number }>('ping', { connectionId });
    },
    executeQuery: async request => {
      const { invoke } = await import('@tauri-apps/api/core');
      return invoke<QueryResult>('execute_query', { request });
    },
    async *executeQueryStream(request) {
      const { invoke } = await import('@tauri-apps/api/core');
      const result = await invoke<QueryResult>('execute_query', { request });
      for (const row of result.rows) {
        yield row;
      }
    },
    cancelQuery: async queryId => {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('cancel_query', { queryId });
    },
    previewInsertRow: async () => {
      throw new Error('Quick insert is only available in the web/API runtime.');
    },
    insertRow: async () => {
      throw new Error('Quick insert is only available in the web/API runtime.');
    },
    getSchemas: async connectionId => {
      const { invoke } = await import('@tauri-apps/api/core');
      return invoke<SchemaSummary[]>('get_schemas', { connectionId });
    },
    getTables: async (connectionId, schema) => {
      const { invoke } = await import('@tauri-apps/api/core');
      return invoke<TableSummary[]>('get_tables', { connectionId, schema });
    },
    getColumns: async (connectionId, schema, table) => {
      const { invoke } = await import('@tauri-apps/api/core');
      return invoke<ColumnSummary[]>('get_columns', { connectionId, schema, table });
    },
    getIndexes: async (connectionId, schema, table) => {
      const { invoke } = await import('@tauri-apps/api/core');
      return invoke<IndexSummary[]>('get_indexes', { connectionId, schema, table });
    },
    getForeignKeys: async connectionId => {
      const { invoke } = await import('@tauri-apps/api/core');
      return invoke<ForeignKeySummary[]>('get_foreign_keys', { connectionId });
    },
    getAiSettings: async () => [],
    saveAiSettings: async providers =>
      providers.map(provider => ({
        id: provider.id,
        name: provider.name,
        kind: provider.kind,
        model: provider.model,
        ...(provider.baseUrl ? { baseUrl: provider.baseUrl } : {}),
        hasApiKey: Boolean(provider.apiKey),
        ...(provider.apiKey ? { apiKeyPreview: maskSecret(provider.apiKey) } : {}),
        enabled: provider.enabled,
      })),
    testAiSettings: async () => ({ ok: false, message: 'AI settings are only available in the web/API runtime.' }),
    getSavedConnections: async () => [],
    saveConnection: async config => ({
      id: crypto.randomUUID(),
      name: config.name || config.database,
      host: config.host,
      port: config.port,
      database: config.database,
      user: config.user,
      sslMode: config.sslMode,
      hasPassword: Boolean(config.password),
      hasConnectionString: Boolean(config.connectionString),
      ...(config.ssh?.host ? { sshHost: config.ssh.host } : {}),
      ...(config.ssh?.port ? { sshPort: config.ssh.port } : {}),
      ...(config.ssh?.user ? { sshUser: config.ssh.user } : {}),
      ...(config.ssh?.authMethod ? { sshAuthMethod: config.ssh.authMethod } : {}),
      ...(config.ssh?.hostKeyFingerprint ? { sshHostKeyFingerprint: config.ssh.hostKeyFingerprint } : {}),
      hasSshPassword: Boolean(config.ssh?.password),
      hasSshPrivateKey: Boolean(config.ssh?.privateKey),
      hasSshPassphrase: Boolean(config.ssh?.passphrase),
    }),
    connectSavedConnection: async () => {
      throw new Error('Saved connections are only available in the web/API runtime.');
    },
    generateAiSql: async () => {
      throw new Error('AI SQL is only available in the web/API runtime.');
    },
    executeAiSql: async () => {
      throw new Error('AI SQL is only available in the web/API runtime.');
    },
    planAiImprovements: async () => {
      throw new Error('AI improvements are only available in the web/API runtime.');
    },
    applyAiImprovements: async () => {
      throw new Error('AI improvements are only available in the web/API runtime.');
    },
    getMetrics: async () => {
      throw new Error('Metrics are only available in the web/API runtime.');
    },
    analyzeSlowQuery: async () => {
      throw new Error('Slow query analysis is only available in the web/API runtime.');
    },
    createBackup: async () => {
      throw new Error('Backups are only available in the web/API runtime.');
    },
    listBackups: async () => [],
    downloadBackup: async () => {
      throw new Error('Backup download is only available in the web/API runtime.');
    },
    importBackup: async () => {
      throw new Error('Backup import is only available in the web/API runtime.');
    },
    restoreBackup: async () => {
      throw new Error('Backup restore is only available in the web/API runtime.');
    },
    analyzeSafeChange: async () => {
      throw new Error('Safe changes are only available in the web/API runtime.');
    },
    executeSafeChange: async () => {
      throw new Error('Safe changes are only available in the web/API runtime.');
    },
    getJob: async () => {
      throw new Error('Jobs are only available in the web/API runtime.');
    },
  };
}

export function createJasuClient(): JasuClient {
  return isTauriRuntime() ? createTauriClient() : createHttpClient();
}

export type PgVaultClient = JasuClient;
export const getPgVaultApiToken = getJasuApiToken;
export const setPgVaultApiToken = setJasuApiToken;
export const clearPgVaultApiToken = clearJasuApiToken;
export const hasPgVaultApiToken = hasJasuApiToken;
export const requiresPgVaultApiToken = requiresJasuApiToken;
export const onPgVaultUnauthorized = onJasuUnauthorized;
export const createPgVaultClient = createJasuClient;

function maskSecret(secret: string) {
  return secret.length <= 8 ? '********' : `${secret.slice(0, 4)}...${secret.slice(-4)}`;
}

export function cellValueToDisplay(value: CellValue): string {
  switch (value.kind) {
    case 'null':
      return 'NULL';
    case 'bool':
      return value.value ? 'true' : 'false';
    case 'array':
      return `[${value.value.map(cellValueToDisplay).join(', ')}]`;
    case 'record':
      return JSON.stringify(value.value);
    case 'json':
      return JSON.stringify(value.value);
    case 'bytes':
      return value.value;
    case 'unsupported':
      return value.value;
    default:
      return String(value.value);
  }
}
