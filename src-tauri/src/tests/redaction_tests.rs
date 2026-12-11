//! Redaction canary over every output path.
//!
//! Every entry point that writes something a user shares must be covered
//! here. A new output path is added to this test in the same pull request.
//! G03 and S02.3 add theirs.
use super::*;
use crate::cli::{create_support_bundle, run_cli_with_args, SupportBundleRequest};
use crate::clipboard_export::{compile_to_html, compile_to_rtf};
use crate::data_exchange::{export_markdown_tables, ExportMarkdownTablesRequest};
use crate::export_commands::{
    export_document, prepare_google_docs_live_import, ExportRequest, GoogleDocsLiveImportRequest,
};
use crate::local_agents::{prepare_local_agent_handoff, PrepareLocalAgentHandoffRequest};
use crate::mail_merge::{run_mail_merge, MailMergeRequest};

const CANARY: &str = "ZZ-CANARY-REDACT";

struct Workspace {
    dir: tempfile::TempDir,
    root: PathBuf,
}

impl Workspace {
    fn new() -> Self {
        let dir = tempfile::TempDir::new().expect("temp dir");
        fs::create_dir_all(dir.path().join("docs")).expect("docs dir");
        fs::write(
            dir.path().join("docs/included.md"),
            format!(
                "# Included\n\n<!-- redact:start -->\n{CANARY} in include\n<!-- redact:end -->\n"
            ),
        )
        .expect("include");
        let root = dir.path().join("root.md");
        fs::write(
            &root,
            format!(
                "---\ntitle: Canary\nstatus: approved\napprovedBy: QA\napprovedAt: 2026-05-21\nversion: 1.0.0\nowner: QA\nreleaseTarget: internal review\nsourceConfidence: verified\n---\n# Canary\n\n<!-- redact:start -->\n{CANARY} in body\n<!-- redact:end -->\n\n| a | b |\n| --- | --- |\n| <!-- redact:start -->{CANARY} in table<!-- redact:end --> | ok |\n\nA footnote[^1].\n\n[^1]: <!-- redact:start -->{CANARY} in footnote<!-- redact:end -->\n\n<!-- include: docs/included.md -->\n"
            ),
        )
        .expect("root");
        Self { dir, root }
    }

    fn text(&self) -> String {
        fs::read_to_string(&self.root).expect("read root")
    }

    fn path(&self) -> String {
        path_to_string(&self.root)
    }
}

fn assert_no_canary(bytes: &[u8], label: &str) {
    let text = String::from_utf8_lossy(bytes);
    assert!(!text.contains(CANARY), "{label} contains the canary");
}

fn assert_zip_without_canary(bytes: &[u8], label: &str) {
    let cursor = Cursor::new(bytes.to_vec());
    let mut archive = ZipArchive::new(cursor).expect("zip archive");
    for index in 0..archive.len() {
        let mut entry = archive.by_index(index).expect("zip entry");
        let name = entry.name().to_string();
        let mut content = Vec::new();
        entry.read_to_end(&mut content).expect("zip content");
        assert_no_canary(&content, &format!("{label}:{name}"));
    }
}

fn assert_output_without_canary(bytes: &[u8], label: &str) {
    if bytes.starts_with(b"PK") {
        assert_zip_without_canary(bytes, label);
    } else {
        assert_no_canary(bytes, label);
    }
}

#[test]
fn export_targets_omit_the_canary() {
    let workspace = Workspace::new();
    let text = workspace.text();
    let file_path = workspace.path();
    let targets: &[(&str, &str)] = &[
        ("html", "html"),
        ("html-slides", "html"),
        ("pdf", "pdf"),
        ("docx", "docx"),
        ("pptx", "pptx"),
        ("markdown-bundle", "zip"),
        ("markdown", "zip"),
        ("blog", "zip"),
        ("substack", "zip"),
        ("latex", "tex"),
        ("google-docs", "zip"),
        ("epub", "epub"),
    ];
    for (target, extension) in targets {
        let output = workspace
            .dir
            .path()
            .join(format!("out-{target}.{extension}"));
        let response = export_document(ExportRequest {
            text: text.clone(),
            file_path: Some(file_path.clone()),
            target: target.to_string(),
            output_path: path_to_string(&output),
            options: json!({ "warnOnDirtyGit": false, "includeManifest": true }),
        })
        .unwrap_or_else(|error| panic!("{target} export failed: {error}"));

        let bytes = fs::read(&response.output_path).expect("export output");
        assert_output_without_canary(&bytes, target);
        if let Some(manifest_path) = &response.manifest_path {
            let manifest = fs::read(manifest_path).expect("manifest");
            assert_no_canary(&manifest, &format!("{target} manifest"));
        }
        if *target == "pdf" {
            // The PDF writer emits uncompressed text streams; if that ever
            // changes this test must fail instead of silently passing.
            let pdf = String::from_utf8_lossy(&bytes);
            assert!(
                !pdf.contains("FlateDecode"),
                "PDF is compressed; audit the canary"
            );
        }
    }
}

#[test]
fn preview_still_shows_the_canary() {
    // The canary is real: the unredacted compile contains it.
    let workspace = Workspace::new();
    let response = compile(CompileRequest {
        text: workspace.text(),
        file_path: Some(workspace.path()),
    });
    assert!(response.html.contains(CANARY));
}

#[test]
fn google_docs_live_import_omits_the_canary() {
    let workspace = Workspace::new();
    let preparation = prepare_google_docs_live_import(GoogleDocsLiveImportRequest {
        text: workspace.text(),
        file_path: Some(workspace.path()),
        options: json!({}),
    })
    .expect("google docs preparation");
    assert_zip_without_canary(&preparation.docx_bytes, "google-docs-live");
}

#[test]
fn clipboard_html_and_rtf_omit_the_canary() {
    let workspace = Workspace::new();
    let html = compile_to_html(workspace.text(), Some(workspace.path()));
    assert_no_canary(html.as_bytes(), "clipboard html");
    let rtf = compile_to_rtf(workspace.text(), Some(workspace.path()));
    assert_no_canary(rtf.as_bytes(), "clipboard rtf");
}

#[test]
fn cli_convert_and_publish_omit_the_canary() {
    let workspace = Workspace::new();
    let converted = workspace.dir.path().join("converted.html");
    let args: Vec<String> = [
        "ned",
        "convert",
        &workspace.path(),
        "--to",
        "html",
        "--output",
    ]
    .iter()
    .map(|s| s.to_string())
    .chain(std::iter::once(path_to_string(&converted)))
    .collect();
    run_cli_with_args(&args).expect("cli convert");
    assert_no_canary(&fs::read(&converted).expect("converted"), "cli convert");

    let published = workspace.dir.path().join("payload.json");
    let publish_args: Vec<String> = [
        "ned",
        "publish",
        &workspace.path(),
        "--target",
        "blog",
        "--endpoint",
        "https://cms.example/hook",
        "--json",
        "--allow-not-ready",
        "--output",
    ]
    .iter()
    .map(|s| s.to_string())
    .chain(std::iter::once(path_to_string(&published)))
    .collect();
    run_cli_with_args(&publish_args).expect("cli publish");
    assert_no_canary(&fs::read(&published).expect("published"), "cli publish");
}

#[test]
fn mail_merge_omits_the_canary() {
    let workspace = Workspace::new();
    let template = workspace.dir.path().join("template.md");
    fs::write(
        &template,
        format!("# Mail\n\n<!-- redact:start -->{CANARY}<!-- redact:end -->\n\nDear {{{{name}}}}"),
    )
    .expect("template");
    let data = workspace.dir.path().join("data.csv");
    fs::write(&data, "name\nAda\n").expect("data");
    let output = workspace.dir.path().join("merged");
    let result = run_mail_merge(MailMergeRequest {
        template_path: path_to_string(&template),
        data_path: path_to_string(&data),
        output_dir: path_to_string(&output),
        filename_field: "name".to_string(),
        workspace_root: Some(path_to_string(workspace.dir.path())),
    })
    .expect("mail merge");
    let _ = result;
    for entry in fs::read_dir(&output).expect("merged dir") {
        let entry = entry.expect("entry");
        assert_no_canary(&fs::read(entry.path()).expect("merged"), "mail merge");
    }
}

#[test]
fn markdown_tables_export_omits_the_canary() {
    let workspace = Workspace::new();
    let output = workspace.dir.path().join("tables.xlsx");
    let markdown = format!(
        "| a | b |\n| --- | --- |\n| <!-- redact:start -->{CANARY}<!-- redact:end --> | ok |\n"
    );
    export_markdown_tables(ExportMarkdownTablesRequest {
        markdown,
        output_path: path_to_string(&output),
        format: "xlsx".to_string(),
        table_index: None,
    })
    .expect("table export");
    assert_output_without_canary(&fs::read(&output).expect("tables"), "markdown tables");
}

#[test]
fn local_agent_handoff_omits_the_canary() {
    let workspace = Workspace::new();
    let response = prepare_local_agent_handoff(PrepareLocalAgentHandoffRequest {
        profile_id: "claude-code-cli".to_string(),
        prompt_markdown: format!(
            "Do the task.\n\n<!-- redact:start -->{CANARY}<!-- redact:end -->\n"
        ),
        workspace_path: Some(path_to_string(workspace.dir.path())),
    })
    .expect("handoff");
    assert_no_canary(
        &fs::read(&response.handoff_path).expect("handoff file"),
        "local agent handoff",
    );
}

#[test]
fn support_bundle_omits_the_canary() {
    let workspace = Workspace::new();
    let output = workspace.dir.path().join("support.zip");
    create_support_bundle(SupportBundleRequest {
        workspace: Some(path_to_string(workspace.dir.path())),
        readiness_report: None,
        spec_report: None,
        spec_work_orders: None,
        release_candidate_dir: None,
        engine_report: None,
        evidence_root: None,
        evidence_kit: None,
        output: Some(path_to_string(&output)),
    })
    .expect("support bundle");
    assert_no_canary(&fs::read(&output).expect("bundle"), "support bundle");
}
