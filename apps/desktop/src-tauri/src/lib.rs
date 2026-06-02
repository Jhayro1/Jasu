use pgvault_api_contract::{
    ColumnSummary, ConnectionConfig, ConnectionResult, ForeignKeySummary, IndexSummary,
    LatencyResponse, QueryRequest, QueryResult, SchemaSummary, TableSummary,
};
use pgvault_core::PoolRegistry;
use tauri::State;

#[tauri::command]
async fn connect(
    registry: State<'_, PoolRegistry>,
    config: ConnectionConfig,
) -> Result<ConnectionResult, String> {
    registry
        .connect(config)
        .await
        .map_err(|error| error.to_string())
}

#[tauri::command]
async fn disconnect(
    registry: State<'_, PoolRegistry>,
    connection_id: String,
) -> Result<(), String> {
    registry
        .disconnect(&connection_id)
        .await
        .map_err(|error| error.to_string())
}

#[tauri::command]
async fn ping(
    registry: State<'_, PoolRegistry>,
    connection_id: String,
) -> Result<LatencyResponse, String> {
    registry
        .ping(&connection_id)
        .await
        .map_err(|error| error.to_string())
}

#[tauri::command]
async fn execute_query(
    registry: State<'_, PoolRegistry>,
    request: QueryRequest,
) -> Result<QueryResult, String> {
    registry
        .execute_query(request)
        .await
        .map_err(|error| error.to_string())
}

#[tauri::command]
async fn cancel_query(registry: State<'_, PoolRegistry>, query_id: String) -> Result<(), String> {
    registry
        .cancel_query(&query_id)
        .await
        .map_err(|error| error.to_string())
}

#[tauri::command]
async fn get_schemas(
    registry: State<'_, PoolRegistry>,
    connection_id: String,
) -> Result<Vec<SchemaSummary>, String> {
    registry
        .schemas(&connection_id)
        .await
        .map_err(|error| error.to_string())
}

#[tauri::command]
async fn get_tables(
    registry: State<'_, PoolRegistry>,
    connection_id: String,
    schema: Option<String>,
) -> Result<Vec<TableSummary>, String> {
    registry
        .tables(&connection_id, schema)
        .await
        .map_err(|error| error.to_string())
}

#[tauri::command]
async fn get_columns(
    registry: State<'_, PoolRegistry>,
    connection_id: String,
    schema: String,
    table: String,
) -> Result<Vec<ColumnSummary>, String> {
    registry
        .columns(&connection_id, &schema, &table)
        .await
        .map_err(|error| error.to_string())
}

#[tauri::command]
async fn get_indexes(
    registry: State<'_, PoolRegistry>,
    connection_id: String,
    schema: String,
    table: String,
) -> Result<Vec<IndexSummary>, String> {
    registry
        .indexes(&connection_id, &schema, &table)
        .await
        .map_err(|error| error.to_string())
}

#[tauri::command]
async fn get_foreign_keys(
    registry: State<'_, PoolRegistry>,
    connection_id: String,
) -> Result<Vec<ForeignKeySummary>, String> {
    registry
        .foreign_keys(&connection_id)
        .await
        .map_err(|error| error.to_string())
}

pub fn run() {
    tracing_subscriber::fmt().with_target(false).init();

    tauri::Builder::default()
        .manage(PoolRegistry::new())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(tauri_plugin_sql::Builder::default().build())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            connect,
            disconnect,
            ping,
            execute_query,
            cancel_query,
            get_schemas,
            get_tables,
            get_columns,
            get_indexes,
            get_foreign_keys
        ])
        .run(tauri::generate_context!())
        .expect("error while running Jasu");
}
