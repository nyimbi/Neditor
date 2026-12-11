use super::*;

#[test]
fn file_duplicate_and_rename_commands_move_content() {
    let unique = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .expect("system time should be after epoch")
        .as_nanos();
    let root = std::env::temp_dir().join(format!("neditor-file-test-{unique}"));
    fs::create_dir_all(&root).expect("create test dir");
    let source = root.join("source.md");
    let copy = root.join("copy.md");
    let renamed = root.join("renamed.md");
    fs::write(&source, "hello").expect("write source");

    let duplicated = duplicate_file(DuplicateFileRequest {
        from: path_to_string(&source),
        to: path_to_string(&copy),
        workspace_root: None,
    })
    .expect("duplicate file");
    assert_eq!(duplicated.text, "hello");

    let metadata = rename_file(RenameFileRequest {
        from: path_to_string(&copy),
        to: path_to_string(&renamed),
        workspace_root: None,
    })
    .expect("rename file");
    assert!(metadata.exists);
    assert!(renamed.exists());
    fs::remove_dir_all(root).expect("clean test dir");
}

#[test]
fn copy_data_source_file_is_binary_safe_project_relative_and_collision_safe() {
    let unique = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .expect("system time should be after epoch")
        .as_nanos();
    let root = std::env::temp_dir().join(format!("neditor-data-source-copy-test-{unique}"));
    let external = std::env::temp_dir().join(format!("neditor-data-source-external-{unique}"));
    let docs = root.join("docs");
    fs::create_dir_all(&docs).expect("create docs dir");
    fs::create_dir_all(&external).expect("create external dir");
    let document = docs.join("proposal.md");
    let source = external.join("Revenue Sheet.xlsx");
    let bytes = vec![0, 159, 146, 150, b'X', b'L', b'S', b'X'];
    fs::write(&document, "# Proposal").expect("write document");
    fs::write(&source, &bytes).expect("write binary source");

    let copied = copy_data_source_file(CopyDataSourceFileRequest {
        source_path: path_to_string(&source),
        document_path: Some(path_to_string(&document)),
        workspace_root: Some(path_to_string(&root)),
    })
    .expect("copy data source");

    assert_eq!(copied.relative_path, "data/Revenue-Sheet.xlsx");
    assert_eq!(copied.bytes, bytes.len() as u64);
    assert_eq!(copied.sha256, sha256_hex(&bytes));
    assert_eq!(
        fs::read(Path::new(&copied.output_path)).expect("read copied data source"),
        bytes
    );
    assert!(copied.output_path.ends_with("docs/data/Revenue-Sheet.xlsx"));

    let second = copy_data_source_file(CopyDataSourceFileRequest {
        source_path: path_to_string(&source),
        document_path: Some(path_to_string(&document)),
        workspace_root: Some(path_to_string(&root)),
    })
    .expect("copy colliding data source");
    assert_eq!(second.relative_path, "data/Revenue-Sheet-2.xlsx");

    let already_local = copy_data_source_file(CopyDataSourceFileRequest {
        source_path: "data/Revenue-Sheet.xlsx".to_string(),
        document_path: Some(path_to_string(&document)),
        workspace_root: Some(path_to_string(&root)),
    })
    .expect("reuse local data source");
    assert_eq!(already_local.relative_path, "data/Revenue-Sheet.xlsx");
    assert_eq!(already_local.output_path, copied.output_path);

    let missing_base = copy_data_source_file(CopyDataSourceFileRequest {
        source_path: path_to_string(&source),
        document_path: None,
        workspace_root: None,
    })
    .expect_err("copy should require saved document or workspace");
    assert!(missing_base.contains("Save the document or open a workspace"));

    fs::remove_dir_all(root).expect("clean copy test dir");
    fs::remove_dir_all(external).expect("clean external test dir");
}

#[test]
fn reveal_command_for_existing_path_is_platform_specific_and_argument_safe() {
    let unique = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .expect("system time should be after epoch")
        .as_nanos();
    let root = std::env::temp_dir().join(format!("neditor reveal test {unique}"));
    fs::create_dir_all(&root).expect("create reveal test dir");
    let doc = root.join("document with spaces.md");
    fs::write(&doc, "# Reveal").expect("write reveal target");

    let command = crate::filesystem::reveal_command_for_path(path_to_string(&doc).as_str())
        .expect("existing path should map to reveal command");
    let canonical = path_to_string(&doc.canonicalize().expect("canonical reveal path"));

    #[cfg(target_os = "macos")]
    {
        assert_eq!(command.program, "open");
        assert_eq!(command.args, vec!["-R".to_string(), canonical]);
    }

    #[cfg(target_os = "windows")]
    {
        // G2: program is "explorer", args are ["/select,", path] as separate
        // argv entries so commas in file names don't bleed into the flag.
        assert_eq!(command.program, "explorer");
        assert_eq!(command.args, vec!["/select,".to_string(), canonical]);
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        assert_eq!(command.program, "xdg-open");
        assert_eq!(
            command.args,
            vec![path_to_string(
                &doc.canonicalize()
                    .expect("canonical reveal path")
                    .parent()
                    .expect("canonical path should have parent")
            )]
        );
    }

    let missing = root.join("missing.md");
    let error = crate::filesystem::reveal_command_for_path(path_to_string(&missing).as_str())
        .expect_err("missing path should not launch file manager");
    assert!(error.contains("Cannot reveal missing path"));

    fs::remove_dir_all(root).expect("clean reveal test dir");
}

#[test]
fn save_file_rejects_stale_expected_hash() {
    let unique = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .expect("system time should be after epoch")
        .as_nanos();
    let root = std::env::temp_dir().join(format!("neditor-save-conflict-test-{unique}"));
    fs::create_dir_all(&root).expect("create test dir");
    let doc = root.join("doc.md");
    fs::write(&doc, "external").expect("write external content");

    let error = save_file(SaveFileRequest {
        path: path_to_string(&doc),
        text: "local".to_string(),
        expected_hash: Some(sha256_hex(b"old")),
        workspace_root: None,
    })
    .expect_err("stale save should fail");

    assert_eq!(error.code, "save.conflict");
    assert!(!error.retriable);
    assert!(error.message.contains("File changed on disk"));
    assert_eq!(fs::read_to_string(&doc).expect("read doc"), "external");
    fs::remove_dir_all(root).expect("clean save conflict test dir");
}

fn temp_files_in(root: &std::path::Path) -> Vec<String> {
    fs::read_dir(root)
        .expect("read test dir")
        .map(|entry| {
            entry
                .expect("dir entry")
                .file_name()
                .to_string_lossy()
                .into_owned()
        })
        .filter(|name| name.ends_with(".tmp"))
        .collect()
}

#[test]
fn save_file_leaves_no_temp_file_after_success_or_failure() {
    let unique = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .expect("system time should be after epoch")
        .as_nanos();
    let root = std::env::temp_dir().join(format!("neditor-save-atomic-test-{unique}"));
    fs::create_dir_all(&root).expect("create test dir");
    let doc = root.join("doc.md");

    let saved = save_file(SaveFileRequest {
        path: path_to_string(&doc),
        text: "first".to_string(),
        expected_hash: None,
        workspace_root: None,
    })
    .expect("initial save");
    assert_eq!(saved.text, "first");
    assert!(temp_files_in(&root).is_empty());

    let error = save_file(SaveFileRequest {
        path: path_to_string(&doc),
        text: "second".to_string(),
        expected_hash: Some(sha256_hex(b"stale")),
        workspace_root: None,
    })
    .expect_err("stale save should fail");
    assert_eq!(error.code, "save.conflict");
    assert!(temp_files_in(&root).is_empty());
    assert_eq!(fs::read_to_string(&doc).expect("read doc"), "first");
    fs::remove_dir_all(root).expect("clean save atomic test dir");
}

#[cfg(unix)]
#[test]
fn write_atomic_preserves_a_symlinked_target() {
    use std::os::unix::fs::symlink;

    let unique = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .expect("system time should be after epoch")
        .as_nanos();
    let root = std::env::temp_dir().join(format!("neditor-save-symlink-test-{unique}"));
    fs::create_dir_all(&root).expect("create test dir");
    let real = root.join("real.md");
    let link = root.join("link.md");
    fs::write(&real, "old").expect("write real file");
    symlink(&real, &link).expect("create symlink");

    crate::filesystem::write_atomic(&link, b"new").expect("write through symlink");

    assert!(fs::symlink_metadata(&link)
        .expect("link metadata")
        .file_type()
        .is_symlink());
    assert_eq!(fs::read_to_string(&real).expect("read real file"), "new");
    assert!(temp_files_in(&root).is_empty());
    fs::remove_dir_all(root).expect("clean save symlink test dir");
}

#[test]
fn stable_file_ipc_aliases_open_save_as_and_watch_paths() {
    let unique = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .expect("system time should be after epoch")
        .as_nanos();
    let root = std::env::temp_dir().join(format!("neditor-ipc-alias-test-{unique}"));
    fs::create_dir_all(root.join("chapters")).expect("create chapters");
    fs::create_dir_all(root.join("appendices")).expect("create appendices");
    let doc = root.join("doc.md");
    let included = root.join("chapters").join("intro.md");
    let nested = root.join("appendices").join("risk.md");
    let copy = root.join("copy.md");
    fs::write(&doc, "# Root\n!include chapters/intro.md").expect("write root");
    fs::write(&included, "# Intro\n{{include ../appendices/risk.md}}").expect("write include");
    fs::write(&nested, "# Risk").expect("write nested include");

    let opened = open_file(path_to_string(&doc), None).expect("open file alias");
    assert!(opened.text.contains("# Root"));

    let saved = save_file_as(SaveFileRequest {
        path: path_to_string(&copy),
        text: "# Copy".to_string(),
        expected_hash: Some("stale-hash-ignored-for-save-as".to_string()),
        workspace_root: None,
    })
    .expect("save file as alias");
    assert_eq!(saved.text, "# Copy");

    let watched = watch_file(WatchFileRequest {
        root: path_to_string(&doc),
        open_roots: vec![path_to_string(&copy)],
        included: vec![path_to_string(&included), path_to_string(&included)],
    })
    .expect("watch file command");
    assert_eq!(watched.paths.len(), 4);
    assert!(watched.paths.iter().all(|metadata| metadata.exists));
    assert_eq!(watched.paths[0].role, "root");
    assert_eq!(watched.paths[1].role, "include");
    assert!(watched
        .paths
        .iter()
        .any(|metadata| metadata.role == "root" && metadata.path.ends_with("copy.md")));
    assert!(watched
        .paths
        .iter()
        .any(|metadata| metadata.path.ends_with("chapters/intro.md")));
    assert!(watched
        .paths
        .iter()
        .any(|metadata| metadata.path.ends_with("appendices/risk.md")));
    fs::remove_dir_all(root).expect("clean ipc alias test dir");
}

#[cfg(feature = "native-watch")]
#[test]
fn notify_watcher_ignores_access_only_events() {
    assert!(!notify_event_should_emit(&notify::EventKind::Access(
        notify::event::AccessKind::Any
    )));
    assert!(notify_event_should_emit(&notify::EventKind::Modify(
        notify::event::ModifyKind::Any
    )));
}

#[test]
fn workspace_listing_skips_hidden_and_build_artifacts() {
    let unique = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .expect("system time should be after epoch")
        .as_nanos();
    let root = std::env::temp_dir().join(format!("neditor-workspace-test-{unique}"));
    fs::create_dir_all(root.join("chapters")).expect("create chapters");
    fs::create_dir_all(root.join(".git")).expect("create hidden dir");
    fs::create_dir_all(root.join("node_modules")).expect("create node modules");
    fs::write(root.join("root.md"), "# Root").expect("write root doc");
    fs::write(root.join("chapters").join("intro.md"), "# Intro").expect("write child doc");
    fs::write(root.join(".secret.md"), "# Secret").expect("write hidden file");
    fs::write(root.join("node_modules").join("package.md"), "# Dependency")
        .expect("write ignored dependency doc");
    fs::write(root.join("binary.bin"), [0, 1, 2, 3]).expect("write binary");

    let entries = list_workspace_files(WorkspaceFileRequest {
        root: path_to_string(&root),
    })
    .expect("workspace listing");
    let paths = entries
        .iter()
        .map(|entry| entry.relative_path.as_str())
        .collect::<Vec<_>>();

    assert!(paths.contains(&"root.md"));
    assert!(paths.contains(&"chapters"));
    assert!(paths.contains(&"chapters/intro.md"));
    assert!(!paths.iter().any(|path| path.contains(".secret")));
    assert!(!paths.iter().any(|path| path.contains("node_modules")));
    assert!(!paths.iter().any(|path| path.contains("binary.bin")));
    fs::remove_dir_all(root).expect("clean workspace test dir");
}

#[test]
fn git_history_diff_commit_tag_and_restore_workflow() {
    let unique = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .expect("system time should be after epoch")
        .as_nanos();
    let root = std::env::temp_dir().join(format!("neditor-git-test-{unique}"));
    fs::create_dir_all(&root).expect("create git test dir");
    run_git(&root, &["init"]).expect("git init");
    run_git(&root, &["config", "user.email", "neditor@example.test"]).expect("git email");
    run_git(&root, &["config", "user.name", "NEditor Test"]).expect("git name");
    let doc = root.join("doc.md");
    fs::write(&doc, "one\n").expect("write initial doc");
    run_git(&root, &["add", "doc.md"]).expect("git add");
    run_git(&root, &["commit", "-m", "Initial document"]).expect("git commit");
    fs::write(&doc, "two\n").expect("write changed doc");

    let status = get_git_status(Some(path_to_string(&doc))).expect("git status");
    assert!(status.inside_repo);
    assert!(status.dirty);
    assert!(status.summary.iter().any(|entry| entry.contains("doc.md")));

    let diff = git_diff(GitPathRequest {
        path: path_to_string(&doc),
    })
    .expect("git diff");
    assert!(diff.contains("-one"));
    assert!(diff.contains("+two"));

    commit_document_changes(GitCommitRequest {
        path: path_to_string(&doc),
        message: "Update document".to_string(),
    })
    .expect("commit command");
    let history = git_history(GitPathRequest {
        path: path_to_string(&doc),
    })
    .expect("history command");
    assert!(history.len() >= 2);

    let tag = tag_release(GitTagRequest {
        path: path_to_string(&doc),
        tag: format!("test-{unique}"),
        message: "Test release".to_string(),
    })
    .expect("tag command");
    assert!(tag.starts_with("test-"));

    let restored = restore_git_revision(GitRestoreRequest {
        path: path_to_string(&doc),
        revision: history
            .last()
            .expect("initial history entry")
            .revision
            .clone(),
    })
    .expect("restore revision");
    assert_eq!(restored.text, "one\n");
    fs::remove_dir_all(root).expect("clean git test dir");
}

#[test]
fn git_restore_and_tag_reject_option_shaped_refs() {
    let unique = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .expect("system time should be after epoch")
        .as_nanos();
    let root = std::env::temp_dir().join(format!("neditor-git-ref-safety-test-{unique}"));
    fs::create_dir_all(&root).expect("create git ref safety test dir");
    run_git(&root, &["init"]).expect("git init");
    let doc = root.join("doc.md");
    fs::write(&doc, "safe\n").expect("write doc");

    let tag_error = tag_release(GitTagRequest {
        path: path_to_string(&doc),
        tag: "--force".to_string(),
        message: "Unsafe release".to_string(),
    })
    .expect_err("option-shaped tag should be rejected before git invocation");
    assert!(tag_error.contains("Git tag cannot start with '-'"));

    let revision_error = restore_git_revision(GitRestoreRequest {
        path: path_to_string(&doc),
        revision: "--output=/tmp/neditor-ref-injection".to_string(),
    })
    .expect_err("option-shaped revision should be rejected before git invocation");
    assert!(revision_error.contains("Git revision cannot start with '-'"));
    assert_eq!(fs::read_to_string(&doc).expect("read doc"), "safe\n");

    let syntax_error = restore_git_revision(GitRestoreRequest {
        path: path_to_string(&doc),
        revision: "HEAD@{1}".to_string(),
    })
    .expect_err("reflog syntax should be rejected for explicit restore refs");
    assert!(syntax_error.contains("Git revision contains unsupported ref syntax"));
    fs::remove_dir_all(root).expect("clean git ref safety test dir");
}

#[cfg(unix)]
#[test]
fn git_restore_refuses_symlink_targets() {
    use std::os::unix::fs::symlink;

    let unique = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .expect("system time should be after epoch")
        .as_nanos();
    let root = std::env::temp_dir().join(format!("neditor-git-symlink-test-{unique}"));
    let outside = std::env::temp_dir().join(format!("neditor-git-symlink-outside-{unique}.md"));
    fs::create_dir_all(&root).expect("create git symlink test dir");
    run_git(&root, &["init"]).expect("git init");
    run_git(&root, &["config", "user.email", "neditor@example.test"]).expect("git email");
    run_git(&root, &["config", "user.name", "NEditor Test"]).expect("git name");
    let doc = root.join("doc.md");
    fs::write(&doc, "tracked\n").expect("write tracked doc");
    run_git(&root, &["add", "doc.md"]).expect("git add");
    run_git(&root, &["commit", "-m", "Initial document"]).expect("git commit");

    fs::write(&outside, "outside\n").expect("write outside target");
    fs::remove_file(&doc).expect("remove tracked doc");
    symlink(&outside, &doc).expect("link worktree doc to outside target");

    let error = restore_git_revision(GitRestoreRequest {
        path: path_to_string(&doc),
        revision: "HEAD".to_string(),
    })
    .expect_err("restore should not follow symlink targets");
    assert!(error.contains("Refusing to restore through a symlink"));
    assert_eq!(
        fs::read_to_string(&outside).expect("read outside target"),
        "outside\n"
    );
    fs::remove_dir_all(root).expect("clean git symlink test dir");
    fs::remove_file(outside).expect("clean outside target");
}

#[test]
fn git_show_file_rejects_option_shaped_and_non_hex_revisions() {
    for revision in ["--output=/tmp/x", "HEAD", "abc", "zzzzzzz"] {
        let error = git_show_file(crate::git::GitShowFileRequest {
            path: "/tmp/doc.md".to_string(),
            revision: revision.to_string(),
        })
        .expect_err("revision should be rejected before git runs");
        assert!(error.contains("7 to 40 hex"), "{revision}: {error}");
    }
}
