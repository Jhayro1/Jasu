use pgvault_api_contract::{
    AiImprovementPlanRequest, AiImprovementPlanResponse, AiProviderConfig, AiProviderKind,
    AiSchemaContext, AiSqlRequest, AiSqlResponse, AiTestResponse,
};
use reqwest::header::{HeaderMap, HeaderValue, AUTHORIZATION, CONTENT_TYPE};
use serde_json::{json, Value};

pub async fn generate_sql(
    provider: &AiProviderConfig,
    request: &AiSqlRequest,
) -> anyhow::Result<AiSqlResponse> {
    let prompt = format!(
        "{}\n\nUser request:\n{}\n\nSchema context:\n{}",
        sql_system_prompt(),
        request.prompt,
        schema_context(&request.context)?
    );
    let content = call_provider(provider, prompt, 0.1).await?;
    parse_sql_response(&content)
}

pub async fn plan_improvements(
    provider: &AiProviderConfig,
    request: &AiImprovementPlanRequest,
) -> anyhow::Result<AiImprovementPlanResponse> {
    let prompt = format!(
        "{}\n\nUser request:\n{}\n\nSchema context:\n{}",
        improvement_system_prompt(),
        request.prompt,
        schema_context(&request.context)?
    );
    let content = call_provider(provider, prompt, 0.15).await?;
    parse_improvement_response(&content)
}

pub async fn test_provider(provider: &AiProviderConfig) -> AiTestResponse {
    match call_provider(
        provider,
        "Return only this JSON: {\"ok\":true,\"message\":\"connected\"}".to_owned(),
        0.0,
    )
    .await
    {
        Ok(_) => AiTestResponse {
            ok: true,
            message: "Provider connected.".to_owned(),
        },
        Err(error) => AiTestResponse {
            ok: false,
            message: error.to_string(),
        },
    }
}

async fn call_provider(
    provider: &AiProviderConfig,
    prompt: String,
    temperature: f32,
) -> anyhow::Result<String> {
    let api_key = provider
        .api_key
        .as_deref()
        .filter(|value| !value.trim().is_empty())
        .ok_or_else(|| anyhow::anyhow!("AI provider API key is required"))?;
    match &provider.kind {
        AiProviderKind::OpenAi | AiProviderKind::OpenAiCompatible => {
            call_openai_compatible(provider, api_key, prompt, temperature).await
        }
        AiProviderKind::Anthropic => call_anthropic(provider, api_key, prompt, temperature).await,
    }
}

async fn call_openai_compatible(
    provider: &AiProviderConfig,
    api_key: &str,
    prompt: String,
    temperature: f32,
) -> anyhow::Result<String> {
    let base_url = provider
        .base_url
        .as_deref()
        .filter(|value| !value.trim().is_empty())
        .unwrap_or("https://api.openai.com/v1")
        .trim_end_matches('/');
    let mut headers = HeaderMap::new();
    headers.insert(
        AUTHORIZATION,
        HeaderValue::from_str(&format!("Bearer {api_key}"))?,
    );
    headers.insert(CONTENT_TYPE, HeaderValue::from_static("application/json"));
    let response = reqwest::Client::new()
        .post(format!("{base_url}/chat/completions"))
        .headers(headers)
        .json(&json!({
            "model": provider.model,
            "temperature": temperature,
            "response_format": { "type": "json_object" },
            "messages": [
                { "role": "system", "content": "You are a PostgreSQL expert. Return valid JSON only." },
                { "role": "user", "content": prompt }
            ]
        }))
        .send()
        .await?;
    let status = response.status();
    let body = response.text().await?;
    if !status.is_success() {
        anyhow::bail!("AI provider returned {status}: {body}");
    }
    let value: Value = serde_json::from_str(&body)?;
    value["choices"][0]["message"]["content"]
        .as_str()
        .map(ToOwned::to_owned)
        .ok_or_else(|| anyhow::anyhow!("AI provider response did not include message content"))
}

async fn call_anthropic(
    provider: &AiProviderConfig,
    api_key: &str,
    prompt: String,
    temperature: f32,
) -> anyhow::Result<String> {
    let base_url = provider
        .base_url
        .as_deref()
        .filter(|value| !value.trim().is_empty())
        .unwrap_or("https://api.anthropic.com")
        .trim_end_matches('/');
    let response = reqwest::Client::new()
        .post(format!("{base_url}/v1/messages"))
        .header("x-api-key", api_key)
        .header("anthropic-version", "2023-06-01")
        .json(&json!({
            "model": provider.model,
            "max_tokens": 1800,
            "temperature": temperature,
            "system": "You are a PostgreSQL expert. Return valid JSON only.",
            "messages": [
                { "role": "user", "content": prompt }
            ]
        }))
        .send()
        .await?;
    let status = response.status();
    let body = response.text().await?;
    if !status.is_success() {
        anyhow::bail!("AI provider returned {status}: {body}");
    }
    let value: Value = serde_json::from_str(&body)?;
    value["content"]
        .as_array()
        .and_then(|items| items.iter().find_map(|item| item["text"].as_str()))
        .map(ToOwned::to_owned)
        .ok_or_else(|| anyhow::anyhow!("AI provider response did not include text content"))
}

fn parse_sql_response(content: &str) -> anyhow::Result<AiSqlResponse> {
    let value = parse_json_content(content)?;
    Ok(AiSqlResponse {
        sql: value["sql"].as_str().unwrap_or_default().trim().to_owned(),
        explanation: value["explanation"].as_str().unwrap_or_default().to_owned(),
        warnings: string_array(&value["warnings"]),
        estimated_cost: None,
        uses_indexes: None,
        raw_plan: None,
    })
}

fn parse_improvement_response(content: &str) -> anyhow::Result<AiImprovementPlanResponse> {
    let value = parse_json_content(content)?;
    Ok(AiImprovementPlanResponse {
        summary: value["summary"].as_str().unwrap_or_default().to_owned(),
        rationale: string_array(&value["rationale"]),
        diagnostic_sql: string_array(&value["diagnosticSql"]),
        improvement_sql: string_array(&value["improvementSql"]),
        rollback_sql: string_array(&value["rollbackSql"]),
        risks: string_array(&value["risks"]),
    })
}

fn parse_json_content(content: &str) -> anyhow::Result<Value> {
    if let Ok(value) = serde_json::from_str(content) {
        return Ok(value);
    }
    let start = content
        .find('{')
        .ok_or_else(|| anyhow::anyhow!("AI response did not include JSON"))?;
    let end = content
        .rfind('}')
        .ok_or_else(|| anyhow::anyhow!("AI response did not include JSON"))?;
    Ok(serde_json::from_str(&content[start..=end])?)
}

fn string_array(value: &Value) -> Vec<String> {
    value
        .as_array()
        .map(|items| {
            items
                .iter()
                .filter_map(|item| item.as_str().map(ToOwned::to_owned))
                .collect()
        })
        .unwrap_or_default()
}

fn schema_context(context: &AiSchemaContext) -> anyhow::Result<String> {
    Ok(serde_json::to_string(context)?)
}

fn sql_system_prompt() -> &'static str {
    r#"Generate one optimized PostgreSQL read-only query for the user.
Rules:
- Return JSON only with keys: sql, explanation, warnings.
- sql must be a single SELECT, WITH ... SELECT, or EXPLAIN statement.
- Never return INSERT, UPDATE, DELETE, ALTER, DROP, CREATE, TRUNCATE, COPY, CALL, DO, or functions that can change state.
- Prefer existing indexes and foreign key relationships from the schema context.
- Add a LIMIT when the user did not ask for all rows.
- Explanation must be short and in Spanish."#
}

fn improvement_system_prompt() -> &'static str {
    r#"Create a PostgreSQL improvement plan.
Rules:
- Return JSON only with keys: summary, rationale, diagnosticSql, improvementSql, rollbackSql, risks.
- diagnosticSql must contain only SELECT/EXPLAIN statements.
- improvementSql can contain DDL/DML only when needed, but must be minimal and safe.
- rollbackSql must undo improvementSql when possible.
- Explain in Spanish why each change helps.
- Prefer indexes, constraints, query rewrites, and schema hygiene based on evidence."#
}
