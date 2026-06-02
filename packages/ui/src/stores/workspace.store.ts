import { create } from 'zustand';
import type {
  ColumnSummary,
  ConnectionResult,
  ForeignKeySummary,
  IndexSummary,
  QueryResult,
  SchemaSummary,
  TableSummary,
} from '@jasu/contracts';

export interface ConnectionWorkspace {
  schemas: SchemaSummary[];
  tables: TableSummary[];
  activeSql: string | undefined;
  latestResult: QueryResult | undefined;
}

export interface QueryTab {
  id: string;
  title: string;
  sql: string;
  limit: number | 'unlimited';
  latestResult: QueryResult | undefined;
  queryError: string | undefined;
  runningQueryId: string | undefined;
}

const defaultSql = 'select now() as server_time, version() as postgres_version;';
const defaultLimit: QueryTab['limit'] = 10;

function createQueryTab(title: string, sql = defaultSql): QueryTab {
  return {
    id: crypto.randomUUID(),
    title,
    sql,
    limit: defaultLimit,
    latestResult: undefined,
    queryError: undefined,
    runningQueryId: undefined,
  };
}

interface WorkspaceState {
  connections: ConnectionResult[];
  activeConnection: ConnectionResult | undefined;
  schemas: SchemaSummary[];
  tables: TableSummary[];
  queryTabs: QueryTab[];
  activeQueryTabId: string;
  activeSql: string;
  latestResult: QueryResult | undefined;
  selectedTable: TableSummary | undefined;
  selectedColumns: ColumnSummary[];
  selectedIndexes: IndexSummary[];
  foreignKeys: ForeignKeySummary[];
  queryError: string | undefined;
  rightPanel: 'inspector' | 'indexes' | 'er';
  commandPaletteOpen: boolean;
  setConnections: (connections: ConnectionResult[]) => void;
  upsertConnection: (connection: ConnectionResult) => void;
  setActiveConnection: (connection: ConnectionResult | undefined) => void;
  enterConnection: (connection: ConnectionResult, workspace: ConnectionWorkspace) => void;
  setSchemaData: (schemas: SchemaSummary[], tables: TableSummary[]) => void;
  setActiveSql: (sql: string) => void;
  setLatestResult: (result: QueryResult | undefined) => void;
  addQueryTab: (sql?: string) => void;
  closeQueryTab: (id: string) => void;
  setActiveQueryTab: (id: string) => void;
  setActiveQueryLimit: (limit: QueryTab['limit']) => void;
  setActiveTabRunningQuery: (queryId: string | undefined) => void;
  clearActiveResult: () => void;
  setSelectedTable: (table: TableSummary | undefined, columns?: ColumnSummary[]) => void;
  setSelectedIndexes: (indexes: IndexSummary[]) => void;
  setForeignKeys: (foreignKeys: ForeignKeySummary[]) => void;
  setQueryError: (error: string | undefined) => void;
  setRightPanel: (panel: WorkspaceState['rightPanel']) => void;
  setCommandPaletteOpen: (open: boolean) => void;
}

const initialTab = createQueryTab('Query 1', defaultSql);

function connectionIdentity(connection: ConnectionResult) {
  return connection.name;
}

export const useWorkspaceStore = create<WorkspaceState>(set => ({
  connections: [],
  activeConnection: undefined,
  schemas: [],
  tables: [],
  queryTabs: [initialTab],
  activeQueryTabId: initialTab.id,
  activeSql: initialTab.sql,
  latestResult: undefined,
  selectedTable: undefined,
  selectedColumns: [],
  selectedIndexes: [],
  foreignKeys: [],
  queryError: undefined,
  rightPanel: 'inspector',
  commandPaletteOpen: false,
  setConnections: connections => set({ connections }),
  upsertConnection: connection =>
    set(state => ({
      connections: [
        connection,
        ...state.connections.filter(
          item =>
            item.connectionId !== connection.connectionId &&
            connectionIdentity(item) !== connectionIdentity(connection),
        ),
      ],
    })),
  setActiveConnection: activeConnection => set({ activeConnection }),
  enterConnection: (activeConnection, workspace) =>
    set(() => {
      const sql =
        workspace.activeSql ??
        `select *\nfrom "${workspace.tables[0]?.schema ?? 'public'}"."${workspace.tables[0]?.name ?? 'users'}";`;
      const tab = createQueryTab(`${activeConnection.name}.sql`, sql);
      tab.latestResult = workspace.latestResult;
      return {
        activeConnection,
        schemas: workspace.schemas,
        tables: workspace.tables,
        queryTabs: [tab],
        activeQueryTabId: tab.id,
        activeSql: tab.sql,
        latestResult: workspace.latestResult,
        selectedTable: undefined,
        selectedColumns: [],
        selectedIndexes: [],
        foreignKeys: [],
        queryError: undefined,
        rightPanel: 'inspector',
      };
    }),
  setSchemaData: (schemas, tables) => set({ schemas, tables }),
  setActiveSql: activeSql =>
    set(state => ({
      activeSql,
      queryTabs: state.queryTabs.map(tab =>
        tab.id === state.activeQueryTabId ? { ...tab, sql: activeSql } : tab,
      ),
    })),
  setLatestResult: latestResult =>
    set(state => ({
      latestResult,
      queryError: undefined,
      queryTabs: state.queryTabs.map(tab =>
        tab.id === state.activeQueryTabId ? { ...tab, latestResult, queryError: undefined } : tab,
      ),
    })),
  addQueryTab: sql =>
    set(state => {
      const tab = createQueryTab(`Query ${state.queryTabs.length + 1}`, sql ?? defaultSql);
      return {
        queryTabs: [...state.queryTabs, tab],
        activeQueryTabId: tab.id,
        activeSql: tab.sql,
        latestResult: tab.latestResult,
        queryError: tab.queryError,
      };
    }),
  closeQueryTab: id =>
    set(state => {
      if (state.queryTabs.length === 1) return state;
      const nextTabs = state.queryTabs.filter(tab => tab.id !== id);
      const nextActive =
        id === state.activeQueryTabId
          ? nextTabs[Math.max(0, state.queryTabs.findIndex(tab => tab.id === id) - 1)] ?? nextTabs[0]
          : state.queryTabs.find(tab => tab.id === state.activeQueryTabId) ?? nextTabs[0];
      if (!nextActive) return state;
      return {
        queryTabs: nextTabs,
        activeQueryTabId: nextActive.id,
        activeSql: nextActive.sql,
        latestResult: nextActive.latestResult,
        queryError: nextActive.queryError,
      };
    }),
  setActiveQueryTab: id =>
    set(state => {
      const tab = state.queryTabs.find(item => item.id === id);
      if (!tab) return state;
      return {
        activeQueryTabId: id,
        activeSql: tab.sql,
        latestResult: tab.latestResult,
        queryError: tab.queryError,
      };
    }),
  setActiveQueryLimit: limit =>
    set(state => ({
      queryTabs: state.queryTabs.map(tab =>
        tab.id === state.activeQueryTabId ? { ...tab, limit } : tab,
      ),
    })),
  setActiveTabRunningQuery: queryId =>
    set(state => ({
      queryTabs: state.queryTabs.map(tab =>
        tab.id === state.activeQueryTabId ? { ...tab, runningQueryId: queryId } : tab,
      ),
    })),
  clearActiveResult: () =>
    set(state => ({
      latestResult: undefined,
      queryError: undefined,
      queryTabs: state.queryTabs.map(tab =>
        tab.id === state.activeQueryTabId
          ? { ...tab, latestResult: undefined, queryError: undefined }
          : tab,
      ),
    })),
  setSelectedTable: (selectedTable, selectedColumns = []) => set({ selectedTable, selectedColumns, rightPanel: 'inspector' }),
  setSelectedIndexes: selectedIndexes => set({ selectedIndexes }),
  setForeignKeys: foreignKeys => set({ foreignKeys }),
  setQueryError: queryError =>
    set(state => ({
      queryError,
      queryTabs: state.queryTabs.map(tab =>
        tab.id === state.activeQueryTabId ? { ...tab, queryError } : tab,
      ),
    })),
  setRightPanel: rightPanel => set({ rightPanel }),
  setCommandPaletteOpen: commandPaletteOpen => set({ commandPaletteOpen }),
}));
