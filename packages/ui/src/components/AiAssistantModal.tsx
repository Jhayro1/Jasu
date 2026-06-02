import { useEffect, useMemo, useState, type FormEvent, type MouseEvent } from 'react';
import type {
  AiImprovementPlanResponse,
  AiProviderConfig,
  AiProviderKind,
  AiSchemaContext,
  AiSqlResponse,
  ColumnSummary,
  IndexSummary,
  MaskedAiProviderConfig,
} from '@jasu/contracts';
import { Bot, Loader2, Play, Save, Sparkles, TestTube2, X } from 'lucide-react';
import { api } from '../api/client';
import { useWorkspaceStore } from '../stores/workspace.store';

interface AiAssistantModalProps {
  open: boolean;
  onClose: () => void;
}

type AiMode = 'query' | 'improvements' | 'settings';

export function AiAssistantModal({ open, onClose }: AiAssistantModalProps) {
  const activeConnection = useWorkspaceStore(state => state.activeConnection);
  const schemas = useWorkspaceStore(state => state.schemas);
  const tables = useWorkspaceStore(state => state.tables);
  const foreignKeys = useWorkspaceStore(state => state.foreignKeys);
  const setLatestResult = useWorkspaceStore(state => state.setLatestResult);
  const setQueryError = useWorkspaceStore(state => state.setQueryError);
  const [providers, setProviders] = useState<MaskedAiProviderConfig[]>([]);
  const [mode, setMode] = useState<AiMode>('query');
  const [providerId, setProviderId] = useState('');
  const [prompt, setPrompt] = useState('');
  const [sqlResponse, setSqlResponse] = useState<AiSqlResponse | undefined>();
  const [improvementPlan, setImprovementPlan] = useState<AiImprovementPlanResponse | undefined>();
  const [status, setStatus] = useState<string | undefined>();
  const [isBusy, setIsBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    void api
      .getAiSettings()
      .then(items => {
        setProviders(items);
        setProviderId(items.find(item => item.enabled)?.id ?? items[0]?.id ?? '');
      })
      .catch(error => setStatus(error instanceof Error ? error.message : 'No se pudo cargar la configuracion IA.'));
  }, [open]);

  const hasProvider = providers.some(provider => provider.enabled && provider.hasApiKey);
  const canRunAi = Boolean(activeConnection && hasProvider && prompt.trim());

  const providerOptions = useMemo(
    () => providers.filter(provider => provider.enabled && provider.hasApiKey),
    [providers],
  );

  useEffect(() => {
    if (!open || !providers.length) return;
    const selectable = providers.find(provider => provider.id === providerId && provider.enabled && provider.hasApiKey);
    if (!selectable) {
      setProviderId(providerOptions[0]?.id ?? '');
    }
  }, [open, providerId, providerOptions, providers]);

  if (!open) return null;

  const withBusy = async (action: () => Promise<void>) => {
    setIsBusy(true);
    setStatus(undefined);
    try {
      await action();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Error ejecutando IA.';
      setStatus(message);
      setQueryError(message);
    } finally {
      setIsBusy(false);
    }
  };

  const buildRequest = async () => {
    if (!activeConnection) throw new Error('Selecciona una conexion antes de usar IA.');
    return {
      connectionId: activeConnection.connectionId,
      prompt,
      context: await loadAiContext(activeConnection.connectionId, schemas, tables, foreignKeys),
      ...(providerId ? { providerId } : {}),
    };
  };

  const handleGenerateSql = () =>
    withBusy(async () => {
      const request = await buildRequest();
      const response = await api.generateAiSql(request);
      setSqlResponse(response);
      setImprovementPlan(undefined);
      setStatus('Query generado y validado como solo lectura.');
    });

  const handleExecuteSql = () =>
    withBusy(async () => {
      const request = await buildRequest();
      const result = await api.executeAiSql(request);
      setLatestResult(result);
      setStatus(`Query ejecutado: ${result.rowCount.toLocaleString()} filas.`);
    });

  const handlePlanImprovements = () =>
    withBusy(async () => {
      const request = await buildRequest();
      const plan = await api.planAiImprovements(request);
      setImprovementPlan(plan);
      setSqlResponse(undefined);
      setStatus('Plan de mejoras generado. Revisa antes de aplicar.');
    });

  const handleApplyImprovements = () =>
    withBusy(async () => {
      if (!activeConnection || !improvementPlan) return;
      const response = await api.applyAiImprovements({
        connectionId: activeConnection.connectionId,
        approved: true,
        improvementSql: improvementPlan.improvementSql,
        rollbackSql: improvementPlan.rollbackSql,
      });
      setStatus(`Mejoras aplicadas: ${response.executed.length} statement(s). Guarda los rollback en el plan.`);
    });

  return (
    <div className="ai-modal" role="dialog" aria-modal="true" aria-label="Asistente IA">
      <div className="ai-modal__header">
        <div>
          <Bot size={17} />
          <strong>Asistente IA</strong>
          <span>{activeConnection ? activeConnection.name : 'Sin conexion'}</span>
        </div>
        <button className="icon-button icon-button--square" type="button" title="Cerrar IA" onClick={onClose}>
          <X size={16} />
        </button>
      </div>
      <div className="ai-tabs">
        <button className={mode === 'query' ? 'is-active' : ''} type="button" onClick={() => setMode('query')}>
          Consulta
        </button>
        <button className={mode === 'improvements' ? 'is-active' : ''} type="button" onClick={() => setMode('improvements')}>
          Mejoras
        </button>
        <button className={mode === 'settings' ? 'is-active' : ''} type="button" onClick={() => setMode('settings')}>
          Configuracion
        </button>
      </div>

      {mode === 'settings' ? (
        <AiSettings
          providers={providers}
          onSaved={savedProviders => {
            setProviders(savedProviders);
            setProviderId(savedProviders.find(provider => provider.enabled && provider.hasApiKey)?.id ?? savedProviders[0]?.id ?? '');
          }}
        />
      ) : (
        <div className="ai-modal__content">
          <div className="ai-controls">
            <label>
              Proveedor
              <select value={providerId} onChange={event => setProviderId(event.target.value)}>
                {providerOptions.length === 0 ? <option value="">Sin proveedor disponible</option> : null}
                {providerOptions.map(provider => (
                  <option key={provider.id} value={provider.id}>
                    {provider.name} / {provider.model}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Pedido
              <textarea
                value={prompt}
                onChange={event => setPrompt(event.target.value)}
                placeholder={mode === 'query' ? 'Quiero un listado de los usuarios que mas ingresan...' : 'Revisa indices y mejoras para acelerar consultas frecuentes...'}
              />
            </label>
            {!hasProvider ? <p className="query-error">Configura un proveedor IA antes de generar SQL.</p> : null}
            <div className="ai-actions">
              {mode === 'query' ? (
                <>
                  <button className="secondary-action" type="button" disabled={!canRunAi || isBusy} onClick={() => void handleGenerateSql()}>
                    <Sparkles size={14} /> Generar SQL
                  </button>
                  <button className="primary-action primary-action--compact" type="button" disabled={!canRunAi || isBusy} onClick={() => void handleExecuteSql()}>
                    {isBusy ? <Loader2 size={14} /> : <Play size={14} />} Ejecutar
                  </button>
                </>
              ) : (
                <>
                  <button className="secondary-action" type="button" disabled={!canRunAi || isBusy} onClick={() => void handlePlanImprovements()}>
                    <Sparkles size={14} /> Crear plan
                  </button>
                  <button className="primary-action primary-action--compact" type="button" disabled={!improvementPlan || isBusy} onClick={() => void handleApplyImprovements()}>
                    {isBusy ? <Loader2 size={14} /> : <Play size={14} />} Aplicar aprobado
                  </button>
                </>
              )}
            </div>
            {status ? <p className="ai-status">{status}</p> : null}
          </div>
          <AiOutput sqlResponse={sqlResponse} improvementPlan={improvementPlan} />
        </div>
      )}
    </div>
  );
}

function AiSettings({
  providers,
  onSaved,
}: {
  providers: MaskedAiProviderConfig[];
  onSaved: (providers: MaskedAiProviderConfig[]) => void;
}) {
  const [status, setStatus] = useState<string | undefined>();
  const [isTesting, setIsTesting] = useState(false);
  const defaultProvider = providers[0];

  const providerFromForm = (formElement: HTMLFormElement): AiProviderConfig => {
    const form = new FormData(formElement);
    const baseUrl = String(form.get('baseUrl') || '').trim();
    const apiKey = String(form.get('apiKey') || '').trim();
    return {
      id: String(form.get('id') || defaultProvider?.id || crypto.randomUUID()),
      name: String(form.get('name') || 'OpenAI'),
      kind: String(form.get('kind') || 'open_ai') as AiProviderKind,
      model: String(form.get('model') || 'gpt-4.1-mini'),
      enabled: form.get('enabled') === 'on',
      ...(baseUrl ? { baseUrl } : {}),
      ...(apiKey ? { apiKey } : {}),
    };
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const provider = providerFromForm(event.currentTarget);
    const saved = await api.saveAiSettings([provider]);
    onSaved(saved);
    setStatus('Configuracion guardada. Ya puedes seleccionarla en Consulta o Mejoras.');
  };

  const handleTest = async (event: MouseEvent<HTMLButtonElement>) => {
    const form = event.currentTarget.form;
    if (!form) return;

    setIsTesting(true);
    setStatus(undefined);
    try {
      const response = await api.testAiSettings(providerFromForm(form));
      setStatus(response.ok ? `Conexion IA correcta: ${response.message}` : `No conecto: ${response.message}`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'No se pudo probar la configuracion IA.');
    } finally {
      setIsTesting(false);
    }
  };

  return (
    <form className="ai-settings" onSubmit={event => void handleSubmit(event)}>
      <input name="id" type="hidden" defaultValue={defaultProvider?.id ?? ''} />
      <label>
        Nombre
        <input name="name" defaultValue={defaultProvider?.name ?? 'OpenAI'} />
      </label>
      <label>
        Proveedor
        <select name="kind" defaultValue={defaultProvider?.kind ?? 'open_ai'}>
          <option value="open_ai">OpenAI</option>
          <option value="anthropic">Claude / Anthropic</option>
          <option value="open_ai_compatible">Compatible OpenAI</option>
        </select>
      </label>
      <label>
        Modelo
        <input name="model" defaultValue={defaultProvider?.model ?? 'gpt-4.1-mini'} />
      </label>
      <label>
        Base URL
        <input name="baseUrl" placeholder="https://api.openai.com/v1" defaultValue={defaultProvider?.baseUrl ?? ''} />
      </label>
      <label>
        Token
        <input name="apiKey" type="password" placeholder={defaultProvider?.apiKeyPreview ?? 'sk-...'} />
      </label>
      <label className="checkbox-line">
        <input name="enabled" type="checkbox" defaultChecked={defaultProvider?.enabled ?? true} />
        Activo
      </label>
      <div className="ai-actions">
        <button className="secondary-action" type="button" disabled={isTesting} onClick={event => void handleTest(event)}>
          {isTesting ? <Loader2 size={14} /> : <TestTube2 size={14} />} Probar conexion
        </button>
        <button className="primary-action" type="submit">
          <Save size={14} /> Guardar configuracion
        </button>
      </div>
      {status ? <p className="ai-status">{status}</p> : null}
      {providers.length ? (
        <div className="ai-provider-list">
          {providers.map(provider => (
            <span key={provider.id}>
              {provider.name} / {provider.model} / {provider.hasApiKey ? provider.apiKeyPreview : 'sin token'}
            </span>
          ))}
        </div>
      ) : null}
    </form>
  );
}

function AiOutput({
  sqlResponse,
  improvementPlan,
}: {
  sqlResponse: AiSqlResponse | undefined;
  improvementPlan: AiImprovementPlanResponse | undefined;
}) {
  if (sqlResponse) {
    return (
      <div className="ai-output">
        <h3>SQL generado</h3>
        <pre>{sqlResponse.sql}</pre>
        <p>{sqlResponse.explanation}</p>
        {sqlResponse.estimatedCost !== undefined ? <span>Costo estimado: {sqlResponse.estimatedCost}</span> : null}
        {sqlResponse.usesIndexes !== undefined ? <span>Usa indices: {sqlResponse.usesIndexes ? 'si' : 'no detectado'}</span> : null}
        {sqlResponse.warnings.map(warning => (
          <small key={warning}>{warning}</small>
        ))}
      </div>
    );
  }

  if (improvementPlan) {
    return (
      <div className="ai-output">
        <h3>{improvementPlan.summary}</h3>
        <AiList title="Razon" items={improvementPlan.rationale} />
        <AiList title="Diagnostico" items={improvementPlan.diagnosticSql} code />
        <AiList title="Mejoras" items={improvementPlan.improvementSql} code />
        <AiList title="Rollback" items={improvementPlan.rollbackSql} code />
        <AiList title="Riesgos" items={improvementPlan.risks} />
      </div>
    );
  }

  return <div className="ai-output ai-output--empty">La respuesta de IA aparecera aqui.</div>;
}

function AiList({ title, items, code = false }: { title: string; items: string[]; code?: boolean }) {
  if (!items.length) return null;
  return (
    <section>
      <h4>{title}</h4>
      {items.map(item => (code ? <pre key={item}>{item}</pre> : <p key={item}>{item}</p>))}
    </section>
  );
}

async function loadAiContext(
  connectionId: string,
  schemas: AiSchemaContext['schemas'],
  tables: AiSchemaContext['tables'],
  foreignKeys: AiSchemaContext['foreignKeys'],
): Promise<AiSchemaContext> {
  const columnResults = await Promise.allSettled(
    tables.map(async table => api.getColumns(connectionId, table.schema, table.name)),
  );
  const indexResults = await Promise.allSettled(
    tables.map(async table => api.getIndexes(connectionId, table.schema, table.name)),
  );
  const columns: ColumnSummary[] = columnResults.flatMap(result => (result.status === 'fulfilled' ? result.value : []));
  const indexes: IndexSummary[] = indexResults.flatMap(result => (result.status === 'fulfilled' ? result.value : []));
  return { schemas, tables, columns, foreignKeys, indexes };
}
