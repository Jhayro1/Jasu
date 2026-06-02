import { ChevronDown, ChevronRight, Columns3, Copy, Database, FileCode2, KeyRound, RefreshCw, Search, Table2 } from 'lucide-react';
import { useEffect, useMemo, useState, type MouseEvent } from 'react';
import type { SchemaSummary, TableSummary } from '@jasu/contracts';
import { useWorkspaceStore } from '../stores/workspace.store';

interface SchemaTreeProps {
  onSelectTable: (table: TableSummary) => void;
  onSelectRows: (table: TableSummary, limit: number) => void;
  onRefresh: (schema?: string) => void;
  onOpenOperations: (view: 'metrics' | 'backups' | 'safe-change' | 'slow-query') => void;
}

type ContextTarget =
  | { kind: 'database'; x: number; y: number }
  | { kind: 'schema'; schema: SchemaSummary; x: number; y: number }
  | { kind: 'table'; table: TableSummary; x: number; y: number };
type ContextTargetInput =
  | { kind: 'database' }
  | { kind: 'schema'; schema: SchemaSummary }
  | { kind: 'table'; table: TableSummary };

export function SchemaTree({ onSelectTable, onSelectRows, onRefresh, onOpenOperations }: SchemaTreeProps) {
  const activeConnection = useWorkspaceStore(state => state.activeConnection);
  const selectedTable = useWorkspaceStore(state => state.selectedTable);
  const schemas = useWorkspaceStore(state => state.schemas);
  const tables = useWorkspaceStore(state => state.tables);
  const addQueryTab = useWorkspaceStore(state => state.addQueryTab);
  const [collapsedDatabase, setCollapsedDatabase] = useState(false);
  const [collapsedSchemas, setCollapsedSchemas] = useState<Set<string>>(() => new Set());
  const [menu, setMenu] = useState<ContextTarget | undefined>();

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(undefined);
    window.addEventListener('pointerdown', close);
    window.addEventListener('scroll', close, true);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [menu]);

  const groupedTables = useMemo(
    () => new Map(schemas.map(schema => [schema.name, tables.filter(table => table.schema === schema.name)])),
    [schemas, tables],
  );

  const toggleSchema = (schema: string) => {
    setCollapsedSchemas(current => {
      const next = new Set(current);
      if (next.has(schema)) next.delete(schema);
      else next.add(schema);
      return next;
    });
  };

  const openMenu = (event: MouseEvent, target: ContextTargetInput) => {
    event.preventDefault();
    const menuWidth = 260;
    const menuHeight = target.kind === 'table' ? 282 : target.kind === 'schema' ? 112 : 148;
    const margin = 8;
    const x = Math.min(event.clientX, window.innerWidth - menuWidth - margin);
    const y =
      event.clientY + menuHeight > window.innerHeight - margin
        ? Math.max(margin, event.clientY - menuHeight)
        : event.clientY;
    setMenu({ ...target, x: Math.max(margin, x), y } as ContextTarget);
  };

  const copyText = (text: string) => {
    void navigator.clipboard.writeText(text);
    setMenu(undefined);
  };

  return (
    <aside className="sidebar" onClick={() => setMenu(undefined)}>
      <div className="panel-heading">
        <span>Schema Explorer</span>
        <span className="muted">{tables.length} objects</span>
      </div>
      <div className="schema-root">
        <button className="tree-row tree-row--database" type="button" onClick={() => setCollapsedDatabase(value => !value)} onContextMenu={event => openMenu(event, { kind: 'database' })}>
          {collapsedDatabase ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
          <Database size={14} />
          <span>{activeConnection?.name ?? 'workspace'}</span>
        </button>
        {!collapsedDatabase && schemas.map(schema => (
          <div className="schema-group" key={schema.name}>
            <button className="tree-row tree-row--schema" type="button" onClick={() => toggleSchema(schema.name)} onContextMenu={event => openMenu(event, { kind: 'schema', schema })}>
              {collapsedSchemas.has(schema.name) ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
              <FileCode2 size={14} />
              <span>{schema.name}</span>
            </button>
            {!collapsedSchemas.has(schema.name) &&
              (groupedTables.get(schema.name) ?? []).map(table => (
                <button
                  className={
                    selectedTable?.schema === table.schema && selectedTable.name === table.name
                      ? 'tree-row tree-row--table tree-row--active'
                      : 'tree-row tree-row--table'
                  }
                  key={`${table.schema}.${table.name}`}
                  type="button"
                  onClick={() => onSelectTable(table)}
                  onContextMenu={event => openMenu(event, { kind: 'table', table })}
                >
                  <Table2 size={14} />
                  <span>{table.name}</span>
                  <span className="tree-row__meta">{table.estimatedRows.toLocaleString()}</span>
                </button>
              ))}
          </div>
        ))}
      </div>
      <div className="sidebar__legend">
        <span>
          <KeyRound size={12} /> PK
        </span>
        <span>
          <Columns3 size={12} /> columns lazy-load
        </span>
      </div>
      {menu ? (
        <div
          className="context-menu"
          style={{ left: menu.x, top: menu.y }}
          onClick={event => event.stopPropagation()}
          onPointerDown={event => event.stopPropagation()}
        >
          {menu.kind === 'database' ? (
            <>
              <button type="button" onClick={() => { onRefresh(); setMenu(undefined); }}>
                <RefreshCw size={13} /> Refresh All
              </button>
              <button type="button" onClick={() => { onOpenOperations('metrics'); setMenu(undefined); }}>
                <Database size={13} /> Metrics Dashboard
              </button>
              <button type="button" onClick={() => { onOpenOperations('backups'); setMenu(undefined); }}>
                <FileCode2 size={13} /> Backup Center
              </button>
              <button type="button" onClick={() => copyText(activeConnection?.name ?? 'workspace')}>
                <Copy size={13} /> Copy Name
              </button>
            </>
          ) : null}
          {menu.kind === 'schema' ? (
            <>
              <button type="button" onClick={() => { onRefresh(menu.schema.name); setMenu(undefined); }}>
                <RefreshCw size={13} /> Refresh Schema
              </button>
              <button type="button" onClick={() => { addQueryTab(`select *\nfrom "${menu.schema.name}".`); setMenu(undefined); }}>
                <FileCode2 size={13} /> New Query
              </button>
              <button type="button" onClick={() => copyText(menu.schema.name)}>
                <Copy size={13} /> Copy Schema Name
              </button>
            </>
          ) : null}
          {menu.kind === 'table' ? (
            <>
              <button type="button" onClick={() => { onSelectRows(menu.table, 10); setMenu(undefined); }}>
                <Table2 size={13} /> Select Rows - Limit 10
              </button>
              <button type="button" onClick={() => { onSelectRows(menu.table, 100); setMenu(undefined); }}>
                <Table2 size={13} /> Select Rows - Limit 100
              </button>
              <button type="button" onClick={() => { onSelectTable(menu.table); setMenu(undefined); }}>
                <Columns3 size={13} /> Inspect
              </button>
              <button type="button" onClick={() => copyText(`"${menu.table.schema}"."${menu.table.name}"`)}>
                <Copy size={13} /> Copy Qualified Name
              </button>
              <button type="button" onClick={() => { addQueryTab(`select *\nfrom "${menu.table.schema}"."${menu.table.name}";`); setMenu(undefined); }}>
                <FileCode2 size={13} /> Send to SQL Editor
              </button>
              <button type="button" onClick={() => { addQueryTab(`select *\nfrom "${menu.table.schema}"."${menu.table.name}"\nwhere `); setMenu(undefined); }}>
                <Search size={13} /> Search Table Data
              </button>
              <button type="button" onClick={() => { onOpenOperations('safe-change'); setMenu(undefined); }}>
                <FileCode2 size={13} /> Alter Table...
              </button>
              <button type="button" onClick={() => { onRefresh(menu.table.schema); setMenu(undefined); }}>
                <RefreshCw size={13} /> Refresh Table
              </button>
            </>
          ) : null}
        </div>
      ) : null}
    </aside>
  );
}
