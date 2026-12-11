use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tokio_util::sync::CancellationToken;

use crate::ai::index::embed::active_set;
use crate::ai::index::Index;
use crate::ai::local::embed::{embed_all, EmbedInput};
use crate::ai::local::runtime::LocalRuntime;
use crate::ipc_error::IpcError;

const DEFAULT_LIMIT: u32 = 8;
const MAX_LIMIT: u32 = 50;
const MAX_PER_FILE: usize = 3;
const RRF_K: f64 = 60.0;

/// Common English words carry no retrieval signal.
const STOPWORDS: &[&str] = &[
    "a", "an", "and", "are", "as", "at", "be", "but", "by", "for", "from", "has", "have", "he",
    "her", "his", "i", "in", "is", "it", "its", "of", "on", "or", "she", "that", "the", "their",
    "them", "they", "this", "to", "was", "we", "were", "will", "with", "you",
];

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SearchQuery {
    #[allow(dead_code)]
    pub workspace_root: String,
    pub query: String,
    #[serde(default)]
    pub current_path: Option<String>,
    #[serde(default)]
    pub heading_path: Option<String>,
    #[serde(default)]
    pub linked_paths: Vec<String>,
    #[serde(default)]
    pub limit: Option<u32>,
    #[serde(default)]
    pub rerank: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Ranks {
    pub lexical: Option<u32>,
    pub vector: Option<u32>,
    pub link: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Hit {
    pub id: i64,
    pub path: String,
    pub title: String,
    pub heading_path: String,
    pub start_line: u32,
    pub end_line: u32,
    pub text: String,
    pub chunk_hash: String,
    pub ranks: Ranks,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SearchResponse {
    pub hits: Vec<Hit>,
    pub mode: String,
    pub reranked: bool,
}

fn is_cjk(ch: char) -> bool {
    matches!(ch as u32, 0x3040..=0x30FF | 0x3400..=0x4DBF | 0x4E00..=0x9FFF | 0xF900..=0xFAFF | 0xAC00..=0xD7AF)
}

/// Split into search terms: ASCII/general alphanumeric runs and CJK runs,
/// lowercased, stopwords dropped.
pub(crate) fn terms(query: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut ascii = String::new();
    let mut cjk = String::new();
    let flush = |ascii: &mut String, cjk: &mut String, out: &mut Vec<String>| {
        if !ascii.is_empty() {
            let term = ascii.to_lowercase();
            if !STOPWORDS.contains(&term.as_str()) {
                out.push(term);
            }
            ascii.clear();
        }
        if !cjk.is_empty() {
            out.push(std::mem::take(cjk));
        }
    };
    for ch in query.chars() {
        if is_cjk(ch) {
            if !ascii.is_empty() {
                flush(&mut ascii, &mut cjk, &mut out);
            }
            cjk.push(ch);
        } else if ch.is_alphanumeric() {
            if !cjk.is_empty() {
                flush(&mut ascii, &mut cjk, &mut out);
            }
            ascii.push(ch);
        } else {
            flush(&mut ascii, &mut cjk, &mut out);
        }
    }
    flush(&mut ascii, &mut cjk, &mut out);
    out
}

/// A quoted-OR FTS expression, or `None` when the query has no terms.
pub(crate) fn fts_expression(query: &str) -> Option<String> {
    let terms = terms(query);
    if terms.is_empty() {
        return None;
    }
    let quoted: Vec<String> = terms
        .iter()
        .map(|term| format!("\"{}\"", term.replace('"', "\"\"")))
        .collect();
    Some(quoted.join(" OR "))
}

fn lexical_list(
    index: &Index,
    query: &str,
    only_paths: Option<&[String]>,
) -> Result<Vec<i64>, IpcError> {
    let Some(expression) = fts_expression(query) else {
        return Ok(Vec::new());
    };
    let mut sql = String::from("SELECT rowid FROM chunks_fts WHERE chunks_fts MATCH ?1");
    if let Some(paths) = only_paths {
        if paths.is_empty() {
            return Ok(Vec::new());
        }
        let placeholders = vec!["?"; paths.len()].join(", ");
        sql.push_str(&format!(" AND path IN ({placeholders})"));
    }
    sql.push_str(" ORDER BY bm25(chunks_fts, 4.0, 2.0, 1.0) LIMIT 50");
    let mut stmt = index
        .conn
        .prepare(&sql)
        .map_err(|e| IpcError::new("index.query", e.to_string()))?;
    let params = std::iter::once(expression).chain(only_paths.unwrap_or(&[]).iter().cloned());
    let rows = stmt
        .query_map(rusqlite::params_from_iter(params), |r| r.get::<_, i64>(0))
        .map_err(|e| IpcError::new("index.query", e.to_string()))?;
    Ok(rows.filter_map(Result::ok).collect())
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum ListKind {
    Lexical,
    Vector,
    Link,
}

#[derive(Debug, Clone)]
pub(crate) struct Fused {
    pub id: i64,
    pub ranks: Ranks,
    pub score: f64,
}

/// Reciprocal Rank Fusion: `score = sum 1 / (60 + rank)`, rank from 1.
/// Ties break on the chunk id.
pub(crate) fn fuse(lists: &[(ListKind, Vec<i64>)]) -> Vec<Fused> {
    let mut scores: HashMap<i64, (Ranks, f64)> = HashMap::new();
    for (kind, ids) in lists {
        for (i, id) in ids.iter().enumerate() {
            let rank = (i + 1) as u32;
            let entry = scores.entry(*id).or_insert_with(|| {
                (
                    Ranks {
                        lexical: None,
                        vector: None,
                        link: None,
                    },
                    0.0,
                )
            });
            match kind {
                ListKind::Lexical => entry.0.lexical = Some(rank),
                ListKind::Vector => entry.0.vector = Some(rank),
                ListKind::Link => entry.0.link = Some(rank),
            }
            entry.1 += 1.0 / (RRF_K + f64::from(rank));
        }
    }
    let mut fused: Vec<Fused> = scores
        .into_iter()
        .map(|(id, (ranks, score))| Fused { id, ranks, score })
        .collect();
    fused.sort_by(|a, b| {
        b.score
            .partial_cmp(&a.score)
            .expect("finite scores")
            .then(a.id.cmp(&b.id))
    });
    fused
}

fn limit_of(query: &SearchQuery) -> usize {
    query.limit.unwrap_or(DEFAULT_LIMIT).min(MAX_LIMIT) as usize
}

fn dot(a: &[f32], b: &[f32]) -> f32 {
    a.iter().zip(b.iter()).map(|(x, y)| x * y).sum()
}

/// Rank chunk ids by cosine (vectors are normalised), top 50, ties by id.
fn rank_vector(query: &[f32], matrix: &[(i64, Vec<f32>)]) -> Vec<i64> {
    let mut scored: Vec<(f32, i64)> = matrix
        .iter()
        .map(|(id, vector)| (dot(query, vector), *id))
        .collect();
    scored.sort_by(|a, b| {
        b.0.partial_cmp(&a.0)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then(a.1.cmp(&b.1))
    });
    scored.into_iter().take(50).map(|(_, id)| id).collect()
}

struct CachedMatrix {
    key: (PathBuf, i64, String, u32, u32),
    matrix: Vec<(i64, Vec<f32>)>,
}

/// The vector matrix for the active set, cached until the next index write.
static MATRIX_CACHE: Mutex<Option<CachedMatrix>> = Mutex::new(None);

fn vector_matrix(
    index: &Index,
    digest: &str,
    version: u32,
    dim: u32,
) -> Result<Vec<(i64, Vec<f32>)>, IpcError> {
    let key = (
        index.path.clone(),
        index.revision(),
        digest.to_string(),
        version,
        dim,
    );
    if let Ok(cache) = MATRIX_CACHE.lock() {
        if let Some(cached) = cache.as_ref() {
            if cached.key == key {
                return Ok(cached.matrix.clone());
            }
        }
    }
    let mut stmt = index
        .conn
        .prepare(
            "SELECT c.id, v.data FROM vectors v JOIN chunks c ON c.chunk_hash = v.chunk_hash
             WHERE v.model_digest = ?1 AND v.template_version = ?2 AND v.dim = ?3",
        )
        .map_err(|e| IpcError::new("index.query", e.to_string()))?;
    let rows = stmt
        .query_map(rusqlite::params![digest, version, dim], |r| {
            Ok((r.get::<_, i64>(0)?, r.get::<_, Vec<u8>>(1)?))
        })
        .map_err(|e| IpcError::new("index.query", e.to_string()))?;
    let mut matrix = Vec::new();
    for row in rows.filter_map(Result::ok) {
        let (id, bytes) = row;
        let vector: Vec<f32> = bytes
            .chunks_exact(4)
            .map(|c| f32::from_le_bytes([c[0], c[1], c[2], c[3]]))
            .collect();
        matrix.push((id, vector));
    }
    if let Ok(mut cache) = MATRIX_CACHE.lock() {
        *cache = Some(CachedMatrix {
            key,
            matrix: matrix.clone(),
        });
    }
    Ok(matrix)
}

async fn vector_list(
    index: &Index,
    query: &SearchQuery,
    embedder: Option<(&dyn LocalRuntime, &str)>,
) -> Result<Option<Vec<i64>>, IpcError> {
    let Some((digest, version, dim)) = active_set(index) else {
        return Ok(None);
    };
    let Some((runtime, model)) = embedder else {
        return Ok(None);
    };
    let matrix = vector_matrix(index, &digest, version, dim)?;
    if matrix.is_empty() {
        return Ok(None);
    }
    let token = CancellationToken::new();
    let embedded = tokio::time::timeout(
        Duration::from_secs(2),
        embed_all(runtime, model, &[EmbedInput::Query(&query.query)], &token),
    )
    .await;
    let Ok(Ok(mut vectors)) = embedded else {
        return Ok(None);
    };
    if vectors.is_empty() {
        return Ok(None);
    }
    Ok(Some(rank_vector(&vectors.remove(0), &matrix)))
}

fn link_list(index: &Index, query: &SearchQuery) -> Result<Vec<i64>, IpcError> {
    if query.linked_paths.is_empty() {
        return Ok(Vec::new());
    }
    let root = Path::new(&query.workspace_root);
    let Ok(root_canonical) = std::fs::canonicalize(root) else {
        return Ok(Vec::new());
    };
    let allowed: Vec<String> = query
        .linked_paths
        .iter()
        .filter_map(|path| {
            let path = PathBuf::from(path);
            let path = if path.is_absolute() {
                path
            } else {
                root.join(path)
            };
            let canonical = std::fs::canonicalize(path).ok()?;
            if !canonical.starts_with(&root_canonical) {
                return None;
            }
            canonical
                .strip_prefix(&root_canonical)
                .ok()
                .map(|rel| rel.to_string_lossy().replace('\\', "/"))
        })
        .collect();
    lexical_list(index, &query.query, Some(&allowed))
}

/// Reorder the top 20 fused chunks by the reranker's scores. On a timeout
/// (1.5 s) or any error the fused order is kept and `false` is returned.
async fn apply_rerank(
    index: &Index,
    fused: &mut [Fused],
    query_text: &str,
    runtime: &dyn LocalRuntime,
    model: &str,
) -> bool {
    let count = fused.len().min(20);
    if count == 0 {
        return false;
    }
    let mut texts = Vec::with_capacity(count);
    for entry in &fused[..count] {
        let text: String =
            match index
                .conn
                .query_row("SELECT text FROM chunks WHERE id = ?1", [entry.id], |r| {
                    r.get(0)
                }) {
                Ok(text) => text,
                Err(_) => return false,
            };
        texts.push(text);
    }
    let scores = tokio::time::timeout(
        Duration::from_millis(1500),
        runtime.rerank(model, query_text, &texts),
    )
    .await;
    let scores = match scores {
        Ok(Ok(scores)) if scores.len() == count => scores,
        _ => return false,
    };
    let original: Vec<Fused> = fused[..count].to_vec();
    let mut order: Vec<(f32, usize)> = scores
        .iter()
        .copied()
        .enumerate()
        .map(|(i, score)| (score, i))
        .collect();
    order.sort_by(|a, b| {
        b.0.partial_cmp(&a.0)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then(a.1.cmp(&b.1))
    });
    for (slot, (_, i)) in order.iter().enumerate() {
        fused[slot] = original[*i].clone();
    }
    true
}

pub(crate) async fn search(
    index: &Index,
    query: &SearchQuery,
    embedder: Option<(&dyn LocalRuntime, &str)>,
    reranker: Option<(&dyn LocalRuntime, &str)>,
) -> Result<SearchResponse, IpcError> {
    let mut lists = vec![(ListKind::Lexical, lexical_list(index, &query.query, None)?)];
    let mut mode = "lexical";
    if let Some(vector) = vector_list(index, query, embedder).await? {
        lists.push((ListKind::Vector, vector));
        mode = "hybrid";
    }
    let link = link_list(index, query)?;
    if !link.is_empty() {
        lists.push((ListKind::Link, link));
    }
    let mut fused = fuse(&lists);
    let mut reranked = false;
    if query.rerank {
        if let Some((runtime, model)) = reranker {
            reranked = apply_rerank(index, &mut fused, &query.query, runtime, model).await;
        }
    }
    let limit = limit_of(query);
    let mut hits = Vec::new();
    let mut per_file: HashMap<String, usize> = HashMap::new();
    for entry in fused {
        if hits.len() >= limit {
            break;
        }
        let row = index.conn.query_row(
            "SELECT path, heading_path, start_line, end_line, text, chunk_hash FROM chunks WHERE id = ?1",
            [entry.id],
            |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, i64>(2)? as u32,
                    r.get::<_, i64>(3)? as u32,
                    r.get::<_, String>(4)?,
                    r.get::<_, String>(5)?,
                ))
            },
        );
        let Ok((path, heading_path, start_line, end_line, text, chunk_hash)) = row else {
            continue;
        };
        if query.current_path.as_deref() == Some(path.as_str())
            && query.heading_path.as_deref() == Some(heading_path.as_str())
        {
            continue;
        }
        let count = per_file.entry(path.clone()).or_default();
        if *count >= MAX_PER_FILE {
            continue;
        }
        *count += 1;
        let title = text
            .split_once('\n')
            .map(|(prefix, _)| prefix)
            .unwrap_or(&text)
            .split(" > ")
            .next()
            .unwrap_or("")
            .to_string();
        hits.push(Hit {
            id: entry.id,
            path,
            title,
            heading_path,
            start_line,
            end_line,
            text,
            chunk_hash,
            ranks: entry.ranks,
        });
    }
    Ok(SearchResponse {
        hits,
        mode: mode.to_string(),
        reranked,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ai::index::Index;
    use tempfile::TempDir;

    fn setup() -> (TempDir, Index) {
        let dir = TempDir::new().unwrap();
        let index = Index::open(dir.path(), dir.path()).unwrap();
        (dir, index)
    }

    fn add(index: &Index, path: &str, heading: &str, title: &str, body: &str) -> i64 {
        index
            .conn
            .execute(
                "INSERT OR IGNORE INTO files (path, mtime, size, hash) VALUES (?1, 1, 1, 'h')",
                [path],
            )
            .unwrap();
        index
            .conn
            .execute(
                "INSERT INTO chunks (path, heading_path, start_line, end_line, text, chunk_hash)
                 VALUES (?1, ?2, 1, 2, ?3, ?4)",
                rusqlite::params![
                    path,
                    heading,
                    format!("{title} > {heading}\n{body}"),
                    format!("hash-{path}-{heading}-{title}")
                ],
            )
            .unwrap();
        let id = index.conn.last_insert_rowid();
        index
            .conn
            .execute(
                "INSERT INTO chunks_fts (rowid, path, title, content) VALUES (?1, ?2, ?3, ?4)",
                rusqlite::params![id, path, title, body],
            )
            .unwrap();
        id
    }

    fn query(text: &str) -> SearchQuery {
        SearchQuery {
            workspace_root: ".".into(),
            query: text.into(),
            current_path: None,
            heading_path: None,
            linked_paths: vec![],
            limit: None,
            rerank: false,
        }
    }

    #[tokio::test]
    async fn title_match_outranks_body_match() {
        let (_dir, index) = setup();
        let title_hit = add(&index, "a.md", "A", "Widget design", "nothing here");
        add(
            &index,
            "b.md",
            "B",
            "Other",
            "the widget appears in the body only",
        );
        let response = search(&index, &query("widget"), None, None).await.unwrap();
        assert_eq!(response.hits[0].id, title_hit);
    }

    #[tokio::test]
    async fn quotes_and_operators_cannot_break_fts() {
        let (_dir, index) = setup();
        add(&index, "a.md", "A", "A", "alpha beta");
        for text in [
            "\"alpha",
            "alpha OR *",
            "NEAR(",
            "-alpha",
            "alpha AND",
            "^beta",
        ] {
            let response = search(&index, &query(text), None, None)
                .await
                .expect("query does not error");
            let _ = response;
        }
    }

    #[tokio::test]
    async fn per_file_cap() {
        let (_dir, index) = setup();
        for i in 0..5 {
            add(&index, "a.md", &format!("H{i}"), "T", "shared word");
        }
        add(&index, "b.md", "B", "T", "shared word");
        let response = search(&index, &query("shared"), None, None).await.unwrap();
        let from_a = response.hits.iter().filter(|h| h.path == "a.md").count();
        assert_eq!(from_a, 3);
    }

    #[tokio::test]
    async fn current_section_skipped() {
        let (_dir, index) = setup();
        add(&index, "a.md", "Intro", "T", "target word");
        add(&index, "a.md", "Next", "T", "target word");
        let mut q = query("target");
        q.current_path = Some("a.md".into());
        q.heading_path = Some("Intro".into());
        let response = search(&index, &q, None, None).await.unwrap();
        assert!(response.hits.iter().all(|h| h.heading_path != "Intro"));
        assert!(response.hits.iter().any(|h| h.heading_path == "Next"));
    }

    #[test]
    fn fusion_arithmetic() {
        let fused = fuse(&[
            (ListKind::Lexical, vec![10, 20]),
            (ListKind::Vector, vec![20, 30]),
        ]);
        assert_eq!(fused[0].id, 20);
        assert_eq!(fused[0].ranks.lexical, Some(2));
        assert_eq!(fused[0].ranks.vector, Some(1));
        let expected = 1.0 / 62.0 + 1.0 / 61.0;
        assert!((fused[0].score - expected).abs() < 1e-12);
        assert_eq!(fused[1].id, 10);
        assert_eq!(fused[2].id, 30);
    }

    #[test]
    fn cjk_run_is_one_term() {
        assert_eq!(terms("中文 测试 and more"), vec!["中文", "测试", "more"]);
    }

    fn add_vector(index: &Index, id: i64, hash: &str, vector: &[f32]) {
        let bytes: Vec<u8> = vector.iter().flat_map(|v| v.to_le_bytes()).collect();
        index
            .conn
            .execute(
                "INSERT OR REPLACE INTO vectors (chunk_hash, model_digest, template_version, dim, data)
                 VALUES (?1, 'model', 1, ?2, ?3)",
                rusqlite::params![hash, vector.len() as u32, bytes],
            )
            .unwrap();
        let _ = id;
    }

    #[tokio::test]
    async fn semantic_only_hit_appears() {
        let (_dir, index) = setup();
        let a = add(&index, "a.md", "A", "A", "apples and oranges");
        let b = add(&index, "b.md", "B", "B", "completely unrelated words");
        // Hand-made vectors: query [1, 0] matches b only.
        index
            .conn
            .execute("UPDATE chunks SET chunk_hash = 'ha' WHERE id = ?1", [a])
            .unwrap();
        index
            .conn
            .execute("UPDATE chunks SET chunk_hash = 'hb' WHERE id = ?1", [b])
            .unwrap();
        add_vector(&index, a, "ha", &[0.0, 1.0]);
        add_vector(&index, b, "hb", &[1.0, 0.0]);
        let matrix = vector_matrix(&index, "model", 1, 2).unwrap();
        let ranked = rank_vector(&[1.0, 0.0], &matrix);
        assert_eq!(ranked[0], b, "the semantic-only chunk ranks first");
    }

    #[tokio::test]
    async fn linked_file_is_boosted() {
        let (dir, index) = setup();
        let root = dir.path().join("ws");
        std::fs::create_dir_all(&root).unwrap();
        for name in ["a.md", "b.md", "c.md"] {
            std::fs::write(root.join(name), "shared word").unwrap();
        }
        std::fs::write(dir.path().join("outside.md"), "shared word").unwrap();
        add(&index, "a.md", "A", "A", "shared word");
        add(&index, "b.md", "B", "B", "shared word");
        add(&index, "c.md", "C", "C", "shared word");
        let mut q = query("shared");
        q.workspace_root = root.to_string_lossy().to_string();
        q.linked_paths = vec!["b.md".into()];
        let response = search(&index, &q, None, None).await.unwrap();
        let b = response
            .hits
            .iter()
            .find(|h| h.path == "b.md")
            .expect("b hit");
        assert_eq!(b.ranks.link, Some(1));
        let position = response.hits.iter().position(|h| h.path == "b.md").unwrap();
        assert!(
            position < response.hits.len() - 1,
            "linked file ranks above the last"
        );

        let mut outside = query("shared");
        outside.workspace_root = root.to_string_lossy().to_string();
        outside.linked_paths = vec!["../outside.md".into()];
        let plain = search(&index, &outside, None, None).await.unwrap();
        assert!(plain.hits.iter().all(|h| h.ranks.link.is_none()));
    }

    #[tokio::test]
    async fn no_active_set_gives_lexical_mode() {
        let (_dir, index) = setup();
        add(&index, "a.md", "A", "A", "alpha");
        let response = search(&index, &query("alpha"), None, None).await.unwrap();
        assert_eq!(response.mode, "lexical");
        let empty = search(&index, &query("zzz"), None, None).await.unwrap();
        assert_eq!(empty.mode, "lexical");
    }

    mod rerank_tests {
        use super::*;
        use crate::ai::local::health::Health;
        use crate::ai::local::locality::RuntimeKind;
        use crate::ai::local::registry::LocalModel;
        use crate::ai::local::runtime::{unsupported, Features, LocalRuntime, Runtime};
        use crate::ai::providers::ProviderAdapter;
        use crate::ai::types::Role;
        use std::sync::{Arc, Mutex};
        use tiny_http::{Header, Response, Server};

        struct RerankStub {
            runtime: Runtime,
        }

        fn start(delay: std::time::Duration) -> (RerankStub, Arc<Mutex<usize>>) {
            let server = Server::http("127.0.0.1:0").expect("rerank stub");
            let base = format!("http://{}", server.server_addr());
            let calls = Arc::new(Mutex::new(0usize));
            let counter = calls.clone();
            std::thread::spawn(move || {
                for mut request in server.incoming_requests() {
                    let mut body = String::new();
                    let _ = std::io::Read::read_to_string(request.as_reader(), &mut body);
                    *counter.lock().unwrap() += 1;
                    std::thread::sleep(delay);
                    let n = serde_json::from_str::<serde_json::Value>(&body)
                        .ok()
                        .and_then(|v| {
                            v.get("documents")
                                .and_then(|d| d.as_array())
                                .map(|a| a.len())
                        })
                        .unwrap_or(0);
                    let results: Vec<serde_json::Value> = (0..n)
                        .map(|i| {
                            serde_json::json!({ "index": i, "relevance_score": (i + 1) as f32 })
                        })
                        .collect();
                    let payload = serde_json::json!({ "results": results }).to_string();
                    let header =
                        Header::from_bytes(&b"Content-Type"[..], &b"application/json"[..]).unwrap();
                    let _ = request.respond(Response::from_string(payload).with_header(header));
                }
            });
            let stub = RerankStub {
                runtime: Runtime {
                    id: base.clone(),
                    kind: RuntimeKind::Omlx,
                    base: reqwest::Url::parse(&base).unwrap(),
                    version: None,
                    features: Features {
                        rerank: true,
                        ..Default::default()
                    },
                },
            };
            (stub, calls)
        }

        #[async_trait::async_trait]
        impl LocalRuntime for RerankStub {
            fn info(&self) -> &Runtime {
                &self.runtime
            }

            async fn models(&self) -> Result<Vec<LocalModel>, IpcError> {
                Err(unsupported("models"))
            }

            async fn probe(&self, _model: &str, _role: Role) -> Health {
                Health {
                    ok: false,
                    error: Some("not used".into()),
                    output: None,
                }
            }

            fn adapter(&self, _role: Role) -> Box<dyn ProviderAdapter> {
                panic!("adapter is not used by rerank tests")
            }

            async fn embed(
                &self,
                _model: &str,
                _inputs: &[serde_json::Value],
                _dimensions: Option<u32>,
            ) -> Result<Vec<Vec<f32>>, IpcError> {
                Err(unsupported("embed"))
            }

            async fn rerank(
                &self,
                _model: &str,
                query: &str,
                documents: &[String],
            ) -> Result<Vec<f32>, IpcError> {
                let response = reqwest::Client::new()
                    .post(format!("{}/v1/rerank", self.runtime.base))
                    .json(&serde_json::json!({ "query": query, "documents": documents }))
                    .send()
                    .await
                    .map_err(|e| IpcError::new("ai.network", e.to_string()))?;
                let value: serde_json::Value = response
                    .json()
                    .await
                    .map_err(|e| IpcError::new("ai.badResponse", e.to_string()))?;
                let mut scores = vec![0f32; documents.len()];
                for result in value
                    .get("results")
                    .and_then(|r| r.as_array())
                    .into_iter()
                    .flatten()
                {
                    if let (Some(index), Some(score)) = (
                        result.get("index").and_then(|v| v.as_u64()),
                        result.get("relevance_score").and_then(|v| v.as_f64()),
                    ) {
                        if let Some(slot) = scores.get_mut(index as usize) {
                            *slot = score as f32;
                        }
                    }
                }
                Ok(scores)
            }

            async fn unload(&self, _model: &str) -> Result<(), IpcError> {
                Err(unsupported("unload"))
            }
        }

        fn rerank_query(text: &str) -> SearchQuery {
            let mut q = query(text);
            q.rerank = true;
            q
        }

        #[tokio::test]
        async fn rerank_reorders_the_top_hits() {
            let (_dir, index) = setup();
            add(&index, "a.md", "A", "A", "shared one");
            add(&index, "b.md", "B", "B", "shared two");
            add(&index, "c.md", "C", "C", "shared three");
            let (stub, calls) = start(Duration::from_millis(0));
            let plain = search(&index, &query("shared"), None, None).await.unwrap();
            let reranked = search(
                &index,
                &rerank_query("shared"),
                None,
                Some((&stub, "model")),
            )
            .await
            .unwrap();
            assert_eq!(*calls.lock().unwrap(), 1);
            assert!(reranked.reranked);
            let plain_ids: Vec<i64> = plain.hits.iter().map(|h| h.id).collect();
            let reranked_ids: Vec<i64> = reranked.hits.iter().map(|h| h.id).collect();
            assert_ne!(plain_ids, reranked_ids);
            assert_eq!(
                reranked_ids,
                plain_ids.iter().rev().copied().collect::<Vec<_>>()
            );
        }

        #[tokio::test]
        async fn stalled_reranker_falls_back_within_two_seconds() {
            let (_dir, index) = setup();
            add(&index, "a.md", "A", "A", "shared one");
            add(&index, "b.md", "B", "B", "shared two");
            let (stub, _calls) = start(Duration::from_secs(3));
            let started = std::time::Instant::now();
            let response = search(
                &index,
                &rerank_query("shared"),
                None,
                Some((&stub, "model")),
            )
            .await
            .unwrap();
            assert!(started.elapsed() < std::time::Duration::from_secs(2));
            assert!(!response.reranked);
        }
    }
}
