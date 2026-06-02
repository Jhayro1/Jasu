use crate::{CoreError, CoreResult};

pub fn quote_ident(identifier: &str) -> CoreResult<String> {
    if identifier.is_empty() || identifier.chars().any(|c| c == '\0') {
        return Err(CoreError::InvalidIdentifier(identifier.to_owned()));
    }

    Ok(format!("\"{}\"", identifier.replace('"', "\"\"")))
}

pub fn qualified_name(schema: &str, name: &str) -> CoreResult<String> {
    Ok(format!("{}.{}", quote_ident(schema)?, quote_ident(name)?))
}

#[cfg(test)]
mod tests {
    use super::quote_ident;

    #[test]
    fn quotes_embedded_quotes() {
        assert_eq!(quote_ident("user\"data").unwrap(), "\"user\"\"data\"");
    }

    #[test]
    fn rejects_empty_identifier() {
        assert!(quote_ident("").is_err());
    }
}
