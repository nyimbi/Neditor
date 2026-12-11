pub(crate) mod chunk;
pub(crate) mod embed;
pub(crate) mod ingest;
pub(crate) mod schema;
pub(crate) mod search;
pub(crate) mod watch;

use std::path::Path;

use crate::ipc_error::IpcError;

pub(crate) const SCHEMA_VERSION: i32 = 5;

pub(crate) struct Index {
    pub(crate) conn: rusqlite::Connection,
    /// The database file, part of the in-memory cache key in search.
    pub(crate) path: std::path::PathBuf,
}

impl Index {
    pub fn open(app_data: &Path, _root: &Path) -> Result<Self, IpcError> {
        std::fs::create_dir_all(app_data)
            .map_err(|e| IpcError::new("index.open", e.to_string()))?;
        let db = app_data.join("index.db");

        let mut rebuilt = false;
        let existing = match rusqlite::Connection::open(&db) {
            Ok(c) => Some(c),
            Err(_) => {
                delete_db_files(&db);
                rebuilt = true;
                None
            }
        };

        if let Some(conn) = &existing {
            let quick: String = conn
                .query_row("PRAGMA quick_check", [], |r| r.get(0))
                .unwrap_or_else(|_| "corrupt".to_string());
            let version: i32 = conn
                .pragma_query_value(None, "user_version", |r| r.get(0))
                .unwrap_or(0);
            if quick != "ok" || version != SCHEMA_VERSION {
                delete_db_files(&db);
                rebuilt = true;
            }
        }
        drop(existing);

        let conn = if rebuilt {
            let c = rusqlite::Connection::open(&db)
                .map_err(|e| IpcError::new("index.open", e.to_string()))?;
            c.execute_batch(
                "PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=2000;",
            )
            .map_err(|e| IpcError::new("index.open", e.to_string()))?;
            schema::create(&c)?;
            c.pragma_update(None, "user_version", SCHEMA_VERSION)
                .map_err(|e| IpcError::new("index.open", e.to_string()))?;
            c
        } else {
            let conn = rusqlite::Connection::open(&db)
                .map_err(|e| IpcError::new("index.open", e.to_string()))?;
            conn.execute_batch(
                "PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=2000;",
            )
            .map_err(|e| IpcError::new("index.open", e.to_string()))?;
            schema::create(&conn)?;
            conn
        };

        Ok(Self { conn, path: db })
    }

    /// Monotonic revision bumped by every index write; search caches on it.
    pub(crate) fn revision(&self) -> i64 {
        self.conn
            .query_row(
                "SELECT value FROM meta WHERE key = 'indexRevision'",
                [],
                |r| r.get::<_, String>(0),
            )
            .ok()
            .and_then(|v| v.parse().ok())
            .unwrap_or(0)
    }

    pub(crate) fn bump_revision(&self) -> Result<(), IpcError> {
        self.conn
            .execute(
                "INSERT INTO meta (key, value) VALUES ('indexRevision', '1')
                 ON CONFLICT(key) DO UPDATE SET value = CAST(value AS INTEGER) + 1",
                [],
            )
            .map_err(|e| IpcError::new("index.query", e.to_string()))?;
        Ok(())
    }

    pub fn delete_file(&self, path: &str) -> Result<(), IpcError> {
        let tx = self
            .conn
            .unchecked_transaction()
            .map_err(|e| IpcError::new("index.query", e.to_string()))?;
        self.conn
            .execute("DELETE FROM chunks_fts WHERE path = ?1", [path])
            .map_err(|e| IpcError::new("index.query", e.to_string()))?;
        self.conn
            .execute(
                "DELETE FROM vectors WHERE chunk_hash IN (SELECT chunk_hash FROM chunks WHERE path = ?1)",
                [path],
            )
            .map_err(|e| IpcError::new("index.query", e.to_string()))?;
        self.conn
            .execute("DELETE FROM chunks WHERE path = ?1", [path])
            .map_err(|e| IpcError::new("index.query", e.to_string()))?;
        self.conn
            .execute("DELETE FROM files WHERE path = ?1", [path])
            .map_err(|e| IpcError::new("index.query", e.to_string()))?;
        self.bump_revision()?;
        tx.commit()
            .map_err(|e| IpcError::new("index.query", e.to_string()))?;
        Ok(())
    }

    /// Delete vectors that no chunk references any more.
    pub fn prune_vectors(&self) -> Result<(), IpcError> {
        self.conn
            .execute(
                "DELETE FROM vectors WHERE chunk_hash NOT IN (SELECT chunk_hash FROM chunks)",
                [],
            )
            .map_err(|e| IpcError::new("index.query", e.to_string()))?;
        Ok(())
    }
}

fn delete_db_files(db: &Path) {
    let _ = std::fs::remove_file(db);
    let _ = std::fs::remove_file(format!("{}-wal", db.display()));
    let _ = std::fs::remove_file(format!("{}-shm", db.display()));
}

use std::collections::HashMap;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::ipc::Channel;
use tokio_util::sync::CancellationToken;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct IndexProgress {
    pub phase: String,
    pub done: u32,
    pub total: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct IndexStatus {
    pub files: u32,
    pub chunks: u32,
    pub embedded: u32,
    pub embedding_model: Option<String>,
    pub running: bool,
    pub last_error: Option<String>,
}

impl IndexStatus {
    fn empty(running: bool, last_error: Option<String>) -> Self {
        Self {
            files: 0,
            chunks: 0,
            embedded: 0,
            embedding_model: None,
            running,
            last_error,
        }
    }
}

struct JobEntry {
    cancel: CancellationToken,
    running: bool,
    last_error: Option<String>,
}

/// One indexing job per workspace root.
#[derive(Default)]
pub(crate) struct IndexJobs(Mutex<HashMap<String, JobEntry>>);

impl IndexJobs {
    fn is_running(&self, root: &str) -> bool {
        self.0
            .lock()
            .ok()
            .and_then(|jobs| jobs.get(root).map(|j| j.running))
            .unwrap_or(false)
    }

    fn last_error(&self, root: &str) -> Option<String> {
        self.0
            .lock()
            .ok()
            .and_then(|jobs| jobs.get(root).and_then(|j| j.last_error.clone()))
    }

    fn finish(&self, root: &str, error: Option<String>) {
        if let Ok(mut jobs) = self.0.lock() {
            if let Some(job) = jobs.get_mut(root) {
                job.running = false;
                job.last_error = error;
            }
        }
    }

    fn set_error(&self, root: &str, error: String) {
        if let Ok(mut jobs) = self.0.lock() {
            if let Some(job) = jobs.get_mut(root) {
                job.last_error = Some(error);
            }
        }
    }
}

fn index_dir(app: &tauri::AppHandle, root: &str) -> Result<std::path::PathBuf, IpcError> {
    use tauri::Manager;
    let key = crate::ai::policy::workspace_key(Some(root));
    let safe: String = key
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
        .collect();
    app.path()
        .app_data_dir()
        .map(|d| d.join("ai").join("index").join(safe))
        .map_err(|e| IpcError::new("index.open", e.to_string()))
}

fn local_runtime(
    base: &str,
    kind: crate::ai::local::locality::RuntimeKind,
) -> Option<Box<dyn crate::ai::local::runtime::LocalRuntime>> {
    use crate::ai::local::locality::RuntimeKind;
    let url = reqwest::Url::parse(base).ok()?;
    Some(match kind {
        RuntimeKind::Ollama => Box::new(crate::ai::local::ollama_runtime::OllamaRuntime::new(url)),
        RuntimeKind::Omlx => Box::new(crate::ai::local::omlx_runtime::OmlxRuntime::new(url)),
        other => Box::new(crate::ai::local::openai_runtime::OpenAiRuntime::new(
            other, url,
        )),
    })
}

/// Pick a healthy local reranking model from the detected runtimes.
async fn resolve_rerank_target(
    detected: &[(String, crate::ai::local::locality::RuntimeKind)],
    trusted_urls: &[String],
) -> Option<(Box<dyn crate::ai::local::runtime::LocalRuntime>, String)> {
    use crate::ai::local::locality::{classify_locality, Locality, ModelFacts};
    use crate::ai::local::registry::LocalModelHealth;
    for (base, kind) in detected {
        let Some(runtime) = local_runtime(base, *kind) else {
            continue;
        };
        if !runtime.info().features.rerank {
            continue;
        }
        let trusted = trusted_urls.iter().any(|entry| entry == base);
        let locality =
            classify_locality(&runtime.info().base, *kind, &ModelFacts::default(), trusted);
        if !matches!(locality, Locality::Local) {
            continue;
        }
        let Ok(models) = runtime.models().await else {
            continue;
        };
        if let Some(model) = models
            .into_iter()
            .find(|model| !matches!(model.health, LocalModelHealth::Error(_)))
        {
            return Some((runtime, model.name));
        }
    }
    None
}

/// Pick a healthy local embedding model from the detected runtimes.
async fn resolve_embedding_target(
    detected: &[(String, crate::ai::local::locality::RuntimeKind)],
    trusted_urls: &[String],
) -> Option<(
    Box<dyn crate::ai::local::runtime::LocalRuntime>,
    String,
    bool,
)> {
    use crate::ai::local::locality::{classify_locality, Locality, ModelFacts};
    use crate::ai::local::registry::{Capability, LocalModelHealth};
    for (base, kind) in detected {
        let Some(runtime) = local_runtime(base, *kind) else {
            continue;
        };
        let trusted = trusted_urls.iter().any(|entry| entry == base);
        let locality =
            classify_locality(&runtime.info().base, *kind, &ModelFacts::default(), trusted);
        if !matches!(locality, Locality::Local) {
            continue;
        }
        let Ok(models) = runtime.models().await else {
            continue;
        };
        if let Some(model) = models.into_iter().find(|model| {
            model.capabilities.contains(&Capability::Embedding)
                && !matches!(model.health, LocalModelHealth::Error(_))
        }) {
            return Some((runtime, model.name, trusted));
        }
    }
    None
}

/// The workspace index, for non-AI callers (links, backlinks).
pub(crate) fn open_index(app: &tauri::AppHandle, root: &str) -> Result<Index, IpcError> {
    let dir = index_dir(app, root)?;
    Index::open(&dir, std::path::Path::new(root))
}

#[tauri::command]
pub(crate) async fn index_open(
    workspace_root: String,
    on_progress: Channel<IndexProgress>,
    jobs: tauri::State<'_, std::sync::Arc<IndexJobs>>,
    ai_state: tauri::State<'_, crate::ai::gateway::AiState>,
    app: tauri::AppHandle,
) -> Result<(), IpcError> {
    let shared = jobs.inner().clone();
    let token = {
        let mut map = shared
            .0
            .lock()
            .map_err(|_| IpcError::new("index.busy", "index state is unavailable"))?;
        if map.get(&workspace_root).map(|j| j.running).unwrap_or(false) {
            return Ok(());
        }
        let token = CancellationToken::new();
        map.insert(
            workspace_root.clone(),
            JobEntry {
                cancel: token.clone(),
                running: true,
                last_error: None,
            },
        );
        token
    };

    let root = std::path::PathBuf::from(workspace_root.clone());
    let detected: Vec<(String, crate::ai::local::locality::RuntimeKind)> = ai_state
        .detected
        .lock()
        .map(|map| map.iter().map(|(k, v)| (k.clone(), *v)).collect())
        .unwrap_or_default();
    let trusted_urls: Vec<String> = crate::ai::policy::app_policy(&app)
        .trusted_local_urls
        .clone();
    let app_for_job = app.clone();
    let shared_for_job = shared.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let result = (|| -> Result<(), IpcError> {
            let dir = index_dir(&app_for_job, &workspace_root)?;
            let index = Index::open(&dir, &root)?;
            let _ = on_progress.send(IndexProgress {
                phase: "scan".into(),
                done: 0,
                total: 0,
            });
            let mut last_total = 0u32;
            ingest::reconcile(&index, &root, &token, &mut |done, total| {
                last_total = total;
                let _ = on_progress.send(IndexProgress {
                    phase: "chunk".into(),
                    done,
                    total,
                });
            })?;
            // Embedding is optional and local only. With no healthy local
            // embedding model the phase is skipped and retrieval stays lexical.
            let target =
                tauri::async_runtime::block_on(resolve_embedding_target(&detected, &trusted_urls));
            if let Some((runtime, model, trusted)) = target {
                let _ = on_progress.send(IndexProgress {
                    phase: "embed".into(),
                    done: 0,
                    total: 0,
                });
                match tauri::async_runtime::block_on(embed::embed_pending(
                    &index,
                    runtime.as_ref(),
                    &model,
                    trusted,
                    &token,
                )) {
                    Ok(_) => {}
                    Err(error) => shared_for_job.set_error(&workspace_root, error.message),
                }
            }

            let _ = on_progress.send(IndexProgress {
                phase: "done".into(),
                done: last_total,
                total: last_total,
            });

            // Keep the job alive watching the workspace until cancelled.
            let watcher = watch::start(&root);
            if let Some(reason) = watcher.poll_reason() {
                shared_for_job.set_error(&workspace_root, reason.to_string());
            }
            while !token.is_cancelled() {
                if watcher.poll_reason().is_none() {
                    match watcher.apply_next(
                        &index,
                        &root,
                        &token,
                        std::time::Duration::from_secs(2),
                    ) {
                        Ok(_) => {}
                        Err(error) => {
                            shared_for_job.set_error(&workspace_root, error.message);
                            break;
                        }
                    }
                } else {
                    // No native events: poll, waking every second so cancel is prompt.
                    let mut waited = 0u64;
                    while waited < watch::POLL_INTERVAL.as_secs() && !token.is_cancelled() {
                        std::thread::sleep(std::time::Duration::from_secs(1));
                        waited += 1;
                    }
                    if token.is_cancelled() {
                        break;
                    }
                    ingest::reconcile(&index, &root, &token, &mut |_, _| {})?;
                }
            }
            Ok(())
        })();
        shared_for_job.finish(&workspace_root, result.err().map(|e| e.message));
    });
    Ok(())
}

#[tauri::command]
pub(crate) async fn index_status(
    workspace_root: String,
    jobs: tauri::State<'_, std::sync::Arc<IndexJobs>>,
    app: tauri::AppHandle,
) -> Result<IndexStatus, IpcError> {
    let running = jobs.is_running(&workspace_root);
    let last_error = jobs.last_error(&workspace_root);
    let dir = index_dir(&app, &workspace_root)?;
    if !dir.join("index.db").exists() {
        return Ok(IndexStatus::empty(running, last_error));
    }
    let root = std::path::PathBuf::from(&workspace_root);
    let index = Index::open(&dir, &root)?;
    let files: i64 = index
        .conn
        .query_row("SELECT count(*) FROM files", [], |r| r.get(0))
        .map_err(|e| IpcError::new("index.query", e.to_string()))?;
    let chunks: i64 = index
        .conn
        .query_row("SELECT count(*) FROM chunks", [], |r| r.get(0))
        .map_err(|e| IpcError::new("index.query", e.to_string()))?;
    let embedded: i64 = index
        .conn
        .query_row("SELECT count(DISTINCT chunk_hash) FROM vectors", [], |r| {
            r.get(0)
        })
        .map_err(|e| IpcError::new("index.query", e.to_string()))?;
    Ok(IndexStatus {
        files: files as u32,
        chunks: chunks as u32,
        embedded: embedded as u32,
        embedding_model: None,
        running,
        last_error,
    })
}

#[tauri::command]
pub(crate) async fn ai_search(
    query: search::SearchQuery,
    ai_state: tauri::State<'_, crate::ai::gateway::AiState>,
    app: tauri::AppHandle,
) -> Result<search::SearchResponse, IpcError> {
    let detected: Vec<(String, crate::ai::local::locality::RuntimeKind)> = ai_state
        .detected
        .lock()
        .map(|map| map.iter().map(|(k, v)| (k.clone(), *v)).collect())
        .unwrap_or_default();
    let trusted_urls: Vec<String> = crate::ai::policy::app_policy(&app)
        .trusted_local_urls
        .clone();
    let app_for_job = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let dir = index_dir(&app_for_job, &query.workspace_root)?;
        if !dir.join("index.db").exists() {
            return Ok(search::SearchResponse {
                hits: Vec::new(),
                mode: "lexical".to_string(),
                reranked: false,
            });
        }
        let root = std::path::PathBuf::from(&query.workspace_root);
        let index = Index::open(&dir, &root)?;
        let target =
            tauri::async_runtime::block_on(resolve_embedding_target(&detected, &trusted_urls));
        let embedder = target.as_ref().map(|(runtime, model, _)| {
            (
                runtime.as_ref() as &dyn crate::ai::local::runtime::LocalRuntime,
                model.as_str(),
            )
        });
        let rerank_target =
            tauri::async_runtime::block_on(resolve_rerank_target(&detected, &trusted_urls));
        let reranker = rerank_target.as_ref().map(|(runtime, model)| {
            (
                runtime.as_ref() as &dyn crate::ai::local::runtime::LocalRuntime,
                model.as_str(),
            )
        });
        tauri::async_runtime::block_on(search::search(&index, &query, embedder, reranker))
    })
    .await
    .map_err(|e| IpcError::new("index.query", e.to_string()))?
}

#[tauri::command]
pub(crate) fn index_cancel(
    workspace_root: String,
    jobs: tauri::State<'_, std::sync::Arc<IndexJobs>>,
) {
    if let Ok(mut map) = jobs.0.lock() {
        if let Some(job) = map.get_mut(&workspace_root) {
            job.cancel.cancel();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[derive(serde::Deserialize)]
    struct Fixture {
        progress: IndexProgress,
        status: IndexStatus,
        search: SearchFixture,
    }

    #[derive(serde::Deserialize)]
    struct SearchFixture {
        query: crate::ai::index::search::SearchQuery,
        response: crate::ai::index::search::SearchResponse,
    }

    #[test]
    fn fixture_parses() {
        let fixture: Fixture =
            serde_json::from_str(include_str!("../../../../tests/fixtures/ipc/index.json"))
                .expect("fixture parses");
        assert_eq!(fixture.progress.phase, "chunk");
        assert_eq!(fixture.progress.done, 2);
        assert_eq!(fixture.progress.total, 5);
        assert_eq!(fixture.status.files, 3);
        assert_eq!(fixture.status.chunks, 7);
        assert_eq!(fixture.status.embedded, 4);
        assert_eq!(fixture.status.embedding_model, None);
        assert!(!fixture.status.running);
        assert_eq!(fixture.status.last_error, None);
    }

    #[test]
    fn search_fixture_parses_and_round_trips() {
        let fixture: Fixture =
            serde_json::from_str(include_str!("../../../../tests/fixtures/ipc/index.json"))
                .expect("fixture parses");
        assert_eq!(fixture.search.query.query, "rank fusion");
        assert_eq!(fixture.search.response.mode, "lexical");
        let round = serde_json::to_value(&fixture.search.response).unwrap();
        let original: serde_json::Value =
            serde_json::from_str(include_str!("../../../../tests/fixtures/ipc/index.json"))
                .unwrap();
        assert_eq!(round, original["search"]["response"]);
    }

    #[test]
    fn serialises_as_camel_case() {
        let value = serde_json::to_value(IndexStatus::empty(false, None)).unwrap();
        assert!(value.get("embeddingModel").is_some());
        assert!(value.get("lastError").is_some());
    }
}
