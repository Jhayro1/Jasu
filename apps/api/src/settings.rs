use std::{path::PathBuf, sync::Arc};

use aes_gcm::{
    aead::{Aead, AeadCore, KeyInit, OsRng},
    Aes256Gcm,
};
use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use pgvault_api_contract::{
    AiProviderConfig, MaskedAiProviderConfig, MaskedConnectionConfig, SavedConnectionConfig,
    SshAuthMethod,
};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tokio::sync::RwLock;
use uuid::Uuid;

#[derive(Clone)]
pub struct ConfigStore {
    path: PathBuf,
    cipher: Aes256Gcm,
    state: Arc<RwLock<StoredSettings>>,
}

#[derive(Debug, Default, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct StoredSettings {
    ai_providers: Vec<StoredAiProviderConfig>,
    connections: Vec<StoredConnectionConfig>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct StoredAiProviderConfig {
    id: String,
    name: String,
    kind: pgvault_api_contract::AiProviderKind,
    model: String,
    base_url: Option<String>,
    api_key_cipher: Option<String>,
    enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct StoredConnectionConfig {
    id: String,
    name: String,
    host: String,
    port: u16,
    database: String,
    user: String,
    password_cipher: Option<String>,
    ssl_mode: pgvault_api_contract::SslMode,
    connection_string_cipher: Option<String>,
    #[serde(default)]
    ssh: Option<StoredSshTunnelConfig>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct StoredSshTunnelConfig {
    host: String,
    port: u16,
    user: String,
    auth_method: SshAuthMethod,
    password_cipher: Option<String>,
    private_key_cipher: Option<String>,
    passphrase_cipher: Option<String>,
    host_key_fingerprint: Option<String>,
}

impl ConfigStore {
    pub async fn load(data_dir: PathBuf, secret: String) -> anyhow::Result<Self> {
        tokio::fs::create_dir_all(&data_dir).await?;
        let key_material = secret_or_generated_key(&data_dir, secret).await?;
        let key_hash = Sha256::digest(key_material.as_bytes());
        let cipher = Aes256Gcm::new_from_slice(&key_hash)?;
        let path = data_dir.join("jasu-config.json");
        let legacy_path = data_dir.join("pgvault-config.json");
        let read_path = if tokio::fs::try_exists(&path).await? {
            Some(path.clone())
        } else if tokio::fs::try_exists(&legacy_path).await? {
            Some(legacy_path)
        } else {
            None
        };
        let state = if let Some(read_path) = read_path {
            let bytes = tokio::fs::read(read_path).await?;
            serde_json::from_slice::<StoredSettings>(&bytes).unwrap_or_default()
        } else {
            StoredSettings::default()
        };

        Ok(Self {
            path,
            cipher,
            state: Arc::new(RwLock::new(state)),
        })
    }

    pub async fn ai_providers(&self) -> Vec<MaskedAiProviderConfig> {
        self.state
            .read()
            .await
            .ai_providers
            .iter()
            .map(|provider| self.mask_ai_provider(provider))
            .collect()
    }

    pub async fn save_ai_providers(
        &self,
        providers: Vec<AiProviderConfig>,
    ) -> anyhow::Result<Vec<MaskedAiProviderConfig>> {
        let existing = self.state.read().await.ai_providers.clone();
        let stored = providers
            .into_iter()
            .map(|provider| {
                let api_key_cipher = provider
                    .api_key
                    .filter(|value| !value.trim().is_empty())
                    .map(|value| self.encrypt(&value))
                    .transpose()?
                    .or_else(|| {
                        existing
                            .iter()
                            .find(|item| item.id == provider.id)
                            .and_then(|item| item.api_key_cipher.clone())
                    });
                Ok(StoredAiProviderConfig {
                    id: if provider.id.trim().is_empty() {
                        Uuid::new_v4().to_string()
                    } else {
                        provider.id
                    },
                    name: provider.name,
                    kind: provider.kind,
                    model: provider.model,
                    base_url: provider.base_url,
                    api_key_cipher,
                    enabled: provider.enabled,
                })
            })
            .collect::<anyhow::Result<Vec<_>>>()?;

        {
            let mut state = self.state.write().await;
            state.ai_providers = stored;
        }
        self.persist().await?;
        Ok(self.ai_providers().await)
    }

    pub async fn provider(&self, provider_id: Option<&str>) -> anyhow::Result<AiProviderConfig> {
        let state = self.state.read().await;
        let provider = provider_id
            .and_then(|id| state.ai_providers.iter().find(|item| item.id == id))
            .or_else(|| state.ai_providers.iter().find(|item| item.enabled))
            .ok_or_else(|| anyhow::anyhow!("No AI provider configured"))?;

        Ok(AiProviderConfig {
            id: provider.id.clone(),
            name: provider.name.clone(),
            kind: provider.kind.clone(),
            model: provider.model.clone(),
            base_url: provider.base_url.clone(),
            api_key: provider
                .api_key_cipher
                .as_deref()
                .map(|value| self.decrypt(value))
                .transpose()?,
            enabled: provider.enabled,
        })
    }

    pub async fn connections(&self) -> Vec<MaskedConnectionConfig> {
        self.state
            .read()
            .await
            .connections
            .iter()
            .map(mask_connection)
            .collect()
    }

    pub async fn save_connection(
        &self,
        config: pgvault_api_contract::ConnectionConfig,
    ) -> anyhow::Result<MaskedConnectionConfig> {
        let id = Uuid::new_v4().to_string();
        let name = config
            .name
            .clone()
            .unwrap_or_else(|| config.database.clone());
        let stored = StoredConnectionConfig {
            id: id.clone(),
            name: name.clone(),
            host: config.host,
            port: config.port,
            database: config.database,
            user: config.user,
            password_cipher: config
                .password
                .map(|value| self.encrypt(&value))
                .transpose()?,
            ssl_mode: config.ssl_mode,
            connection_string_cipher: config
                .connection_string
                .map(|value| self.encrypt(&value))
                .transpose()?,
            ssh: config
                .ssh
                .map(|ssh| {
                    Ok::<StoredSshTunnelConfig, anyhow::Error>(StoredSshTunnelConfig {
                        host: ssh.host,
                        port: ssh.port,
                        user: ssh.user,
                        auth_method: ssh.auth_method,
                        password_cipher: ssh
                            .password
                            .map(|value| self.encrypt(&value))
                            .transpose()?,
                        private_key_cipher: ssh
                            .private_key
                            .map(|value| self.encrypt(&value))
                            .transpose()?,
                        passphrase_cipher: ssh
                            .passphrase
                            .map(|value| self.encrypt(&value))
                            .transpose()?,
                        host_key_fingerprint: ssh.host_key_fingerprint,
                    })
                })
                .transpose()?,
        };
        let masked = mask_connection(&stored);
        {
            let mut state = self.state.write().await;
            state.connections.retain(|item| item.name != masked.name);
            state.connections.push(stored);
        }
        self.persist().await?;
        Ok(masked)
    }

    pub async fn saved_connection(&self, id: &str) -> anyhow::Result<SavedConnectionConfig> {
        let state = self.state.read().await;
        let connection = state
            .connections
            .iter()
            .find(|item| item.id == id)
            .ok_or_else(|| anyhow::anyhow!("Saved connection not found"))?;
        Ok(SavedConnectionConfig {
            id: connection.id.clone(),
            name: connection.name.clone(),
            config: pgvault_api_contract::ConnectionConfig {
                name: Some(connection.name.clone()),
                host: connection.host.clone(),
                port: connection.port,
                database: connection.database.clone(),
                user: connection.user.clone(),
                password: connection
                    .password_cipher
                    .as_deref()
                    .map(|value| self.decrypt(value))
                    .transpose()?,
                ssl_mode: connection.ssl_mode.clone(),
                connection_string: connection
                    .connection_string_cipher
                    .as_deref()
                    .map(|value| self.decrypt(value))
                    .transpose()?,
                ssh: connection
                    .ssh
                    .as_ref()
                    .map(|ssh| {
                        Ok::<pgvault_api_contract::SshTunnelConfig, anyhow::Error>(
                            pgvault_api_contract::SshTunnelConfig {
                                host: ssh.host.clone(),
                                port: ssh.port,
                                user: ssh.user.clone(),
                                auth_method: ssh.auth_method.clone(),
                                password: ssh
                                    .password_cipher
                                    .as_deref()
                                    .map(|value| self.decrypt(value))
                                    .transpose()?,
                                private_key: ssh
                                    .private_key_cipher
                                    .as_deref()
                                    .map(|value| self.decrypt(value))
                                    .transpose()?,
                                passphrase: ssh
                                    .passphrase_cipher
                                    .as_deref()
                                    .map(|value| self.decrypt(value))
                                    .transpose()?,
                                host_key_fingerprint: ssh.host_key_fingerprint.clone(),
                            },
                        )
                    })
                    .transpose()?,
            },
        })
    }

    fn mask_ai_provider(&self, provider: &StoredAiProviderConfig) -> MaskedAiProviderConfig {
        let api_key_preview = provider
            .api_key_cipher
            .as_deref()
            .and_then(|value| self.decrypt(value).ok())
            .map(|value| mask_secret(&value));
        MaskedAiProviderConfig {
            id: provider.id.clone(),
            name: provider.name.clone(),
            kind: provider.kind.clone(),
            model: provider.model.clone(),
            base_url: provider.base_url.clone(),
            has_api_key: provider.api_key_cipher.is_some(),
            api_key_preview,
            enabled: provider.enabled,
        }
    }

    async fn persist(&self) -> anyhow::Result<()> {
        let bytes = serde_json::to_vec_pretty(&*self.state.read().await)?;
        tokio::fs::write(&self.path, bytes).await?;
        Ok(())
    }

    fn encrypt(&self, value: &str) -> anyhow::Result<String> {
        let nonce = Aes256Gcm::generate_nonce(&mut OsRng);
        let encrypted = self
            .cipher
            .encrypt(&nonce, value.as_bytes())
            .map_err(|_| anyhow::anyhow!("Could not encrypt secret"))?;
        Ok(format!(
            "{}.{}",
            BASE64.encode(nonce),
            BASE64.encode(encrypted)
        ))
    }

    fn decrypt(&self, value: &str) -> anyhow::Result<String> {
        let (nonce, encrypted) = value
            .split_once('.')
            .ok_or_else(|| anyhow::anyhow!("Invalid encrypted secret format"))?;
        let nonce = BASE64.decode(nonce)?;
        let encrypted = BASE64.decode(encrypted)?;
        let decrypted = self
            .cipher
            .decrypt(nonce.as_slice().into(), encrypted.as_ref())
            .map_err(|_| anyhow::anyhow!("Could not decrypt secret"))?;
        Ok(String::from_utf8(decrypted)?)
    }
}

async fn secret_or_generated_key(
    data_dir: &std::path::Path,
    secret: String,
) -> anyhow::Result<String> {
    if !secret.trim().is_empty() && secret != "change-me-in-production" {
        return Ok(secret);
    }

    let path = data_dir.join(".jasu-key");
    let legacy_path = data_dir.join(".pgvault-key");
    if tokio::fs::try_exists(&path).await? {
        return Ok(tokio::fs::read_to_string(path).await?);
    }
    if tokio::fs::try_exists(&legacy_path).await? {
        return Ok(tokio::fs::read_to_string(legacy_path).await?);
    }

    let generated = Uuid::new_v4().to_string();
    tokio::fs::write(path, &generated).await?;
    Ok(generated)
}

fn mask_secret(secret: &str) -> String {
    if secret.len() <= 8 {
        "********".to_owned()
    } else {
        format!("{}...{}", &secret[..4], &secret[secret.len() - 4..])
    }
}

fn mask_connection(connection: &StoredConnectionConfig) -> MaskedConnectionConfig {
    MaskedConnectionConfig {
        id: connection.id.clone(),
        name: connection.name.clone(),
        host: connection.host.clone(),
        port: connection.port,
        database: connection.database.clone(),
        user: connection.user.clone(),
        ssl_mode: connection.ssl_mode.clone(),
        has_password: connection.password_cipher.is_some(),
        has_connection_string: connection.connection_string_cipher.is_some(),
        ssh_host: connection.ssh.as_ref().map(|ssh| ssh.host.clone()),
        ssh_port: connection.ssh.as_ref().map(|ssh| ssh.port),
        ssh_user: connection.ssh.as_ref().map(|ssh| ssh.user.clone()),
        ssh_auth_method: connection.ssh.as_ref().map(|ssh| ssh.auth_method.clone()),
        ssh_host_key_fingerprint: connection
            .ssh
            .as_ref()
            .and_then(|ssh| ssh.host_key_fingerprint.clone()),
        has_ssh_password: connection
            .ssh
            .as_ref()
            .and_then(|ssh| ssh.password_cipher.as_ref())
            .is_some(),
        has_ssh_private_key: connection
            .ssh
            .as_ref()
            .and_then(|ssh| ssh.private_key_cipher.as_ref())
            .is_some(),
        has_ssh_passphrase: connection
            .ssh
            .as_ref()
            .and_then(|ssh| ssh.passphrase_cipher.as_ref())
            .is_some(),
    }
}

#[cfg(test)]
mod tests {
    use pgvault_api_contract::{ConnectionConfig, SshAuthMethod, SshTunnelConfig, SslMode};
    use uuid::Uuid;

    use super::{ConfigStore, StoredSettings};

    #[test]
    fn stored_settings_remain_compatible_without_ssh_fields() {
        let raw = r#"
        {
          "aiProviders": [],
          "connections": [
            {
              "id": "local",
              "name": "Local",
              "host": "localhost",
              "port": 5432,
              "database": "postgres",
              "user": "postgres",
              "passwordCipher": null,
              "sslMode": "prefer",
              "connectionStringCipher": null
            }
          ]
        }
        "#;

        let settings =
            serde_json::from_str::<StoredSettings>(raw).expect("old settings should deserialize");
        assert_eq!(settings.connections.len(), 1);
        assert!(settings.connections[0].ssh.is_none());
    }

    #[tokio::test]
    async fn save_connection_encrypts_ssh_secrets() {
        let data_dir = std::env::temp_dir().join(format!("jasu-settings-{}", Uuid::new_v4()));
        let store = ConfigStore::load(data_dir.clone(), "test-secret".to_owned())
            .await
            .expect("store should load");

        let saved = store
            .save_connection(ConnectionConfig {
                name: Some("via ssh".to_owned()),
                host: "db.internal".to_owned(),
                port: 5432,
                database: "app".to_owned(),
                user: "app".to_owned(),
                password: Some("db-secret".to_owned()),
                ssl_mode: SslMode::Prefer,
                connection_string: None,
                ssh: Some(SshTunnelConfig {
                    host: "bastion.internal".to_owned(),
                    port: 22,
                    user: "deploy".to_owned(),
                    auth_method: SshAuthMethod::PrivateKey,
                    password: None,
                    private_key: Some("private-key-secret".to_owned()),
                    passphrase: Some("passphrase-secret".to_owned()),
                    host_key_fingerprint: Some("SHA256:abc".to_owned()),
                }),
            })
            .await
            .expect("connection should save");

        assert_eq!(saved.ssh_host.as_deref(), Some("bastion.internal"));
        assert!(saved.has_ssh_private_key);
        assert!(saved.has_ssh_passphrase);

        let raw = tokio::fs::read_to_string(data_dir.join("jasu-config.json"))
            .await
            .expect("settings file should exist");
        assert!(!raw.contains("db-secret"));
        assert!(!raw.contains("private-key-secret"));
        assert!(!raw.contains("passphrase-secret"));

        tokio::fs::remove_dir_all(data_dir)
            .await
            .expect("temp dir should be removed");
    }
}
