use std::{net::SocketAddr, sync::Arc};

use pgvault_api_contract::{SshAuthMethod, SshTunnelConfig};
use russh::{
    client::{self, AuthResult},
    keys::{decode_secret_key, HashAlg, PrivateKeyWithHashAlg, PublicKey},
};
use tokio::{
    io,
    net::{TcpListener, TcpStream},
    sync::Mutex,
    task::JoinHandle,
};

use crate::{CoreError, CoreResult};

pub struct SshTunnel {
    local_addr: SocketAddr,
    pub host_key_fingerprint: Option<String>,
    task: JoinHandle<()>,
}

impl SshTunnel {
    pub fn local_addr(&self) -> SocketAddr {
        self.local_addr
    }
}

impl Drop for SshTunnel {
    fn drop(&mut self) {
        self.task.abort();
    }
}

#[derive(Clone)]
struct ClientHandler {
    expected_fingerprint: Option<String>,
    observed_fingerprint: Arc<Mutex<Option<String>>>,
}

impl client::Handler for ClientHandler {
    type Error = russh::Error;

    async fn check_server_key(
        &mut self,
        server_public_key: &PublicKey,
    ) -> Result<bool, Self::Error> {
        let fingerprint = public_key_fingerprint(server_public_key);
        *self.observed_fingerprint.lock().await = Some(fingerprint.clone());
        Ok(self
            .expected_fingerprint
            .as_deref()
            .map(|expected| fingerprints_match(expected, &fingerprint))
            .unwrap_or(true))
    }
}

pub async fn open_tunnel(
    config: &SshTunnelConfig,
    db_host: String,
    db_port: u16,
) -> CoreResult<SshTunnel> {
    validate_ssh_config(config)?;

    let observed_fingerprint = Arc::new(Mutex::new(None));
    let handler = ClientHandler {
        expected_fingerprint: config.host_key_fingerprint.clone(),
        observed_fingerprint: Arc::clone(&observed_fingerprint),
    };
    let client_config = Arc::new(client::Config::default());
    let mut handle =
        match client::connect(client_config, (config.host.as_str(), config.port), handler).await {
            Ok(handle) => handle,
            Err(error) => {
                if let Some(observed) = observed_fingerprint.lock().await.clone() {
                    if let Some(expected) = config.host_key_fingerprint.as_deref() {
                        if !fingerprints_match(expected, &observed) {
                            return Err(CoreError::Ssh(format!(
                                "SSH host key mismatch: expected {expected}, observed {observed}"
                            )));
                        }
                    }
                }
                return Err(CoreError::Ssh(format!(
                    "Could not open SSH session: {error}"
                )));
            }
        };

    match config.auth_method {
        SshAuthMethod::Password => {
            let password = config.password.as_deref().ok_or_else(|| {
                CoreError::InvalidConnectionConfig("SSH password is required".to_owned())
            })?;
            ensure_authenticated(handle.authenticate_password(&config.user, password).await)?;
        }
        SshAuthMethod::PrivateKey => {
            let private_key = config.private_key.as_deref().ok_or_else(|| {
                CoreError::InvalidConnectionConfig("SSH private key is required".to_owned())
            })?;
            let key = decode_secret_key(private_key, non_empty(config.passphrase.as_deref()))
                .map_err(|error| {
                    CoreError::Ssh(format!("Could not decode SSH private key: {error}"))
                })?;
            let rsa_hash = handle
                .best_supported_rsa_hash()
                .await
                .map_err(|error| {
                    CoreError::Ssh(format!("Could not negotiate SSH key algorithm: {error}"))
                })?
                .flatten();
            let key = PrivateKeyWithHashAlg::new(Arc::new(key), rsa_hash);
            ensure_authenticated(handle.authenticate_publickey(&config.user, key).await)?;
        }
    }

    let listener = TcpListener::bind(("127.0.0.1", 0))
        .await
        .map_err(|error| CoreError::Ssh(format!("Could not bind local SSH tunnel: {error}")))?;
    let local_addr = listener.local_addr().map_err(|error| {
        CoreError::Ssh(format!("Could not read local SSH tunnel address: {error}"))
    })?;
    let handle = Arc::new(handle);
    let task = tokio::spawn(accept_loop(
        listener,
        Arc::clone(&handle),
        db_host,
        u32::from(db_port),
    ));
    let host_key_fingerprint = observed_fingerprint.lock().await.clone();

    Ok(SshTunnel {
        local_addr,
        host_key_fingerprint,
        task,
    })
}

async fn accept_loop(
    listener: TcpListener,
    handle: Arc<client::Handle<ClientHandler>>,
    db_host: String,
    db_port: u32,
) {
    loop {
        let Ok((local_stream, originator)) = listener.accept().await else {
            break;
        };
        let handle = Arc::clone(&handle);
        let db_host = db_host.clone();
        tokio::spawn(async move {
            if let Err(error) =
                forward_connection(local_stream, originator, handle, db_host, db_port).await
            {
                tracing::warn!(%error, "ssh tunnel forwarding failed");
            }
        });
    }
}

async fn forward_connection(
    mut local_stream: TcpStream,
    originator: SocketAddr,
    handle: Arc<client::Handle<ClientHandler>>,
    db_host: String,
    db_port: u32,
) -> CoreResult<()> {
    let channel = handle
        .channel_open_direct_tcpip(
            db_host,
            db_port,
            originator.ip().to_string(),
            u32::from(originator.port()),
        )
        .await
        .map_err(|error| {
            CoreError::Ssh(format!("Could not open SSH direct-tcpip channel: {error}"))
        })?;
    let mut remote_stream = channel.into_stream();
    let _ = io::copy_bidirectional(&mut local_stream, &mut remote_stream)
        .await
        .map_err(|error| CoreError::Ssh(format!("SSH tunnel copy failed: {error}")))?;
    Ok(())
}

fn validate_ssh_config(config: &SshTunnelConfig) -> CoreResult<()> {
    if config.host.trim().is_empty() {
        return Err(CoreError::InvalidConnectionConfig(
            "SSH host is required".to_owned(),
        ));
    }
    if config.user.trim().is_empty() {
        return Err(CoreError::InvalidConnectionConfig(
            "SSH user is required".to_owned(),
        ));
    }
    Ok(())
}

fn ensure_authenticated(result: Result<AuthResult, russh::Error>) -> CoreResult<()> {
    match result.map_err(|error| CoreError::Ssh(format!("SSH authentication failed: {error}")))? {
        AuthResult::Success => Ok(()),
        AuthResult::Failure { .. } => Err(CoreError::Ssh("SSH authentication failed".to_owned())),
    }
}

fn public_key_fingerprint(public_key: &PublicKey) -> String {
    public_key.fingerprint(HashAlg::Sha256).to_string()
}

fn non_empty(value: Option<&str>) -> Option<&str> {
    value.and_then(|item| {
        let trimmed = item.trim();
        if trimmed.is_empty() {
            None
        } else {
            Some(trimmed)
        }
    })
}

pub fn fingerprints_match(expected: &str, actual: &str) -> bool {
    normalize_fingerprint(expected) == normalize_fingerprint(actual)
}

fn normalize_fingerprint(value: &str) -> String {
    value
        .trim()
        .strip_prefix("SHA256:")
        .unwrap_or_else(|| value.trim())
        .replace(':', "")
        .to_ascii_lowercase()
}

#[cfg(test)]
mod tests {
    use super::fingerprints_match;

    #[test]
    fn fingerprints_match_with_or_without_sha256_prefix() {
        assert!(fingerprints_match("SHA256:abcDEF123", "abcdef123"));
        assert!(fingerprints_match("aa:bb:cc", "aabbcc"));
    }

    #[test]
    fn fingerprints_do_not_match_when_values_differ() {
        assert!(!fingerprints_match("SHA256:abc", "SHA256:def"));
    }
}
