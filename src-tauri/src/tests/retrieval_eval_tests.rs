use super::*;
use crate::ai::index::ingest::reconcile;
use crate::ai::index::search::{search, SearchQuery};
use crate::ai::index::Index;
use serde_json::Value;
use std::process::Command;
use std::time::Instant;
use tokio_util::sync::CancellationToken;

fn generate_workspace(out: &Path) {
    let script =
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../scripts/gen-retrieval-workspace.mjs");
    let status = Command::new("node")
        .arg(script)
        .arg("--out")
        .arg(out)
        .arg("--files")
        .arg("200")
        .status()
        .expect("run the retrieval generator");
    assert!(status.success());
}

fn query(text: &str, root: &Path) -> SearchQuery {
    SearchQuery {
        workspace_root: path_to_string(root),
        query: text.to_string(),
        current_path: None,
        heading_path: None,
        linked_paths: vec![],
        limit: Some(8),
        rerank: false,
    }
}

#[test]
fn retrieval_recall_floor() {
    let workspace = tempfile::TempDir::new().expect("workspace");
    let data = tempfile::TempDir::new().expect("data");
    generate_workspace(workspace.path());
    let index = Index::open(data.path(), workspace.path()).expect("index");
    reconcile(
        &index,
        workspace.path(),
        &CancellationToken::new(),
        &mut |_, _| {},
    )
    .expect("ingest");

    let corpus = include_str!("../../../evals/retrieval/queries.jsonl");
    let mut total = 0usize;
    let mut found = 0usize;
    let mut reciprocal = 0.0f64;
    for line in corpus.lines().filter(|line| !line.trim().is_empty()) {
        let case: Value = serde_json::from_str(line).expect("query line");
        let text = case["query"].as_str().expect("query");
        let relevant = &case["relevant"][0];
        let path = relevant["path"].as_str().expect("path");
        let heading = relevant["headingPath"].as_str().expect("heading");
        let response = tauri::async_runtime::block_on(search(
            &index,
            &query(text, workspace.path()),
            None,
            None,
        ))
        .expect("search");
        total += 1;
        // Small units merge forward when chunked, so the heading of the chunk
        // holding a section's text may be its successor's. The unique token
        // is what identifies the section.
        let token = text.split_whitespace().next().unwrap_or("");
        let _ = heading;
        for (rank, hit) in response.hits.iter().enumerate() {
            if hit.path == path && hit.text.contains(token) {
                found += 1;
                reciprocal += 1.0 / (rank as f64 + 1.0);
                break;
            }
        }
    }
    let recall = found as f64 / total as f64;
    let mrr = reciprocal / total as f64;
    println!("recall@8 {recall:.3}, MRR {mrr:.3} over {total} queries");
    assert!(recall >= 0.85, "recall@8 {recall:.3} is below 0.85");
}

#[test]
#[ignore = "retrieval latency benchmark"]
fn retrieval_latency_p95() {
    let workspace = tempfile::TempDir::new().expect("workspace");
    let data = tempfile::TempDir::new().expect("data");
    let index = Index::open(data.path(), workspace.path()).expect("index");
    // 50,000 synthetic chunks, inserted directly so the benchmark measures
    // search, not chunking.
    let transaction = index.conn.unchecked_transaction().expect("transaction");
    index
        .conn
        .execute(
            "INSERT INTO files (path, mtime, size, hash) VALUES ('notes/big.md', 1, 1, 'h')",
            [],
        )
        .expect("file row");
    for i in 0..50_000 {
        let text = format!("paragraph {i} about revenue, risk and delivery margin");
        index
            .conn
            .execute(
                "INSERT INTO chunks (path, heading_path, start_line, end_line, text, chunk_hash)
                 VALUES ('notes/big.md', 'Section', ?1, ?2, ?3, ?4)",
                rusqlite::params![i as i64, i as i64 + 1, text, format!("hash-{i}")],
            )
            .expect("chunk");
        let id = index.conn.last_insert_rowid();
        index
            .conn
            .execute(
                "INSERT INTO chunks_fts (rowid, path, title, content) VALUES (?1, 'notes/big.md', 'Doc', ?2)",
                rusqlite::params![id, text],
            )
            .expect("fts");
    }
    transaction.commit().expect("commit");

    let mut durations = Vec::new();
    for i in 0..100 {
        let text = format!("revenue risk delivery margin {i}");
        let started = Instant::now();
        let response = tauri::async_runtime::block_on(search(
            &index,
            &query(&text, workspace.path()),
            None,
            None,
        ))
        .expect("search");
        let _ = response;
        durations.push(started.elapsed().as_secs_f64() * 1000.0);
    }
    durations.sort_by(|a, b| a.partial_cmp(b).expect("finite"));
    let p95 = durations[(durations.len() as f64 * 0.95) as usize];
    println!("ai_search p95 {p95:.2} ms over {} queries", durations.len());
    assert!(p95 < 150.0, "p95 {p95:.2} ms exceeds 150 ms");
}
