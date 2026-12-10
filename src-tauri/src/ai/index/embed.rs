use serde_json::json;
use tokio_util::sync::CancellationToken;

use crate::ai::index::Index;
use crate::ai::local::embed::{embed_all, template_version, EmbedInput};
use crate::ai::local::locality::{classify_locality, Locality, ModelFacts};
use crate::ai::local::runtime::LocalRuntime;
use crate::ipc_error::IpcError;

const META_KEY: &str = "activeEmbeddingSet";
const BATCH: usize = 32;

/// Embed new chunk hashes for the target `(model_digest, template_version, dim)`.
///
/// Local runtimes only: indexing a workspace with a remote embedding provider
/// would send every document off the device, so it is refused before any
/// request. Returns the active embedding model name once the new set covers
/// every chunk (and the old set is deleted), or `None` while it is incomplete.
pub(crate) async fn embed_pending(
    index: &Index,
    runtime: &dyn LocalRuntime,
    model: &str,
    user_trusts_url: bool,
    token: &CancellationToken,
) -> Result<Option<String>, IpcError> {
    let info = runtime.info();
    let locality = classify_locality(
        &info.base,
        info.kind,
        &ModelFacts::default(),
        user_trusts_url,
    );
    if !matches!(locality, Locality::Local) {
        return Err(IpcError::new(
            "ai.remoteBlocked",
            "Embedding is local only: indexing would send the workspace off this device.",
        ));
    }

    let digest = model.to_string();
    let version = template_version(model);

    let dim_hint: Option<u32> = index
        .conn
        .query_row(
            "SELECT dim FROM vectors WHERE model_digest = ?1 AND template_version = ?2 LIMIT 1",
            rusqlite::params![digest, version],
            |r| r.get(0),
        )
        .ok();

    let pending_sql = match dim_hint {
        Some(_) => {
            "SELECT DISTINCT chunk_hash, text FROM chunks
             WHERE chunk_hash NOT IN (
                 SELECT chunk_hash FROM vectors
                 WHERE model_digest = ?1 AND template_version = ?2 AND dim = ?3
             )"
        }
        None => "SELECT DISTINCT chunk_hash, text FROM chunks",
    };
    let pending: Vec<(String, String)> = {
        let mut stmt = index
            .conn
            .prepare(pending_sql)
            .map_err(|e| IpcError::new("index.query", e.to_string()))?;
        let mut rows = match dim_hint {
            Some(dim) => stmt.query(rusqlite::params![digest, version, dim]),
            None => stmt.query([]),
        }
        .map_err(|e| IpcError::new("index.query", e.to_string()))?;
        let mut out = Vec::new();
        while let Some(row) = rows
            .next()
            .map_err(|e| IpcError::new("index.query", e.to_string()))?
        {
            out.push((
                row.get::<_, String>(0)
                    .map_err(|e| IpcError::new("index.query", e.to_string()))?,
                row.get::<_, String>(1)
                    .map_err(|e| IpcError::new("index.query", e.to_string()))?,
            ));
        }
        out
    };

    let mut dim = dim_hint;
    for batch in pending.chunks(BATCH) {
        if token.is_cancelled() {
            return Ok(None);
        }
        let inputs: Vec<EmbedInput> = batch
            .iter()
            .map(|(_, text)| EmbedInput::Document { title: "", text })
            .collect();
        let vectors = embed_all(runtime, model, &inputs, token).await?;
        if vectors.is_empty() {
            continue;
        }
        let batch_dim = vectors[0].len() as u32;
        dim = Some(batch_dim);
        let tx = index
            .conn
            .unchecked_transaction()
            .map_err(|e| IpcError::new("index.query", e.to_string()))?;
        for ((hash, _), vector) in batch.iter().zip(vectors.iter()) {
            let mut bytes = Vec::with_capacity(vector.len() * 4);
            for value in vector {
                bytes.extend_from_slice(&value.to_le_bytes());
            }
            index
                .conn
                .execute(
                    "INSERT OR REPLACE INTO vectors (chunk_hash, model_digest, template_version, dim, data)
                     VALUES (?1, ?2, ?3, ?4, ?5)",
                    rusqlite::params![hash, digest, version, batch_dim, bytes],
                )
                .map_err(|e| IpcError::new("index.query", e.to_string()))?;
        }
        index.bump_revision()?;
        tx.commit()
            .map_err(|e| IpcError::new("index.query", e.to_string()))?;
    }

    let Some(dim) = dim else {
        return Ok(None);
    };
    let total: i64 = index
        .conn
        .query_row("SELECT count(DISTINCT chunk_hash) FROM chunks", [], |r| {
            r.get(0)
        })
        .map_err(|e| IpcError::new("index.query", e.to_string()))?;
    if total == 0 {
        return Ok(None);
    }
    let missing: i64 = index
        .conn
        .query_row(
            "SELECT count(DISTINCT chunk_hash) FROM chunks
             WHERE chunk_hash NOT IN (
                 SELECT chunk_hash FROM vectors
                 WHERE model_digest = ?1 AND template_version = ?2 AND dim = ?3
             )",
            rusqlite::params![digest, version, dim],
            |r| r.get(0),
        )
        .map_err(|e| IpcError::new("index.query", e.to_string()))?;
    if missing > 0 {
        return Ok(None);
    }

    // The new set covers everything: make it active and drop the old rows.
    let value = json!({
        "model": model,
        "modelDigest": digest,
        "templateVersion": version,
        "dim": dim,
    })
    .to_string();
    let tx = index
        .conn
        .unchecked_transaction()
        .map_err(|e| IpcError::new("index.query", e.to_string()))?;
    index
        .conn
        .execute(
            "INSERT INTO meta (key, value) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            rusqlite::params![META_KEY, value],
        )
        .map_err(|e| IpcError::new("index.query", e.to_string()))?;
    index
        .conn
        .execute(
            "DELETE FROM vectors WHERE NOT (model_digest = ?1 AND template_version = ?2 AND dim = ?3)",
            rusqlite::params![digest, version, dim],
        )
        .map_err(|e| IpcError::new("index.query", e.to_string()))?;
    index.bump_revision()?;
    tx.commit()
        .map_err(|e| IpcError::new("index.query", e.to_string()))?;
    Ok(Some(model.to_string()))
}

/// The active embedding model name, if a complete set was activated.
pub(crate) fn active_model(index: &Index) -> Option<String> {
    let value: String = index
        .conn
        .query_row("SELECT value FROM meta WHERE key = ?1", [META_KEY], |r| {
            r.get(0)
        })
        .ok()?;
    let json: serde_json::Value = serde_json::from_str(&value).ok()?;
    json.get("model")
        .and_then(|m| m.as_str())
        .map(str::to_string)
}

/// The active embedding set `(model_digest, template_version, dim)`.
pub(crate) fn active_set(index: &Index) -> Option<(String, u32, u32)> {
    let value: String = index
        .conn
        .query_row("SELECT value FROM meta WHERE key = ?1", [META_KEY], |r| {
            r.get(0)
        })
        .ok()?;
    let json: serde_json::Value = serde_json::from_str(&value).ok()?;
    Some((
        json.get("modelDigest")?.as_str()?.to_string(),
        json.get("templateVersion")?.as_u64()? as u32,
        json.get("dim")?.as_u64()? as u32,
    ))
}
