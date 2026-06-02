import type { ColumnSummary, ConnectionResult, QueryResult, SchemaSummary, TableSummary } from '@jasu/contracts';

export const demoConnections: ConnectionResult[] = [
  {
    connectionId: 'demo-local',
    name: 'Local development',
    status: 'connected',
    latencyMs: 1,
    postgresVersion: 'PostgreSQL 18 demo',
  },
  {
    connectionId: 'demo-analytics',
    name: 'Analytics warehouse',
    status: 'connected',
    latencyMs: 7,
    postgresVersion: 'PostgreSQL 17 demo',
  },
  {
    connectionId: 'demo-staging',
    name: 'Staging API',
    status: 'connected',
    latencyMs: 14,
    postgresVersion: 'PostgreSQL 16 demo',
  },
];

export const demoSchemas: SchemaSummary[] = [
  { name: 'public', owner: 'postgres' },
  { name: 'auth', owner: 'postgres' },
  { name: 'extensions', owner: 'postgres' },
];

export const demoTables: TableSummary[] = [
  { schema: 'public', name: 'users', kind: 'table', estimatedRows: 12840, totalSize: '18 MB' },
  { schema: 'public', name: 'organizations', kind: 'table', estimatedRows: 414, totalSize: '4 MB' },
  { schema: 'public', name: 'query_events', kind: 'table', estimatedRows: 980231, totalSize: '312 MB' },
  { schema: 'auth', name: 'sessions', kind: 'table', estimatedRows: 6719, totalSize: '41 MB' },
  { schema: 'public', name: 'user_stats', kind: 'view', estimatedRows: 12840, totalSize: '0 bytes' },
];

export const demoColumnsByTable: Record<string, ColumnSummary[]> = {
  'public.users': [
    column('public', 'users', 'id', 1, 'int8', false, undefined, true),
    column('public', 'users', 'email', 2, 'text', false, undefined, false, false, true),
    column('public', 'users', 'status', 3, 'text', false, "'active'::text"),
    column('public', 'users', 'plan', 4, 'jsonb', false, "'{}'::jsonb"),
    column('public', 'users', 'created_at', 5, 'timestamptz', false, 'now()'),
    column('public', 'users', 'last_seen_at', 6, 'timestamptz', true),
  ],
  'public.organizations': [
    column('public', 'organizations', 'id', 1, 'int8', false, undefined, true),
    column('public', 'organizations', 'name', 2, 'text', false),
    column('public', 'organizations', 'slug', 3, 'text', false, undefined, false, false, true),
    column('public', 'organizations', 'created_at', 4, 'timestamptz', false, 'now()'),
  ],
  'public.query_events': [
    column('public', 'query_events', 'id', 1, 'uuid', false, 'gen_random_uuid()', true),
    column('public', 'query_events', 'connection_id', 2, 'uuid', false),
    column('public', 'query_events', 'sql_text', 3, 'text', false),
    column('public', 'query_events', 'duration_ms', 4, 'int4', false),
    column('public', 'query_events', 'created_at', 5, 'timestamptz', false, 'now()'),
  ],
  'auth.sessions': [
    column('auth', 'sessions', 'id', 1, 'uuid', false, 'gen_random_uuid()', true),
    column('auth', 'sessions', 'user_id', 2, 'int8', false, undefined, false, true),
    column('auth', 'sessions', 'expires_at', 3, 'timestamptz', false),
    column('auth', 'sessions', 'revoked_at', 4, 'timestamptz', true),
  ],
  'public.user_stats': [
    column('public', 'user_stats', 'user_id', 1, 'int8', false),
    column('public', 'user_stats', 'query_count', 2, 'int8', false),
    column('public', 'user_stats', 'last_query_at', 3, 'timestamptz', true),
  ],
};

export const demoResult: QueryResult = {
  queryId: 'demo-query',
  columns: [
    { name: 'id', typeName: 'int8', nullable: false },
    { name: 'email', typeName: 'text', nullable: false },
    { name: 'status', typeName: 'text', nullable: false },
    { name: 'plan', typeName: 'jsonb', nullable: false },
    { name: 'created_at', typeName: 'timestamptz', nullable: false },
    { name: 'last_seen_at', typeName: 'timestamptz', nullable: true },
  ],
  rows: Array.from({ length: 2500 }, (_, index) => [
    { kind: 'bigint', value: String(1000 + index) },
    { kind: 'text', value: `user.${index}@jasu.dev` },
    { kind: 'text', value: index % 9 === 0 ? 'suspended' : 'active' },
    { kind: 'json', value: { tier: index % 3 === 0 ? 'pro' : 'free', seats: (index % 8) + 1 } },
    { kind: 'timestamp', value: `2026-05-${String((index % 18) + 1).padStart(2, '0')}T10:14:30Z` },
    index % 11 === 0 ? { kind: 'null' } : { kind: 'timestamp', value: '2026-05-18T15:20:10Z' },
  ]),
  rowCount: 2500,
  elapsedMs: 4,
  notices: [],
  truncated: false,
  pageInfo: { limit: 2500, offset: 0, hasMore: false },
};

function column(
  schema: string,
  table: string,
  name: string,
  ordinal: number,
  typeName: string,
  nullable: boolean,
  defaultValue?: string,
  isPrimaryKey = false,
  isForeignKey = false,
  isUnique = false,
): ColumnSummary {
  const summary: ColumnSummary = {
    schema,
    table,
    name,
    ordinal,
    typeName,
    nullable,
    isPrimaryKey,
    isForeignKey,
    isUnique,
  };
  if (defaultValue) {
    summary.defaultValue = defaultValue;
  }

  return summary;
}
