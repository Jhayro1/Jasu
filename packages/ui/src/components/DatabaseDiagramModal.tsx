import { useEffect, useMemo, useState } from 'react';
import type { ColumnSummary, IndexSummary, TableSummary } from '@jasu/contracts';
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  useEdgesState,
  useNodesState,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Columns3, GitBranch, KeyRound, Loader2, Maximize2, X } from 'lucide-react';
import { api } from '../api/client';
import { useWorkspaceStore } from '../stores/workspace.store';
import { themeChangedEvent } from '../theme';

type ColumnsByTable = Partial<Record<string, ColumnSummary[]>>;

type DiagramNodeData = {
  table: TableSummary;
  columns: ColumnSummary[];
  relationCount: number;
  isLoadingColumns: boolean;
  isConnected: boolean;
  expanded: boolean;
  onToggleColumns: (tableKey: string) => void;
} & Record<string, unknown>;

type DiagramNode = Node<DiagramNodeData, 'databaseTable'>;
type DiagramEdge = Edge;

interface DatabaseDiagramModalProps {
  open: boolean;
  onClose: () => void;
}

const nodeTypes = {
  databaseTable: DatabaseTableNode,
};

export function DatabaseDiagramModal({ open, onClose }: DatabaseDiagramModalProps) {
  const activeConnection = useWorkspaceStore(state => state.activeConnection);
  const [diagramColors, setDiagramColors] = useState(readDiagramColors);
  const tables = useWorkspaceStore(state => state.tables);
  const foreignKeys = useWorkspaceStore(state => state.foreignKeys);
  const selectedTable = useWorkspaceStore(state => state.selectedTable);
  const [columnsByTable, setColumnsByTable] = useState<ColumnsByTable>({});
  const [expandedTables, setExpandedTables] = useState<Set<string>>(() => new Set());
  const [selectedDiagramTableKey, setSelectedDiagramTableKey] = useState<string | undefined>();
  const [selectedIndexes, setSelectedIndexes] = useState<IndexSummary[]>([]);
  const [loadingIndexes, setLoadingIndexes] = useState(false);
  const [loadingColumns, setLoadingColumns] = useState(false);
  const [loadError, setLoadError] = useState<string | undefined>();

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, open]);

  useEffect(() => {
    if (open && selectedTable) {
      setSelectedDiagramTableKey(tableKey(selectedTable));
    }
  }, [open, selectedTable]);

  useEffect(() => {
    if (!open) return;
    const syncColors = () => setDiagramColors(readDiagramColors());
    syncColors();
    window.addEventListener(themeChangedEvent, syncColors);
    return () => window.removeEventListener(themeChangedEvent, syncColors);
  }, [open]);

  useEffect(() => {
    if (!open || !activeConnection || !tables.length) return;

    let cancelled = false;
    setColumnsByTable({});
    setLoadingColumns(true);
    setLoadError(undefined);

    void Promise.allSettled(
      tables.map(async table => {
        const columns = await api.getColumns(activeConnection.connectionId, table.schema, table.name);
        return [`${table.schema}.${table.name}`, columns] as const;
      }),
    )
      .then(results => {
        if (!cancelled) {
          const entries: Array<readonly [string, ColumnSummary[]]> = [];
          for (const result of results) {
            if (result.status === 'fulfilled') {
              entries.push(result.value);
            }
          }
          setColumnsByTable(Object.fromEntries(entries));
          const failedLoads = results.length - entries.length;
          if (failedLoads > 0) {
            setLoadError(`No se pudieron cargar columnas de ${failedLoads} tabla(s).`);
          }
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingColumns(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeConnection, open, tables]);

  const selectedTableKey = selectedDiagramTableKey ?? (selectedTable ? tableKey(selectedTable) : undefined);
  const selectedDiagramTable = useMemo(
    () => tables.find(table => tableKey(table) === selectedTableKey),
    [selectedTableKey, tables],
  );
  const relationCountByTable = useMemo(() => {
    const counts = new Map<string, number>();
    for (const relation of foreignKeys) {
      const from = `${relation.fromSchema}.${relation.fromTable}`;
      const to = `${relation.toSchema}.${relation.toTable}`;
      counts.set(from, (counts.get(from) ?? 0) + 1);
      counts.set(to, (counts.get(to) ?? 0) + 1);
    }
    return counts;
  }, [foreignKeys]);
  const connectedTableKeys = useMemo(() => {
    if (!selectedTableKey) return new Set<string>();
    const connected = new Set<string>();
    for (const relation of foreignKeys) {
      const from = `${relation.fromSchema}.${relation.fromTable}`;
      const to = `${relation.toSchema}.${relation.toTable}`;
      if (from === selectedTableKey) connected.add(to);
      if (to === selectedTableKey) connected.add(from);
    }
    return connected;
  }, [foreignKeys, selectedTableKey]);

  useEffect(() => {
    if (!activeConnection || !selectedDiagramTable) {
      setSelectedIndexes([]);
      return;
    }

    let cancelled = false;
    setLoadingIndexes(true);
    api
      .getIndexes(activeConnection.connectionId, selectedDiagramTable.schema, selectedDiagramTable.name)
      .then(indexes => {
        if (!cancelled) setSelectedIndexes(indexes);
      })
      .catch(() => {
        if (!cancelled) setSelectedIndexes([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingIndexes(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeConnection, selectedDiagramTable]);

  const toggleColumns = (key: string) => {
    setExpandedTables(current => {
      const next = new Set(current);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  };

  const layoutNodes = useMemo<DiagramNode[]>(() => {
    const columnCount = Math.max(1, Math.ceil(Math.sqrt(Math.max(tables.length, 1))));
    const nodeWidth = 320;
    const nodeHeight = 282;
    const xGap = 120;
    const yGap = 92;

    return tables.map((table, index) => {
      const id = tableKey(table);
      const col = index % columnCount;
      const row = Math.floor(index / columnCount);
      return {
        id,
        type: 'databaseTable',
        position: {
          x: col * (nodeWidth + xGap),
          y: row * (nodeHeight + yGap),
        },
        selected: id === selectedTableKey,
        data: {
          table,
          columns: columnsByTable[id] ?? [],
          relationCount: relationCountByTable.get(id) ?? 0,
          isLoadingColumns: loadingColumns && !columnsByTable[id],
          isConnected: connectedTableKeys.has(id),
          expanded: expandedTables.has(id),
          onToggleColumns: toggleColumns,
        },
      };
    });
  }, [columnsByTable, connectedTableKeys, expandedTables, loadingColumns, relationCountByTable, selectedTableKey, tables]);

  const tableIds = useMemo(() => new Set(tables.map(table => tableKey(table))), [tables]);
  const layoutEdges = useMemo<DiagramEdge[]>(
    () =>
      foreignKeys
        .filter(relation => tableIds.has(`${relation.fromSchema}.${relation.fromTable}`) && tableIds.has(`${relation.toSchema}.${relation.toTable}`))
        .map((relation, index) => ({
          id: `${relation.name}-${index}`,
          source: `${relation.fromSchema}.${relation.fromTable}`,
          target: `${relation.toSchema}.${relation.toTable}`,
          sourceHandle: 'source',
          targetHandle: 'target',
          type: 'smoothstep',
          markerEnd: {
            type: MarkerType.ArrowClosed,
            color: diagramColors.accent,
          },
          label: `${relation.fromColumn} -> ${relation.toColumn}`,
          className:
            selectedTableKey &&
            (`${relation.fromSchema}.${relation.fromTable}` === selectedTableKey ||
              `${relation.toSchema}.${relation.toTable}` === selectedTableKey)
              ? 'database-diagram__edge is-active'
              : 'database-diagram__edge',
          labelClassName: 'database-diagram__edge-label',
          style: {
            stroke: diagramColors.accent,
            strokeWidth: 1.6,
          },
        })),
    [diagramColors.accent, foreignKeys, selectedTableKey, tableIds],
  );

  const [nodes, setNodes, onNodesChange] = useNodesState<DiagramNode>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<DiagramEdge>([]);

  useEffect(() => {
    setNodes(layoutNodes);
  }, [layoutNodes, setNodes]);

  useEffect(() => {
    setEdges(layoutEdges);
  }, [layoutEdges, setEdges]);

  if (!open) return null;

  return (
    <div className="diagram-modal" role="dialog" aria-modal="true" aria-label="Diagrama completo de base de datos">
      <div className="diagram-modal__header">
        <div className="diagram-modal__title">
          <GitBranch size={17} />
          <div>
            <strong>Diagrama completo de la BD</strong>
            <span>
              {tables.length} tablas / {foreignKeys.length} relaciones
            </span>
          </div>
        </div>
        <div className="diagram-modal__actions">
          {loadingColumns ? (
            <span className="diagram-modal__loading">
              <Loader2 size={14} /> Cargando columnas
            </span>
          ) : null}
          {loadError ? <span className="diagram-modal__error">{loadError}</span> : null}
          <span className="diagram-modal__hint">
            <Maximize2 size={14} /> rueda para zoom, arrastra para mover
          </span>
          <button className="icon-button icon-button--square" type="button" title="Cerrar diagrama" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
      </div>

      <div className={`diagram-modal__body${selectedDiagramTable ? ' has-selection' : ''}`}>
        {selectedDiagramTable ? (
          <aside className="diagram-detail-panel">
            <div className="diagram-detail-panel__header">
              <span>{selectedDiagramTable.schema}</span>
              <strong>{selectedDiagramTable.name}</strong>
              <button className="icon-button icon-button--square" type="button" title="Cerrar detalle" onClick={() => setSelectedDiagramTableKey(undefined)}>
                <X size={14} />
              </button>
            </div>
            <div className="diagram-detail-panel__metrics">
              <span>{selectedDiagramTable.kind.replaceAll('_', ' ')}</span>
              <span>{selectedDiagramTable.estimatedRows.toLocaleString()} rows</span>
              <span>{selectedDiagramTable.totalSize}</span>
              <span>{relationCountByTable.get(tableKey(selectedDiagramTable)) ?? 0} rel</span>
            </div>
            <section>
              <h3>Columnas</h3>
              <div className="diagram-detail-list">
                {(columnsByTable[tableKey(selectedDiagramTable)] ?? []).map(column => (
                  <div className="diagram-detail-row" key={`${column.schema}.${column.table}.${column.name}`}>
                    <div>
                      <strong>{column.name}</strong>
                      <code>{column.typeName}</code>
                    </div>
                    <span>{column.nullable ? 'NULL' : 'NOT NULL'}</span>
                    <div className="diagram-detail-row__flags">
                      {column.isPrimaryKey ? <small>PK</small> : null}
                      {column.isForeignKey ? <small>FK</small> : null}
                      {column.isUnique ? <small>UNQ</small> : null}
                      {column.defaultValue ? <small>DEFAULT {column.defaultValue}</small> : null}
                    </div>
                  </div>
                ))}
              </div>
            </section>
            <section>
              <h3>Indices</h3>
              {loadingIndexes ? (
                <p className="muted">Cargando indices...</p>
              ) : selectedIndexes.length ? (
                <div className="diagram-index-list">
                  {selectedIndexes.map(index => (
                    <article className="diagram-index-card" key={`${index.schema}.${index.table}.${index.name}`}>
                      <div>
                        <strong>{index.name}</strong>
                        <code>{index.indexType}</code>
                      </div>
                      <span>{index.columns.join(', ')}</span>
                      <small>{[index.isPrimary ? 'PRIMARY' : undefined, index.isUnique ? 'UNIQUE' : undefined].filter(Boolean).join(' / ') || 'STANDARD'}</small>
                      <pre>{index.definition}</pre>
                    </article>
                  ))}
                </div>
              ) : (
                <p className="muted">No hay indices para esta tabla.</p>
              )}
            </section>
          </aside>
        ) : null}
        <div className="diagram-modal__canvas">
        {tables.length ? (
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onNodeClick={(_, node) => setSelectedDiagramTableKey(node.id)}
            fitView
            fitViewOptions={{ padding: 0.2 }}
            minZoom={0.15}
            maxZoom={1.65}
            nodesDraggable
            nodesConnectable={false}
            elementsSelectable
          >
            <Background color={diagramColors.grid} gap={28} />
            <Controls position="bottom-right" />
            <MiniMap
              position="bottom-left"
              nodeColor={node => (node.selected ? diagramColors.accent : diagramColors.node)}
              maskColor={diagramColors.overlay}
              pannable
              zoomable
            />
          </ReactFlow>
        ) : (
          <div className="empty-state">No hay tablas cargadas para esta conexion.</div>
        )}
        </div>
      </div>
    </div>
  );
}

function readDiagramColors() {
  if (typeof document === 'undefined') {
    return {
      accent: '#63d7ff',
      grid: 'rgba(238, 246, 255, 0.1)',
      node: '#223044',
      overlay: 'rgba(4, 6, 10, 0.7)',
    };
  }
  const styles = getComputedStyle(document.documentElement);
  const get = (name: string, fallback: string) => styles.getPropertyValue(name).trim() || fallback;
  return {
    accent: get('--accent', '#63d7ff'),
    grid: get('--border-soft', 'rgba(238, 246, 255, 0.1)'),
    node: get('--bg-600', '#223044'),
    overlay: get('--overlay', 'rgba(4, 6, 10, 0.7)'),
  };
}

function DatabaseTableNode({ data, selected }: NodeProps<DiagramNode>) {
  const visibleColumns = data.expanded ? data.columns : data.columns.slice(0, 9);
  const hiddenColumns = data.columns.length - visibleColumns.length;
  const key = tableKey(data.table);
  const qualifiedName = `"${data.table.schema}"."${data.table.name}"`;

  return (
    <article className={`database-node${selected ? ' is-selected' : ''}${data.isConnected ? ' is-connected' : ''}${data.expanded ? ' is-expanded' : ''}`} title={qualifiedName}>
      <Handle className="database-node__handle" id="target" type="target" position={Position.Left} />
      <div className="database-node__header">
        <span>{data.table.schema}</span>
        <strong>{data.table.name}</strong>
      </div>
      <div className="database-node__meta">
        <span>{data.table.kind.replaceAll('_', ' ')}</span>
        <span>{data.relationCount} rel</span>
        <span>{data.table.estimatedRows.toLocaleString()} rows</span>
      </div>
      <div className="database-node__columns">
        {data.isLoadingColumns ? (
          <div className="database-node__loading">
            <Loader2 size={13} /> columnas
          </div>
        ) : visibleColumns.length ? (
          visibleColumns.map(column => (
            <div className="database-node__column" key={`${data.table.schema}.${data.table.name}.${column.name}`}>
              <span>
                {column.isPrimaryKey ? <KeyRound size={11} /> : <Columns3 size={11} />}
                {column.name}
              </span>
              <code>{column.typeName}</code>
            </div>
          ))
        ) : (
          <div className="database-node__empty">Sin columnas cargadas</div>
        )}
        {hiddenColumns > 0 || data.expanded ? (
          <button className="database-node__more nodrag" type="button" onClick={() => data.onToggleColumns(key)}>
            {data.expanded ? 'Mostrar menos' : `+${hiddenColumns} columnas mas`}
          </button>
        ) : null}
      </div>
      <Handle className="database-node__handle" id="source" type="source" position={Position.Right} />
    </article>
  );
}

function tableKey(table: TableSummary) {
  return `${table.schema}.${table.name}`;
}
