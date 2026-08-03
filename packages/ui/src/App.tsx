import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type Key } from 'react';
import { Download, FileJson, FileSpreadsheet, Play, Square, Trash2, X } from 'lucide-react';
import { Tabs } from '@heroui/react';
import { QueryClientProvider } from '@tanstack/react-query';
import type { ConnectionConfig, QueryResult, TableSummary } from '@jasu/contracts';
import {
  api,
  hasJasuApiToken,
  isTauriRuntime,
  onJasuUnauthorized,
  requiresJasuApiToken,
  setJasuApiToken,
} from './api/client';
import { AiAssistantModal } from './components/AiAssistantModal';
import { CommandPalette } from './components/CommandPalette';
import { ConnectionCenter } from './components/ConnectionCenter';
import { ConnectionModal } from './components/ConnectionModal';
import { DatabaseDiagramModal } from './components/DatabaseDiagramModal';
import { LandingPage } from './components/LandingPage';
import { ResultGrid } from './components/ResultGrid';
import { OperationsModal, type OperationsView } from './components/OperationsModal';
import { RightInspector } from './components/RightInspector';
import { RustCodeLandingPage } from './components/RustCodeLandingPage';
import { SchemaTree } from './components/SchemaTree';
import { StatusBar } from './components/StatusBar';
import { ThemePanel } from './components/ThemePanel';
import { Titlebar } from './components/Titlebar';
import { createAppQueryClient } from './queryClient';
import { useWorkspaceStore } from './stores/workspace.store';
import { applyStoredTheme, applyTheme, themePresets, type ThemeId } from './theme';

const SqlEditor = lazy(() => import('./components/SqlEditor'));

export function App() {
  const queryClient = useMemo(() => createAppQueryClient(), []);

  return (
    <QueryClientProvider client={queryClient}>
      <JasuShell />
    </QueryClientProvider>
  );
}

function JasuShell() {
  const [connectionModalOpen, setConnectionModalOpen] = useState(false);
  const [diagramOpen, setDiagramOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [themesOpen, setThemesOpen] = useState(false);
  const [operationsOpen, setOperationsOpen] = useState(false);
  const [operationsView, setOperationsView] = useState<OperationsView>('metrics');
  const [route, setRoute] = useState(() => currentRoute());
  const [exportOpen, setExportOpen] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [apiUnlocked, setApiUnlocked] = useState(
    () => isTauriRuntime() || !requiresJasuApiToken() || hasJasuApiToken(),
  );
  const connections = useWorkspaceStore(state => state.connections);
  const sql = useWorkspaceStore(state => state.activeSql);
  const queryTabs = useWorkspaceStore(state => state.queryTabs);
  const activeQueryTabId = useWorkspaceStore(state => state.activeQueryTabId);
  const activeQueryTab = queryTabs.find(tab => tab.id === activeQueryTabId);
  const activeConnection = useWorkspaceStore(state => state.activeConnection);
  const latestResult = useWorkspaceStore(state => state.latestResult);
  const upsertConnection = useWorkspaceStore(state => state.upsertConnection);
  const setConnections = useWorkspaceStore(state => state.setConnections);
  const setActiveConnection = useWorkspaceStore(state => state.setActiveConnection);
  const enterConnection = useWorkspaceStore(state => state.enterConnection);
  const setSelectedTable = useWorkspaceStore(state => state.setSelectedTable);
  const setSelectedIndexes = useWorkspaceStore(state => state.setSelectedIndexes);
  const setForeignKeys = useWorkspaceStore(state => state.setForeignKeys);
  const setLatestResult = useWorkspaceStore(state => state.setLatestResult);
  const setActiveSql = useWorkspaceStore(state => state.setActiveSql);
  const addQueryTab = useWorkspaceStore(state => state.addQueryTab);
  const closeQueryTab = useWorkspaceStore(state => state.closeQueryTab);
  const setActiveQueryTab = useWorkspaceStore(state => state.setActiveQueryTab);
  const setActiveQueryLimit = useWorkspaceStore(state => state.setActiveQueryLimit);
  const setActiveTabRunningQuery = useWorkspaceStore(state => state.setActiveTabRunningQuery);
  const clearActiveResult = useWorkspaceStore(state => state.clearActiveResult);
  const setQueryError = useWorkspaceStore(state => state.setQueryError);
  const setCommandPaletteOpen = useWorkspaceStore(state => state.setCommandPaletteOpen);

  useLayoutEffect(() => {
    // El anfitrión puede pedir un tema —y marcar que va incrustado— por el mismo
    // canal del mismo origen que ya usa para el token. No se persiste: es la
    // preferencia de esa sesión dentro de ese panel, no del usuario en Jasu.
    const embedded = applyHostAppearance();
    if (!embedded) applyStoredTheme();
  }, []);

  useEffect(() => onJasuUnauthorized(() => setApiUnlocked(false)), []);

  useEffect(() => {
    const handleHashChange = () => setRoute(currentRoute());
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  useEffect(() => {
    if (!exportOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (!exportMenuRef.current?.contains(event.target as Node)) {
        setExportOpen(false);
      }
    };
    window.addEventListener('pointerdown', handlePointerDown);
    return () => window.removeEventListener('pointerdown', handlePointerDown);
  }, [exportOpen]);

  useEffect(() => {
    if (!apiUnlocked) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setCommandPaletteOpen(true);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [apiUnlocked, setCommandPaletteOpen]);

  useEffect(() => {
    if (!apiUnlocked) return;
    void api
      .getSavedConnections()
      .then(saved => {
        setConnections(
          saved.map(connection => ({
            connectionId: connection.id,
            name: connection.name,
            status: 'disconnected',
            latencyMs: 0,
            postgresVersion: savedConnectionSubtitle(connection),
            ...(connection.sshHostKeyFingerprint ? { sshHostKeyFingerprint: connection.sshHostKeyFingerprint } : {}),
          })),
        );
      })
      .catch(() => undefined);
  }, [apiUnlocked, setConnections]);

  const handleConnect = useCallback(
    async (config: ConnectionConfig) => {
      try {
        const connection = await api.connect(config);
        try {
          await api.saveConnection(config);
        } catch {
          // Saving is best-effort; the live connection should still open if persistence is unavailable.
        }
        upsertConnection(connection);
        const [schemas, tables, foreignKeys] = await Promise.all([
          api.getSchemas(connection.connectionId),
          api.getTables(connection.connectionId),
          api.getForeignKeys(connection.connectionId),
        ]);
        enterConnection(connection, {
          schemas,
          tables,
          activeSql: `select *\nfrom "${tables[0]?.schema ?? 'public'}"."${tables[0]?.name ?? 'users'}";`,
          latestResult: undefined,
        });
        setForeignKeys(foreignKeys);
        if (tables[0]) {
          const [columns, indexes] = await Promise.all([
            api.getColumns(connection.connectionId, tables[0].schema, tables[0].name),
            api.getIndexes(connection.connectionId, tables[0].schema, tables[0].name),
          ]);
          setSelectedTable(tables[0], columns);
          setSelectedIndexes(indexes);
        }
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : 'Could not reach Jasu API. Start the backend before connecting to PostgreSQL.';
        setQueryError(`No se pudo conectar. ${message}. Asegurate de tener corriendo Jasu API en localhost:3000.`);
        throw new Error(message);
      }
    },
    [enterConnection, setForeignKeys, setQueryError, setSelectedIndexes, setSelectedTable, upsertConnection],
  );

  const handleEnterConnection = useCallback(
    async (connection: (typeof connections)[number]) => {
      const connected = connection.status === 'connected' ? connection : await api.connectSavedConnection(connection.connectionId);
      if (connected.connectionId !== connection.connectionId || connected.status !== connection.status) {
        upsertConnection(connected);
      }
      const [schemas, tables, foreignKeys] = await Promise.all([
        api.getSchemas(connected.connectionId),
        api.getTables(connected.connectionId),
        api.getForeignKeys(connected.connectionId),
      ]);
      enterConnection(connected, {
        schemas,
        tables,
        activeSql: `select *\nfrom "${tables[0]?.schema ?? 'public'}"."${tables[0]?.name ?? 'users'}";`,
        latestResult: undefined,
      });
      setForeignKeys(foreignKeys);
      if (tables[0]) {
        const [columns, indexes] = await Promise.all([
          api.getColumns(connected.connectionId, tables[0].schema, tables[0].name),
          api.getIndexes(connected.connectionId, tables[0].schema, tables[0].name),
        ]);
        setSelectedTable(tables[0], columns);
        setSelectedIndexes(indexes);
      }
    },
    [enterConnection, setForeignKeys, setSelectedIndexes, setSelectedTable, upsertConnection],
  );

  // Entrada directa a una conexión concreta.
  //
  // Quien integra Jasu en su propio panel ya sabe qué base quiere abrir: pasar
  // por el centro de conexiones a elegirla de una lista repite un paso que ya se
  // dio fuera. El nombre llega por `sessionStorage`, donde sólo puede escribir
  // algo del mismo origen — es decir, el panel que lo aloja.
  //
  // Se consume una sola vez: si luego se vuelve al centro de conexiones a
  // propósito, no hay que devolver al usuario aquí en la siguiente pintada.
  useEffect(() => {
    if (!apiUnlocked || connections.length === 0 || activeConnection) return;
    const requested = takeRequestedConnection();
    if (!requested) return;
    const saved = connections.find(connection => connection.name === requested);
    if (!saved) return;
    void handleEnterConnection(saved).catch(() => undefined);
  }, [apiUnlocked, connections, activeConnection, handleEnterConnection]);

  const handleRun = useCallback(async () => {
    setIsRunning(true);
    try {
      let result: QueryResult;
      if (activeConnection) {
        const limit = activeQueryTab?.limit === 'unlimited' ? undefined : activeQueryTab?.limit ?? 10;
        const queryId = crypto.randomUUID();
        setActiveTabRunningQuery(queryId);
        result = await api.executeQuery({
          connectionId: activeConnection.connectionId,
          sql,
          queryId,
          ...(limit === undefined ? {} : { limit }),
          offset: 0,
        });
      } else {
        throw new Error('Selecciona una conexion antes de ejecutar queries.');
      }
      setLatestResult(result);
    } catch (error) {
      setQueryError(error instanceof Error ? error.message : 'Query execution failed');
    } finally {
      setIsRunning(false);
      setActiveTabRunningQuery(undefined);
    }
  }, [activeConnection, activeQueryTab?.limit, setActiveTabRunningQuery, setLatestResult, setQueryError, sql]);

  const handleCancel = useCallback(async () => {
    const queryId = activeQueryTab?.runningQueryId ?? latestResult?.queryId;
    if (!queryId) return;
    await api.cancelQuery(queryId);
  }, [activeQueryTab?.runningQueryId, latestResult?.queryId]);

  const handleSelectTable = useCallback(
    async (table: TableSummary) => {
      setActiveSql(`select *\nfrom "${table.schema}"."${table.name}";`);
      if (!activeConnection) {
        setSelectedTable(table, []);
        setSelectedIndexes([]);
        return;
      }

      try {
        const [columns, indexes] = await Promise.all([
          api.getColumns(activeConnection.connectionId, table.schema, table.name),
          api.getIndexes(activeConnection.connectionId, table.schema, table.name),
        ]);
        setSelectedTable(table, columns);
        setSelectedIndexes(indexes);
      } catch (error) {
        setSelectedTable(table, []);
        setSelectedIndexes([]);
        setQueryError(error instanceof Error ? error.message : 'Could not load table columns');
      }
    },
    [activeConnection, setActiveSql, setQueryError, setSelectedIndexes, setSelectedTable],
  );

  const handleSelectRows = useCallback(
    async (table: TableSummary, limit: number) => {
      const tableSql = `select *\nfrom "${table.schema}"."${table.name}";`;
      setActiveQueryLimit(limit);
      setActiveSql(tableSql);
      await handleSelectTable(table);
      if (!activeConnection) return;
      try {
        setIsRunning(true);
        const queryId = crypto.randomUUID();
        setActiveTabRunningQuery(queryId);
        const result = await api.executeQuery({
          connectionId: activeConnection.connectionId,
          sql: tableSql,
          queryId,
          limit,
          offset: 0,
        });
        setLatestResult(result);
      } catch (error) {
        setQueryError(error instanceof Error ? error.message : 'Query execution failed');
      } finally {
        setIsRunning(false);
        setActiveTabRunningQuery(undefined);
      }
    },
    [activeConnection, handleSelectTable, setActiveQueryLimit, setActiveSql, setActiveTabRunningQuery, setLatestResult, setQueryError],
  );

  const handleRefreshSchema = useCallback(
    async (schema?: string) => {
      if (!activeConnection) return;
      const [schemas, tables] = await Promise.all([
        api.getSchemas(activeConnection.connectionId),
        api.getTables(activeConnection.connectionId, schema),
      ]);
      if (schema) {
        const otherTables = useWorkspaceStore.getState().tables.filter(table => table.schema !== schema);
        useWorkspaceStore.getState().setSchemaData(schemas, [...otherTables, ...tables]);
      } else {
        useWorkspaceStore.getState().setSchemaData(schemas, tables);
      }
    },
    [activeConnection],
  );

  const openOperations = useCallback((view: OperationsView) => {
    setOperationsView(view);
    setOperationsOpen(true);
  }, []);

  const openApp = useCallback(() => {
    window.location.hash = '/app';
    setRoute('app');
  }, []);

  const exportResult = useCallback(
    (format: 'csv' | 'json' | 'ndjson' | 'insert') => {
      if (!latestResult) return;
      const content = serializeResult(format, latestResult);
      const extension = format === 'insert' ? 'sql' : format;
      const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `jasu-results.${extension}`;
      anchor.click();
      URL.revokeObjectURL(url);
      setExportOpen(false);
    },
    [latestResult],
  );

  if (!apiUnlocked) {
    return <ApiUnlock onUnlock={() => setApiUnlocked(true)} />;
  }

  return (
    <div className="app-shell">
      <Titlebar
        isRunning={isRunning}
        onRun={() => void handleRun()}
        onConnect={() => setConnectionModalOpen(true)}
        onConnectionCenter={() => setActiveConnection(undefined)}
        onOpenDiagram={() => setDiagramOpen(true)}
        onOpenAi={() => setAiOpen(true)}
        onOpenThemes={() => setThemesOpen(true)}
        onOpenOperations={openOperations}
      />
      {route === 'landing' ? (
        <LandingPage onStart={openApp} />
      ) : route === 'rust' ? (
        <RustCodeLandingPage onStart={openApp} />
      ) : activeConnection ? (
        <main className="workspace">
          <SchemaTree
            onSelectTable={table => void handleSelectTable(table)}
            onSelectRows={(table, limit) => void handleSelectRows(table, limit)}
            onRefresh={schema => void handleRefreshSchema(schema)}
            onOpenOperations={openOperations}
          />
          <section className="query-surface">
            <div className="editor-tabs">
              <Tabs
                className="query-tabs"
                selectedKey={activeQueryTabId}
                variant="secondary"
                onSelectionChange={(key: Key) => {
                  if (typeof key === 'string') setActiveQueryTab(key);
                }}
              >
                <Tabs.ListContainer>
                  <Tabs.List aria-label="SQL query sheets">
                    {queryTabs.map(tab => (
                      <Tabs.Tab className="query-tabs__tab" id={tab.id} key={tab.id}>
                        <span>{tab.title}</span>
                        {queryTabs.length > 1 ? (
                          <X
                            size={12}
                            onClick={event => {
                              event.stopPropagation();
                              closeQueryTab(tab.id);
                            }}
                          />
                        ) : null}
                        <Tabs.Indicator />
                      </Tabs.Tab>
                    ))}
                  </Tabs.List>
                </Tabs.ListContainer>
              </Tabs>
              <button className="editor-tab editor-tab--add" type="button" onClick={() => addQueryTab()}>
                +
              </button>
            </div>
            <div className="editor-pane">
              <Suspense fallback={<div className="loading-pane">Loading Monaco...</div>}>
                <SqlEditor onRun={() => void handleRun()} />
              </Suspense>
            </div>
            <div className="results-toolbar">
              <div className="results-toolbar__left">
                <span>Results</span>
                <select className="limit-select" value={activeQueryTab?.limit ?? 10} onChange={event => setActiveQueryLimit(event.target.value === 'unlimited' ? 'unlimited' : Number(event.target.value))}>
                  <option value={10}>Limit 10</option>
                  <option value={50}>Limit 50</option>
                  <option value={100}>Limit 100</option>
                  <option value={500}>Limit 500</option>
                  <option value={1000}>Limit 1000</option>
                  <option value="unlimited">Unlimited</option>
                </select>
                <button className="primary-action primary-action--compact" type="button" disabled={isRunning} onClick={() => void handleRun()}>
                  <Play size={13} /> Run
                </button>
                <button className="icon-button icon-button--square" type="button" disabled={!isRunning && !latestResult?.queryId} title="Cancel query" onClick={() => void handleCancel()}>
                  <Square size={13} />
                </button>
                <div className="export-menu" ref={exportMenuRef}>
                  <button className="icon-button icon-button--square" type="button" disabled={!latestResult} title="Export results" onClick={() => setExportOpen(value => !value)}>
                    <Download size={13} />
                  </button>
                  {exportOpen ? (
                    <div className="export-menu__items">
                      <button type="button" onClick={() => exportResult('csv')}><FileSpreadsheet size={13} /> CSV</button>
                      <button type="button" onClick={() => exportResult('json')}><FileJson size={13} /> JSON</button>
                      <button type="button" onClick={() => exportResult('ndjson')}><FileJson size={13} /> NDJSON</button>
                      <button type="button" onClick={() => exportResult('insert')}><FileJson size={13} /> SQL INSERT</button>
                    </div>
                  ) : null}
                </div>
                <button className="icon-button icon-button--square" type="button" title="Clear result" onClick={clearActiveResult}>
                  <Trash2 size={13} />
                </button>
                <kbd>Ctrl Enter</kbd>
              </div>
              <span>{latestResult?.rowCount.toLocaleString() ?? 0} rows</span>
            </div>
            <ResultGrid result={latestResult} />
          </section>
          <RightInspector />
        </main>
      ) : (
        <main className="connection-workspace">
          <ConnectionCenter
            connections={connections}
            onEnter={connection => void handleEnterConnection(connection)}
            onNewConnection={() => setConnectionModalOpen(true)}
          />
        </main>
      )}
      <StatusBar />
      <AiAssistantModal open={aiOpen} onClose={() => setAiOpen(false)} />
      <DatabaseDiagramModal open={diagramOpen} onClose={() => setDiagramOpen(false)} />
      <ThemePanel open={themesOpen} onClose={() => setThemesOpen(false)} />
      <OperationsModal open={operationsOpen} initialView={operationsView} onClose={() => setOperationsOpen(false)} />
      <ConnectionModal open={connectionModalOpen} onClose={() => setConnectionModalOpen(false)} onConnect={handleConnect} />
      <CommandPalette />
    </div>
  );
}

/**
 * Nombre de la conexión que el anfitrión quiere abrir, si dejó alguno.
 *
 * Va por `sessionStorage` y no por la URL a propósito: la clave es la misma que
 * ya se usa para el token, sólo la puede escribir algo del mismo origen, y no
 * queda en el historial ni en los logs de ningún proxy. Se borra al leerla para
 * que valga una vez y no secuestre las siguientes visitas.
 */
function takeRequestedConnection(): string | undefined {
  if (typeof window === 'undefined') return undefined;
  try {
    const requested = window.sessionStorage.getItem(requestedConnectionKey);
    if (requested) window.sessionStorage.removeItem(requestedConnectionKey);
    return requested || undefined;
  } catch {
    // Un navegador con el almacenamiento bloqueado sigue pudiendo usar Jasu a
    // mano; simplemente no hay entrada directa.
    return undefined;
  }
}

const requestedConnectionKey = 'jasu.openConnection';
const requestedThemeKey = 'jasu.theme';

/**
 * Adopta el aspecto que pida el anfitrión y devuelve si Jasu va incrustado.
 *
 * Sirve para que no parezca una aplicación prestada dentro de otro panel: el
 * tema es el suyo y la cabecera deja de repetir la marca, que ya está arriba.
 * No se guarda en `localStorage` porque no es una preferencia del usuario —lo
 * es de quien lo aloja— y sobrescribirla le borraría la suya.
 */
function applyHostAppearance(): boolean {
  if (typeof window === 'undefined') return false;
  let requested: string | null = null;
  try {
    requested = window.sessionStorage.getItem(requestedThemeKey);
  } catch {
    return false;
  }
  if (!requested || !themePresets.some(preset => preset.id === requested)) return false;
  applyTheme(requested as ThemeId, undefined, { persist: false });
  document.documentElement.dataset.embedded = 'true';
  return true;
}

function currentRoute() {
  if (typeof window === 'undefined') return 'app';
  return window.location.hash.replace(/^#\/?/, '') || 'app';
}

function serializeResult(format: 'csv' | 'json' | 'ndjson' | 'insert', result: QueryResult) {
  const displayRows = result.rows.map(row => row.map(cell => cellValueToExport(cell)));
  if (format === 'json') {
    return JSON.stringify(
      displayRows.map(row => Object.fromEntries(result.columns.map((column, index) => [column.name, row[index]]))),
      null,
      2,
    );
  }
  if (format === 'ndjson') {
    return displayRows
      .map(row => JSON.stringify(Object.fromEntries(result.columns.map((column, index) => [column.name, row[index]]))))
      .join('\n');
  }
  if (format === 'insert') {
    const columns = result.columns.map(column => `"${column.name.replaceAll('"', '""')}"`).join(', ');
    return displayRows
      .map(row => `insert into target_table (${columns}) values (${row.map(value => sqlValue(value)).join(', ')});`)
      .join('\n');
  }
  return [
    result.columns.map(column => csvCell(column.name)).join(','),
    ...displayRows.map(row => row.map(csvCell).join(',')),
  ].join('\n');
}

function cellValueToExport(cell: QueryResult['rows'][number][number]) {
  if (cell.kind === 'null') return null;
  if (cell.kind === 'json' || cell.kind === 'array' || cell.kind === 'record') return JSON.stringify(cell.value);
  if ('value' in cell) return cell.value;
  return '';
}

function csvCell(value: unknown) {
  const text = value == null ? '' : String(value);
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function sqlValue(value: unknown) {
  if (value == null) return 'NULL';
  return `'${String(value).replaceAll("'", "''")}'`;
}

function ApiUnlock({ onUnlock }: { onUnlock: () => void }) {
  const [error, setError] = useState<string | undefined>();

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const token = String(form.get('token') || '').trim();
    if (!token) {
      setError('Ingresa el token configurado en JASU_API_TOKEN.');
      return;
    }
    setJasuApiToken(token);
    onUnlock();
  };

  return (
    <main className="auth-screen">
      <form className="auth-panel" onSubmit={handleSubmit}>
        <div>
          <p className="eyebrow">Self-hosted access</p>
          <h1>Desbloquear Jasu</h1>
          <p>Usa el token de la variable JASU_API_TOKEN de esta instancia.</p>
        </div>
        <label>
          API token
          <input name="token" type="password" autoComplete="current-password" autoFocus />
        </label>
        {error ? <div className="query-error">{error}</div> : null}
        <button className="primary-action" type="submit">
          Entrar
        </button>
      </form>
    </main>
  );
}

function savedConnectionSubtitle(connection: {
  user: string;
  host: string;
  port: number;
  database: string;
  sshHost?: string;
  sshPort?: number;
  sshUser?: string;
}) {
  const database = `${connection.user}@${connection.host}:${connection.port}/${connection.database}`;
  if (!connection.sshHost) return database;
  return `${database} via ${connection.sshUser ?? 'ssh'}@${connection.sshHost}:${connection.sshPort ?? 22}`;
}
