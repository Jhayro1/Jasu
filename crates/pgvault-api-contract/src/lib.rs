use serde::{Deserialize, Serialize};
use serde_json::Value;
use utoipa::ToSchema;

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionConfig {
    pub name: Option<String>,
    pub host: String,
    pub port: u16,
    pub database: String,
    pub user: String,
    #[schema(value_type = Option<String>)]
    pub password: Option<String>,
    pub ssl_mode: SslMode,
    pub connection_string: Option<String>,
    pub ssh: Option<SshTunnelConfig>,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct SshTunnelConfig {
    pub host: String,
    pub port: u16,
    pub user: String,
    pub auth_method: SshAuthMethod,
    #[schema(value_type = Option<String>)]
    pub password: Option<String>,
    #[schema(value_type = Option<String>)]
    pub private_key: Option<String>,
    #[schema(value_type = Option<String>)]
    pub passphrase: Option<String>,
    pub host_key_fingerprint: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum SshAuthMethod {
    Password,
    PrivateKey,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct SavedConnectionConfig {
    pub id: String,
    pub name: String,
    pub config: ConnectionConfig,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct MaskedConnectionConfig {
    pub id: String,
    pub name: String,
    pub host: String,
    pub port: u16,
    pub database: String,
    pub user: String,
    pub ssl_mode: SslMode,
    pub has_password: bool,
    pub has_connection_string: bool,
    pub ssh_host: Option<String>,
    pub ssh_port: Option<u16>,
    pub ssh_user: Option<String>,
    pub ssh_auth_method: Option<SshAuthMethod>,
    pub ssh_host_key_fingerprint: Option<String>,
    pub has_ssh_password: bool,
    pub has_ssh_private_key: bool,
    pub has_ssh_passphrase: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "kebab-case")]
pub enum SslMode {
    Disable,
    Prefer,
    Require,
    VerifyCa,
    VerifyFull,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionResult {
    pub connection_id: String,
    pub name: String,
    pub status: ConnectionStatus,
    pub latency_ms: u128,
    pub postgres_version: Option<String>,
    pub ssh_host_key_fingerprint: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum ConnectionStatus {
    Connected,
    Connecting,
    Disconnected,
    Error,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct QueryRequest {
    pub connection_id: String,
    pub sql: String,
    pub query_id: Option<String>,
    pub limit: Option<i64>,
    pub offset: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum InsertCellMode {
    Value,
    Null,
    Default,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct InsertCellInput {
    pub mode: InsertCellMode,
    pub value: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct InsertRowPreviewRequest {
    pub connection_id: String,
    pub schema: String,
    pub table: String,
    pub values: std::collections::BTreeMap<String, InsertCellInput>,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct InsertRowPreviewResponse {
    pub sql_preview: String,
    pub columns: Vec<String>,
    pub omitted_columns: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct InsertRowRequest {
    pub connection_id: String,
    pub schema: String,
    pub table: String,
    pub values: std::collections::BTreeMap<String, InsertCellInput>,
    pub approved: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct MutationResult {
    pub affected_rows: u64,
    pub elapsed_ms: u128,
    pub notices: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct DatabaseMetrics {
    pub database_size: String,
    pub active_connections: i64,
    pub idle_connections: i64,
    pub waiting_queries: i64,
    pub long_running_queries: i64,
    pub cache_hit_ratio: Option<f64>,
    pub commits: i64,
    pub rollbacks: i64,
    pub deadlocks: i64,
    pub temp_bytes: String,
    pub pool_size: Option<u32>,
    pub pool_idle: Option<usize>,
    pub top_tables: Vec<DatabaseMetricTable>,
    pub unused_indexes: Vec<DatabaseMetricIndex>,
    pub locks: Vec<DatabaseLockSummary>,
    pub unavailable: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct DatabaseMetricTable {
    pub schema: String,
    pub table: String,
    pub size: String,
    pub estimated_rows: i64,
    pub seq_scans: i64,
    pub index_scans: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct DatabaseMetricIndex {
    pub schema: String,
    pub table: String,
    pub index: String,
    pub scans: i64,
    pub size: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct DatabaseLockSummary {
    pub mode: String,
    pub granted: bool,
    pub count: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct SlowQueryAnalyzeRequest {
    pub connection_id: String,
    pub sql: String,
    pub analyze: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum SlowQueryScore {
    Fast,
    Watch,
    Slow,
    Critical,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct SlowQueryAnalyzeResponse {
    pub score: SlowQueryScore,
    pub estimated_cost: Option<f64>,
    pub execution_time_ms: Option<f64>,
    pub planning_time_ms: Option<f64>,
    pub warnings: Vec<String>,
    pub suggestions: Vec<String>,
    pub suggested_indexes: Vec<String>,
    pub plan: Value,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum JobStatus {
    Pending,
    Running,
    Success,
    Failed,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct JasuJob {
    pub id: String,
    pub kind: String,
    pub status: JobStatus,
    pub message: String,
    pub created_at: String,
    pub updated_at: String,
    pub progress_percent: Option<u8>,
    pub artifact_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct BackupTableSelection {
    pub schema: String,
    pub table: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct BackupCreateRequest {
    pub connection_id: String,
    pub schema: Option<String>,
    pub table: Option<String>,
    pub tables: Option<Vec<BackupTableSelection>>,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct BackupImportRequest {
    pub connection_id: String,
    pub path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct BackupRestoreRequest {
    pub connection_id: String,
    pub path: String,
    pub approved: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum SafeChangeRisk {
    Low,
    Medium,
    High,
    Blocked,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct SafeChangeAnalyzeRequest {
    pub connection_id: String,
    pub ddl: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct SafeChangeAnalyzeResponse {
    pub risk: SafeChangeRisk,
    pub summary: String,
    pub requires_backup: bool,
    pub can_execute: bool,
    pub recommended_steps: Vec<String>,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct SafeChangeExecuteRequest {
    pub connection_id: String,
    pub ddl: String,
    pub approved: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct QueryResult {
    pub query_id: String,
    pub columns: Vec<QueryColumn>,
    pub rows: Vec<Vec<CellValue>>,
    pub row_count: usize,
    pub affected_rows: Option<u64>,
    pub elapsed_ms: u128,
    pub notices: Vec<String>,
    pub truncated: bool,
    pub page_info: PageInfo,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct QueryColumn {
    pub name: String,
    pub type_name: String,
    pub type_oid: Option<u32>,
    pub nullable: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct PageInfo {
    pub limit: i64,
    pub offset: i64,
    pub has_more: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum CellValue {
    Null,
    Bool {
        value: bool,
    },
    Int {
        value: i32,
    },
    Bigint {
        value: String,
    },
    Numeric {
        value: String,
    },
    Float {
        value: f64,
    },
    Text {
        value: String,
    },
    Bytes {
        value: String,
        byte_length: usize,
    },
    Date {
        value: String,
    },
    Timestamp {
        value: String,
        timezone: Option<String>,
    },
    Json {
        value: Value,
    },
    Array {
        value: Vec<CellValue>,
    },
    Record {
        value: Value,
    },
    Unsupported {
        type_name: String,
        value: String,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct SchemaSummary {
    pub name: String,
    pub owner: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct TableSummary {
    pub schema: String,
    pub name: String,
    pub kind: TableKind,
    pub estimated_rows: i64,
    pub total_size: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum TableKind {
    Table,
    View,
    MaterializedView,
    ForeignTable,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ColumnSummary {
    pub schema: String,
    pub table: String,
    pub name: String,
    pub ordinal: i32,
    pub type_name: String,
    pub nullable: bool,
    pub default_value: Option<String>,
    pub is_primary_key: bool,
    pub is_foreign_key: bool,
    pub is_unique: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ForeignKeySummary {
    pub name: String,
    pub from_schema: String,
    pub from_table: String,
    pub from_column: String,
    pub to_schema: String,
    pub to_table: String,
    pub to_column: String,
    pub update_rule: String,
    pub delete_rule: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct IndexSummary {
    pub schema: String,
    pub table: String,
    pub name: String,
    pub columns: Vec<String>,
    pub index_type: String,
    pub is_unique: bool,
    pub is_primary: bool,
    pub definition: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum AiProviderKind {
    OpenAi,
    Anthropic,
    OpenAiCompatible,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct AiProviderConfig {
    pub id: String,
    pub name: String,
    pub kind: AiProviderKind,
    pub model: String,
    pub base_url: Option<String>,
    #[schema(value_type = Option<String>)]
    pub api_key: Option<String>,
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct MaskedAiProviderConfig {
    pub id: String,
    pub name: String,
    pub kind: AiProviderKind,
    pub model: String,
    pub base_url: Option<String>,
    pub has_api_key: bool,
    pub api_key_preview: Option<String>,
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct AiSchemaContext {
    pub schemas: Vec<SchemaSummary>,
    pub tables: Vec<TableSummary>,
    pub columns: Vec<ColumnSummary>,
    pub foreign_keys: Vec<ForeignKeySummary>,
    pub indexes: Vec<IndexSummary>,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct AiSqlRequest {
    pub connection_id: String,
    pub provider_id: Option<String>,
    pub prompt: String,
    pub context: AiSchemaContext,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct AiSqlResponse {
    pub sql: String,
    pub explanation: String,
    pub warnings: Vec<String>,
    pub estimated_cost: Option<f64>,
    pub uses_indexes: Option<bool>,
    pub raw_plan: Option<Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct AiImprovementPlanRequest {
    pub connection_id: String,
    pub provider_id: Option<String>,
    pub prompt: String,
    pub context: AiSchemaContext,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct AiImprovementPlanResponse {
    pub summary: String,
    pub rationale: Vec<String>,
    pub diagnostic_sql: Vec<String>,
    pub improvement_sql: Vec<String>,
    pub rollback_sql: Vec<String>,
    pub risks: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct AiApplyImprovementRequest {
    pub connection_id: String,
    pub approved: bool,
    pub improvement_sql: Vec<String>,
    pub rollback_sql: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct AiApplyImprovementResponse {
    pub executed: Vec<String>,
    pub rollback_sql: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct AiTestResponse {
    pub ok: bool,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct LatencyResponse {
    #[serde(rename = "latencyMs")]
    pub latency_ms: u128,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct ApiErrorResponse {
    pub error: ApiError,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ApiError {
    pub code: String,
    pub message: String,
    pub details: Option<Value>,
    pub request_id: Option<String>,
}
