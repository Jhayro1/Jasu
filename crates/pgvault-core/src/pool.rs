use std::{collections::HashMap, str::FromStr, sync::Arc, time::Instant};

use pgvault_api_contract::{
    ConnectionConfig, ConnectionResult, ConnectionStatus, LatencyResponse, SslMode,
};
use sqlx::{
    postgres::{PgConnectOptions, PgPoolOptions, PgSslMode},
    PgPool,
};
use tokio::sync::RwLock;
use uuid::Uuid;

use crate::{ssh::SshTunnel, CoreError, CoreResult};

#[derive(Clone, Default)]
pub struct PoolRegistry {
    connections: Arc<RwLock<HashMap<String, ConnectionEntry>>>,
    active_queries: Arc<RwLock<HashMap<String, i32>>>,
}

struct ConnectionEntry {
    pool: PgPool,
    config: ConnectionConfig,
    runtime_host: String,
    runtime_port: u16,
    _ssh_tunnel: Option<SshTunnel>,
}

#[derive(Clone)]
pub struct RuntimeConnectionConfig {
    pub config: ConnectionConfig,
    pub host: String,
    pub port: u16,
}

impl PoolRegistry {
    pub fn new() -> Self {
        Self::default()
    }

    pub async fn connect(&self, config: ConnectionConfig) -> CoreResult<ConnectionResult> {
        let start = Instant::now();
        if config.ssh.is_some() && config.connection_string.is_some() {
            return Err(CoreError::InvalidConnectionConfig(
                "SSH tunnel cannot be combined with a connection string".to_owned(),
            ));
        }

        let ssh_tunnel = if let Some(ssh) = config.ssh.as_ref() {
            Some(crate::ssh::open_tunnel(ssh, config.host.clone(), config.port).await?)
        } else {
            None
        };
        let ssh_host_key_fingerprint = ssh_tunnel
            .as_ref()
            .and_then(|tunnel| tunnel.host_key_fingerprint.clone());

        let mut runtime_host = config.host.clone();
        let mut runtime_port = config.port;

        let options = if let Some(connection_string) = config.connection_string.as_deref() {
            PgConnectOptions::from_str(connection_string)?
        } else {
            let (host, port) = ssh_tunnel
                .as_ref()
                .map(|tunnel| ("127.0.0.1".to_owned(), tunnel.local_addr().port()))
                .unwrap_or_else(|| (config.host.clone(), config.port));
            runtime_host = host.clone();
            runtime_port = port;
            let mut options = PgConnectOptions::new()
                .host(&host)
                .port(port)
                .username(&config.user)
                .database(&config.database)
                .ssl_mode(to_sqlx_ssl_mode(&config.ssl_mode));

            if let Some(password) = config.password.as_deref() {
                options = options.password(password);
            }

            options
        };

        let pool = PgPoolOptions::new()
            .min_connections(1)
            .max_connections(10)
            .acquire_timeout(std::time::Duration::from_secs(8))
            .connect_with(options)
            .await?;

        let postgres_version = sqlx::query_scalar::<_, String>("select version()")
            .fetch_optional(&pool)
            .await?;

        let connection_id = Uuid::new_v4().to_string();
        self.connections.write().await.insert(
            connection_id.clone(),
            ConnectionEntry {
                pool,
                config: config.clone(),
                runtime_host,
                runtime_port,
                _ssh_tunnel: ssh_tunnel,
            },
        );

        Ok(ConnectionResult {
            connection_id,
            name: config.name.unwrap_or(config.database),
            status: ConnectionStatus::Connected,
            latency_ms: start.elapsed().as_millis(),
            postgres_version,
            ssh_host_key_fingerprint,
        })
    }

    pub async fn disconnect(&self, connection_id: &str) -> CoreResult<()> {
        let entry = self
            .connections
            .write()
            .await
            .remove(connection_id)
            .ok_or_else(|| CoreError::ConnectionNotFound(connection_id.to_owned()))?;
        entry.pool.close().await;
        Ok(())
    }

    pub async fn pool(&self, connection_id: &str) -> CoreResult<PgPool> {
        self.connections
            .read()
            .await
            .get(connection_id)
            .map(|entry| entry.pool.clone())
            .ok_or_else(|| CoreError::ConnectionNotFound(connection_id.to_owned()))
    }

    pub async fn runtime_config(&self, connection_id: &str) -> CoreResult<RuntimeConnectionConfig> {
        self.connections
            .read()
            .await
            .get(connection_id)
            .map(|entry| RuntimeConnectionConfig {
                config: entry.config.clone(),
                host: entry.runtime_host.clone(),
                port: entry.runtime_port,
            })
            .ok_or_else(|| CoreError::ConnectionNotFound(connection_id.to_owned()))
    }

    pub async fn pool_stats(&self, connection_id: &str) -> CoreResult<(u32, usize)> {
        self.connections
            .read()
            .await
            .get(connection_id)
            .map(|entry| (entry.pool.size(), entry.pool.num_idle()))
            .ok_or_else(|| CoreError::ConnectionNotFound(connection_id.to_owned()))
    }

    pub async fn ping(&self, connection_id: &str) -> CoreResult<LatencyResponse> {
        let pool = self.pool(connection_id).await?;
        let start = Instant::now();
        sqlx::query("select 1").execute(&pool).await?;
        Ok(LatencyResponse {
            latency_ms: start.elapsed().as_millis(),
        })
    }

    pub async fn track_query(&self, query_id: String, backend_pid: i32) {
        self.active_queries
            .write()
            .await
            .insert(query_id, backend_pid);
    }

    pub async fn untrack_query(&self, query_id: &str) {
        self.active_queries.write().await.remove(query_id);
    }

    pub async fn cancel_query(&self, query_id: &str) -> CoreResult<()> {
        let backend_pid = self
            .active_queries
            .read()
            .await
            .get(query_id)
            .copied()
            .ok_or_else(|| CoreError::QueryNotFound(query_id.to_owned()))?;

        for entry in self.connections.read().await.values() {
            let _ = sqlx::query("select pg_cancel_backend($1)")
                .bind(backend_pid)
                .execute(&entry.pool)
                .await;
        }

        Ok(())
    }
}

fn to_sqlx_ssl_mode(mode: &SslMode) -> PgSslMode {
    match mode {
        SslMode::Disable => PgSslMode::Disable,
        SslMode::Prefer => PgSslMode::Prefer,
        SslMode::Require => PgSslMode::Require,
        SslMode::VerifyCa => PgSslMode::VerifyCa,
        SslMode::VerifyFull => PgSslMode::VerifyFull,
    }
}
