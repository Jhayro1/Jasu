import {
  BarChart3,
  ChevronDown,
  ChevronRight,
  Clipboard,
  Database,
  DatabaseBackup,
  Download,
  FolderTree,
  Link2,
  Play,
  Search,
  ShieldAlert,
  Table2,
  X,
} from 'lucide-react';
import { Checkbox } from '@heroui/react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  BackupCreateRequest,
  DatabaseMetrics,
  ForeignKeySummary,
  JasuJob,
  SafeChangeAnalyzeResponse,
  SlowQueryAnalyzeResponse,
  TableSummary,
} from '@jasu/contracts';
import { api } from '../api/client';
import { useWorkspaceStore } from '../stores/workspace.store';

export type OperationsView = 'metrics' | 'slow-query' | 'backups' | 'safe-change';

interface OperationsModalProps {
  open: boolean;
  initialView: OperationsView;
  onClose: () => void;
}

export function OperationsModal({ open, initialView, onClose }: OperationsModalProps) {
  const activeConnection = useWorkspaceStore(state => state.activeConnection);
  const [view, setView] = useState<OperationsView>(initialView);
  const [metrics, setMetrics] = useState<DatabaseMetrics | undefined>();
  const [metricsError, setMetricsError] = useState<string | undefined>();
  const [slowSql, setSlowSql] = useState('select *\nfrom public.users;');
  const [slowAnalyze, setSlowAnalyze] = useState(false);
  const [slowResult, setSlowResult] = useState<SlowQueryAnalyzeResponse | undefined>();
  const [safeDdl, setSafeDdl] = useState('create index concurrently idx_table_column on public.table_name(column_name);');
  const [safePlan, setSafePlan] = useState<SafeChangeAnalyzeResponse | undefined>();
  const [jobs, setJobs] = useState<JasuJob[]>([]);
  const [status, setStatus] = useState<string | undefined>();

  useEffect(() => {
    setView(initialView);
  }, [initialView, open]);

  useEffect(() => {
    if (!open || !activeConnection) return;
    if (view === 'metrics') {
      setMetricsError(undefined);
      void api
        .getMetrics(activeConnection.connectionId)
        .then(setMetrics)
        .catch(error => setMetricsError(error instanceof Error ? error.message : 'Could not load metrics'));
    }
    if (view === 'backups') {
      void refreshJobs();
    }
  }, [activeConnection, open, view]);

  useEffect(() => {
    if (!open || view !== 'backups') return;
    const timer = window.setInterval(() => {
      void refreshJobs();
    }, 1200);
    return () => window.clearInterval(timer);
  }, [open, view]);

  if (!open) return null;

  const analyzeSlowQuery = async () => {
    if (!activeConnection) return;
    setStatus('Analyzing query plan...');
    try {
      setSlowResult(
        await api.analyzeSlowQuery({
          connectionId: activeConnection.connectionId,
          sql: slowSql,
          analyze: slowAnalyze,
        }),
      );
      setStatus(undefined);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Slow query analysis failed');
    }
  };

  const analyzeSafeChange = async () => {
    if (!activeConnection) return;
    setStatus('Analyzing DDL risk...');
    try {
      setSafePlan(await api.analyzeSafeChange({ connectionId: activeConnection.connectionId, ddl: safeDdl }));
      setStatus(undefined);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Safe change analysis failed');
    }
  };

  const executeSafeChange = async () => {
    if (!activeConnection) return;
    setStatus('Running backup and safe change...');
    const job = await api.executeSafeChange({ connectionId: activeConnection.connectionId, ddl: safeDdl, approved: true });
    setJobs(current => [job, ...current]);
    setStatus(job.message);
  };

  const createBackup = async (scope: Omit<BackupCreateRequest, 'connectionId'>) => {
    if (!activeConnection) return;
    setStatus('Backup queued in background...');
    const job = await api.createBackup({
      connectionId: activeConnection.connectionId,
      ...scope,
    });
    setJobs(current => [job, ...current.filter(item => item.id !== job.id)]);
    setStatus(job.message);
  };

  const importBackup = async (path: string) => {
    if (!activeConnection || !path.trim()) return;
    const job = await api.importBackup({ connectionId: activeConnection.connectionId, path: path.trim() });
    setJobs(current => [job, ...current.filter(item => item.id !== job.id)]);
    setStatus(job.message);
  };

  const downloadBackup = async (job: JasuJob) => {
    setStatus('Preparing backup download...');
    try {
      const blob = await api.downloadBackup(job.id);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = job.artifactPath?.split(/[\\/]/).pop() ?? `jasu-backup-${job.id}.sql`;
      anchor.click();
      URL.revokeObjectURL(url);
      setStatus('Backup download started.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Backup download failed');
    }
  };

  async function refreshJobs() {
    setJobs(await api.listBackups());
  }

  return (
    <div className="modal-backdrop" onMouseDown={event => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="operations-modal">
        <header className="operations-modal__header">
          <div>
            <strong>Database Operations</strong>
            <span>{activeConnection?.name ?? 'No active connection'}</span>
          </div>
          <button className="icon-button icon-button--square" type="button" onClick={onClose}>
            <X size={15} />
          </button>
        </header>
        <nav className="operations-tabs">
          <button className={view === 'metrics' ? 'is-active' : ''} type="button" onClick={() => setView('metrics')}>
            <BarChart3 size={14} /> Metrics
          </button>
          <button className={view === 'slow-query' ? 'is-active' : ''} type="button" onClick={() => setView('slow-query')}>
            <Search size={14} /> Slow Query
          </button>
          <button className={view === 'backups' ? 'is-active' : ''} type="button" onClick={() => setView('backups')}>
            <DatabaseBackup size={14} /> Backups
          </button>
          <button className={view === 'safe-change' ? 'is-active' : ''} type="button" onClick={() => setView('safe-change')}>
            <ShieldAlert size={14} /> Safe Change
          </button>
        </nav>
        <div className="operations-body">
          {view === 'metrics' ? <MetricsPanel metrics={metrics} error={metricsError} /> : null}
          {view === 'slow-query' ? (
            <section className="operation-panel operation-panel--split">
              <div className="operation-controls">
                <label>
                  Query
                  <textarea value={slowSql} onChange={event => setSlowSql(event.target.value)} />
                </label>
                <label className="checkbox-line">
                  <input type="checkbox" checked={slowAnalyze} onChange={event => setSlowAnalyze(event.target.checked)} />
                  Run EXPLAIN ANALYZE
                </label>
                <button className="primary-action" type="button" onClick={() => void analyzeSlowQuery()}>
                  <Play size={14} /> Analyze
                </button>
              </div>
              <div className="operation-output">
                {slowResult ? (
                  <>
                    <MetricLine label="Score" value={slowResult.score} />
                    <MetricLine label="Estimated cost" value={slowResult.estimatedCost?.toLocaleString() ?? 'n/a'} />
                    <MetricLine label="Execution" value={slowResult.executionTimeMs ? `${slowResult.executionTimeMs}ms` : 'not executed'} />
                    <ListBlock title="Warnings" items={slowResult.warnings} />
                    <ListBlock title="Suggestions" items={slowResult.suggestions} />
                    <ListBlock title="Suggested indexes" items={slowResult.suggestedIndexes} copy />
                    <pre className="sql-preview">{JSON.stringify(slowResult.plan, null, 2)}</pre>
                  </>
                ) : (
                  <div className="empty-state">Paste a SELECT query and inspect the plan.</div>
                )}
              </div>
            </section>
          ) : null}
          {view === 'backups' ? (
            <BackupPanel
              jobs={jobs}
              onCreate={scope => void createBackup(scope)}
              onDownload={job => void downloadBackup(job)}
              onRefresh={() => void refreshJobs()}
              onImport={path => void importBackup(path)}
            />
          ) : null}
          {view === 'safe-change' ? (
            <section className="operation-panel operation-panel--split">
              <div className="operation-controls">
                <label>
                  DDL
                  <textarea value={safeDdl} onChange={event => setSafeDdl(event.target.value)} />
                </label>
                <div className="ai-actions">
                  <button className="secondary-action" type="button" onClick={() => void analyzeSafeChange()}>
                    Analyze
                  </button>
                  <button className="primary-action" type="button" disabled={!safePlan?.canExecute} onClick={() => void executeSafeChange()}>
                    Backup + Execute
                  </button>
                </div>
              </div>
              <div className="operation-output">
                {safePlan ? (
                  <>
                    <MetricLine label="Risk" value={safePlan.risk} />
                    <p className="ai-status">{safePlan.summary}</p>
                    <ListBlock title="Recommended steps" items={safePlan.recommendedSteps} />
                    <ListBlock title="Warnings" items={safePlan.warnings} />
                  </>
                ) : (
                  <div className="empty-state">Analyze DDL before running it in production.</div>
                )}
              </div>
            </section>
          ) : null}
        </div>
        {status ? <footer className="operations-status">{status}</footer> : null}
      </section>
    </div>
  );
}

function MetricsPanel({ metrics, error }: { metrics: DatabaseMetrics | undefined; error: string | undefined }) {
  if (error) return <div className="empty-state empty-state--error">{error}</div>;
  if (!metrics) return <div className="empty-state">Loading database health...</div>;
  const cachePercent = metrics.cacheHitRatio == null ? 0 : Math.round(metrics.cacheHitRatio * 100);
  const activityData = [
    { name: 'active', value: metrics.activeConnections },
    { name: 'idle', value: metrics.idleConnections },
    { name: 'waiting', value: metrics.waitingQueries },
    { name: 'long', value: metrics.longRunningQueries },
  ];
  const transactionData = [
    { name: 'commits', value: metrics.commits },
    { name: 'rollbacks', value: metrics.rollbacks },
    { name: 'deadlocks', value: metrics.deadlocks },
  ];
  const lockData = metrics.locks.length
    ? metrics.locks.slice(0, 8).map(lock => ({ name: lock.mode.replace('Lock', ''), value: lock.count, granted: lock.granted }))
    : [{ name: 'locks', value: 0, granted: true }];
  const poolUsed = Math.max(0, (metrics.poolSize ?? 0) - (metrics.poolIdle ?? 0));
  const poolData = [
    { name: 'used', value: poolUsed },
    { name: 'idle', value: metrics.poolIdle ?? 0 },
  ];
  const healthSeries = [
    { name: 'cache', value: cachePercent },
    { name: 'pool', value: metrics.poolSize ? Math.round((poolUsed / metrics.poolSize) * 100) : 0 },
    { name: 'waits', value: Math.min(100, metrics.waitingQueries * 20) },
    { name: 'locks', value: Math.min(100, metrics.locks.reduce((sum, lock) => sum + lock.count, 0) * 3) },
  ];

  return (
    <section className="operation-panel">
      <div className="db-health-strip">
        <HealthTile label="Database size" value={metrics.databaseSize} tone="info" />
        <HealthTile label="Cache hit" value={metrics.cacheHitRatio == null ? 'n/a' : `${cachePercent}%`} tone={cachePercent >= 95 ? 'good' : 'warn'} />
        <HealthTile label="Connections" value={`${metrics.activeConnections} active / ${metrics.idleConnections} idle`} tone="info" />
        <HealthTile label="Pool" value={`${poolUsed} used / ${metrics.poolSize ?? 'n/a'}`} tone={metrics.waitingQueries ? 'warn' : 'good'} />
        <HealthTile label="Long queries" value={String(metrics.longRunningQueries)} tone={metrics.longRunningQueries ? 'warn' : 'good'} />
        <HealthTile label="Deadlocks" value={String(metrics.deadlocks)} tone={metrics.deadlocks ? 'danger' : 'good'} />
      </div>
      <div className="db-chart-grid">
        <ChartPanel title="Overall pressure">
          <ResponsiveContainer height={190} width="100%">
            <AreaChart data={healthSeries}>
              <CartesianGrid stroke="var(--row-border)" vertical={false} />
              <XAxis dataKey="name" tick={{ fill: 'var(--text-tertiary)', fontSize: 10 }} />
              <YAxis domain={[0, 100]} tick={{ fill: 'var(--text-tertiary)', fontSize: 10 }} />
              <Tooltip contentStyle={tooltipStyle} />
              <Area dataKey="value" fill="var(--accent-dim)" stroke="var(--accent)" strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        </ChartPanel>
        <ChartPanel title="Connection pool">
          <ResponsiveContainer height={190} width="100%">
            <PieChart>
              <Pie data={poolData} dataKey="value" innerRadius={46} outerRadius={72} paddingAngle={4}>
                <Cell fill="var(--accent)" />
                <Cell fill="var(--bg-600)" />
              </Pie>
              <Tooltip contentStyle={tooltipStyle} />
            </PieChart>
          </ResponsiveContainer>
        </ChartPanel>
        <ChartPanel title="Activity states">
          <ResponsiveContainer height={190} width="100%">
            <BarChart data={activityData}>
              <CartesianGrid stroke="var(--row-border)" vertical={false} />
              <XAxis dataKey="name" tick={{ fill: 'var(--text-tertiary)', fontSize: 10 }} />
              <YAxis tick={{ fill: 'var(--text-tertiary)', fontSize: 10 }} />
              <Tooltip contentStyle={tooltipStyle} />
              <Bar dataKey="value" fill="var(--info)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartPanel>
        <ChartPanel title="Transactions">
          <ResponsiveContainer height={190} width="100%">
            <BarChart data={transactionData}>
              <CartesianGrid stroke="var(--row-border)" vertical={false} />
              <XAxis dataKey="name" tick={{ fill: 'var(--text-tertiary)', fontSize: 10 }} />
              <YAxis tick={{ fill: 'var(--text-tertiary)', fontSize: 10 }} />
              <Tooltip contentStyle={tooltipStyle} />
              <Bar dataKey="value" fill="var(--success)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartPanel>
        <ChartPanel title="Lock pressure">
          <ResponsiveContainer height={190} width="100%">
            <BarChart data={lockData}>
              <CartesianGrid stroke="var(--row-border)" vertical={false} />
              <XAxis dataKey="name" tick={{ fill: 'var(--text-tertiary)', fontSize: 10 }} />
              <YAxis tick={{ fill: 'var(--text-tertiary)', fontSize: 10 }} />
              <Tooltip contentStyle={tooltipStyle} />
              <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                {lockData.map(lock => (
                  <Cell key={`${lock.name}-${lock.granted}`} fill={lock.granted ? 'var(--success)' : 'var(--warning)'} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartPanel>
        <ChartPanel title="Storage and temp IO">
          <div className="metric-stack">
            <MetricLine label="Database size" value={metrics.databaseSize} />
            <MetricLine label="Temp bytes" value={metrics.tempBytes} />
            <MetricLine label="Waiting queries" value={String(metrics.waitingQueries)} />
            <MetricLine label="Rollbacks" value={String(metrics.rollbacks)} />
          </div>
        </ChartPanel>
      </div>
      {metrics.unavailable.length ? <ListBlock title="Unavailable metrics" items={metrics.unavailable} /> : null}
    </section>
  );
}

const tooltipStyle = {
  background: 'var(--bg-800)',
  border: '1px solid var(--border-soft)',
  borderRadius: 'var(--radius-sm)',
  color: 'var(--text-primary)',
  fontFamily: 'var(--font-code)',
  fontSize: 11,
};

function HealthTile({ label, value, tone }: { label: string; value: string; tone: 'good' | 'warn' | 'danger' | 'info' }) {
  return (
    <div className={`health-tile health-tile--${tone}`}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function ChartPanel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="db-chart-panel">
      <h3>{title}</h3>
      {children}
    </section>
  );
}

function BackupPanel({
  jobs,
  onCreate,
  onDownload,
  onRefresh,
  onImport,
}: {
  jobs: JasuJob[];
  onCreate: (scope: Omit<BackupCreateRequest, 'connectionId'>) => void;
  onDownload: (job: JasuJob) => void;
  onRefresh: () => void;
  onImport: (path: string) => void;
}) {
  const [path, setPath] = useState('');
  const activeConnection = useWorkspaceStore(state => state.activeConnection);
  const schemas = useWorkspaceStore(state => state.schemas);
  const tables = useWorkspaceStore(state => state.tables);
  const foreignKeys = useWorkspaceStore(state => state.foreignKeys);
  const [mode, setMode] = useState<'database' | 'schema' | 'tables'>('database');
  const [selectedSchema, setSelectedSchema] = useState<string | undefined>();
  const [selectedTableKeys, setSelectedTableKeys] = useState<Set<string>>(() => new Set());
  const [expandedSchemas, setExpandedSchemas] = useState<Set<string>>(() => new Set(schemas.slice(0, 3).map(item => item.name)));
  const regularTables = useMemo(() => tables.filter(table => table.kind === 'table'), [tables]);
  const tablesByKey = useMemo(() => new Map(regularTables.map(table => [backupTableKey(table.schema, table.name), table])), [regularTables]);
  const selectedTables = useMemo(
    () => Array.from(selectedTableKeys).map(key => tablesByKey.get(key)).filter((table): table is TableSummary => Boolean(table)),
    [selectedTableKeys, tablesByKey],
  );
  const schemasWithTables = useMemo(
    () =>
      schemas.map(schema => ({
        ...schema,
        tables: regularTables.filter(table => table.schema === schema.name),
      })),
    [regularTables, schemas],
  );
  const dependencyInfo = useMemo(
    () => buildBackupDependencyInfo(mode, selectedSchema, selectedTables, regularTables, foreignKeys),
    [foreignKeys, mode, regularTables, selectedSchema, selectedTables],
  );
  const selectionSummary = useMemo(() => {
    if (mode === 'schema' && selectedSchema) {
      return {
        title: `Schema ${selectedSchema}`,
        detail: `${regularTables.filter(table => table.schema === selectedSchema).length} tables will be included.`,
      };
    }
    if (mode === 'tables') {
      return {
        title: selectedTables.length ? `${selectedTables.length} selected tables` : 'Select one or more tables',
        detail: selectedTables.length
          ? selectedTables.map(table => `${table.schema}.${table.name}`).slice(0, 4).join(', ')
          : 'Use table checkboxes in the tree.',
      };
    }
    return {
      title: activeConnection?.name ?? 'Full database',
      detail: `${regularTables.length} tables across ${schemas.length} schemas will be included.`,
    };
  }, [activeConnection?.name, mode, regularTables, schemas.length, selectedSchema, selectedTables]);

  useEffect(() => {
    setExpandedSchemas(current => {
      const schemaNames = new Set(schemas.map(item => item.name));
      const next = new Set(Array.from(current).filter(schema => schemaNames.has(schema)));
      if (!next.size && schemas[0]) next.add(schemas[0].name);
      return next;
    });
  }, [schemas]);

  useEffect(() => {
    if (selectedSchema && !schemas.some(schema => schema.name === selectedSchema)) {
      setSelectedSchema(undefined);
      setMode('database');
    }
    setSelectedTableKeys(current => {
      const next = new Set(Array.from(current).filter(key => tablesByKey.has(key)));
      return next.size === current.size ? current : next;
    });
  }, [schemas, selectedSchema, tablesByKey]);

  const submitBackup = () => {
    if (mode === 'schema' && selectedSchema) {
      onCreate({ schema: selectedSchema });
      return;
    }
    if (mode === 'tables' && selectedTables.length) {
      onCreate({ tables: selectedTables.map(table => ({ schema: table.schema, table: table.name })) });
      return;
    }
    onCreate({});
  };

  const selectDatabase = () => {
    setMode('database');
    setSelectedSchema(undefined);
    setSelectedTableKeys(new Set());
  };

  const selectSchema = (schema: string) => {
    setMode('schema');
    setSelectedSchema(schema);
    setSelectedTableKeys(new Set());
    setExpandedSchemas(current => new Set([...current, schema]));
  };

  const toggleSchema = (schema: string) => {
    setExpandedSchemas(current => {
      const next = new Set(current);
      if (next.has(schema)) next.delete(schema);
      else next.add(schema);
      return next;
    });
  };

  const toggleTable = (table: TableSummary) => {
    const key = backupTableKey(table.schema, table.name);
    setSelectedSchema(undefined);
    setSelectedTableKeys(current => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      setMode(next.size ? 'tables' : 'database');
      return next;
    });
  };

  const canQueue = mode !== 'tables' || selectedTables.length > 0;

  return (
    <section className="operation-panel operation-panel--backups">
      <div className="backup-builder">
        <div className="backup-tree-panel">
          <header className="backup-section-header">
            <div>
              <strong>Backup scope</strong>
              <span>Select database, one schema, or many tables.</span>
            </div>
            <DatabaseBackup size={16} />
          </header>
          <div className="backup-tree" role="tree">
            <div className={`backup-tree-row backup-tree-row--database ${mode === 'database' ? 'is-selected' : ''}`}>
              <span className="backup-tree-toggle backup-tree-toggle--spacer" />
              <JasuCheckbox isSelected={mode === 'database'} label="Select full database" onChange={selectDatabase} />
              <Database size={15} />
              <span>{activeConnection?.name ?? 'No active database'}</span>
              <small>{regularTables.length} tables</small>
            </div>
            {schemasWithTables.map(schema => {
              const expanded = expandedSchemas.has(schema.name);
              const schemaSelected = mode === 'schema' && selectedSchema === schema.name;
              return (
                <div className="backup-tree-group" key={schema.name}>
                  <div className={`backup-tree-row backup-tree-row--schema ${schemaSelected ? 'is-selected' : ''}`}>
                    <button className="backup-tree-toggle" type="button" onClick={() => toggleSchema(schema.name)}>
                      {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    </button>
                    <JasuCheckbox
                      isSelected={schemaSelected}
                      label={`Select schema ${schema.name}`}
                      onChange={() => {
                        if (schemaSelected) selectDatabase();
                        else selectSchema(schema.name);
                      }}
                    />
                    <FolderTree size={15} />
                    <span>{schema.name}</span>
                    <small>{schema.tables.length} tables</small>
                  </div>
                  {expanded ? (
                    <div className="backup-tree-children">
                      {schema.tables.map(table => {
                        const key = backupTableKey(table.schema, table.name);
                        const selected = mode === 'tables' && selectedTableKeys.has(key);
                        return (
                          <div className={`backup-tree-row backup-tree-row--table ${selected ? 'is-selected' : ''}`} key={key}>
                            <span className="backup-tree-toggle backup-tree-toggle--spacer" />
                            <JasuCheckbox isSelected={selected} label={`Select table ${table.schema}.${table.name}`} onChange={() => toggleTable(table)} />
                            <Table2 size={14} />
                            <span>{table.name}</span>
                            <small>{table.totalSize}</small>
                          </div>
                        );
                      })}
                      {!schema.tables.length ? <div className="backup-tree-empty">No regular tables in this schema.</div> : null}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
        <aside className="backup-summary-panel">
          <header className="backup-section-header">
            <div>
              <strong>{selectionSummary.title}</strong>
              <span>{selectionSummary.detail}</span>
            </div>
          </header>
          <div className="backup-summary-metrics">
            <span>
              <strong>{dependencyInfo.selectedTableCount}</strong>
              <small>tables</small>
            </span>
            <span>
              <strong>{dependencyInfo.internalRelations}</strong>
              <small>internal FKs</small>
            </span>
            <span>
              <strong>{dependencyInfo.externalDependencies.length + dependencyInfo.externalDependents.length}</strong>
              <small>external FKs</small>
            </span>
          </div>
          <BackupDependencyList info={dependencyInfo} />
          <div className="ai-actions">
            <button className="primary-action" type="button" disabled={!canQueue} onClick={submitBackup}>
              Queue backup
            </button>
            <button className="secondary-action" type="button" onClick={onRefresh}>
              Refresh jobs
            </button>
          </div>
        </aside>
      </div>
      <div className="backup-import">
        <input placeholder="/data/backups/jasu-dump.sql" value={path} onChange={event => setPath(event.target.value)} />
        <button className="secondary-action" type="button" onClick={() => onImport(path)}>
          Register import
        </button>
      </div>
      <div className="job-list">
        {jobs.map(job => (
          <article className="job-row" key={job.id}>
            <strong>{job.kind}</strong>
            <span>{job.status}</span>
            <div className="job-progress" aria-label={`Progress ${job.progressPercent ?? 0}%`}>
              <span style={{ inlineSize: `${job.progressPercent ?? 0}%` }} />
            </div>
            <p>{job.message}</p>
            {job.artifactPath ? <code>{job.artifactPath}</code> : null}
            {job.status === 'success' && job.artifactPath ? (
              <button className="secondary-action primary-action--compact" type="button" onClick={() => onDownload(job)}>
                <Download size={13} />
                Download
              </button>
            ) : null}
          </article>
        ))}
        {!jobs.length ? <div className="empty-state">No backup jobs yet.</div> : null}
      </div>
    </section>
  );
}

function JasuCheckbox({
  isSelected,
  label,
  onChange,
}: {
  isSelected: boolean;
  label: string;
  onChange: (isSelected: boolean) => void;
}) {
  return (
    <Checkbox
      aria-label={label}
      className="backup-tree-checkbox"
      isSelected={isSelected}
      variant="secondary"
      onChange={onChange}
    >
      <Checkbox.Control>
        <Checkbox.Indicator />
      </Checkbox.Control>
    </Checkbox>
  );
}

function backupTableKey(schema: string, table: string) {
  return `${schema.length}:${schema}${table}`;
}

interface BackupDependencyInfo {
  selectedTableCount: number;
  internalRelations: number;
  externalDependencies: ForeignKeySummary[];
  externalDependents: ForeignKeySummary[];
}

function buildBackupDependencyInfo(
  mode: 'database' | 'schema' | 'tables',
  selectedSchema: string | undefined,
  selectedTables: TableSummary[],
  allTables: TableSummary[],
  foreignKeys: ForeignKeySummary[],
): BackupDependencyInfo {
  const selectedKeys = new Set<string>();
  if (mode === 'database') {
    for (const table of allTables) selectedKeys.add(backupTableKey(table.schema, table.name));
  } else if (mode === 'schema' && selectedSchema) {
    for (const table of allTables) {
      if (table.schema === selectedSchema) selectedKeys.add(backupTableKey(table.schema, table.name));
    }
  } else {
    for (const table of selectedTables) selectedKeys.add(backupTableKey(table.schema, table.name));
  }

  let internalRelations = 0;
  const externalDependencies: ForeignKeySummary[] = [];
  const externalDependents: ForeignKeySummary[] = [];

  for (const relation of foreignKeys) {
    const fromSelected = selectedKeys.has(backupTableKey(relation.fromSchema, relation.fromTable));
    const toSelected = selectedKeys.has(backupTableKey(relation.toSchema, relation.toTable));
    if (fromSelected && toSelected) internalRelations += 1;
    else if (fromSelected && !toSelected) externalDependencies.push(relation);
    else if (!fromSelected && toSelected) externalDependents.push(relation);
  }

  return {
    selectedTableCount: selectedKeys.size,
    internalRelations,
    externalDependencies,
    externalDependents,
  };
}

function BackupDependencyList({ info }: { info: BackupDependencyInfo }) {
  const warnings = [
    ...info.externalDependencies.map(relation => ({
      title: 'Selected table references data outside this backup',
      detail: `${relation.fromSchema}.${relation.fromTable}.${relation.fromColumn} -> ${relation.toSchema}.${relation.toTable}.${relation.toColumn}`,
    })),
    ...info.externalDependents.map(relation => ({
      title: 'External table references selected data',
      detail: `${relation.fromSchema}.${relation.fromTable}.${relation.fromColumn} -> ${relation.toSchema}.${relation.toTable}.${relation.toColumn}`,
    })),
  ];

  if (!warnings.length) {
    return (
      <div className="backup-dependency-note">
        <Link2 size={14} />
        <span>Detected relationships are inside the selected scope.</span>
      </div>
    );
  }

  return (
    <section className="backup-dependency-list">
      <h3>Relationship notes</h3>
      {warnings.slice(0, 5).map(item => (
        <div className="backup-dependency-item" key={`${item.title}-${item.detail}`}>
          <Link2 size={13} />
          <div>
            <strong>{item.title}</strong>
            <span>{item.detail}</span>
          </div>
        </div>
      ))}
      {warnings.length > 5 ? <small>+{warnings.length - 5} more relationships detected.</small> : null}
    </section>
  );
}

function MetricLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="metric-line">
      <span>{label}</span>
      <code>{value}</code>
    </div>
  );
}

function ListBlock({ title, items, copy = false }: { title: string; items: string[]; copy?: boolean }) {
  if (!items.length) return null;
  return (
    <section className="operation-list">
      <h3>{title}</h3>
      {items.map(item => (
        <div key={item}>
          <span>{item}</span>
          {copy ? (
            <button className="icon-button icon-button--square" type="button" onClick={() => void navigator.clipboard.writeText(item)}>
              <Clipboard size={13} />
            </button>
          ) : null}
        </div>
      ))}
    </section>
  );
}
