use keyring::Entry;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::time::Duration;

const SERVICE_NAME: &str = "tech.r4yv.phour";
const AI_KEY_USER: &str = "ai_copilot_api_key";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiCopilotRequest {
    pub provider: String, // "ollama" | "openai"
    pub endpoint: String,
    pub model: String,
    pub system_prompt: String,
    pub user_prompt: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiCopilotResponse {
    pub content: String,
    pub model: String,
}

fn keyring_entry() -> Result<Entry, String> {
    Entry::new(SERVICE_NAME, AI_KEY_USER)
        .map_err(|e| format!("Credential store unavailable: {}", e))
}

pub fn save_ai_api_key(api_key: &str) -> Result<(), String> {
    let trimmed = api_key.trim();
    if trimmed.is_empty() {
        return Err("API key cannot be empty.".to_string());
    }
    keyring_entry()?
        .set_password(trimmed)
        .map_err(|e| format!("Failed saving API key securely: {}", e))
}

pub fn has_ai_api_key() -> bool {
    keyring_entry()
        .ok()
        .and_then(|e| e.get_password().ok())
        .is_some_and(|v| !v.trim().is_empty())
}

pub fn clear_ai_api_key() -> Result<(), String> {
    let entry = keyring_entry()?;
    let _ = entry.delete_credential();
    Ok(())
}

fn load_ai_api_key() -> Option<String> {
    keyring_entry()
        .ok()
        .and_then(|e| e.get_password().ok())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

pub fn validate_endpoint(endpoint: &str, provider: &str) -> Result<String, String> {
    let trimmed = endpoint.trim().trim_end_matches('/');
    if trimmed.is_empty() {
        return Err("AI endpoint URL cannot be empty.".to_string());
    }
    if !(trimmed.starts_with("http://") || trimmed.starts_with("https://")) {
        return Err("AI endpoint must start with http:// or https://".to_string());
    }
    if provider == "openai"
        && trimmed.starts_with("http://")
        && !trimmed.starts_with("http://127.0.0.1")
        && !trimmed.starts_with("http://localhost")
    {
        return Err("Remote OpenAI-compatible endpoints must use https://".to_string());
    }
    Ok(trimmed.to_string())
}

pub async fn list_ollama_models(endpoint: &str) -> Result<Vec<String>, String> {
    let base = validate_endpoint(endpoint, "ollama")?;
    let client = Client::builder()
        .timeout(Duration::from_secs(6))
        .build()
        .map_err(|e| e.to_string())?;
    let url = format!("{}/api/tags", base);
    let resp = client
        .get(&url)
        .send()
        .await
        .map_err(|e| format!("Could not reach Ollama at {}: {}", base, e))?;
    if !resp.status().is_success() {
        return Err(format!("Ollama returned HTTP {}", resp.status().as_u16()));
    }
    let body: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
    let models = body
        .get("models")
        .and_then(|m| m.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|item| item.get("name").and_then(|n| n.as_str()).map(String::from))
                .collect()
        })
        .unwrap_or_default();
    Ok(models)
}

pub async fn run_copilot(req: AiCopilotRequest) -> Result<AiCopilotResponse, String> {
    let provider = req.provider.trim().to_ascii_lowercase();
    let base = validate_endpoint(&req.endpoint, &provider)?;
    let model = req.model.trim();
    if model.is_empty() {
        return Err("Choose a model name first (e.g. llama3.2 or gpt-4o-mini).".to_string());
    }

    let client = Client::builder()
        .timeout(Duration::from_secs(90))
        .build()
        .map_err(|e| e.to_string())?;

    if provider == "ollama" {
        let url = format!("{}/api/chat", base);
        let payload = json!({
            "model": model,
            "stream": false,
            "messages": [
                { "role": "system", "content": req.system_prompt },
                { "role": "user", "content": req.user_prompt }
            ]
        });
        let resp = client
            .post(&url)
            .json(&payload)
            .send()
            .await
            .map_err(|e| format!("Ollama request failed: {}", e))?;
        if !resp.status().is_success() {
            let status = resp.status().as_u16();
            let text = resp.text().await.unwrap_or_default();
            return Err(format!("Ollama error ({}): {}", status, text.chars().take(200).collect::<String>()));
        }
        let body: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
        let content = body
            .pointer("/message/content")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        return Ok(AiCopilotResponse {
            content,
            model: model.to_string(),
        });
    }

    // OpenAI-compatible BYOK endpoint
    let url = if base.ends_with("/v1") {
        format!("{}/chat/completions", base)
    } else {
        format!("{}/v1/chat/completions", base)
    };
    let mut builder = client.post(&url).json(&json!({
        "model": model,
        "temperature": 0.3,
        "messages": [
            { "role": "system", "content": req.system_prompt },
            { "role": "user", "content": req.user_prompt }
        ]
    }));
    if let Some(key) = load_ai_api_key() {
        builder = builder.bearer_auth(key);
    }

    let resp = builder
        .send()
        .await
        .map_err(|e| format!("AI request failed: {}", e))?;
    if !resp.status().is_success() {
        let status = resp.status().as_u16();
        let text = resp.text().await.unwrap_or_default();
        return Err(format!("AI provider error ({}): {}", status, text.chars().take(200).collect::<String>()));
    }
    let body: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
    let content = body
        .pointer("/choices/0/message/content")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    Ok(AiCopilotResponse {
        content,
        model: model.to_string(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validate_endpoint_allows_local_ollama_and_blocks_insecure_remote_openai() {
        assert_eq!(
            validate_endpoint("http://127.0.0.1:11434/", "ollama").unwrap(),
            "http://127.0.0.1:11434"
        );
        assert!(validate_endpoint("https://api.openai.com/v1", "openai").is_ok());
        assert!(validate_endpoint("http://localhost:1234/v1", "openai").is_ok());
        assert!(validate_endpoint("http://api.example.com/v1", "openai").is_err());
        assert!(validate_endpoint("ftp://bad.host", "ollama").is_err());
    }
}
