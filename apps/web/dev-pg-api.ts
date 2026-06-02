import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createRequire } from 'node:module';
import type { Plugin } from 'vite';
import type pgTypes from 'pg';

const require = createRequire(import.meta.url);
const pg = require('pg') as typeof pgTypes;
const { Pool } = pg;

interface ConnectionConfig {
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

type SshAuthMethod = 'password' | 'private_key';

interface SshTunnelConfig {
  host: string;
  port: number;
  user: string;
  authMethod: SshAuthMethod;
  password?: string;
  privateKey?: string;
  passphrase?: string;
  hostKeyFingerprint?: string;
}

interface QueryRequest {
  connectionId: string;
  sql: string;
  queryId?: string;
  limit?: number;
  offset?: number;
}

type InsertCellMode = 'value' | 'null' | 'default';

interface InsertCellInput {
  mode: InsertCellMode;
  value?: string;
}

interface InsertRowPreviewRequest {
  connectionId: string;
  schema: string;
  table: string;
  values: Record<string, InsertCellInput>;
}

interface InsertRowRequest extends InsertRowPreviewRequest {
  approved: boolean;
}

interface BackupCreateRequest {
  connectionId: string;
  schema?: string;
  table?: string;
  tables?: Array<{ schema: string; table: string }>;
}

interface DevJob {
  id: string;
  kind: 'backup' | 'restore' | 'safe_change';
  status: 'pending' | 'running' | 'success' | 'failed';
  message: string;
  createdAt: string;
  updatedAt: string;
  progressPercent?: number;
  artifactPath?: string;
}

interface RegistryEntry {
  id: string;
  name: string;
  pool: pgTypes.Pool;
  config: ConnectionConfig;
}

interface ConnectionResult {
  connectionId: string;
  name: string;
  status: 'connected';
  latencyMs: number;
  postgresVersion?: string;
  sshHostKeyFingerprint?: string;
}

interface DevSavedConnection {
  masked: ReturnType<typeof maskConnection>;
  config: ConnectionConfig;
}

const pools = new Map<string, RegistryEntry>();
const devJobs = new Map<string, DevJob>();
let aiProviders: unknown[] = [];
let savedConnections: DevSavedConnection[] = [];

export function devPgApi(): Plugin {
  return {
    name: 'jasu-dev-pg-api',
    configureServer(server) {
      server.middlewares.use('/api', (request, response) => {
        void handleRequest(request, response);
      });
    },
  };
}

async function handleRequest(request: IncomingMessage, response: ServerResponse) {
  try {
    await route(request, response);
  } catch (error) {
    sendJson(response, statusFromError(error), {
      error: {
        code: 'DevApiError',
        message: error instanceof Error ? error.message : 'Unexpected dev API error',
      },
    });
  }
}

async function route(request: IncomingMessage, response: ServerResponse) {
  if (!isAuthorized(request)) {
    sendJson(response, 401, {
      error: { code: 'Unauthorized', message: 'Authorization: Bearer dev-token is required.' },
    });
    return;
  }

  const method = request.method ?? 'GET';
  const url = new URL(request.url ?? '/', 'http://localhost');
  const parts = url.pathname.split('/').filter(Boolean);

  if (method === 'GET' && parts[0] === 'health') {
    sendJson(response, 200, { ok: true });
    return;
  }

  if (method === 'POST' && parts[0] === 'connections' && parts.length === 1) {
    await connect(request, response);
    return;
  }

  if (method === 'POST' && parts[0] === 'connections' && parts[2] === 'disconnect') {
    await disconnect(response, parts[1]);
    return;
  }

  if (method === 'GET' && parts[0] === 'connections' && parts[2] === 'ping') {
    await ping(response, parts[1]);
    return;
  }

  if (method === 'POST' && parts[0] === 'query') {
    await executeQuery(request, response);
    return;
  }

  if (method === 'POST' && parts[0] === 'insert' && parts[1] === 'preview') {
    await previewInsertRow(request, response);
    return;
  }

  if (method === 'POST' && parts[0] === 'insert' && parts.length === 1) {
    await insertRow(request, response);
    return;
  }

  if (method === 'GET' && parts[0] === 'metrics') {
    await metrics(response, parts[1]);
    return;
  }

  if (method === 'POST' && parts[0] === 'slow-query' && parts[1] === 'analyze') {
    await analyzeSlowQuery(request, response);
    return;
  }

  if (method === 'POST' && parts[0] === 'backups' && parts.length === 1) {
    await createBackup(request, response);
    return;
  }

  if (method === 'GET' && parts[0] === 'backups' && parts[2] === 'download') {
    const job = devJobs.get(parts[1] ?? '');
    if (!job?.artifactPath) {
      sendJson(response, 404, { error: { code: 'BackupUnavailable', message: 'Backup artifact is not ready.' } });
      return;
    }
    response.statusCode = 200;
    response.setHeader('content-type', 'application/sql; charset=utf-8');
    response.setHeader('content-disposition', `attachment; filename="${job.artifactPath.split('/').pop() ?? 'jasu-backup.sql'}"`);
    response.end(`-- Jasu dev backup placeholder\n-- ${job.message}\nselect now();\n`);
    return;
  }

  if (method === 'GET' && parts[0] === 'backups') {
    sendJson(response, 200, Array.from(devJobs.values()));
    return;
  }

  if (method === 'POST' && parts[0] === 'backups' && parts[1] === 'import') {
    const body = await readJson<{ path: string }>(request);
    const job = newDevJob('backup', body.path ? 'Backup file registered for restore' : 'Backup path is empty');
    job.status = body.path ? 'success' : 'failed';
    job.progressPercent = 100;
    job.artifactPath = body.path;
    devJobs.set(job.id, job);
    sendJson(response, 200, job);
    return;
  }

  if (method === 'POST' && parts[0] === 'safe-change' && parts[1] === 'analyze') {
    const body = await readJson<{ ddl: string }>(request);
    sendJson(response, 200, classifySafeChange(body.ddl));
    return;
  }

  if (method === 'POST' && parts[0] === 'safe-change' && parts[1] === 'execute') {
    const job = newDevJob('safe_change', 'Dev safe-change job completed. Run the Rust API for real DDL execution.');
    job.status = 'success';
    job.progressPercent = 100;
    devJobs.set(job.id, job);
    sendJson(response, 200, job);
    return;
  }

  if (method === 'GET' && parts[0] === 'jobs') {
    const job = devJobs.get(parts[1] ?? '');
    sendJson(response, job ? 200 : 404, job ?? { error: { code: 'JobNotFound', message: 'Job was not found.' } });
    return;
  }

  if (method === 'GET' && parts[0] === 'schema' && parts.length === 2) {
    await schemas(response, parts[1]);
    return;
  }

  if (method === 'GET' && parts[0] === 'schema' && parts[2] === 'tables') {
    await tables(response, parts[1], parts[3]);
    return;
  }

  if (method === 'GET' && parts[0] === 'schema' && parts[2] === 'columns') {
    await columns(response, parts[1], decodeURIComponent(parts[3] ?? ''), decodeURIComponent(parts[4] ?? ''));
    return;
  }

  if (method === 'GET' && parts[0] === 'schema' && parts[2] === 'indexes') {
    await indexes(response, parts[1], decodeURIComponent(parts[3] ?? ''), decodeURIComponent(parts[4] ?? ''));
    return;
  }

  if (method === 'GET' && parts[0] === 'schema' && parts[2] === 'fkeys') {
    await foreignKeys(response, parts[1]);
    return;
  }

  if (method === 'GET' && parts[0] === 'settings' && parts[1] === 'ai') {
    sendJson(response, 200, aiProviders.map(maskAiProvider));
    return;
  }

  if (method === 'POST' && parts[0] === 'settings' && parts[1] === 'ai' && parts[2] === 'test') {
    sendJson(response, 200, { ok: true, message: 'Dev provider settings saved. Run the Rust API for real AI calls.' });
    return;
  }

  if (method === 'POST' && parts[0] === 'settings' && parts[1] === 'ai') {
    aiProviders = await readJson<unknown[]>(request);
    sendJson(response, 200, aiProviders.map(maskAiProvider));
    return;
  }

  if (method === 'GET' && parts[0] === 'settings' && parts[1] === 'connections') {
    sendJson(response, 200, savedConnections.map(item => item.masked));
    return;
  }

  if (method === 'POST' && parts[0] === 'settings' && parts[1] === 'connections' && parts[3] === 'connect') {
    const saved = savedConnections.find(item => item.masked.id === parts[2]);
    if (!saved) {
      sendJson(response, 404, { error: { code: 'SavedConnectionNotFound', message: 'Saved connection was not found.' } });
      return;
    }
    sendJson(response, 200, await openConnection(saved.config));
    return;
  }

  if (method === 'POST' && parts[0] === 'settings' && parts[1] === 'connections') {
    const config = await readJson<ConnectionConfig>(request);
    const saved = maskConnection(config);
    savedConnections = [
      { masked: saved, config },
      ...savedConnections.filter(item => item.masked.name !== saved.name),
    ];
    sendJson(response, 200, saved);
    return;
  }

  if (method === 'POST' && parts[0] === 'ai' && parts[1] === 'query' && parts[2] === 'execute') {
    sendJson(response, 400, { error: { code: 'DevAiExecuteUnavailable', message: 'AI execution is available through the Rust API runtime.' } });
    return;
  }

  if (method === 'POST' && parts[0] === 'ai' && parts[1] === 'query') {
    const body = await readJson<{ context?: { tables?: Array<{ schema: string; name: string }> }; prompt?: string }>(request);
    const table = body.context?.tables?.[0];
    sendJson(response, 200, {
      sql: table ? `select *\nfrom "${table.schema}"."${table.name}"\nlimit 100;` : 'select now();',
      explanation: 'Respuesta dev local. Ejecuta el API Rust para usar un proveedor IA real.',
      warnings: ['Dev API no llama proveedores externos.'],
      estimatedCost: undefined,
      usesIndexes: undefined,
      rawPlan: undefined,
    });
    return;
  }

  if (method === 'POST' && parts[0] === 'ai' && parts[1] === 'improvements' && parts[2] === 'plan') {
    sendJson(response, 200, {
      summary: 'Plan dev local',
      rationale: ['Ejecuta el API Rust para generar planes reales con IA.'],
      diagnosticSql: [],
      improvementSql: [],
      rollbackSql: [],
      risks: [],
    });
    return;
  }

  if (method === 'POST' && parts[0] === 'ai' && parts[1] === 'improvements' && parts[2] === 'apply') {
    sendJson(response, 200, { executed: [], rollbackSql: [] });
    return;
  }

  sendJson(response, 404, { error: { code: 'NotFound', message: `No dev API route for ${method} ${url.pathname}` } });
}

async function connect(request: IncomingMessage, response: ServerResponse) {
  const config = await readJson<ConnectionConfig>(request);
  sendJson(response, 200, await openConnection(config));
}

async function openConnection(config: ConnectionConfig): Promise<ConnectionResult> {
  const started = performance.now();
  const pool = new Pool({
    connectionString: config.connectionString || undefined,
    host: config.connectionString ? undefined : config.host,
    port: config.connectionString ? undefined : config.port,
    database: config.connectionString ? undefined : config.database,
    user: config.connectionString ? undefined : config.user,
    password: config.connectionString ? undefined : config.password,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 8_000,
    ssl: sslConfig(config.sslMode),
  });

  try {
    const version = await pool.query<{ version: string }>('select version()');
    const id = randomUUID();
    pools.set(id, {
      id,
      name: config.name || config.database,
      pool,
      config,
    });
    return {
      connectionId: id,
      name: config.name || config.database,
      status: 'connected',
      latencyMs: Math.round(performance.now() - started),
      ...(version.rows[0]?.version ? { postgresVersion: version.rows[0].version } : {}),
      ...(config.ssh?.hostKeyFingerprint ? { sshHostKeyFingerprint: config.ssh.hostKeyFingerprint } : {}),
    };
  } catch (error) {
    await pool.end().catch(() => undefined);
    throw error;
  }
}

async function disconnect(response: ServerResponse, connectionId = '') {
  const entry = getEntry(connectionId);
  pools.delete(connectionId);
  await entry.pool.end();
  response.statusCode = 204;
  response.end();
}

async function ping(response: ServerResponse, connectionId = '') {
  const entry = getEntry(connectionId);
  const started = performance.now();
  await entry.pool.query('select 1');
  sendJson(response, 200, { latencyMs: Math.round(performance.now() - started) });
}

async function executeQuery(request: IncomingMessage, response: ServerResponse) {
  const body = await readJson<QueryRequest>(request);
  if (!body.sql.trim()) {
    sendJson(response, 400, { error: { code: 'EmptySql', message: 'SQL cannot be empty.' } });
    return;
  }

  const entry = getEntry(body.connectionId);
  const started = performance.now();
  const result = await entry.pool.query(body.sql);
  const columns = result.fields.map(field => ({
    name: field.name,
    typeName: typeName(field.dataTypeID),
    typeOid: field.dataTypeID,
  }));

  sendJson(response, 200, {
    queryId: body.queryId ?? randomUUID(),
    columns,
    rows: result.rows.map(row => result.fields.map(field => encodeCell(row[field.name], field.dataTypeID))),
    rowCount: result.rowCount ?? result.rows.length,
    affectedRows: result.command === 'SELECT' ? undefined : (result.rowCount ?? undefined),
    elapsedMs: Math.round(performance.now() - started),
    notices: [],
    truncated: false,
    pageInfo: {
      limit: body.limit ?? result.rows.length,
      offset: body.offset ?? 0,
      hasMore: false,
    },
  });
}

async function previewInsertRow(request: IncomingMessage, response: ServerResponse) {
  const body = await readJson<InsertRowPreviewRequest>(request);
  getEntry(body.connectionId);
  sendJson(response, 200, buildInsertPreview(body));
}

async function insertRow(request: IncomingMessage, response: ServerResponse) {
  const body = await readJson<InsertRowRequest>(request);
  if (!body.approved) {
    sendJson(response, 400, { error: { code: 'ApprovalRequired', message: 'Insert requires explicit approval.' } });
    return;
  }
  const entry = getEntry(body.connectionId);
  const preview = buildInsertPreview(body);
  const started = performance.now();
  await entry.pool.query(preview.sqlPreview.replace(/;$/, ''));
  sendJson(response, 200, {
    affectedRows: 1,
    elapsedMs: Math.round(performance.now() - started),
    notices: [],
  });
}

function buildInsertPreview(body: InsertRowPreviewRequest) {
  const columns = Object.entries(body.values).filter(([, input]) => input.mode !== 'default').map(([column]) => column);
  const values = Object.entries(body.values)
    .filter(([, input]) => input.mode !== 'default')
    .map(([, input]) => {
      if (input.mode === 'null') return 'NULL';
      return sqlValue(input.value ?? '');
    });
  const defaultColumns = Object.entries(body.values).filter(([, input]) => input.mode === 'default').map(([column]) => column);
  const table = `${quoteIdent(body.schema)}.${quoteIdent(body.table)}`;
  if (!columns.length && defaultColumns.length) {
    return {
      sqlPreview: `insert into ${table} default values;`,
      columns: [],
      omittedColumns: defaultColumns,
    };
  }
  return {
    sqlPreview: `insert into ${table} (${columns.map(quoteIdent).join(', ')})\nvalues (${values.join(', ')});`,
    columns,
    omittedColumns: defaultColumns,
  };
}

async function metrics(response: ServerResponse, connectionId = '') {
  const entry = getEntry(connectionId);
  const [activity, database, topTables, unusedIndexes, locks] = await Promise.all([
    entry.pool.query(`
      select
        count(*) filter (where state = 'active')::bigint as active,
        count(*) filter (where state = 'idle')::bigint as idle,
        count(*) filter (where wait_event is not null)::bigint as waiting,
        count(*) filter (where state = 'active' and now() - query_start > interval '30 seconds')::bigint as "longRunning"
      from pg_stat_activity
      where datname = current_database()
    `),
    entry.pool.query(`
      select
        pg_size_pretty(pg_database_size(current_database())) as "databaseSize",
        case when blks_hit + blks_read = 0 then null else blks_hit::float8 / (blks_hit + blks_read) end as "cacheHitRatio",
        xact_commit::bigint as commits,
        xact_rollback::bigint as rollbacks,
        deadlocks::bigint as deadlocks,
        pg_size_pretty(temp_bytes) as "tempBytes"
      from pg_stat_database
      where datname = current_database()
    `),
    entry.pool.query(`
      select
        schemaname as schema,
        relname as table,
        pg_size_pretty(pg_total_relation_size(relid)) as size,
        coalesce(n_live_tup, 0)::bigint as "estimatedRows",
        coalesce(seq_scan, 0)::bigint as "seqScans",
        coalesce(idx_scan, 0)::bigint as "indexScans"
      from pg_stat_user_tables
      order by pg_total_relation_size(relid) desc
      limit 8
    `),
    entry.pool.query(`
      select
        schemaname as schema,
        relname as table,
        indexrelname as index,
        coalesce(idx_scan, 0)::bigint as scans,
        pg_size_pretty(pg_relation_size(indexrelid)) as size
      from pg_stat_user_indexes
      where idx_scan = 0
      order by pg_relation_size(indexrelid) desc
      limit 8
    `),
    entry.pool.query(`
      select mode, granted, count(*)::bigint as count
      from pg_locks
      group by mode, granted
      order by count desc, mode
      limit 10
    `),
  ]);

  const activityRow = activity.rows[0] ?? {};
  const databaseRow = database.rows[0] ?? {};
  sendJson(response, 200, {
    databaseSize: databaseRow.databaseSize ?? 'n/a',
    activeConnections: Number(activityRow.active ?? 0),
    idleConnections: Number(activityRow.idle ?? 0),
    waitingQueries: Number(activityRow.waiting ?? 0),
    longRunningQueries: Number(activityRow.longRunning ?? 0),
    cacheHitRatio: databaseRow.cacheHitRatio == null ? null : Number(databaseRow.cacheHitRatio),
    commits: Number(databaseRow.commits ?? 0),
    rollbacks: Number(databaseRow.rollbacks ?? 0),
    deadlocks: Number(databaseRow.deadlocks ?? 0),
    tempBytes: databaseRow.tempBytes ?? 'n/a',
    poolSize: entry.pool.totalCount,
    poolIdle: entry.pool.idleCount,
    topTables: topTables.rows,
    unusedIndexes: unusedIndexes.rows,
    locks: locks.rows.map(row => ({ ...row, count: Number(row.count) })),
    unavailable: [],
  });
}

async function analyzeSlowQuery(request: IncomingMessage, response: ServerResponse) {
  const body = await readJson<{ connectionId: string; sql: string; analyze?: boolean }>(request);
  const entry = getEntry(body.connectionId);
  const explain = `${body.analyze ? 'explain (analyze, buffers, format json)' : 'explain (format json)'} ${body.sql}`;
  const result = await entry.pool.query(explain);
  const plan = result.rows[0]?.['QUERY PLAN'] ?? result.rows[0]?.['QUERY PLAN'.toLowerCase()] ?? [];
  const planText = JSON.stringify(plan).toLowerCase();
  const estimatedCost = extractPlanNumber(plan, 'Total Cost');
  const costForScore = estimatedCost ?? 0;
  const warnings = planText.includes('seq scan') ? ['Sequential scan detected'] : [];
  const suggestions = warnings.length ? ['Review filters and join columns; an index may be missing or not selective enough.'] : [];
  sendJson(response, 200, {
    score: costForScore > 100_000 ? 'critical' : costForScore > 25_000 ? 'slow' : warnings.length ? 'watch' : 'fast',
    estimatedCost,
    executionTimeMs: extractPlanNumber(plan, 'Execution Time'),
    planningTimeMs: extractPlanNumber(plan, 'Planning Time'),
    warnings,
    suggestions,
    suggestedIndexes: warnings.length ? ['create index concurrently on target_table (/* predicate columns */);'] : [],
    plan,
  });
}

async function createBackup(request: IncomingMessage, response: ServerResponse) {
  const body = await readJson<BackupCreateRequest>(request);
  getEntry(body.connectionId);
  const job = newDevJob('backup', backupScopeMessage(body));
  job.progressPercent = 5;
  devJobs.set(job.id, job);
  sendJson(response, 200, job);

  setTimeout(() => updateDevJob(job.id, 40, backupScopeMessage(body)), 350);
  setTimeout(() => {
    const suffix = backupArtifactSuffix(body);
    const completed = devJobs.get(job.id);
    if (!completed) return;
    completed.status = 'success';
    completed.message = 'Dev backup completed. Rust API/Docker runtime runs real pg_dump.';
    completed.progressPercent = 100;
    completed.artifactPath = `/data/backups/dev-${Date.now()}-${suffix}.sql`;
    completed.updatedAt = new Date().toISOString();
  }, 1100);
}

async function schemas(response: ServerResponse, connectionId = '') {
  const entry = getEntry(connectionId);
  const result = await entry.pool.query<{ name: string; owner: string | null }>(`
    select n.nspname as name, r.rolname as owner
    from pg_namespace n
    left join pg_roles r on r.oid = n.nspowner
    where n.nspname not in ('pg_catalog', 'information_schema')
      and n.nspname not like 'pg_toast%'
    order by n.nspname
  `);
  sendJson(response, 200, result.rows);
}

async function tables(response: ServerResponse, connectionId = '', schema?: string) {
  const entry = getEntry(connectionId);
  const result = await entry.pool.query(
    `
    select
      n.nspname as schema,
      c.relname as name,
      case c.relkind
        when 'v' then 'view'
        when 'm' then 'materialized_view'
        when 'f' then 'foreign_table'
        else 'table'
      end as kind,
      coalesce(s.n_live_tup, c.reltuples, 0)::bigint as "estimatedRows",
      pg_size_pretty(pg_total_relation_size(c.oid)) as "totalSize"
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    left join pg_stat_user_tables s on s.relid = c.oid
    where c.relkind in ('r', 'v', 'm', 'f')
      and n.nspname not in ('pg_catalog', 'information_schema')
      and ($1::text is null or n.nspname = $1)
    order by n.nspname, c.relname
    `,
    [schema ? decodeURIComponent(schema) : null],
  );
  sendJson(response, 200, result.rows);
}

async function columns(response: ServerResponse, connectionId = '', schema = '', table = '') {
  const entry = getEntry(connectionId);
  const result = await entry.pool.query(
    `
    select
      c.table_schema as schema,
      c.table_name as table,
      c.column_name as name,
      c.ordinal_position::int as ordinal,
      coalesce(c.udt_name, c.data_type) as "typeName",
      c.is_nullable = 'YES' as nullable,
      c.column_default as "defaultValue",
      exists (
        select 1
        from information_schema.table_constraints tc
        join information_schema.key_column_usage kcu
          on kcu.constraint_name = tc.constraint_name
         and kcu.constraint_schema = tc.constraint_schema
        where tc.constraint_type = 'PRIMARY KEY'
          and kcu.table_schema = c.table_schema
          and kcu.table_name = c.table_name
          and kcu.column_name = c.column_name
      ) as "isPrimaryKey",
      exists (
        select 1
        from information_schema.table_constraints tc
        join information_schema.key_column_usage kcu
          on kcu.constraint_name = tc.constraint_name
         and kcu.constraint_schema = tc.constraint_schema
        where tc.constraint_type = 'FOREIGN KEY'
          and kcu.table_schema = c.table_schema
          and kcu.table_name = c.table_name
          and kcu.column_name = c.column_name
      ) as "isForeignKey",
      exists (
        select 1
        from information_schema.table_constraints tc
        join information_schema.key_column_usage kcu
          on kcu.constraint_name = tc.constraint_name
         and kcu.constraint_schema = tc.constraint_schema
        where tc.constraint_type = 'UNIQUE'
          and kcu.table_schema = c.table_schema
          and kcu.table_name = c.table_name
          and kcu.column_name = c.column_name
      ) as "isUnique"
    from information_schema.columns c
    where c.table_schema = $1 and c.table_name = $2
    order by c.ordinal_position
    `,
    [schema, table],
  );
  sendJson(response, 200, result.rows);
}

async function indexes(response: ServerResponse, connectionId = '', schema = '', table = '') {
  const entry = getEntry(connectionId);
  const result = await entry.pool.query(
    `
    select
      n.nspname as schema,
      t.relname as table,
      i.relname as name,
      am.amname as "indexType",
      ix.indisunique as "isUnique",
      ix.indisprimary as "isPrimary",
      pg_get_indexdef(i.oid) as definition,
      array_to_json(coalesce(
        array_agg(a.attname order by array_position(ix.indkey, a.attnum))
          filter (where a.attname is not null),
        '{}'
      )) as columns
    from pg_index ix
    join pg_class i on i.oid = ix.indexrelid
    join pg_class t on t.oid = ix.indrelid
    join pg_namespace n on n.oid = t.relnamespace
    join pg_am am on am.oid = i.relam
    left join pg_attribute a on a.attrelid = t.oid and a.attnum = any(ix.indkey)
    where n.nspname = $1 and t.relname = $2
    group by n.nspname, t.relname, i.relname, am.amname, ix.indisunique, ix.indisprimary, i.oid
    order by ix.indisprimary desc, ix.indisunique desc, i.relname
    `,
    [schema, table],
  );
  sendJson(response, 200, result.rows);
}

async function foreignKeys(response: ServerResponse, connectionId = '') {
  const entry = getEntry(connectionId);
  const result = await entry.pool.query(`
    select
      tc.constraint_name as name,
      kcu.table_schema as "fromSchema",
      kcu.table_name as "fromTable",
      kcu.column_name as "fromColumn",
      ccu.table_schema as "toSchema",
      ccu.table_name as "toTable",
      ccu.column_name as "toColumn",
      rc.update_rule as "updateRule",
      rc.delete_rule as "deleteRule"
    from information_schema.table_constraints tc
    join information_schema.key_column_usage kcu
      on kcu.constraint_name = tc.constraint_name
     and kcu.constraint_schema = tc.constraint_schema
    join information_schema.referential_constraints rc
      on rc.constraint_name = tc.constraint_name
     and rc.constraint_schema = tc.constraint_schema
    join information_schema.constraint_column_usage ccu
      on ccu.constraint_name = rc.unique_constraint_name
     and ccu.constraint_schema = rc.unique_constraint_schema
    where tc.constraint_type = 'FOREIGN KEY'
      and tc.table_schema not in ('pg_catalog', 'information_schema')
    order by "fromSchema", "fromTable", name
  `);
  sendJson(response, 200, result.rows);
}

function newDevJob(kind: DevJob['kind'], message: string): DevJob {
  const now = new Date().toISOString();
  return {
    id: randomUUID(),
    kind,
    status: 'running',
    message,
    createdAt: now,
    updatedAt: now,
    progressPercent: 0,
  };
}

function updateDevJob(id: string, progressPercent: number, message: string) {
  const job = devJobs.get(id);
  if (!job) return;
  job.progressPercent = progressPercent;
  job.message = message;
  job.updatedAt = new Date().toISOString();
}

function backupScopeMessage(request: BackupCreateRequest) {
  const firstTable = request.tables?.at(0);
  if (request.tables?.length === 1 && firstTable) {
    return `Running backup for ${firstTable.schema}.${firstTable.table}`;
  }
  if (request.tables?.length) return `Running backup for ${request.tables.length} selected tables`;
  if (request.schema && request.table) return `Running backup for ${request.schema}.${request.table}`;
  if (request.schema) return `Running backup for schema ${request.schema}`;
  return 'Running backup for the full database';
}

function backupArtifactSuffix(request: BackupCreateRequest) {
  const firstTable = request.tables?.at(0);
  if (request.tables?.length === 1 && firstTable) {
    return `${firstTable.schema}.${firstTable.table}`;
  }
  if (request.tables?.length) return `${request.tables.length}-tables`;
  return request.table ? `${request.schema}.${request.table}` : request.schema ?? 'database';
}

function quoteIdent(identifier: string) {
  return `"${identifier.replaceAll('"', '""')}"`;
}

function sqlValue(value: string) {
  return `'${value.replaceAll("'", "''")}'`;
}

function extractPlanNumber(value: unknown, key: string): number | undefined {
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = extractPlanNumber(item, key);
      if (found !== undefined) return found;
    }
    return undefined;
  }
  if (!value || typeof value !== 'object') return undefined;
  const record = value as Record<string, unknown>;
  const direct = record[key];
  if (typeof direct === 'number') return direct;
  for (const item of Object.values(record)) {
    const found = extractPlanNumber(item, key);
    if (found !== undefined) return found;
  }
  return undefined;
}

function classifySafeChange(ddl: string) {
  const normalized = ddl.toLowerCase().replace(/\s+/g, ' ').trim();
  if (!normalized) {
    return {
      risk: 'blocked',
      summary: 'DDL is empty',
      requiresBackup: true,
      canExecute: false,
      recommendedSteps: [],
      warnings: ['Paste a PostgreSQL DDL statement before analyzing.'],
    };
  }
  if (normalized.includes('drop database') || normalized.includes('drop schema') || normalized.startsWith('truncate')) {
    return {
      risk: 'blocked',
      summary: 'Destructive database/schema/truncate changes are blocked.',
      requiresBackup: true,
      canExecute: false,
      recommendedSteps: ['Use an explicit manual workflow outside Safe Change Center.'],
      warnings: ['This operation can permanently remove data.'],
    };
  }
  if (normalized.includes('create index concurrently')) {
    return {
      risk: 'low',
      summary: 'Concurrent index creation is the preferred low-lock path.',
      requiresBackup: true,
      canExecute: true,
      recommendedSteps: ['Create backup before execution.', 'Run outside a transaction.'],
      warnings: [],
    };
  }
  return {
    risk: normalized.startsWith('alter table') ? 'high' : 'medium',
    summary: 'DDL will run only after backup and explicit approval in the Rust API runtime.',
    requiresBackup: true,
    canExecute: true,
    recommendedSteps: ['Create backup before execution.', 'Review lock level before production execution.'],
    warnings: normalized.startsWith('alter table') ? ['Some ALTER TABLE forms rewrite the full table.'] : [],
  };
}

function getEntry(connectionId: string) {
  const entry = pools.get(connectionId);
  if (!entry) {
    const error = new Error('Connection not found. Create the connection again.');
    Object.assign(error, { statusCode: 404 });
    throw error;
  }
  return entry;
}

function isAuthorized(request: IncomingMessage) {
  const expected = process.env.JASU_API_TOKEN ?? process.env.PGVAULT_API_TOKEN ?? 'dev-token';
  return request.headers.authorization === `Bearer ${expected}`;
}

function sslConfig(sslMode: ConnectionConfig['sslMode']) {
  if (sslMode === 'require') return { rejectUnauthorized: false };
  if (sslMode === 'verify-ca' || sslMode === 'verify-full') return true;
  return false;
}

async function readJson<T>(request: IncomingMessage): Promise<T> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as T;
}

function sendJson(response: ServerResponse, statusCode: number, body: unknown) {
  response.statusCode = statusCode;
  response.setHeader('content-type', 'application/json; charset=utf-8');
  response.end(JSON.stringify(body));
}

function maskAiProvider(provider: unknown) {
  const item = provider as {
    id?: string;
    name?: string;
    kind?: string;
    model?: string;
    baseUrl?: string;
    apiKey?: string;
    enabled?: boolean;
  };
  return {
    id: item.id || randomUUID(),
    name: item.name || 'AI provider',
    kind: item.kind || 'open_ai',
    model: item.model || 'gpt-4.1-mini',
    baseUrl: item.baseUrl,
    hasApiKey: Boolean(item.apiKey),
    apiKeyPreview: item.apiKey ? maskSecret(item.apiKey) : undefined,
    enabled: item.enabled ?? true,
  };
}

function maskConnection(config: ConnectionConfig) {
  return {
    id: randomUUID(),
    name: config.name || config.database,
    host: config.host,
    port: config.port,
    database: config.database,
    user: config.user,
    sslMode: config.sslMode,
    hasPassword: Boolean(config.password),
    hasConnectionString: Boolean(config.connectionString),
    sshHost: config.ssh?.host,
    sshPort: config.ssh?.port,
    sshUser: config.ssh?.user,
    sshAuthMethod: config.ssh?.authMethod,
    sshHostKeyFingerprint: config.ssh?.hostKeyFingerprint,
    hasSshPassword: Boolean(config.ssh?.password),
    hasSshPrivateKey: Boolean(config.ssh?.privateKey),
    hasSshPassphrase: Boolean(config.ssh?.passphrase),
  };
}

function maskSecret(secret: string) {
  return secret.length <= 8 ? '********' : `${secret.slice(0, 4)}...${secret.slice(-4)}`;
}

function statusFromError(error: unknown) {
  if (typeof error === 'object' && error && 'statusCode' in error && typeof error.statusCode === 'number') {
    return error.statusCode;
  }
  return 500;
}

type DevCellValue =
  | { kind: 'null' }
  | { kind: 'bool'; value: boolean }
  | { kind: 'int'; value: number }
  | { kind: 'bigint'; value: string }
  | { kind: 'numeric'; value: string }
  | { kind: 'float'; value: number }
  | { kind: 'text'; value: string }
  | { kind: 'bytes'; value: string; byteLength: number }
  | { kind: 'timestamp'; value: string; timezone?: string }
  | { kind: 'json'; value: unknown }
  | { kind: 'array'; value: DevCellValue[] };

function encodeCell(value: unknown, oid: number): DevCellValue {
  if (value === null || value === undefined) return { kind: 'null' };
  if (typeof value === 'boolean') return { kind: 'bool', value };
  if (typeof value === 'number' && Number.isInteger(value)) return { kind: 'int', value };
  if (typeof value === 'number') return { kind: 'float', value };
  if (typeof value === 'bigint') return { kind: 'bigint', value: value.toString() };
  if (value instanceof Date) return { kind: 'timestamp', value: value.toISOString(), timezone: 'UTC' };
  if (Buffer.isBuffer(value)) return { kind: 'bytes', value: `\\x${value.toString('hex')}`, byteLength: value.length };
  if (Array.isArray(value)) return { kind: 'array', value: value.map(item => encodeCell(item, 0)) };
  if (typeof value === 'object') return { kind: 'json', value };
  if (oid === 20) return { kind: 'bigint', value: String(value) };
  if (oid === 1700) return { kind: 'numeric', value: String(value) };
  return { kind: 'text', value: String(value) };
}

function typeName(oid: number) {
  const names: Record<number, string> = {
    16: 'bool',
    17: 'bytea',
    20: 'int8',
    21: 'int2',
    23: 'int4',
    25: 'text',
    700: 'float4',
    701: 'float8',
    1043: 'varchar',
    1082: 'date',
    1114: 'timestamp',
    1184: 'timestamptz',
    1700: 'numeric',
    2950: 'uuid',
    3802: 'jsonb',
  };
  return names[oid] ?? `oid:${oid}`;
}
