use crate::models::RemoteWorkspace;
use keyring::Entry;

const KEYRING_SERVICE: &str = "tech.r4yv.phour";
const KEYRING_USER: &str = "phour-web-sync-token";

pub fn save_sync_token(token: &str) -> Result<(), String> {
    let trimmed = token.trim();
    if trimmed.is_empty() {
        return Err("Sync token cannot be empty".to_string());
    }
    let entry = Entry::new(KEYRING_SERVICE, KEYRING_USER).map_err(|e| e.to_string())?;
    entry
        .set_password(trimmed)
        .map_err(|e| format!("Failed saving token in Windows Credential Manager: {}", e))
}

pub fn load_sync_token() -> Result<Option<String>, String> {
    let entry = Entry::new(KEYRING_SERVICE, KEYRING_USER).map_err(|e| e.to_string())?;
    match entry.get_password() {
        Ok(tok) if !tok.trim().is_empty() => Ok(Some(tok)),
        Ok(_) => Ok(None),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(format!("Failed reading Credential Manager: {}", e)),
    }
}

pub fn clear_sync_token() -> Result<(), String> {
    let entry = Entry::new(KEYRING_SERVICE, KEYRING_USER).map_err(|e| e.to_string())?;
    match entry.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(format!("Failed clearing token: {}", e)),
    }
}

pub async fn fetch_remote_workspaces(base_url: &str) -> Result<Vec<RemoteWorkspace>, String> {
    let token = load_sync_token()?.ok_or_else(|| "Not connected to Phour Web yet".to_string())?;
    let endpoint = format!(
        "{}/api/sync/desktop/workspaces",
        base_url.trim_end_matches('/')
    );

    let client = reqwest::Client::new();
    let res = client
        .get(&endpoint)
        .bearer_auth(token)
        .send()
        .await
        .map_err(|e| format!("Network error reaching Phour Web: {}", e))?;

    if !res.status().is_success() {
        return Err(format!(
            "Phour Web returned status {} (check that your Sync Token is valid)",
            res.status()
        ));
    }

    #[derive(serde::Deserialize)]
    struct WorkspaceResponse {
        workspaces: Vec<RemoteWorkspace>,
    }

    let body: WorkspaceResponse = res
        .json()
        .await
        .map_err(|e| format!("Unexpected response from Phour Web: {}", e))?;

    Ok(body.workspaces)
}
