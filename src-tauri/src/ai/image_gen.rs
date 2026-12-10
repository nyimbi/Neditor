use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use tauri::ipc::Channel;

use crate::ai::image_output::sanitize_image;
use crate::filesystem::resolve_within_workspace;
use crate::ipc_error::IpcError;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageRequest {
    pub run_id: String,
    pub runtime_url: String,
    pub workspace_root: String,
    pub prompt: String,
    pub width: u32,
    pub height: u32,
    pub seed: Option<u64>,
    pub count: u8,
    pub out_dir: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageEvent {
    pub index: u8,
    pub progress: f32,
}

#[tauri::command]
pub async fn ai_generate_image(
    request: ImageRequest,
    on_event: Channel<ImageEvent>,
) -> Result<Vec<String>, IpcError> {
    if request.count == 0 || request.count > 4 {
        return Err(IpcError::new("ai.request", "count must be 1..=4"));
    }
    let base = request.runtime_url.trim_end_matches('/').to_string();
    let out_root = resolve_within_workspace(&request.out_dir, Some(&request.workspace_root), true)
        .map_err(|e| IpcError::new("ai.request", e.to_string()))?;

    std::fs::create_dir_all(&out_root).map_err(|e| IpcError::new("ai.request", e.to_string()))?;

    let sd = base.contains("sdcpp");
    let mut paths = Vec::new();
    for i in 0..request.count {
        let _ = on_event.send(ImageEvent {
            index: i,
            progress: 0.0,
        });
        let bytes = if sd {
            generate_sd(&base, &request, i).await?
        } else {
            generate_openai(&base, &request).await?
        };
        let clean = sanitize_image(&bytes)?;
        let file = out_root.join(format!("image-{}.png", i));
        std::fs::write(&file, clean).map_err(|e| IpcError::new("ai.request", e.to_string()))?;
        let rel = file
            .strip_prefix(&request.workspace_root)
            .unwrap_or(&file)
            .to_string_lossy()
            .to_string();
        paths.push(rel);
        let _ = on_event.send(ImageEvent {
            index: i,
            progress: 1.0,
        });
    }
    Ok(paths)
}

async fn generate_openai(base: &str, request: &ImageRequest) -> Result<Vec<u8>, IpcError> {
    let client = reqwest::Client::new();
    let body = serde_json::json!({
        "prompt": request.prompt,
        "n": 1,
        "size": format!("{}x{}", request.width, request.height),
        "response_format": "b64_json",
        "seed": request.seed,
    });
    let resp = client
        .post(format!("{}/v1/images/generations", base))
        .json(&body)
        .send()
        .await
        .map_err(|e| IpcError::retriable("ai.network", e.to_string()))?;
    if !resp.status().is_success() {
        return Err(IpcError::new(
            "ai.badResponse",
            format!("status {}", resp.status()),
        ));
    }
    let json: serde_json::Value = resp
        .json()
        .await
        .map_err(|e| IpcError::new("ai.badResponse", e.to_string()))?;
    let b64 = json
        .get("data")
        .and_then(|d| d.get(0))
        .and_then(|d| d.get("b64_json"))
        .and_then(|v| v.as_str())
        .ok_or_else(|| IpcError::new("ai.badResponse", "missing b64_json"))?;
    use base64::Engine;
    base64::engine::general_purpose::STANDARD
        .decode(b64)
        .map_err(|e| IpcError::new("ai.badResponse", e.to_string()))
}

async fn generate_sd(base: &str, request: &ImageRequest, index: u8) -> Result<Vec<u8>, IpcError> {
    let client = reqwest::Client::new();
    let body = serde_json::json!({
        "prompt": request.prompt,
        "width": request.width,
        "height": request.height,
        "seed": request.seed,
        "batch_count": 1,
    });
    let resp = client
        .post(format!("{}/sdcpp/v1/img_gen", base))
        .json(&body)
        .send()
        .await
        .map_err(|e| IpcError::retriable("ai.network", e.to_string()))?;
    if !resp.status().is_success() {
        return Err(IpcError::new(
            "ai.badResponse",
            format!("status {}", resp.status()),
        ));
    }
    let json: serde_json::Value = resp
        .json()
        .await
        .map_err(|e| IpcError::new("ai.badResponse", e.to_string()))?;
    let job_id = json
        .get("id")
        .or_else(|| json.get("job_id"))
        .and_then(|v| v.as_str())
        .ok_or_else(|| IpcError::new("ai.badResponse", "missing job id"))?
        .to_string();

    // poll
    for _ in 0..120 {
        tokio::time::sleep(std::time::Duration::from_millis(100)).await;
        let r = client
            .get(format!("{}/sdcpp/v1/jobs/{}", base, job_id))
            .send()
            .await
            .map_err(|e| IpcError::retriable("ai.network", e.to_string()))?;
        let j: serde_json::Value = r.json().await.unwrap_or_default();
        let status = j.get("status").and_then(|v| v.as_str()).unwrap_or("");
        if status == "done" || status == "completed" {
            // fetch image bytes from url or b64
            if let Some(b64) = j.get("image").and_then(|v| v.as_str()) {
                use base64::Engine;
                return base64::engine::general_purpose::STANDARD
                    .decode(b64)
                    .map_err(|e| IpcError::new("ai.badResponse", e.to_string()));
            }
            if let Some(url) = j.get("url").and_then(|v| v.as_str()) {
                let bytes = client
                    .get(format!("{}{}", base, url))
                    .send()
                    .await
                    .map_err(|e| IpcError::retriable("ai.network", e.to_string()))?
                    .bytes()
                    .await
                    .map_err(|e| IpcError::retriable("ai.network", e.to_string()))?;
                return Ok(bytes.to_vec());
            }
            return Err(IpcError::new("ai.badResponse", "no image in job result"));
        }
        if status == "failed" || status == "error" {
            return Err(IpcError::new("ai.badResponse", "job failed"));
        }
        let _ = index;
    }
    Err(IpcError::new("ai.badResponse", "job timed out"))
}

#[cfg(test)]
mod tests {
    use super::*;
    // path escape test via resolve
    #[test]
    fn path_escape_refused() {
        let r = resolve_within_workspace("../escape.png", Some("/tmp/ws"), true);
        assert!(r.is_err());
    }
}
