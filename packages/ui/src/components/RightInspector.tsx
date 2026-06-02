import { useMemo, useState, type FormEvent } from 'react';
import type { ColumnSummary } from '@jasu/contracts';
import { Columns3, GitBranch, KeyRound, ListTree, Network, Plus } from 'lucide-react';
import { useWorkspaceStore } from '../stores/workspace.store';

export function RightInspector() {
  const result = useWorkspaceStore(state => state.latestResult);
  const queryError = useWorkspaceStore(state => state.queryError);
  const selectedTable = useWorkspaceStore(state => state.selectedTable);
  const selectedColumns = useWorkspaceStore(state => state.selectedColumns);
  const selectedIndexes = useWorkspaceStore(state => state.selectedIndexes);
  const tables = useWorkspaceStore(state => state.tables);
  const foreignKeys = useWorkspaceStore(state => state.foreignKeys);
  const panel = useWorkspaceStore(state => state.rightPanel);
  const setActiveSql = useWorkspaceStore(state => state.setActiveSql);
  const setSelectedTable = useWorkspaceStore(state => state.setSelectedTable);
  const setPanel = useWorkspaceStore(state => state.setRightPanel);
  const [addingColumn, setAddingColumn] = useState(false);

  const tableName = selectedTable ? `"${selectedTable.schema}"."${selectedTable.name}"` : undefined;
  const addColumnPreview = useMemo(() => {
    if (!selectedTable) return undefined;
    return `alter table "${selectedTable.schema}"."${selectedTable.name}"\nadd column "new_column" text;`;
  }, [selectedTable]);
  const selectedTableKey = selectedTable ? `${selectedTable.schema}.${selectedTable.name}` : undefined;
  const directRelations = useMemo(() => {
    if (!selectedTable) return foreignKeys;
    return foreignKeys.filter(
      key =>
        (key.fromSchema === selectedTable.schema && key.fromTable === selectedTable.name) ||
        (key.toSchema === selectedTable.schema && key.toTable === selectedTable.name),
    );
  }, [foreignKeys, selectedTable]);
  const visibleTables = useMemo(() => {
    if (!selectedTable) return tables.slice(0, 9);

    const relatedKeys = new Set<string>([`${selectedTable.schema}.${selectedTable.name}`]);
    directRelations.forEach(key => {
      relatedKeys.add(`${key.fromSchema}.${key.fromTable}`);
      relatedKeys.add(`${key.toSchema}.${key.toTable}`);
    });

    const relatedTables = tables.filter(table => relatedKeys.has(`${table.schema}.${table.name}`));
    return relatedTables.length ? relatedTables.slice(0, 9) : [selectedTable];
  }, [directRelations, selectedTable, selectedTableKey, tables]);

  const handleAddColumn = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedTable) return;

    const form = new FormData(event.currentTarget);
    const name = String(form.get('name') || '').trim();
    const typeName = String(form.get('typeName') || 'text').trim();
    if (!name || !typeName) return;

    const defaultValue = String(form.get('defaultValue') || '').trim();
    const nextColumn: ColumnSummary = {
      schema: selectedTable.schema,
      table: selectedTable.name,
      name,
      ordinal: selectedColumns.length + 1,
      typeName,
      nullable: form.get('nullable') === 'on',
      isPrimaryKey: false,
      isForeignKey: false,
      isUnique: false,
    };
    if (defaultValue) {
      nextColumn.defaultValue = defaultValue;
    }

    setSelectedTable(selectedTable, [...selectedColumns, nextColumn]);
    setActiveSql(
      `alter table "${selectedTable.schema}"."${selectedTable.name}"\nadd column "${name.replaceAll('"', '""')}" ${typeName}${nextColumn.nullable ? '' : ' not null'}${defaultValue ? ` default ${defaultValue}` : ''};`,
    );
    setAddingColumn(false);
    event.currentTarget.reset();
  };

  return (
    <aside className="inspector">
      <div className="inspector__tabs">
        <button className={panel === 'inspector' ? 'is-active' : ''} type="button" onClick={() => setPanel('inspector')}>
          <Network size={14} /> Table
        </button>
        <button className={panel === 'indexes' ? 'is-active' : ''} type="button" onClick={() => setPanel('indexes')}>
          <ListTree size={14} /> Indexes
        </button>
        <button className={panel === 'er' ? 'is-active' : ''} type="button" onClick={() => setPanel('er')}>
          <GitBranch size={14} /> ER
        </button>
      </div>
      <div className="inspector__content">
        {panel === 'inspector' && (
          <>
            {queryError ? <div className="query-error">{queryError}</div> : null}
            <div className="inspector-section">
              <div className="inspector-section__header">
                <div>
                  <span>Selected table</span>
                  <strong>{tableName ?? 'No table selected'}</strong>
                </div>
                <button className="icon-button icon-button--square" type="button" title="Add column" onClick={() => setAddingColumn(value => !value)}>
                  <Plus size={15} />
                </button>
              </div>
              {selectedTable ? (
                <>
                  <div className="column-list">
                    {selectedColumns.map(column => (
                      <div className="column-row" key={`${column.schema}.${column.table}.${column.name}`}>
                        <div className="column-row__name">
                          {column.isPrimaryKey ? <KeyRound size={12} /> : <Columns3 size={12} />}
                          <span>{column.name}</span>
                        </div>
                        <code>{column.typeName}</code>
                        <div className="column-row__flags">
                          {column.isPrimaryKey ? <span>PK</span> : null}
                          {column.isForeignKey ? <span>FK</span> : null}
                          {column.isUnique ? <span>UNQ</span> : null}
                          {!column.nullable ? <span>NN</span> : null}
                        </div>
                      </div>
                    ))}
                  </div>
                  {addingColumn ? (
                    <form className="add-column-form" onSubmit={handleAddColumn}>
                      <label>
                        Name
                        <input name="name" placeholder="new_column" />
                      </label>
                      <label>
                        Type
                        <input name="typeName" placeholder="text" defaultValue="text" />
                      </label>
                      <label>
                        Default
                        <input name="defaultValue" placeholder="now(), gen_random_uuid(), 'active'" />
                      </label>
                      <label className="checkbox-line">
                        <input name="nullable" type="checkbox" defaultChecked />
                        Nullable
                      </label>
                      <button className="compact-action" type="submit">
                        Add to draft
                      </button>
                    </form>
                  ) : null}
                  <pre className="sql-preview">{addColumnPreview}</pre>
                </>
              ) : (
                <p className="muted">Select a table in the schema explorer to inspect and edit its columns.</p>
              )}
            </div>
            <div className="metric-line">
              <span>Query ID</span>
              <code>{result?.queryId ?? '-'}</code>
            </div>
            <div className="metric-line">
              <span>Columns</span>
              <strong>{result?.columns.length ?? 0}</strong>
            </div>
            <div className="metric-line">
              <span>Rows</span>
              <strong>{result?.rowCount.toLocaleString() ?? 0}</strong>
            </div>
            <div className="metric-line">
              <span>Truncated</span>
              <strong>{result?.truncated ? 'yes' : 'no'}</strong>
            </div>
          </>
        )}
        {panel === 'indexes' && (
          <div className="inspector-section">
            <div className="inspector-section__header">
              <div>
                <span>Indexes</span>
                <strong>{tableName ?? 'No table selected'}</strong>
              </div>
            </div>
            {selectedTable ? (
              selectedIndexes.length ? (
                <div className="index-list">
                  {selectedIndexes.map(index => {
                    const columns = Array.isArray(index.columns)
                      ? index.columns
                      : String(index.columns || '')
                          .replace(/[{}"]/g, '')
                          .split(',')
                          .filter(Boolean);

                    return (
                      <article className="index-card" key={`${index.schema}.${index.table}.${index.name}`}>
                        <div className="index-card__head">
                          <strong>{index.name}</strong>
                          <code>{index.indexType}</code>
                        </div>
                        <div className="index-badges">
                          {index.isPrimary ? <span>PRIMARY</span> : null}
                          {index.isUnique ? <span>UNIQUE</span> : null}
                          {!index.isPrimary && !index.isUnique ? <span>STANDARD</span> : null}
                        </div>
                        <div className="index-columns">
                          {columns.map(column => (
                            <span key={`${index.name}.${column}`}>{column}</span>
                          ))}
                        </div>
                        <pre className="sql-preview">{index.definition}</pre>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <p className="muted">No indexes found for this table.</p>
              )
            ) : (
              <p className="muted">Select a table to see its indexes.</p>
            )}
          </div>
        )}
        {panel === 'er' && (
          <div className="inspector-section">
            <div className="inspector-section__header">
              <div>
                <span>Relationship diagram</span>
                <strong>{selectedTable ? tableName : `${tables.length} tables`}</strong>
              </div>
            </div>
            <div className="er-canvas">
              <div className="er-node-grid">
                {visibleTables.map(table => {
                  const tableKey = `${table.schema}.${table.name}`;
                  const relationCount = foreignKeys.filter(
                    key =>
                      (key.fromSchema === table.schema && key.fromTable === table.name) ||
                      (key.toSchema === table.schema && key.toTable === table.name),
                  ).length;
                  return (
                    <div className={`er-node${tableKey === selectedTableKey ? ' is-selected' : ''}`} key={tableKey}>
                      <span>{table.schema}</span>
                      <strong>{table.name}</strong>
                      <small>
                        {table.kind.replaceAll('_', ' ')} / {relationCount} rel
                      </small>
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="er-relations">
              {directRelations.length ? (
                directRelations.map(key => (
                  <div className="er-relation" key={key.name}>
                    <div>
                      <strong>{key.fromTable}</strong>
                      <span>{key.fromColumn}</span>
                    </div>
                    <span className="relation-type">N:1</span>
                    <span className="relation-arrow">{'->'}</span>
                    <div>
                      <strong>{key.toTable}</strong>
                      <span>{key.toColumn}</span>
                    </div>
                    <code>
                      delete {key.deleteRule.toLowerCase()} / update {key.updateRule.toLowerCase()}
                    </code>
                  </div>
                ))
              ) : (
                <p className="muted">No foreign keys found for this scope.</p>
              )}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
