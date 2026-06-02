use sqlparser::{dialect::PostgreSqlDialect, parser::Parser};

const READONLY_PREFIXES: &[&str] = &["select", "with", "explain"];
const BLOCKED_READONLY_TOKENS: &[&str] = &[
    "insert",
    "update",
    "delete",
    "alter",
    "drop",
    "create",
    "truncate",
    "copy",
    "grant",
    "revoke",
    "vacuum",
    "analyze",
    "call",
    "do",
    "notify",
    "listen",
    "unlisten",
    "pg_sleep",
    "dblink",
    "lo_import",
    "lo_export",
    "pg_read_file",
    "pg_write_file",
];

const BLOCKED_IMPROVEMENT_TOKENS: &[&str] = &[
    "drop database",
    "drop schema",
    "truncate",
    "copy",
    "grant",
    "revoke",
    "call",
    "do",
    "pg_read_file",
    "pg_write_file",
];

pub fn validate_readonly_sql(sql: &str) -> Result<(), String> {
    let statements = parse(sql)?;
    if statements.len() != 1 {
        return Err("Only one read-only statement is allowed".to_owned());
    }

    let normalized = normalize(sql);
    let first = normalized.split_whitespace().next().unwrap_or_default();
    if !READONLY_PREFIXES.contains(&first) {
        return Err("AI query mode only allows SELECT, WITH ... SELECT, or EXPLAIN".to_owned());
    }

    for token in BLOCKED_READONLY_TOKENS {
        if contains_sql_token(&normalized, token) {
            return Err(format!("Read-only AI SQL cannot contain `{token}`"));
        }
    }

    Ok(())
}

pub fn validate_improvement_sql(sql: &str) -> Result<(), String> {
    parse(sql)?;
    let normalized = normalize(sql);
    for token in BLOCKED_IMPROVEMENT_TOKENS {
        if normalized.contains(token) {
            return Err(format!("Improvement SQL cannot contain `{token}`"));
        }
    }
    Ok(())
}

fn parse(sql: &str) -> Result<Vec<sqlparser::ast::Statement>, String> {
    let dialect = PostgreSqlDialect {};
    Parser::parse_sql(&dialect, sql).map_err(|error| format!("Invalid SQL: {error}"))
}

fn normalize(sql: &str) -> String {
    sql.split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase()
}

fn contains_sql_token(sql: &str, token: &str) -> bool {
    sql.split(|character: char| !character.is_ascii_alphanumeric() && character != '_')
        .any(|part| part == token)
}

#[cfg(test)]
mod tests {
    use super::{validate_improvement_sql, validate_readonly_sql};

    #[test]
    fn allows_select() {
        assert!(validate_readonly_sql("select * from users limit 10").is_ok());
    }

    #[test]
    fn allows_with_select() {
        assert!(
            validate_readonly_sql("with recent as (select * from users) select * from recent")
                .is_ok()
        );
    }

    #[test]
    fn blocks_dml_in_readonly_mode() {
        assert!(validate_readonly_sql("update users set active = false").is_err());
    }

    #[test]
    fn allows_improvement_ddl() {
        assert!(validate_improvement_sql(
            "create index concurrently idx_users_email on users(email)"
        )
        .is_ok());
    }
}
