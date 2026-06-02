use std::time::Instant;

use pgvault_api_contract::{CellValue, PageInfo, QueryColumn, QueryRequest, QueryResult};
use serde_json::Value;
use sqlx::{Column, Row, TypeInfo, ValueRef};
use uuid::Uuid;

use crate::{CoreResult, PoolRegistry};

impl PoolRegistry {
    pub async fn execute_query(&self, request: QueryRequest) -> CoreResult<QueryResult> {
        let pool = self.pool(&request.connection_id).await?;
        let query_id = request
            .query_id
            .clone()
            .unwrap_or_else(|| Uuid::new_v4().to_string());
        let started = Instant::now();
        let mut connection = pool.acquire().await?;
        let backend_pid = sqlx::query_scalar::<_, i32>("select pg_backend_pid()")
            .fetch_one(&mut *connection)
            .await?;

        self.track_query(query_id.clone(), backend_pid).await;
        let execution_sql = apply_select_limit(&request.sql, request.limit, request.offset);
        let query_result = sqlx::query(&execution_sql)
            .fetch_all(&mut *connection)
            .await;
        self.untrack_query(&query_id).await;

        let rows = query_result?;
        let columns = rows
            .first()
            .map(|row| {
                row.columns()
                    .iter()
                    .map(|column| QueryColumn {
                        name: column.name().to_owned(),
                        type_name: column.type_info().name().to_owned(),
                        type_oid: None,
                        nullable: None,
                    })
                    .collect::<Vec<_>>()
            })
            .unwrap_or_default();

        let mut encoded_rows = Vec::with_capacity(rows.len());
        for row in &rows {
            let mut encoded = Vec::with_capacity(row.len());
            for index in 0..row.len() {
                let type_name = row.columns()[index].type_info().name().to_owned();
                encoded.push(encode_cell(row, index, &type_name));
            }
            encoded_rows.push(encoded);
        }

        Ok(QueryResult {
            query_id,
            columns,
            row_count: encoded_rows.len(),
            affected_rows: None,
            elapsed_ms: started.elapsed().as_millis(),
            notices: Vec::new(),
            truncated: false,
            page_info: PageInfo {
                limit: request.limit.unwrap_or(encoded_rows.len() as i64),
                offset: request.offset.unwrap_or(0),
                has_more: false,
            },
            rows: encoded_rows,
        })
    }

    pub async fn execute_readonly_query(&self, request: QueryRequest) -> CoreResult<QueryResult> {
        let pool = self.pool(&request.connection_id).await?;
        let query_id = request
            .query_id
            .clone()
            .unwrap_or_else(|| Uuid::new_v4().to_string());
        let started = Instant::now();
        let mut connection = pool.acquire().await?;
        let backend_pid = sqlx::query_scalar::<_, i32>("select pg_backend_pid()")
            .fetch_one(&mut *connection)
            .await?;

        self.track_query(query_id.clone(), backend_pid).await;
        sqlx::query("begin read only")
            .execute(&mut *connection)
            .await?;
        sqlx::query("set local statement_timeout = '30s'")
            .execute(&mut *connection)
            .await?;
        let execution_sql = apply_select_limit(&request.sql, request.limit, request.offset);
        let query_result = sqlx::query(&execution_sql)
            .fetch_all(&mut *connection)
            .await;
        let _ = sqlx::query("rollback").execute(&mut *connection).await;
        self.untrack_query(&query_id).await;

        rows_to_query_result(
            query_id,
            started,
            request.limit,
            request.offset,
            query_result?,
        )
    }

    pub async fn explain_query(&self, connection_id: &str, sql: &str) -> CoreResult<Value> {
        let pool = self.pool(connection_id).await?;
        let explain_sql = format!("explain (format json) {sql}");
        let value = sqlx::query_scalar::<_, Value>(&explain_sql)
            .fetch_one(&pool)
            .await?;
        Ok(value)
    }
}

fn apply_select_limit(sql: &str, limit: Option<i64>, offset: Option<i64>) -> String {
    let Some(limit) = limit else {
        return sql.to_owned();
    };
    if limit <= 0 {
        return sql.to_owned();
    }

    let trimmed = sql.trim().trim_end_matches(';').trim();
    let lower = trimmed.to_ascii_lowercase();
    let is_read_query = lower.starts_with("select ") || lower.starts_with("with ");
    if !is_read_query || trimmed.contains(';') {
        return sql.to_owned();
    }

    let offset = offset.unwrap_or(0).max(0);
    format!("select * from ({trimmed}) as jasu_limited_query limit {limit} offset {offset}")
}

fn rows_to_query_result(
    query_id: String,
    started: Instant,
    limit: Option<i64>,
    offset: Option<i64>,
    rows: Vec<sqlx::postgres::PgRow>,
) -> CoreResult<QueryResult> {
    let columns = rows
        .first()
        .map(|row| {
            row.columns()
                .iter()
                .map(|column| QueryColumn {
                    name: column.name().to_owned(),
                    type_name: column.type_info().name().to_owned(),
                    type_oid: None,
                    nullable: None,
                })
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();

    let mut encoded_rows = Vec::with_capacity(rows.len());
    for row in &rows {
        let mut encoded = Vec::with_capacity(row.len());
        for index in 0..row.len() {
            let type_name = row.columns()[index].type_info().name().to_owned();
            encoded.push(encode_cell(row, index, &type_name));
        }
        encoded_rows.push(encoded);
    }

    Ok(QueryResult {
        query_id,
        columns,
        row_count: encoded_rows.len(),
        affected_rows: None,
        elapsed_ms: started.elapsed().as_millis(),
        notices: Vec::new(),
        truncated: false,
        page_info: PageInfo {
            limit: limit.unwrap_or(encoded_rows.len() as i64),
            offset: offset.unwrap_or(0),
            has_more: false,
        },
        rows: encoded_rows,
    })
}

fn encode_cell(row: &sqlx::postgres::PgRow, index: usize, type_name: &str) -> CellValue {
    match row.try_get_raw(index) {
        Ok(value) if value.is_null() => CellValue::Null,
        Err(error) => CellValue::Unsupported {
            type_name: type_name.to_owned(),
            value: error.to_string(),
        },
        _ => match type_name {
            "BOOL" | "bool" => row
                .try_get::<bool, _>(index)
                .map(|value| CellValue::Bool { value })
                .unwrap_or_else(|error| unsupported(type_name, error)),
            "INT2" | "int2" | "INT4" | "int4" => row
                .try_get::<i32, _>(index)
                .map(|value| CellValue::Int { value })
                .unwrap_or_else(|error| unsupported(type_name, error)),
            "INT8" | "int8" => row
                .try_get::<i64, _>(index)
                .map(|value| CellValue::Bigint {
                    value: value.to_string(),
                })
                .unwrap_or_else(|error| unsupported(type_name, error)),
            "FLOAT4" | "float4" => row
                .try_get::<f32, _>(index)
                .map(|value| CellValue::Float {
                    value: f64::from(value),
                })
                .unwrap_or_else(|error| unsupported(type_name, error)),
            "FLOAT8" | "float8" => row
                .try_get::<f64, _>(index)
                .map(|value| CellValue::Float { value })
                .unwrap_or_else(|error| unsupported(type_name, error)),
            "JSON" | "json" | "JSONB" | "jsonb" => row
                .try_get::<Value, _>(index)
                .map(|value| CellValue::Json { value })
                .unwrap_or_else(|error| unsupported(type_name, error)),
            "BYTEA" | "bytea" => row
                .try_get::<Vec<u8>, _>(index)
                .map(|bytes| CellValue::Bytes {
                    value: format!("\\x{}", hex_encode(&bytes)),
                    byte_length: bytes.len(),
                })
                .unwrap_or_else(|error| unsupported(type_name, error)),
            "DATE" | "date" => row
                .try_get::<chrono::NaiveDate, _>(index)
                .map(|value| CellValue::Date {
                    value: value.to_string(),
                })
                .unwrap_or_else(|error| unsupported(type_name, error)),
            "TIMESTAMP" | "timestamp" => row
                .try_get::<chrono::NaiveDateTime, _>(index)
                .map(|value| CellValue::Timestamp {
                    value: value.to_string(),
                    timezone: None,
                })
                .unwrap_or_else(|error| unsupported(type_name, error)),
            "TIMESTAMPTZ" | "timestamptz" => row
                .try_get::<chrono::DateTime<chrono::Utc>, _>(index)
                .map(|value| CellValue::Timestamp {
                    value: value.to_rfc3339(),
                    timezone: Some("UTC".to_owned()),
                })
                .unwrap_or_else(|error| unsupported(type_name, error)),
            "NUMERIC" | "numeric" => row
                .try_get::<String, _>(index)
                .map(|value| CellValue::Numeric { value })
                .unwrap_or_else(|error| unsupported(type_name, error)),
            _ => row
                .try_get::<String, _>(index)
                .map(|value| CellValue::Text { value })
                .unwrap_or_else(|error| unsupported(type_name, error)),
        },
    }
}

fn unsupported(type_name: &str, error: sqlx::Error) -> CellValue {
    CellValue::Unsupported {
        type_name: type_name.to_owned(),
        value: error.to_string(),
    }
}

fn hex_encode(bytes: &[u8]) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut out = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        out.push(HEX[(byte >> 4) as usize] as char);
        out.push(HEX[(byte & 0x0f) as usize] as char);
    }
    out
}
