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
