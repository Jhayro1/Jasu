import { flexRender, getCoreRowModel, useReactTable, type ColumnDef } from '@tanstack/react-table';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Check, Clipboard, Plus, X } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import type { CellValue, InsertCellInput, QueryResult } from '@jasu/contracts';
import { cellValueToDisplay } from '@jasu/contracts';
import { api } from '../api/client';
import { useWorkspaceStore } from '../stores/workspace.store';

interface ResultGridProps {
  result: QueryResult | undefined;
}

export function ResultGrid({ result }: ResultGridProps) {
  const parentRef = useRef<HTMLDivElement>(null);
  const activeConnection = useWorkspaceStore(state => state.activeConnection);
  const queryError = useWorkspaceStore(state => state.queryError);
  const selectedTable = useWorkspaceStore(state => state.selectedTable);
  const selectedColumns = useWorkspaceStore(state => state.selectedColumns);
  const setQueryError = useWorkspaceStore(state => state.setQueryError);
  const clearActiveResult = useWorkspaceStore(state => state.clearActiveResult);
  const [draftOpen, setDraftOpen] = useState(false);
  const [draftValues, setDraftValues] = useState<Record<string, InsertCellInput>>({});
  const [previewSql, setPreviewSql] = useState<string | undefined>();
  const [insertStatus, setInsertStatus] = useState<string | undefined>();
  const [isInserting, setIsInserting] = useState(false);
  const rows = useMemo(() => result?.rows ?? [], [result?.rows]);
  const columns = useMemo<ColumnDef<CellValue[]>[]>(
    () =>
      (result?.columns ?? []).map((column, index) => ({
        id: column.name,
        header: () => (
          <div className="grid-header-cell">
            <span>{column.name}</span>
            <small>{column.typeName}</small>
          </div>
        ),
        cell: context => <Cell value={context.row.original[index] ?? { kind: 'null' }} />,
      })),
    [result?.columns],
  );

  const table = useReactTable({
    data: rows,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  const virtualizer = useVirtualizer({
    count: table.getRowModel().rows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 32,
    overscan: 12,
  });

  const canQuickInsert = Boolean(activeConnection && selectedTable?.kind === 'table' && selectedColumns.length > 0);

  const visibleDraftColumns = useMemo(
    () =>
      (result?.columns ?? [])
        .map(column => selectedColumns.find(selectedColumn => selectedColumn.name === column.name))
        .filter(column => column !== undefined),
    [result?.columns, selectedColumns],
  );

  const startDraft = () => {
    setDraftValues(
      Object.fromEntries(
        selectedColumns.map(column => [
          column.name,
          { mode: 'value', value: '' } satisfies InsertCellInput,
        ]),
      ),
    );
    setDraftOpen(true);
    setInsertStatus(undefined);
  };

  const previewInsert = async () => {
    if (!activeConnection || !selectedTable) return;
    setIsInserting(true);
    setInsertStatus(undefined);
    try {
      const preview = await api.previewInsertRow({
        connectionId: activeConnection.connectionId,
        schema: selectedTable.schema,
        table: selectedTable.name,
        values: normalizeDraftValues(draftValues, selectedColumns),
      });
      setPreviewSql(preview.sqlPreview);
    } catch (error) {
      setQueryError(error instanceof Error ? error.message : 'Could not preview insert');
    } finally {
      setIsInserting(false);
    }
  };

  const confirmInsert = async () => {
    if (!activeConnection || !selectedTable) return;
    setIsInserting(true);
    try {
      const result = await api.insertRow({
        connectionId: activeConnection.connectionId,
        schema: selectedTable.schema,
        table: selectedTable.name,
        values: normalizeDraftValues(draftValues, selectedColumns),
        approved: true,
      });
      setInsertStatus(`Inserted ${result.affectedRows} row in ${result.elapsedMs}ms`);
      setPreviewSql(undefined);
      setDraftOpen(false);
      clearActiveResult();
    } catch (error) {
      setQueryError(error instanceof Error ? error.message : 'Insert failed');
    } finally {
      setIsInserting(false);
    }
  };

  const updateDraft = (column: string, patch: Partial<InsertCellInput>) => {
    setDraftValues(current => ({
      ...current,
      [column]: { mode: 'value', value: '', ...current[column], ...patch },
    }));
  };

  if (queryError) {
    return (
      <div className="empty-state empty-state--error">
        <span>{queryError}</span>
      </div>
    );
  }

  if (!result) {
    return <GridShell canQuickInsert={canQuickInsert} onAdd={startDraft} status={insertStatus} />;
  }

  if (result.columns.length === 0) {
    return (
      <div className="empty-state">
        <span>Query completed in {result.elapsedMs}ms. No row set returned.</span>
      </div>
    );
  }

  const virtualRows = virtualizer.getVirtualItems();
  const totalSize = virtualizer.getTotalSize();

  return (
    <div className="result-grid" ref={parentRef}>
      <div className="result-grid__inline-toolbar">
        <button className="secondary-action primary-action--compact" type="button" disabled={!canQuickInsert} onClick={startDraft}>
          <Plus size={13} />
          Add
        </button>
        {draftOpen ? (
          <>
            <button className="primary-action primary-action--compact" type="button" disabled={isInserting} onClick={() => void previewInsert()}>
              <Check size={13} />
              Insert
            </button>
            <button className="icon-button icon-button--square" type="button" onClick={() => setDraftOpen(false)}>
              <X size={13} />
            </button>
          </>
        ) : null}
        <span>{insertStatus ?? (canQuickInsert ? `${selectedTable?.schema}.${selectedTable?.name}` : 'Select a table to quick insert')}</span>
      </div>
      <div className="result-grid__table" style={{ minWidth: Math.max(columns.length * 180, 720) }}>
        <div className="result-grid__header">
          {table.getHeaderGroups()[0]?.headers.map(header => (
            <div className="result-grid__th" key={header.id}>
              {flexRender(header.column.columnDef.header, header.getContext())}
            </div>
          ))}
        </div>
        {draftOpen ? (
          <div className="result-grid__draft-row">
            {visibleDraftColumns.map(column => {
              const cell = draftValues[column.name] ?? { mode: 'value', value: '' };
              return (
                <div className="result-grid__draft-cell" key={column.name}>
                  <input
                    aria-label={`Value for ${column.name}`}
                    placeholder={column.typeName}
                    value={cell.value ?? ''}
                    onChange={event => updateDraft(column.name, { mode: 'value', value: event.target.value })}
                  />
                  {!column.nullable && !column.defaultValue && !(cell.value ?? '').trim() ? (
                    <small>required</small>
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : null}
        <div className="result-grid__body" style={{ height: totalSize }}>
          {virtualRows.map(virtualRow => {
            const row = table.getRowModel().rows[virtualRow.index];
            if (!row) return null;

            return (
              <div
                className="result-grid__row"
                key={row.id}
                style={{ transform: `translateY(${virtualRow.start}px)` }}
              >
                {row.getVisibleCells().map(cell => (
                  <div className="result-grid__td" key={cell.id}>
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </div>
      {previewSql ? (
        <div className="modal-backdrop" onMouseDown={event => {
          if (event.target === event.currentTarget) setPreviewSql(undefined);
        }}>
          <section className="confirmation-modal">
            <div className="confirmation-modal__header">
              <div>
                <strong>Preview INSERT</strong>
                <span>Review the exact SQL before executing.</span>
              </div>
              <button className="icon-button icon-button--square" type="button" onClick={() => setPreviewSql(undefined)}>
                <X size={14} />
              </button>
            </div>
            <pre className="sql-preview">{previewSql}</pre>
            <div className="modal-actions">
              <button className="secondary-action" type="button" onClick={() => void navigator.clipboard.writeText(previewSql)}>
                <Clipboard size={14} />
                Copy
              </button>
              <button className="secondary-action" type="button" onClick={() => setPreviewSql(undefined)}>
                Cancel
              </button>
              <button className="primary-action" type="button" disabled={isInserting} onClick={() => void confirmInsert()}>
                Execute insert
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}

function GridShell({ canQuickInsert, onAdd, status }: { canQuickInsert: boolean; onAdd: () => void; status: string | undefined }) {
  return (
    <div className="result-grid">
      <div className="result-grid__inline-toolbar">
        <button className="secondary-action primary-action--compact" type="button" disabled={!canQuickInsert} onClick={onAdd}>
          <Plus size={13} />
          Add
        </button>
        <span>{status ?? 'Run a query to inspect rows.'}</span>
      </div>
      <div className="empty-state">
        <span>Run a query to inspect rows.</span>
      </div>
    </div>
  );
}

function normalizeDraftValues(
  draftValues: Record<string, InsertCellInput>,
  columns: Array<{ name: string; nullable: boolean; defaultValue?: string }>,
) {
  return Object.fromEntries(
    columns.map(column => {
      const value = draftValues[column.name]?.value?.trim() ?? '';
      const mode: InsertCellInput['mode'] = value ? 'value' : column.defaultValue ? 'default' : 'null';
      return [
        column.name,
        {
          mode,
          ...(mode === 'value' ? { value } : {}),
        } satisfies InsertCellInput,
      ];
    }),
  );
}

function Cell({ value }: { value: CellValue }) {
  if (value.kind === 'null') {
    return <span className="cell-null">NULL</span>;
  }

  if (value.kind === 'bool') {
    return <span className={value.value ? 'cell-bool cell-bool--true' : 'cell-bool cell-bool--false'}>{value.value ? 'true' : 'false'}</span>;
  }

  if (value.kind === 'json' || value.kind === 'array' || value.kind === 'record') {
    return <code className="cell-code">{cellValueToDisplay(value)}</code>;
  }

  return <span>{cellValueToDisplay(value)}</span>;
}
