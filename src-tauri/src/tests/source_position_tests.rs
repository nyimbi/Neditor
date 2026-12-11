use super::*;

fn source_position_workspace() -> (std::path::PathBuf, std::path::PathBuf) {
    let unique = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .expect("system time should be after epoch")
        .as_nanos();
    let root = std::env::temp_dir().join(format!("neditor-source-position-test-{unique}"));
    let chapters = root.join("chapters");
    fs::create_dir_all(&chapters).expect("create source position chapters");
    fs::write(
        chapters.join("part.md"),
        "## Included Part\n\nIncluded body.\n",
    )
    .expect("write included part");
    let root_path = root.join("root.md");
    let root_text = [
        "---",
        "title: Source Positions",
        "status: draft",
        "---",
        "# Root Heading",
        "",
        "!include chapters/part.md",
        "",
        "- item one",
        "- item two",
        "",
        "| a | b |",
        "| --- | --- |",
        "| 1 | 2 |",
        "",
        "```rust",
        "fn main() {}",
        "```",
        "",
        "$$",
        "x = 1",
        "$$",
        "",
    ]
    .join("\n");
    fs::write(&root_path, root_text).expect("write source position root");
    (root, root_path)
}

#[test]
fn preview_marks_every_top_level_element_with_its_source_line() {
    let (root, root_path) = source_position_workspace();
    let response = compile(CompileRequest {
        text: fs::read_to_string(&root_path).expect("read root"),
        file_path: Some(path_to_string(&root_path)),
    });
    let html = &response.html;
    for expected in [
        "<h1 id=\"root-heading\" data-source-line=\"5\" data-source-file=\"0\">",
        "<h2 id=\"included-part\" data-source-line=\"1\" data-source-file=\"1\">",
        "<p data-source-line=\"3\" data-source-file=\"1\">",
        "<li data-source-line=\"9\" data-source-file=\"0\">",
        "<li data-source-line=\"10\" data-source-file=\"0\">",
        "<thead><tr data-source-line=\"12\" data-source-file=\"0\">",
        "<tr data-source-line=\"14\" data-source-file=\"0\">",
        "<pre><code class=\"language-rust\" data-source-line=\"16\" data-source-file=\"0\">",
        "class=\"equation\" id=\"eq:1\" data-caption=\"\" data-source-line=\"20\" data-source-file=\"0\"",
    ] {
        assert!(html.contains(expected), "missing {expected} in {html}");
    }
    fs::remove_dir_all(root).expect("clean source position test dir");
}

#[test]
fn exports_contain_no_source_attributes() {
    let (root, root_path) = source_position_workspace();
    let response = compile(CompileRequest {
        text: fs::read_to_string(&root_path).expect("read root"),
        file_path: Some(path_to_string(&root_path)),
    });
    let options = serde_json::json!({});
    let html = render_full_html(&response, &options);
    assert!(
        !html.contains("data-source-"),
        "html export leaked source attributes"
    );

    let manifest = response.export_manifest.clone();
    let epub = render_epub_bytes(&response, &manifest, &json!({})).expect("epub export");
    assert!(
        !String::from_utf8_lossy(&epub).contains("data-source-"),
        "epub export leaked source attributes"
    );
    fs::remove_dir_all(root).expect("clean source position test dir");
}
