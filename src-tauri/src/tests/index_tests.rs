use super::*;
use crate::ai::index::ingest::{reconcile, update_paths};
use crate::ai::index::Index;
use tokio_util::sync::CancellationToken;

fn setup() -> (tempfile::TempDir, Index) {
    let dir = tempfile::TempDir::new().expect("temp dir");
    let index = Index::open(dir.path(), dir.path()).expect("index");
    (dir, index)
}

fn write(root: &Path, name: &str, text: &str) {
    let path = root.join(name);
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).expect("parent");
    }
    fs::write(path, text).expect("write");
}

fn run(index: &Index, root: &Path) {
    reconcile(index, root, &CancellationToken::new(), &mut |_, _| {}).expect("reconcile");
}

fn counts(index: &Index) -> (i64, i64, i64) {
    let files = index
        .conn
        .query_row("SELECT count(*) FROM files", [], |r| r.get(0))
        .unwrap();
    let chunks = index
        .conn
        .query_row("SELECT count(*) FROM chunks", [], |r| r.get(0))
        .unwrap();
    let fts = index
        .conn
        .query_row("SELECT count(*) FROM chunks_fts", [], |r| r.get(0))
        .unwrap();
    (files, chunks, fts)
}

#[test]
fn first_ingest() {
    let (dir, index) = setup();
    write(dir.path(), "a.md", "# A\n\nhello world");
    write(dir.path(), "notes/b.txt", "plain text");
    write(dir.path(), "skip.png", "not text");
    run(&index, dir.path());
    let (files, chunks, fts) = counts(&index);
    assert_eq!(files, 2);
    assert!(chunks >= 2);
    assert_eq!(chunks, fts);
}

#[test]
fn touch_without_change_keeps_chunks() {
    let (dir, index) = setup();
    write(dir.path(), "a.md", "# A\n\nhello world");
    run(&index, dir.path());
    let before = counts(&index);
    let file = fs::File::options()
        .write(true)
        .open(dir.path().join("a.md"))
        .unwrap();
    let later = std::time::SystemTime::now() + std::time::Duration::from_secs(5);
    file.set_modified(later).unwrap();
    run(&index, dir.path());
    assert_eq!(counts(&index), before);
}

#[test]
fn edit_replaces_chunks() {
    let (dir, index) = setup();
    write(dir.path(), "a.md", "# A\n\nalpha");
    run(&index, dir.path());
    write(dir.path(), "a.md", "# A\n\nbeta beta beta");
    run(&index, dir.path());
    let text: String = index
        .conn
        .query_row("SELECT group_concat(text) FROM chunks", [], |r| r.get(0))
        .unwrap();
    assert!(text.contains("beta"));
    assert!(!text.contains("alpha"));
    let fts: String = index
        .conn
        .query_row("SELECT group_concat(content) FROM chunks_fts", [], |r| {
            r.get(0)
        })
        .unwrap();
    assert!(!fts.contains("alpha"));
}

#[test]
fn delete_removes_rows() {
    let (dir, index) = setup();
    write(dir.path(), "a.md", "alpha");
    write(dir.path(), "b.md", "beta");
    run(&index, dir.path());
    fs::remove_file(dir.path().join("a.md")).unwrap();
    run(&index, dir.path());
    let (files, _, _) = counts(&index);
    assert_eq!(files, 1);
    let paths: String = index
        .conn
        .query_row("SELECT group_concat(path) FROM files", [], |r| r.get(0))
        .unwrap();
    assert!(!paths.contains("a.md"));
}

#[cfg(unix)]
#[test]
fn escaping_symlink_skipped() {
    use std::os::unix::fs::symlink;
    let outside = tempfile::TempDir::new().unwrap();
    fs::write(outside.path().join("secret.md"), "outside").unwrap();
    let (dir, index) = setup();
    symlink(outside.path().join("secret.md"), dir.path().join("link.md")).unwrap();
    write(dir.path(), "inside.md", "inside");
    run(&index, dir.path());
    let paths: String = index
        .conn
        .query_row("SELECT group_concat(path) FROM files", [], |r| r.get(0))
        .unwrap();
    assert!(!paths.contains("link.md"));
    assert!(paths.contains("inside.md"));
}

#[test]
fn canary_absent_from_every_table() {
    let (dir, index) = setup();
    write(
        dir.path(),
        "canary.md",
        "# C\n\nbefore <!-- redact:start --> ZZ-CANARY-REDACT <!-- redact:end --> after",
    );
    run(&index, dir.path());
    for (table, column) in [
        ("chunks", "text"),
        ("chunks_fts", "content"),
        ("files", "path"),
    ] {
        let sql = format!("SELECT count(*) FROM {table} WHERE {column} LIKE '%ZZ-CANARY-REDACT%'");
        let n: i64 = index.conn.query_row(&sql, [], |r| r.get(0)).unwrap();
        assert_eq!(n, 0, "{table} contains the canary");
    }
}

#[test]
fn update_paths_ingests_one_file() {
    let (dir, index) = setup();
    write(dir.path(), "a.md", "alpha");
    update_paths(&index, dir.path(), &[PathBuf::from("a.md")]).unwrap();
    let (files, _, _) = counts(&index);
    assert_eq!(files, 1);
}

#[test]
fn cancel_stops_between_files_and_a_second_run_completes() {
    let (dir, index) = setup();
    for i in 0..3 {
        write(dir.path(), &format!("f{i}.md"), &format!("file {i}"));
    }
    let cancel = CancellationToken::new();
    let mut seen = 0u32;
    reconcile(&index, dir.path(), &cancel, &mut |_, _| {
        seen += 1;
        cancel.cancel();
    })
    .expect("first reconcile");
    assert_eq!(seen, 1);
    let files: i64 = index
        .conn
        .query_row("SELECT count(*) FROM files", [], |r| r.get(0))
        .unwrap();
    assert_eq!(files, 1);

    run(&index, dir.path());
    let files: i64 = index
        .conn
        .query_row("SELECT count(*) FROM files", [], |r| r.get(0))
        .unwrap();
    assert_eq!(files, 3);
}

mod embedding {
    use super::*;
    use crate::ai::index::embed::{active_model, active_set, embed_pending};
    use crate::ai::local::health::Health;
    use crate::ai::local::locality::RuntimeKind;
    use crate::ai::local::registry::LocalModel;
    use crate::ai::local::runtime::{unsupported, Features, LocalRuntime, Runtime};
    use crate::ai::providers::ProviderAdapter;
    use crate::ai::types::Role;
    use crate::ipc_error::IpcError;
    use serde_json::Value;
    use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
    use std::sync::Arc;
    use tiny_http::{Header, Response, Server};

    struct EmbedStub {
        base: String,
        requests: Arc<AtomicUsize>,
        stop: Arc<AtomicBool>,
        handle: Option<std::thread::JoinHandle<()>>,
    }

    impl EmbedStub {
        fn start(cancel_after_first: Option<CancellationToken>) -> Self {
            let server = Server::http("127.0.0.1:0").expect("embed stub");
            let base = format!("http://{}", server.server_addr());
            let requests = Arc::new(AtomicUsize::new(0));
            let stop = Arc::new(AtomicBool::new(false));
            let counter = requests.clone();
            let stopped = stop.clone();
            let handle = std::thread::spawn(move || {
                while !stopped.load(Ordering::SeqCst) {
                    let Ok(Some(mut request)) =
                        server.recv_timeout(std::time::Duration::from_millis(50))
                    else {
                        continue;
                    };
                    let mut body = String::new();
                    let _ = std::io::Read::read_to_string(request.as_reader(), &mut body);
                    let n = serde_json::from_str::<Value>(&body)
                        .ok()
                        .and_then(|v| v.get("input").and_then(|i| i.as_array()).map(|a| a.len()))
                        .unwrap_or(1);
                    let count = counter.fetch_add(1, Ordering::SeqCst) + 1;
                    if count == 1 {
                        if let Some(token) = &cancel_after_first {
                            token.cancel();
                        }
                    }
                    let embeddings: Vec<Vec<f32>> = (0..n)
                        .map(|i| vec![i as f32 + 1.0, 1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 7.0])
                        .collect();
                    let payload = serde_json::json!({ "embeddings": embeddings }).to_string();
                    let header =
                        Header::from_bytes(&b"Content-Type"[..], &b"application/json"[..]).unwrap();
                    let _ = request.respond(Response::from_string(payload).with_header(header));
                }
            });
            Self {
                base,
                requests,
                stop,
                handle: Some(handle),
            }
        }

        fn request_count(&self) -> usize {
            self.requests.load(Ordering::SeqCst)
        }
    }

    impl Drop for EmbedStub {
        fn drop(&mut self) {
            self.stop.store(true, Ordering::SeqCst);
            if let Some(handle) = self.handle.take() {
                let _ = handle.join();
            }
        }
    }

    struct StubRuntime {
        runtime: Runtime,
    }

    impl StubRuntime {
        fn new(base: &str) -> Self {
            Self {
                runtime: Runtime {
                    id: base.to_string(),
                    kind: RuntimeKind::LlamaCpp,
                    base: reqwest::Url::parse(base).expect("url"),
                    version: None,
                    features: Features {
                        embed: true,
                        ..Default::default()
                    },
                },
            }
        }
    }

    #[async_trait::async_trait]
    impl LocalRuntime for StubRuntime {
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
            panic!("adapter is not used by embedding tests")
        }

        async fn embed(
            &self,
            model: &str,
            inputs: &[Value],
            dimensions: Option<u32>,
        ) -> Result<Vec<Vec<f32>>, IpcError> {
            let body = serde_json::json!({
                "model": model,
                "input": inputs,
                "dimensions": dimensions,
                "truncate": false,
            });
            let response = reqwest::Client::new()
                .post(format!("{}/api/embed", self.runtime.base))
                .json(&body)
                .send()
                .await
                .map_err(|e| IpcError::new("ai.network", e.to_string()))?;
            let value: Value = response
                .json()
                .await
                .map_err(|e| IpcError::new("ai.badResponse", e.to_string()))?;
            let rows = value
                .get("embeddings")
                .and_then(|rows| rows.as_array())
                .ok_or_else(|| IpcError::new("ai.badResponse", "missing embeddings"))?;
            Ok(rows
                .iter()
                .map(|row| {
                    row.as_array()
                        .expect("row")
                        .iter()
                        .map(|n| n.as_f64().expect("number") as f32)
                        .collect()
                })
                .collect())
        }

        async fn rerank(
            &self,
            _model: &str,
            _query: &str,
            _documents: &[String],
        ) -> Result<Vec<f32>, IpcError> {
            Err(unsupported("rerank"))
        }

        async fn unload(&self, _model: &str) -> Result<(), IpcError> {
            Err(unsupported("unload"))
        }
    }

    fn seed(index: &Index, root: &Path, files: usize) {
        for i in 0..files {
            write(root, &format!("f{i}.md"), &format!("document number {i}"));
        }
        run(index, root);
    }

    fn vector_rows(index: &Index) -> i64 {
        index
            .conn
            .query_row("SELECT count(*) FROM vectors", [], |r| r.get(0))
            .unwrap()
    }

    #[tokio::test]
    async fn embeds_only_new_hashes() {
        let (dir, index) = setup();
        seed(&index, dir.path(), 2);
        let stub = EmbedStub::start(None);
        let runtime = StubRuntime::new(&stub.base);
        let token = CancellationToken::new();

        let active = embed_pending(&index, &runtime, "embeddinggemma:270m", true, &token)
            .await
            .expect("embed");
        assert_eq!(active.as_deref(), Some("embeddinggemma:270m"));
        assert_eq!(stub.request_count(), 1);
        assert_eq!(active_model(&index).as_deref(), Some("embeddinggemma:270m"));
        let rows = vector_rows(&index);
        assert!(rows >= 2);

        // A second run has nothing new to embed.
        embed_pending(&index, &runtime, "embeddinggemma:270m", true, &token)
            .await
            .expect("second embed");
        assert_eq!(stub.request_count(), 1);
    }

    #[tokio::test]
    async fn model_change_keeps_the_old_set_active_until_complete() {
        let (dir, index) = setup();
        seed(&index, dir.path(), 3);
        let stub = EmbedStub::start(None);
        let runtime = StubRuntime::new(&stub.base);
        let token = CancellationToken::new();
        embed_pending(&index, &runtime, "model-a", true, &token)
            .await
            .expect("first model");
        let old = active_set(&index).expect("active set");
        assert_eq!(old.0, "model-a");

        // Enough chunks for a second batch; cancel after the first request.
        seed(&index, dir.path(), 70);
        let cancel = CancellationToken::new();
        let stub2 = EmbedStub::start(Some(cancel.clone()));
        let runtime2 = StubRuntime::new(&stub2.base);
        let result = embed_pending(&index, &runtime2, "model-b", true, &cancel).await;
        assert_eq!(
            result.expect("cancelled run returns"),
            None,
            "the run stops early"
        );
        assert_eq!(active_set(&index).expect("active set"), old);
        let partial: i64 = index
            .conn
            .query_row(
                "SELECT count(*) FROM vectors WHERE model_digest = 'model-b'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert!(partial > 0, "the first batch was stored");
    }

    #[tokio::test]
    async fn remote_runtime_is_refused_with_no_request() {
        let (dir, index) = setup();
        seed(&index, dir.path(), 1);
        let stub = EmbedStub::start(None);
        let runtime = StubRuntime::new("http://10.255.255.1:8000");
        let token = CancellationToken::new();
        let error = embed_pending(&index, &runtime, "model", true, &token)
            .await
            .expect_err("remote refused");
        assert_eq!(error.code, "ai.remoteBlocked");
        assert_eq!(stub.request_count(), 0);
    }
}
