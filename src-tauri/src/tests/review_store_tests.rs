use super::*;
use crate::review_store::{review_load, review_move, review_save};
use serde_json::json;

fn workspace() -> (tempfile::TempDir, PathBuf) {
    let dir = tempfile::TempDir::new().unwrap();
    let doc = dir.path().join("doc.md");
    fs::write(&doc, "# Doc").unwrap();
    (dir, doc)
}

fn load_request(root: &Path, doc: &Path) -> crate::review_store::ReviewLoadRequest {
    serde_json::from_value(json!({
        "workspaceRoot": path_to_string(root),
        "docPath": path_to_string(doc),
    }))
    .unwrap()
}

fn save_request(
    root: &Path,
    doc: &Path,
    file: serde_json::Value,
    expected: Option<String>,
) -> crate::review_store::ReviewSaveRequest {
    serde_json::from_value(json!({
        "workspaceRoot": path_to_string(root),
        "docPath": path_to_string(doc),
        "file": file,
        "expectedHash": expected,
    }))
    .unwrap()
}

fn move_request(
    root: &Path,
    from: &Path,
    to: &Path,
    copy: bool,
) -> crate::review_store::ReviewMoveRequest {
    serde_json::from_value(json!({
        "workspaceRoot": path_to_string(root),
        "fromPath": path_to_string(from),
        "toPath": path_to_string(to),
        "copy": copy,
    }))
    .unwrap()
}

#[test]
fn round_trip() {
    let (dir, doc) = workspace();
    let empty = review_load(load_request(dir.path(), &doc)).unwrap();
    assert!(empty.file.is_none());
    assert!(empty.hash.is_none());

    let file =
        json!({ "version": 1, "docPath": "doc.md", "threads": [], "memory": [], "dismissed": [] });
    let saved = review_save(save_request(dir.path(), &doc, file.clone(), None)).unwrap();
    let loaded = review_load(load_request(dir.path(), &doc)).unwrap();
    assert_eq!(loaded.file, Some(file));
    assert_eq!(loaded.hash, Some(saved.hash.clone()));

    // A save with the current hash succeeds.
    review_save(save_request(
        dir.path(),
        &doc,
        json!({ "version": 1 }),
        Some(saved.hash),
    ))
    .unwrap();
}

#[test]
fn a_dotdot_escape_is_rejected() {
    let (dir, _doc) = workspace();
    let outside = dir.path().parent().unwrap().join("outside.md");
    fs::write(&outside, "# Outside").unwrap();
    let error = review_load(load_request(dir.path(), &outside)).unwrap_err();
    assert_eq!(error.code, "review.outsideWorkspace");
    let _ = fs::remove_file(outside);
}

#[cfg(unix)]
#[test]
fn a_symlink_escape_is_rejected() {
    let (dir, _doc) = workspace();
    let outside = tempfile::TempDir::new().unwrap();
    let outside_doc = outside.path().join("secret.md");
    fs::write(&outside_doc, "# Secret").unwrap();
    let link = dir.path().join("link.md");
    std::os::unix::fs::symlink(&outside_doc, &link).unwrap();
    let error = review_load(load_request(dir.path(), &link)).unwrap_err();
    assert_eq!(error.code, "review.outsideWorkspace");
}

#[test]
fn a_stale_hash_is_a_conflict() {
    let (dir, doc) = workspace();
    let first = review_save(save_request(
        dir.path(),
        &doc,
        json!({ "version": 1 }),
        None,
    ))
    .unwrap();
    review_save(save_request(
        dir.path(),
        &doc,
        json!({ "version": 2 }),
        None,
    ))
    .unwrap();
    let error = review_save(save_request(
        dir.path(),
        &doc,
        json!({ "version": 3 }),
        Some(first.hash),
    ))
    .unwrap_err();
    assert_eq!(error.code, "review.conflict");
    assert!(error.retriable);
}

#[test]
fn corrupt_json_is_preserved() {
    let (dir, doc) = workspace();
    review_save(save_request(
        dir.path(),
        &doc,
        json!({ "version": 1 }),
        None,
    ))
    .unwrap();
    let review_dir = dir.path().join(".neditor").join("review");
    let sidecar = fs::read_dir(&review_dir)
        .unwrap()
        .next()
        .unwrap()
        .unwrap()
        .path();
    fs::write(&sidecar, "{ not json").unwrap();
    let error = review_load(load_request(dir.path(), &doc)).unwrap_err();
    assert_eq!(error.code, "review.corrupt");
    assert_eq!(fs::read_to_string(&sidecar).unwrap(), "{ not json");
}

#[test]
fn rename_moves_and_save_as_copies() {
    let (dir, doc) = workspace();
    let other = dir.path().join("other.md");
    fs::write(&other, "# Other").unwrap();
    review_save(save_request(
        dir.path(),
        &doc,
        json!({ "version": 1 }),
        None,
    ))
    .unwrap();

    review_move(move_request(dir.path(), &doc, &other, false)).unwrap();
    assert!(review_load(load_request(dir.path(), &doc))
        .unwrap()
        .file
        .is_none());
    let moved = review_load(load_request(dir.path(), &other))
        .unwrap()
        .file
        .unwrap();
    assert_eq!(moved["docPath"], "other.md");

    let third = dir.path().join("third.md");
    fs::write(&third, "# Third").unwrap();
    review_move(move_request(dir.path(), &other, &third, true)).unwrap();
    assert!(review_load(load_request(dir.path(), &other))
        .unwrap()
        .file
        .is_some());
    assert!(review_load(load_request(dir.path(), &third))
        .unwrap()
        .file
        .is_some());
}
