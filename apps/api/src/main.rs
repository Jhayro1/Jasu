mod ai;
mod settings;
mod sql_guard;

use std::{
    collections::BTreeMap,
    env,
    fs::File,
    net::SocketAddr,
    path::PathBuf,
    process::Stdio,
    sync::Arc,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use axum::{
    body::Body,
    extract::{Path, Query, State},
    http::{header, HeaderMap, Request, StatusCode},
    middleware::{self, Next},
    response::{
        sse::{Event, KeepAlive, Sse},
        Html, IntoResponse, Redirect, Response,
    },
    routing::{delete, get, post},
    Json, Router,
};
use futures::{stream, Stream};
use pgvault_api_contract::{
    AiApplyImprovementRequest, AiApplyImprovementResponse, AiImprovementPlanRequest,
    AiImprovementPlanResponse, AiProviderConfig, AiSqlRequest, AiSqlResponse, AiTestResponse,
    ApiError, ApiErrorResponse, BackupCreateRequest, BackupImportRequest, BackupRestoreRequest,
    CellValue, ColumnSummary, ConnectionConfig, DatabaseLockSummary, DatabaseMetricIndex,
    DatabaseMetricTable, DatabaseMetrics, ForeignKeySummary, IndexSummary, InsertCellInput,
    InsertCellMode, InsertRowPreviewRequest, InsertRowPreviewResponse, InsertRowRequest, JasuJob,
    JobStatus, LatencyResponse, MaskedAiProviderConfig, MaskedConnectionConfig, MutationResult,
    QueryRequest, QueryResult, SafeChangeAnalyzeRequest, SafeChangeAnalyzeResponse,
    SafeChangeExecuteRequest, SafeChangeRisk, SchemaSummary, SlowQueryAnalyzeRequest,
    SlowQueryAnalyzeResponse, SlowQueryScore, TableKind, TableSummary,
};
use pgvault_core::{CoreError, PoolRegistry};
use serde::Deserialize;
use sqlx::Row;
use tokio::{process::Command, sync::RwLock};
use tower_http::{
    limit::RequestBodyLimitLayer,
    services::{ServeDir, ServeFile},
    set_header::SetResponseHeaderLayer,
    timeout::TimeoutLayer,
    trace::TraceLayer,
};
use tracing_subscriber::{layer::SubscriberExt, util::SubscriberInitExt};

#[derive(Clone)]
struct AppState {
    pools: PoolRegistry,
    config: settings::ConfigStore,
    token: String,
    data_dir: PathBuf,
    jobs: Arc<RwLock<BTreeMap<String, JasuJob>>>,
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    if env::args().any(|arg| arg == "--healthcheck") {
        return Ok(());
    }

    tracing_subscriber::registry()
        .with(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "pgvault_api=info,tower_http=info".into()),
        )
        .with(tracing_subscriber::fmt::layer().json())
        .init();

    let secret = env_or_legacy("JASU_SECRET", "PGVAULT_SECRET")
        .unwrap_or_else(|| "change-me-in-production".to_owned());
    let token = env_or_legacy("JASU_API_TOKEN", "PGVAULT_API_TOKEN")
        .or_else(|| env_or_legacy("JASU_SECRET", "PGVAULT_SECRET"))
        .unwrap_or_else(|| "dev-token".to_owned());
    if token.is_empty() || token == "change-me-in-production" {
        tracing::warn!("JASU_API_TOKEN is not configured for production use");
    }
    let data_dir = PathBuf::from(
        env_or_legacy("JASU_DATA_DIR", "PGVAULT_DATA_DIR").unwrap_or_else(|| "./data".to_owned()),
    );
    let config = settings::ConfigStore::load(data_dir.clone(), secret).await?;

    let state = AppState {
        pools: PoolRegistry::new(),
        config,
        token,
        data_dir,
        jobs: Arc::new(RwLock::new(BTreeMap::new())),
    };

    let protected = Router::new()
        .route("/connections", post(connect))
        .route("/connections/{id}", delete(disconnect_delete))
        .route("/connections/{id}/disconnect", post(disconnect_post))
        .route("/connections/{id}/ping", get(ping))
        .route("/query", post(execute_query))
        .route("/query/stream", get(query_stream))
        .route("/query/cancel/{id}", post(cancel_query))
        .route("/insert/preview", post(preview_insert_row))
        .route("/insert", post(insert_row))
        .route("/schema/{conn}", get(schemas))
        .route("/schema/{conn}/tables", get(tables))
        .route("/schema/{conn}/tables/{schema}", get(tables_for_schema))
        .route("/schema/{conn}/columns/{schema}/{table}", get(columns))
        .route("/schema/{conn}/indexes/{schema}/{table}", get(indexes))
        .route("/schema/{conn}/fkeys", get(foreign_keys))
        .route("/settings/ai", get(ai_settings).post(save_ai_settings))
        .route("/settings/ai/test", post(test_ai_settings))
        .route(
            "/settings/connections",
            get(saved_connections).post(save_connection),
        )
        .route(
            "/settings/connections/{id}/connect",
            post(connect_saved_connection),
        )
        .route("/ai/query", post(ai_query))
        .route("/ai/query/execute", post(execute_ai_query))
        .route("/ai/improvements/plan", post(ai_improvement_plan))
        .route("/ai/improvements/apply", post(apply_ai_improvements))
        .route("/metrics/{conn}", get(metrics))
        .route("/slow-query/analyze", post(analyze_slow_query))
        .route("/backups", get(list_backups).post(create_backup))
        .route("/backups/import", post(import_backup))
        .route("/backups/{id}/download", get(download_backup))
        .route("/backups/{id}/restore", post(restore_backup))
        .route("/safe-change/analyze", post(analyze_safe_change))
        .route("/safe-change/execute", post(execute_safe_change))
        .route("/jobs/{id}", get(get_job))
        .route_layer(middleware::from_fn_with_state(state.clone(), auth));
    let static_dir = env_or_legacy("JASU_STATIC_DIR", "PGVAULT_STATIC_DIR")
        .unwrap_or_else(|| "./apps/web/dist".to_owned());
    let base_path = normalized_base_path(env::var("JASU_BASE_PATH").ok());
    // Los estáticos se compilan con rutas relativas al documento, así que colgar
    // la aplicación de un prefijo no exige recompilarla. Lo único que hay que
    // decirle en tiempo de ejecución es dónde está su API.
    let index_path = prepared_index_html(&static_dir, &base_path);
    let index_body = std::fs::read_to_string(&index_path).unwrap_or_default();

    // Con rutas relativas, el directorio del documento es lo que decide dónde se
    // buscan los assets. Servido en `/jasu` ese directorio sería la raíz del
    // dominio —y los ficheros se pedirían a quien viva ahí—, así que sin barra
    // final se redirige en lugar de servir.
    let root_route = if base_path.is_empty() {
        let body = index_body.clone();
        get(move || {
            let body = body.clone();
            async move { Html(body).into_response() }
        })
    } else {
        let target = format!("{base_path}/");
        get(move || {
            let target = target.clone();
            async move { Redirect::permanent(&target).into_response() }
        })
    };

    let app = Router::new()
        .route(
            "/health",
            get(|| async { Json(serde_json::json!({ "ok": true })) }),
        )
        .route("/", root_route)
        .nest("/api", protected)
        .layer(SetResponseHeaderLayer::if_not_present(
            header::X_CONTENT_TYPE_OPTIONS,
            header::HeaderValue::from_static("nosniff"),
        ))
        .layer(SetResponseHeaderLayer::if_not_present(
            header::REFERRER_POLICY,
            header::HeaderValue::from_static("no-referrer"),
        ))
        // Sin esto cualquier sitio podría incrustar la aplicación en un marco y
        // engañar a quien ya tenga sesión abierta. `SAMEORIGIN` deja pasar el
        // caso legítimo —un panel que la sirve bajo su propio dominio— y corta
        // el resto.
        .layer(SetResponseHeaderLayer::if_not_present(
            header::X_FRAME_OPTIONS,
            header::HeaderValue::from_static("SAMEORIGIN"),
        ))
        .layer(RequestBodyLimitLayer::new(1024 * 1024))
        .layer(TimeoutLayer::with_status_code(
            StatusCode::REQUEST_TIMEOUT,
            Duration::from_secs(300),
        ))
        .layer(TraceLayer::new_for_http())
        .fallback_service(
            ServeDir::new(&static_dir).not_found_service(ServeFile::new(&index_path)),
        )
        .with_state(state);

    // Colgar la aplicación entera de un prefijo permite servirla en el mismo
    // dominio que otra cosa, sin certificado ni DNS aparte. `/health` se queda
    // en la raíz: es la sonda del contenedor y no debe moverse.
    let app = if base_path.is_empty() {
        app
    } else {
        let body = index_body.clone();
        Router::new()
            .route(
                "/health",
                get(|| async { Json(serde_json::json!({ "ok": true })) }),
            )
            // `/jasu/` va fuera del anidado: al quitar el prefijo la ruta interna
            // queda vacía y no llega a resolverse como `index.html`.
            .route(
                &format!("{base_path}/"),
                get(move || {
                    let body = body.clone();
                    async move { Html(body) }
                }),
            )
            .nest(&base_path, app)
    };

    let addr: SocketAddr = env::var("JASU_API_ADDR")
        .or_else(|_| env::var("JASU_ADDR"))
        .or_else(|_| env::var("PGVAULT_API_ADDR"))
        .or_else(|_| env::var("PGVAULT_ADDR"))
        .unwrap_or_else(|_| "0.0.0.0:3000".to_owned())
        .parse()?;

    tracing::info!(%addr, "starting Jasu API");
    let listener = tokio::net::TcpListener::bind(addr).await?;
    axum::serve(listener, app).await?;
    Ok(())
}

fn env_or_legacy(primary: &str, legacy: &str) -> Option<String> {
    env::var(primary).or_else(|_| env::var(legacy)).ok()
}

/// Deja el prefijo en la forma que espera `Router::nest`: con barra delante y
/// sin barra detrás. Vacío significa servir en la raíz, que es lo de siempre.
fn normalized_base_path(raw: Option<String>) -> String {
    let trimmed = raw.unwrap_or_default();
    let trimmed = trimmed.trim().trim_matches('/');
    if trimmed.is_empty() {
        String::new()
    } else {
        format!("/{trimmed}")
    }
}

/// Devuelve la ruta del `index.html` que hay que servir.
///
/// Los estáticos ya se compilan con rutas relativas, así que lo único que se
/// inyecta es dónde vive la API: bajo un prefijo, `/api` sería el de otro. El
/// resultado va a un temporal porque el directorio de estáticos viene de la
/// imagen y es de sólo lectura; se regenera en cada arranque, así que no es
/// estado, es una copia derivada.
///
/// Si algo falla se devuelve el original. Servir la aplicación apuntando a la
/// API equivocada es un fallo visible en cuanto se abre; no arrancar por un
/// fichero temporal no lo sería tanto.
fn prepared_index_html(static_dir: &str, base_path: &str) -> String {
    let original = format!("{static_dir}/index.html");
    // Cuando la aplicación vive en la raíz y nadie autentica por ella, el fichero
    // del artefacto ya vale tal cual: la base `/api` es correcta.
    if base_path.is_empty() && env::var("JASU_TRUSTED_PROXY_AUTH").is_err() {
        return original;
    }
    let Ok(source) = std::fs::read_to_string(&original) else {
        tracing::warn!(path = %original, "no se pudo leer index.html");
        return original;
    };
    // Cuando quien sirve la aplicación autentica por su cuenta y añade la
    // credencial, la interfaz no debe pedir un token: sería pedir dos veces lo
    // mismo y, peor, obligar a que un token que da ejecución de SQL llegue al
    // navegador sin ninguna necesidad.
    let proxy_auth = matches!(
        env::var("JASU_TRUSTED_PROXY_AUTH").unwrap_or_default().as_str(),
        "1" | "true" | "yes"
    );
    let injection = format!(
        "<script>window.__JASU_API_BASE__={:?};window.__JASU_PROXY_AUTH__={};</script>",
        format!("{base_path}/api"),
        proxy_auth
    );
    let mut rewritten = source;
    match rewritten.find("</head>") {
        Some(position) => rewritten.insert_str(position, &injection),
        None => {
            tracing::warn!("index.html sin </head>: no se pudo inyectar la base de la API");
            return original;
        }
    }
    let target = env::temp_dir().join("jasu-index.html");
    if let Err(error) = std::fs::write(&target, rewritten) {
        tracing::warn!(%error, "no se pudo escribir el index.html reescrito");
        return original;
    }
    tracing::info!(base = %base_path, "sirviendo la aplicación bajo un prefijo");
    target.to_string_lossy().into_owned()
}

async fn auth(
    State(state): State<AppState>,
    headers: HeaderMap,
    request: Request<Body>,
    next: Next,
) -> Response {
    if state.token.is_empty() {
        return unauthorized().into_response();
    }

    let expected = format!("Bearer {}", state.token);
    let actual = headers
        .get(header::AUTHORIZATION)
        .and_then(|value| value.to_str().ok())
        .unwrap_or_default();

    if actual != expected {
        return unauthorized().into_response();
    }

    next.run(request).await
}

async fn connect(
    State(state): State<AppState>,
    Json(config): Json<ConnectionConfig>,
) -> Result<Json<pgvault_api_contract::ConnectionResult>, AppError> {
    let mut saved_config = config.clone();
    let result = state.pools.connect(config).await?;
    if let Some(fingerprint) = result.ssh_host_key_fingerprint.clone() {
        if let Some(ssh) = saved_config.ssh.as_mut() {
            if ssh
                .host_key_fingerprint
                .as_deref()
                .unwrap_or_default()
                .trim()
                .is_empty()
            {
                ssh.host_key_fingerprint = Some(fingerprint);
            }
        }
    }
    let _ = state.config.save_connection(saved_config).await;
    Ok(Json(result))
}

async fn disconnect_delete(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<StatusCode, AppError> {
    state.pools.disconnect(&id).await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn disconnect_post(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<StatusCode, AppError> {
    state.pools.disconnect(&id).await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn ping(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<LatencyResponse>, AppError> {
    Ok(Json(state.pools.ping(&id).await?))
}

async fn execute_query(
    State(state): State<AppState>,
    Json(request): Json<QueryRequest>,
) -> Result<Json<QueryResult>, AppError> {
    validate_sql(&request.sql)?;
    Ok(Json(state.pools.execute_query(request).await?))
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct QueryStreamParams {
    connection_id: String,
    sql: String,
    query_id: Option<String>,
    limit: Option<i64>,
    offset: Option<i64>,
}

async fn query_stream(
    State(state): State<AppState>,
    Query(params): Query<QueryStreamParams>,
) -> Result<Sse<impl Stream<Item = Result<Event, axum::Error>>>, AppError> {
    validate_sql(&params.sql)?;
    let result = state
        .pools
        .execute_query(QueryRequest {
            connection_id: params.connection_id,
            sql: params.sql,
            query_id: params.query_id,
            limit: params.limit,
            offset: params.offset,
        })
        .await?;

    let events = stream::iter(result.rows.into_iter().map(|row: Vec<CellValue>| {
        Event::default()
            .event("row")
            .json_data(row)
            .map_err(axum::Error::new)
    }));

    Ok(Sse::new(events).keep_alive(KeepAlive::new().interval(Duration::from_secs(15))))
}

async fn cancel_query(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<StatusCode, AppError> {
    state.pools.cancel_query(&id).await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn preview_insert_row(
    State(state): State<AppState>,
    Json(request): Json<InsertRowPreviewRequest>,
) -> Result<Json<InsertRowPreviewResponse>, AppError> {
    let columns = state
        .pools
        .columns(&request.connection_id, &request.schema, &request.table)
        .await?;
    let tables = state
        .pools
        .tables(&request.connection_id, Some(request.schema.clone()))
        .await?;
    ensure_insertable_table(&tables, &request.table)?;
    Ok(Json(build_insert_preview(
        &request.schema,
        &request.table,
        &request.values,
        &columns,
    )?))
}

async fn insert_row(
    State(state): State<AppState>,
    Json(request): Json<InsertRowRequest>,
) -> Result<Json<MutationResult>, AppError> {
    if !request.approved {
        return Err(AppError::bad_request(
            "ApprovalRequired",
            "Insert requires explicit approval",
        ));
    }

    let started = Instant::now();
    let columns = state
        .pools
        .columns(&request.connection_id, &request.schema, &request.table)
        .await?;
    let tables = state
        .pools
        .tables(&request.connection_id, Some(request.schema.clone()))
        .await?;
    ensure_insertable_table(&tables, &request.table)?;

    let (sql, binds) =
        build_insert_execution_sql(&request.schema, &request.table, &request.values, &columns)?;
    let pool = state.pools.pool(&request.connection_id).await?;
    let mut query = sqlx::query(&sql);
    for value in binds {
        query = query.bind(value);
    }
    let result = query.execute(&pool).await?;

    Ok(Json(MutationResult {
        affected_rows: result.rows_affected(),
        elapsed_ms: started.elapsed().as_millis(),
        notices: Vec::new(),
    }))
}

async fn metrics(
    State(state): State<AppState>,
    Path(conn): Path<String>,
) -> Result<Json<DatabaseMetrics>, AppError> {
    let pool = state.pools.pool(&conn).await?;
    let mut unavailable = Vec::new();
    let db_name = sqlx::query_scalar::<_, String>("select current_database()")
        .fetch_one(&pool)
        .await?;

    let database_size = match sqlx::query_scalar::<_, String>(
        "select pg_size_pretty(pg_database_size(current_database()))",
    )
    .fetch_one(&pool)
    .await
    {
        Ok(value) => value,
        Err(error) => {
            unavailable.push(format!("database_size: {error}"));
            "unavailable".to_owned()
        }
    };

    let (active_connections, idle_connections, waiting_queries, long_running_queries) =
        match sqlx::query(
            r#"
            select
              count(*) filter (where state = 'active')::bigint as active,
              count(*) filter (where state = 'idle')::bigint as idle,
              count(*) filter (where wait_event is not null)::bigint as waiting,
              count(*) filter (where state = 'active' and now() - query_start > interval '30 seconds')::bigint as long_running
            from pg_stat_activity
            where datname = current_database()
            "#,
        )
        .fetch_one(&pool)
        .await
        {
            Ok(row) => (
                row.get("active"),
                row.get("idle"),
                row.get("waiting"),
                row.get("long_running"),
            ),
            Err(error) => {
                unavailable.push(format!("pg_stat_activity: {error}"));
                (0, 0, 0, 0)
            }
        };

    let (cache_hit_ratio, commits, rollbacks, deadlocks, temp_bytes) = match sqlx::query(
        r#"
        select
          case when blks_hit + blks_read = 0 then null else blks_hit::float8 / (blks_hit + blks_read) end as cache_hit_ratio,
          xact_commit::bigint as commits,
          xact_rollback::bigint as rollbacks,
          deadlocks::bigint as deadlocks,
          pg_size_pretty(temp_bytes) as temp_bytes
        from pg_stat_database
        where datname = current_database()
        "#,
    )
    .fetch_one(&pool)
    .await
    {
        Ok(row) => (
            row.try_get("cache_hit_ratio").ok(),
            row.get("commits"),
            row.get("rollbacks"),
            row.get("deadlocks"),
            row.get("temp_bytes"),
        ),
        Err(error) => {
            unavailable.push(format!("pg_stat_database: {error}"));
            (None, 0, 0, 0, "unavailable".to_owned())
        }
    };

    let top_tables = match sqlx::query(
        r#"
        select
          schemaname as schema,
          relname as table,
          pg_size_pretty(pg_total_relation_size(relid)) as size,
          coalesce(n_live_tup, 0)::bigint as estimated_rows,
          coalesce(seq_scan, 0)::bigint as seq_scans,
          coalesce(idx_scan, 0)::bigint as index_scans
        from pg_stat_user_tables
        order by pg_total_relation_size(relid) desc
        limit 8
        "#,
    )
    .fetch_all(&pool)
    .await
    {
        Ok(rows) => rows
            .into_iter()
            .map(|row| DatabaseMetricTable {
                schema: row.get("schema"),
                table: row.get("table"),
                size: row.get("size"),
                estimated_rows: row.get("estimated_rows"),
                seq_scans: row.get("seq_scans"),
                index_scans: row.get("index_scans"),
            })
            .collect(),
        Err(error) => {
            unavailable.push(format!("pg_stat_user_tables: {error}"));
            Vec::new()
        }
    };

    let unused_indexes = match sqlx::query(
        r#"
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
        "#,
    )
    .fetch_all(&pool)
    .await
    {
        Ok(rows) => rows
            .into_iter()
            .map(|row| DatabaseMetricIndex {
                schema: row.get("schema"),
                table: row.get("table"),
                index: row.get("index"),
                scans: row.get("scans"),
                size: row.get("size"),
            })
            .collect(),
        Err(error) => {
            unavailable.push(format!("pg_stat_user_indexes: {error}"));
            Vec::new()
        }
    };

    let locks = match sqlx::query(
        r#"
        select mode, granted, count(*)::bigint as count
        from pg_locks
        group by mode, granted
        order by count desc, mode
        limit 10
        "#,
    )
    .fetch_all(&pool)
    .await
    {
        Ok(rows) => rows
            .into_iter()
            .map(|row| DatabaseLockSummary {
                mode: row.get("mode"),
                granted: row.get("granted"),
                count: row.get("count"),
            })
            .collect(),
        Err(error) => {
            unavailable.push(format!("pg_locks: {error}"));
            Vec::new()
        }
    };

    let (pool_size, pool_idle) = state
        .pools
        .pool_stats(&conn)
        .await
        .map(|(size, idle)| (Some(size), Some(idle)))
        .unwrap_or((None, None));

    let _ = db_name;
    Ok(Json(DatabaseMetrics {
        database_size,
        active_connections,
        idle_connections,
        waiting_queries,
        long_running_queries,
        cache_hit_ratio,
        commits,
        rollbacks,
        deadlocks,
        temp_bytes,
        pool_size,
        pool_idle,
        top_tables,
        unused_indexes,
        locks,
        unavailable,
    }))
}

async fn analyze_slow_query(
    State(state): State<AppState>,
    Json(request): Json<SlowQueryAnalyzeRequest>,
) -> Result<Json<SlowQueryAnalyzeResponse>, AppError> {
    sql_guard::validate_readonly_sql(&request.sql)
        .map_err(|message| AppError::bad_request("UnsafeSlowQuerySql", message))?;
    let pool = state.pools.pool(&request.connection_id).await?;
    let explain = if request.analyze.unwrap_or(false) {
        format!("explain (analyze, buffers, format json) {}", request.sql)
    } else {
        format!("explain (format json) {}", request.sql)
    };
    let plan = sqlx::query_scalar::<_, serde_json::Value>(&explain)
        .fetch_one(&pool)
        .await?;
    let estimated_cost = extract_total_cost(&plan);
    let execution_time_ms = extract_number(&plan, "Execution Time");
    let planning_time_ms = extract_number(&plan, "Planning Time");
    let mut warnings = Vec::new();
    let mut suggestions = Vec::new();
    let mut suggested_indexes = Vec::new();
    collect_plan_warnings(
        &plan,
        &mut warnings,
        &mut suggestions,
        &mut suggested_indexes,
    );

    let score = if execution_time_ms.unwrap_or(0.0) > 1000.0
        || estimated_cost.unwrap_or(0.0) > 100_000.0
    {
        SlowQueryScore::Critical
    } else if execution_time_ms.unwrap_or(0.0) > 300.0 || estimated_cost.unwrap_or(0.0) > 25_000.0 {
        SlowQueryScore::Slow
    } else if !warnings.is_empty() || estimated_cost.unwrap_or(0.0) > 5_000.0 {
        SlowQueryScore::Watch
    } else {
        SlowQueryScore::Fast
    };

    Ok(Json(SlowQueryAnalyzeResponse {
        score,
        estimated_cost,
        execution_time_ms,
        planning_time_ms,
        warnings,
        suggestions,
        suggested_indexes,
        plan,
    }))
}

async fn create_backup(
    State(state): State<AppState>,
    Json(request): Json<BackupCreateRequest>,
) -> Result<Json<JasuJob>, AppError> {
    let mut job = new_job("backup", "Queued pg_dump backup");
    job.progress_percent = Some(5);
    upsert_job(&state, job.clone()).await;
    let response_job = job.clone();
    let state_for_job = state.clone();
    tokio::spawn(async move {
        job.message = backup_scope_message(&request);
        job.progress_percent = Some(20);
        job.updated_at = now_string();
        upsert_job(&state_for_job, job.clone()).await;

        match run_backup_command(&state_for_job, &request).await {
            Ok(path) => {
                job.status = JobStatus::Success;
                job.message = "Backup completed".to_owned();
                job.progress_percent = Some(100);
                job.artifact_path = Some(path);
            }
            Err(error) => {
                job.status = JobStatus::Failed;
                job.message = error.to_string();
                job.progress_percent = Some(100);
            }
        }
        job.updated_at = now_string();
        upsert_job(&state_for_job, job).await;
    });
    Ok(Json(response_job))
}

async fn list_backups(State(state): State<AppState>) -> Result<Json<Vec<JasuJob>>, AppError> {
    Ok(Json(state.jobs.read().await.values().cloned().collect()))
}

async fn import_backup(
    State(state): State<AppState>,
    Json(request): Json<BackupImportRequest>,
) -> Result<Json<JasuJob>, AppError> {
    let path = PathBuf::from(&request.path);
    let job = if path.exists() {
        JasuJob {
            status: JobStatus::Success,
            progress_percent: Some(100),
            artifact_path: Some(request.path),
            ..new_job("backup", "Backup file registered for restore")
        }
    } else {
        JasuJob {
            status: JobStatus::Failed,
            message: "Backup file path does not exist".to_owned(),
            progress_percent: Some(100),
            ..new_job("backup", "Backup import failed")
        }
    };
    upsert_job(&state, job.clone()).await;
    Ok(Json(job))
}

async fn download_backup(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Response, AppError> {
    let job = state
        .jobs
        .read()
        .await
        .get(&id)
        .cloned()
        .ok_or_else(|| AppError::bad_request("JobNotFound", "Backup job was not found"))?;
    let path = job.artifact_path.ok_or_else(|| {
        AppError::bad_request("BackupUnavailable", "Backup artifact is not ready")
    })?;
    let bytes = tokio::fs::read(&path).await.map_err(anyhow::Error::from)?;
    let filename = PathBuf::from(&path)
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or("jasu-backup.sql")
        .to_owned();

    Ok((
        [
            (header::CONTENT_TYPE, "application/sql; charset=utf-8"),
            (
                header::CONTENT_DISPOSITION,
                &format!("attachment; filename=\"{}\"", filename.replace('"', "")),
            ),
        ],
        bytes,
    )
        .into_response())
}

async fn restore_backup(
    State(state): State<AppState>,
    Path(_id): Path<String>,
    Json(request): Json<BackupRestoreRequest>,
) -> Result<Json<JasuJob>, AppError> {
    if !request.approved {
        return Err(AppError::bad_request(
            "ApprovalRequired",
            "Restore requires explicit approval",
        ));
    }
    let mut job = new_job("restore", "Running psql restore");
    upsert_job(&state, job.clone()).await;
    match run_psql_file(&state, &request.connection_id, &request.path).await {
        Ok(()) => {
            job.status = JobStatus::Success;
            job.message = "Restore completed".to_owned();
        }
        Err(error) => {
            job.status = JobStatus::Failed;
            job.message = error.to_string();
        }
    }
    job.updated_at = now_string();
    upsert_job(&state, job.clone()).await;
    Ok(Json(job))
}

async fn analyze_safe_change(
    Json(request): Json<SafeChangeAnalyzeRequest>,
) -> Result<Json<SafeChangeAnalyzeResponse>, AppError> {
    Ok(Json(classify_safe_change(&request.ddl)))
}

async fn execute_safe_change(
    State(state): State<AppState>,
    Json(request): Json<SafeChangeExecuteRequest>,
) -> Result<Json<JasuJob>, AppError> {
    if !request.approved {
        return Err(AppError::bad_request(
            "ApprovalRequired",
            "Safe change execution requires explicit approval",
        ));
    }
    let analysis = classify_safe_change(&request.ddl);
    if !analysis.can_execute {
        return Err(AppError::bad_request("BlockedSafeChange", analysis.summary));
    }

    let mut job = new_job("safe_change", "Creating backup before DDL");
    upsert_job(&state, job.clone()).await;
    let backup = run_backup_command(
        &state,
        &BackupCreateRequest {
            connection_id: request.connection_id.clone(),
            schema: None,
            table: None,
            tables: None,
        },
    )
    .await;
    if let Err(error) = backup {
        job.status = JobStatus::Failed;
        job.message = format!("Backup failed, DDL was not executed: {error}");
        job.updated_at = now_string();
        upsert_job(&state, job.clone()).await;
        return Ok(Json(job));
    }

    job.message = "Executing approved DDL".to_owned();
    job.updated_at = now_string();
    upsert_job(&state, job.clone()).await;
    let pool = state.pools.pool(&request.connection_id).await?;
    match sqlx::query(&request.ddl).execute(&pool).await {
        Ok(_) => {
            job.status = JobStatus::Success;
            job.message = "Safe change completed after backup".to_owned();
        }
        Err(error) => {
            job.status = JobStatus::Failed;
            job.message = error.to_string();
        }
    }
    job.updated_at = now_string();
    upsert_job(&state, job.clone()).await;
    Ok(Json(job))
}

async fn get_job(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<JasuJob>, AppError> {
    let job = state
        .jobs
        .read()
        .await
        .get(&id)
        .cloned()
        .ok_or_else(|| AppError::bad_request("JobNotFound", "Job was not found"))?;
    Ok(Json(job))
}

async fn schemas(
    State(state): State<AppState>,
    Path(conn): Path<String>,
) -> Result<Json<Vec<SchemaSummary>>, AppError> {
    Ok(Json(state.pools.schemas(&conn).await?))
}

async fn tables(
    State(state): State<AppState>,
    Path(conn): Path<String>,
) -> Result<Json<Vec<TableSummary>>, AppError> {
    Ok(Json(state.pools.tables(&conn, None).await?))
}

async fn tables_for_schema(
    State(state): State<AppState>,
    Path((conn, schema)): Path<(String, String)>,
) -> Result<Json<Vec<TableSummary>>, AppError> {
    Ok(Json(state.pools.tables(&conn, Some(schema)).await?))
}

async fn columns(
    State(state): State<AppState>,
    Path((conn, schema, table)): Path<(String, String, String)>,
) -> Result<Json<Vec<pgvault_api_contract::ColumnSummary>>, AppError> {
    Ok(Json(state.pools.columns(&conn, &schema, &table).await?))
}

async fn indexes(
    State(state): State<AppState>,
    Path((conn, schema, table)): Path<(String, String, String)>,
) -> Result<Json<Vec<IndexSummary>>, AppError> {
    Ok(Json(state.pools.indexes(&conn, &schema, &table).await?))
}

async fn foreign_keys(
    State(state): State<AppState>,
    Path(conn): Path<String>,
) -> Result<Json<Vec<ForeignKeySummary>>, AppError> {
    Ok(Json(state.pools.foreign_keys(&conn).await?))
}

async fn ai_settings(
    State(state): State<AppState>,
) -> Result<Json<Vec<MaskedAiProviderConfig>>, AppError> {
    Ok(Json(state.config.ai_providers().await))
}

async fn save_ai_settings(
    State(state): State<AppState>,
    Json(providers): Json<Vec<AiProviderConfig>>,
) -> Result<Json<Vec<MaskedAiProviderConfig>>, AppError> {
    Ok(Json(state.config.save_ai_providers(providers).await?))
}

async fn test_ai_settings(
    State(state): State<AppState>,
    Json(provider): Json<AiProviderConfig>,
) -> Result<Json<AiTestResponse>, AppError> {
    let provider = if provider
        .api_key
        .as_deref()
        .unwrap_or_default()
        .trim()
        .is_empty()
        && !provider.id.trim().is_empty()
    {
        state.config.provider(Some(&provider.id)).await?
    } else {
        provider
    };
    Ok(Json(ai::test_provider(&provider).await))
}

async fn saved_connections(
    State(state): State<AppState>,
) -> Result<Json<Vec<MaskedConnectionConfig>>, AppError> {
    Ok(Json(state.config.connections().await))
}

async fn save_connection(
    State(state): State<AppState>,
    Json(config): Json<ConnectionConfig>,
) -> Result<Json<MaskedConnectionConfig>, AppError> {
    Ok(Json(state.config.save_connection(config).await?))
}

async fn connect_saved_connection(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<pgvault_api_contract::ConnectionResult>, AppError> {
    let saved = state.config.saved_connection(&id).await?;
    Ok(Json(state.pools.connect(saved.config).await?))
}

async fn ai_query(
    State(state): State<AppState>,
    Json(request): Json<AiSqlRequest>,
) -> Result<Json<AiSqlResponse>, AppError> {
    let provider = state
        .config
        .provider(request.provider_id.as_deref())
        .await?;
    let mut response = ai::generate_sql(&provider, &request).await?;
    sql_guard::validate_readonly_sql(&response.sql)
        .map_err(|message| AppError::bad_request("UnsafeAiSql", message))?;
    if let Ok(plan) = state
        .pools
        .explain_query(&request.connection_id, &response.sql)
        .await
    {
        response.estimated_cost = extract_total_cost(&plan);
        response.uses_indexes = Some(plan.to_string().to_lowercase().contains("index"));
        response.raw_plan = Some(plan);
    }
    Ok(Json(response))
}

async fn execute_ai_query(
    State(state): State<AppState>,
    Json(request): Json<AiSqlRequest>,
) -> Result<Json<QueryResult>, AppError> {
    let provider = state
        .config
        .provider(request.provider_id.as_deref())
        .await?;
    let response = ai::generate_sql(&provider, &request).await?;
    sql_guard::validate_readonly_sql(&response.sql)
        .map_err(|message| AppError::bad_request("UnsafeAiSql", message))?;
    Ok(Json(
        state
            .pools
            .execute_readonly_query(QueryRequest {
                connection_id: request.connection_id,
                sql: response.sql,
                query_id: None,
                limit: Some(1000),
                offset: Some(0),
            })
            .await?,
    ))
}

async fn ai_improvement_plan(
    State(state): State<AppState>,
    Json(request): Json<AiImprovementPlanRequest>,
) -> Result<Json<AiImprovementPlanResponse>, AppError> {
    let provider = state
        .config
        .provider(request.provider_id.as_deref())
        .await?;
    let response = ai::plan_improvements(&provider, &request).await?;
    for sql in &response.diagnostic_sql {
        sql_guard::validate_readonly_sql(sql)
            .map_err(|message| AppError::bad_request("UnsafeDiagnosticSql", message))?;
    }
    for sql in &response.improvement_sql {
        sql_guard::validate_improvement_sql(sql)
            .map_err(|message| AppError::bad_request("UnsafeImprovementSql", message))?;
    }
    Ok(Json(response))
}

async fn apply_ai_improvements(
    State(state): State<AppState>,
    Json(request): Json<AiApplyImprovementRequest>,
) -> Result<Json<AiApplyImprovementResponse>, AppError> {
    if !request.approved {
        return Err(AppError::bad_request(
            "ApprovalRequired",
            "AI improvements require explicit approval",
        ));
    }
    for sql in &request.improvement_sql {
        sql_guard::validate_improvement_sql(sql)
            .map_err(|message| AppError::bad_request("UnsafeImprovementSql", message))?;
    }
    let pool = state.pools.pool(&request.connection_id).await?;
    let mut executed = Vec::new();
    for sql in &request.improvement_sql {
        sqlx::query(sql).execute(&pool).await?;
        executed.push(sql.clone());
    }
    Ok(Json(AiApplyImprovementResponse {
        executed,
        rollback_sql: request.rollback_sql,
    }))
}

fn ensure_insertable_table(tables: &[TableSummary], table: &str) -> Result<(), AppError> {
    let Some(summary) = tables.iter().find(|item| item.name == table) else {
        return Err(AppError::bad_request(
            "TableNotFound",
            "Table was not found",
        ));
    };
    if !matches!(summary.kind, TableKind::Table) {
        return Err(AppError::bad_request(
            "UnsupportedInsertTarget",
            "Quick insert only supports regular tables",
        ));
    }
    Ok(())
}

fn build_insert_preview(
    schema: &str,
    table: &str,
    values: &BTreeMap<String, InsertCellInput>,
    columns: &[ColumnSummary],
) -> Result<InsertRowPreviewResponse, AppError> {
    let table_name = pgvault_core::sql::qualified_name(schema, table)?;
    let mut selected_columns = Vec::new();
    let mut selected_values = Vec::new();
    let mut omitted_columns = Vec::new();

    for column in columns {
        match values.get(&column.name) {
            Some(input) => match input.mode {
                InsertCellMode::Default => {
                    selected_columns.push(pgvault_core::sql::quote_ident(&column.name)?);
                    selected_values.push("DEFAULT".to_owned());
                }
                InsertCellMode::Null => {
                    selected_columns.push(pgvault_core::sql::quote_ident(&column.name)?);
                    selected_values.push("NULL".to_owned());
                }
                InsertCellMode::Value => {
                    let raw = input.value.clone().unwrap_or_default();
                    if raw.is_empty() && column.default_value.is_some() {
                        omitted_columns.push(column.name.clone());
                    } else {
                        selected_columns.push(pgvault_core::sql::quote_ident(&column.name)?);
                        selected_values.push(sql_literal(&raw));
                    }
                }
            },
            None => omitted_columns.push(column.name.clone()),
        }
    }

    if selected_columns.is_empty() {
        return Ok(InsertRowPreviewResponse {
            sql_preview: format!("insert into {table_name} default values;"),
            columns: Vec::new(),
            omitted_columns,
        });
    }

    Ok(InsertRowPreviewResponse {
        sql_preview: format!(
            "insert into {table_name} ({})\nvalues ({});",
            selected_columns.join(", "),
            selected_values.join(", ")
        ),
        columns: selected_columns,
        omitted_columns,
    })
}

fn build_insert_execution_sql(
    schema: &str,
    table: &str,
    values: &BTreeMap<String, InsertCellInput>,
    columns: &[ColumnSummary],
) -> Result<(String, Vec<String>), AppError> {
    let table_name = pgvault_core::sql::qualified_name(schema, table)?;
    let mut selected_columns = Vec::new();
    let mut selected_values = Vec::new();
    let mut binds = Vec::new();

    for column in columns {
        let Some(input) = values.get(&column.name) else {
            continue;
        };
        match input.mode {
            InsertCellMode::Default => {
                selected_columns.push(pgvault_core::sql::quote_ident(&column.name)?);
                selected_values.push("DEFAULT".to_owned());
            }
            InsertCellMode::Null => {
                selected_columns.push(pgvault_core::sql::quote_ident(&column.name)?);
                selected_values.push("NULL".to_owned());
            }
            InsertCellMode::Value => {
                let raw = input.value.clone().unwrap_or_default();
                if raw.is_empty() && column.default_value.is_some() {
                    continue;
                }
                binds.push(raw);
                selected_columns.push(pgvault_core::sql::quote_ident(&column.name)?);
                selected_values.push(format!("${}::{}", binds.len(), column.type_name));
            }
        }
    }

    if selected_columns.is_empty() {
        return Ok((format!("insert into {table_name} default values"), binds));
    }

    Ok((
        format!(
            "insert into {table_name} ({}) values ({})",
            selected_columns.join(", "),
            selected_values.join(", ")
        ),
        binds,
    ))
}

fn sql_literal(value: &str) -> String {
    format!("'{}'", value.replace('\'', "''"))
}

fn collect_plan_warnings(
    value: &serde_json::Value,
    warnings: &mut Vec<String>,
    suggestions: &mut Vec<String>,
    suggested_indexes: &mut Vec<String>,
) {
    match value {
        serde_json::Value::Object(map) => {
            if let Some(node_type) = map.get("Node Type").and_then(|item| item.as_str()) {
                if node_type == "Seq Scan" {
                    let relation = map
                        .get("Relation Name")
                        .and_then(|item| item.as_str())
                        .unwrap_or("table");
                    warnings.push(format!("Sequential scan detected on {relation}"));
                    if let Some(filter) = map.get("Filter").and_then(|item| item.as_str()) {
                        suggestions.push(format!(
                            "Review filter `{filter}`; an index may be missing or not selective enough"
                        ));
                        suggested_indexes.push(format!(
                            "-- Review columns in this predicate before running\ncreate index concurrently on {relation} (/* predicate columns */);"
                        ));
                    }
                }
                if node_type.contains("Sort") {
                    suggestions.push(
                        "Sort node detected; verify ORDER BY columns and available indexes"
                            .to_owned(),
                    );
                }
            }
            for child in map.values() {
                collect_plan_warnings(child, warnings, suggestions, suggested_indexes);
            }
        }
        serde_json::Value::Array(items) => {
            for item in items {
                collect_plan_warnings(item, warnings, suggestions, suggested_indexes);
            }
        }
        _ => {}
    }
}

fn extract_number(value: &serde_json::Value, key: &str) -> Option<f64> {
    match value {
        serde_json::Value::Object(map) => map
            .get(key)
            .and_then(|item| item.as_f64())
            .or_else(|| map.values().find_map(|item| extract_number(item, key))),
        serde_json::Value::Array(items) => items.iter().find_map(|item| extract_number(item, key)),
        _ => None,
    }
}

fn classify_safe_change(ddl: &str) -> SafeChangeAnalyzeResponse {
    let normalized = ddl
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase();
    if ddl.trim().is_empty() {
        return SafeChangeAnalyzeResponse {
            risk: SafeChangeRisk::Blocked,
            summary: "DDL is empty".to_owned(),
            requires_backup: true,
            can_execute: false,
            recommended_steps: Vec::new(),
            warnings: vec!["Paste a single PostgreSQL DDL statement before analyzing".to_owned()],
        };
    }
    if normalized.contains("drop database")
        || normalized.contains("drop schema")
        || normalized.starts_with("truncate")
    {
        return SafeChangeAnalyzeResponse {
            risk: SafeChangeRisk::Blocked,
            summary:
                "Destructive database/schema/truncate changes are blocked in Safe Change Center"
                    .to_owned(),
            requires_backup: true,
            can_execute: false,
            recommended_steps: vec![
                "Use an explicit manual workflow outside Safe Change Center".to_owned()
            ],
            warnings: vec!["This operation can permanently remove data".to_owned()],
        };
    }

    let mut warnings = Vec::new();
    let mut recommended_steps = vec!["Create a pg_dump backup before execution".to_owned()];
    let (risk, summary) = if normalized.starts_with("create index")
        && !normalized.contains("concurrently")
    {
        warnings.push("CREATE INDEX without CONCURRENTLY can block writes".to_owned());
        recommended_steps.push("Rewrite as CREATE INDEX CONCURRENTLY when possible".to_owned());
        (
            SafeChangeRisk::Medium,
            "Index creation should use CONCURRENTLY for large production tables".to_owned(),
        )
    } else if normalized.contains("create index concurrently") {
        recommended_steps.push(
            "Run outside a transaction; PostgreSQL handles concurrent build phases".to_owned(),
        );
        (
            SafeChangeRisk::Low,
            "Concurrent index creation is the preferred low-lock path".to_owned(),
        )
    } else if normalized.contains("add constraint") && !normalized.contains("not valid") {
        warnings.push(
            "Adding a constraint without NOT VALID may scan and lock existing rows".to_owned(),
        );
        recommended_steps
            .push("Use ADD CONSTRAINT ... NOT VALID, then VALIDATE CONSTRAINT".to_owned());
        (
            SafeChangeRisk::High,
            "Constraint validation may be safer as a two-phase migration".to_owned(),
        )
    } else if normalized.starts_with("alter table") {
        warnings.push(
            "Some ALTER TABLE forms rewrite the whole table or take ACCESS EXCLUSIVE locks"
                .to_owned(),
        );
        recommended_steps.push(
            "Prefer nullable column add, batched backfill, then constraint validation".to_owned(),
        );
        (
            SafeChangeRisk::High,
            "ALTER TABLE requires careful review on very large tables".to_owned(),
        )
    } else {
        (
            SafeChangeRisk::Medium,
            "DDL will run only after backup and explicit approval".to_owned(),
        )
    };

    SafeChangeAnalyzeResponse {
        risk,
        summary,
        requires_backup: true,
        can_execute: true,
        recommended_steps,
        warnings,
    }
}

fn new_job(kind: &str, message: &str) -> JasuJob {
    let now = now_string();
    JasuJob {
        id: uuid::Uuid::new_v4().to_string(),
        kind: kind.to_owned(),
        status: JobStatus::Running,
        message: message.to_owned(),
        created_at: now.clone(),
        updated_at: now,
        progress_percent: Some(0),
        artifact_path: None,
    }
}

fn backup_scope_message(request: &BackupCreateRequest) -> String {
    if let Some(tables) = selected_backup_tables(request) {
        return match tables.len() {
            0 => "Running pg_dump backup for the full database".to_owned(),
            1 => format!(
                "Running pg_dump backup for {}.{}",
                tables[0].schema, tables[0].table
            ),
            count => format!("Running pg_dump backup for {count} selected tables"),
        };
    }
    match (&request.schema, &request.table) {
        (Some(schema), Some(table)) => format!("Running pg_dump backup for {schema}.{table}"),
        (Some(schema), None) => format!("Running pg_dump backup for schema {schema}"),
        _ => "Running pg_dump backup for the full database".to_owned(),
    }
}

fn selected_backup_tables(
    request: &BackupCreateRequest,
) -> Option<&[pgvault_api_contract::BackupTableSelection]> {
    request
        .tables
        .as_deref()
        .filter(|tables| !tables.is_empty())
}

async fn upsert_job(state: &AppState, job: JasuJob) {
    state.jobs.write().await.insert(job.id.clone(), job);
}

fn now_string() -> String {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_secs().to_string())
        .unwrap_or_else(|_| "0".to_owned())
}

async fn run_backup_command(
    state: &AppState,
    request: &BackupCreateRequest,
) -> anyhow::Result<String> {
    let runtime = state.pools.runtime_config(&request.connection_id).await?;
    let backup_dir = state.data_dir.join("backups");
    tokio::fs::create_dir_all(&backup_dir).await?;
    let suffix = if let Some(tables) = selected_backup_tables(request) {
        match tables {
            [table] => format!("{}.{}", table.schema, table.table),
            tables => format!("{}-tables", tables.len()),
        }
    } else {
        match (&request.schema, &request.table) {
            (Some(schema), Some(table)) => format!("{schema}.{table}"),
            (Some(schema), None) => schema.clone(),
            _ => runtime.config.database.clone(),
        }
    };
    let path = backup_dir.join(format!("jasu-{}-{suffix}.sql", now_string()));
    let file = File::create(&path)?;
    let mut command = Command::new("pg_dump");
    append_pg_command_args(&mut command, &runtime, false);
    if let Some(tables) = selected_backup_tables(request) {
        for table in tables {
            command.arg(format!(
                "--table={}",
                pgvault_core::sql::qualified_name(&table.schema, &table.table)?
            ));
        }
    } else {
        if let Some(schema) = &request.schema {
            command.arg("--schema").arg(schema);
        }
        if let (Some(schema), Some(table)) = (&request.schema, &request.table) {
            command.arg(format!(
                "--table={}",
                pgvault_core::sql::qualified_name(schema, table)?
            ));
        }
    }
    command.stdout(Stdio::from(file));
    let output = command.output().await?;
    if !output.status.success() {
        anyhow::bail!(
            "pg_dump failed: {}",
            String::from_utf8_lossy(&output.stderr).trim()
        );
    }
    Ok(path.to_string_lossy().to_string())
}

async fn run_psql_file(state: &AppState, connection_id: &str, path: &str) -> anyhow::Result<()> {
    let runtime = state.pools.runtime_config(connection_id).await?;
    let mut command = Command::new("psql");
    append_pg_command_args(&mut command, &runtime, true);
    command.arg("--file").arg(path);
    let output = command.output().await?;
    if !output.status.success() {
        anyhow::bail!(
            "psql restore failed: {}",
            String::from_utf8_lossy(&output.stderr).trim()
        );
    }
    Ok(())
}

fn append_pg_command_args(
    command: &mut Command,
    runtime: &pgvault_core::pool::RuntimeConnectionConfig,
    quiet: bool,
) {
    if let Some(connection_string) = runtime.config.connection_string.as_deref() {
        command.arg("--dbname").arg(connection_string);
    } else {
        command
            .arg("--host")
            .arg(&runtime.host)
            .arg("--port")
            .arg(runtime.port.to_string())
            .arg("--username")
            .arg(&runtime.config.user)
            .arg("--dbname")
            .arg(&runtime.config.database);
    }
    if quiet {
        command.arg("--quiet");
    }
    if let Some(password) = runtime.config.password.as_deref() {
        command.env("PGPASSWORD", password);
    }
}

fn validate_sql(sql: &str) -> Result<(), AppError> {
    if sql.trim().is_empty() {
        return Err(AppError::bad_request("EmptySql", "SQL cannot be empty"));
    }
    Ok(())
}

fn unauthorized() -> (StatusCode, Json<ApiErrorResponse>) {
    (
        StatusCode::UNAUTHORIZED,
        Json(ApiErrorResponse {
            error: ApiError {
                code: "Unauthorized".to_owned(),
                message: "A valid bearer token is required".to_owned(),
                details: None,
                request_id: None,
            },
        }),
    )
}

struct AppError {
    status: StatusCode,
    code: &'static str,
    message: String,
}

impl AppError {
    fn bad_request(code: &'static str, message: impl Into<String>) -> Self {
        Self {
            status: StatusCode::BAD_REQUEST,
            code,
            message: message.into(),
        }
    }
}

impl From<CoreError> for AppError {
    fn from(error: CoreError) -> Self {
        let (status, code) = match &error {
            CoreError::ConnectionNotFound(_) | CoreError::QueryNotFound(_) => {
                (StatusCode::NOT_FOUND, "NotFound")
            }
            CoreError::InvalidIdentifier(_) => (StatusCode::BAD_REQUEST, "InvalidIdentifier"),
            CoreError::InvalidConnectionConfig(_) => {
                (StatusCode::BAD_REQUEST, "InvalidConnectionConfig")
            }
            CoreError::Ssh(_) => (StatusCode::BAD_REQUEST, "SshTunnelError"),
            CoreError::Sqlx(_) => (StatusCode::BAD_REQUEST, "PostgresError"),
        };

        Self {
            status,
            code,
            message: error.to_string(),
        }
    }
}

impl From<anyhow::Error> for AppError {
    fn from(error: anyhow::Error) -> Self {
        Self {
            status: StatusCode::BAD_REQUEST,
            code: "BadRequest",
            message: error.to_string(),
        }
    }
}

impl From<sqlx::Error> for AppError {
    fn from(error: sqlx::Error) -> Self {
        Self {
            status: StatusCode::BAD_REQUEST,
            code: "PostgresError",
            message: error.to_string(),
        }
    }
}

fn extract_total_cost(plan: &serde_json::Value) -> Option<f64> {
    plan.pointer("/0/Plan/Total Cost")
        .and_then(|value| value.as_f64())
        .or_else(|| {
            plan.as_array()
                .and_then(|items| items.first())
                .and_then(|item| item.get("Plan"))
                .and_then(|item| item.get("Total Cost"))
                .and_then(|value| value.as_f64())
        })
}

impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        (
            self.status,
            Json(ApiErrorResponse {
                error: ApiError {
                    code: self.code.to_owned(),
                    message: self.message,
                    details: None,
                    request_id: None,
                },
            }),
        )
            .into_response()
    }
}
