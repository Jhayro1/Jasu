use thiserror::Error;

pub type CoreResult<T> = Result<T, CoreError>;

#[derive(Debug, Error)]
pub enum CoreError {
    #[error("connection not found: {0}")]
    ConnectionNotFound(String),
    #[error("query not found: {0}")]
    QueryNotFound(String),
    #[error("invalid identifier: {0}")]
    InvalidIdentifier(String),
    #[error("invalid connection config: {0}")]
    InvalidConnectionConfig(String),
    #[error("ssh tunnel error: {0}")]
    Ssh(String),
    #[error(transparent)]
    Sqlx(#[from] sqlx::Error),
}
