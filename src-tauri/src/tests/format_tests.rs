use super::*;
use crate::format::{default_format_profile, resolve_format};

fn resolve(
    metadata: Value,
    options: Option<&Value>,
    root: Option<&Path>,
) -> (crate::format::FormatProfile, Vec<String>) {
    let mut diagnostics = Vec::new();
    let profile = resolve_format(&metadata, options, root, &mut diagnostics);
    let messages = diagnostics
        .into_iter()
        .map(|diagnostic| diagnostic.message)
        .collect();
    (profile, messages)
}

fn profile_dir(root: &Path) -> std::path::PathBuf {
    let dir = root.join(".neditor").join("profiles");
    fs::create_dir_all(&dir).unwrap();
    dir
}

#[test]
fn each_layer_overrides_the_one_below_per_leaf() {
    let workspace = tempfile::TempDir::new().unwrap();
    let dir = profile_dir(workspace.path());
    fs::write(
        dir.join("default.json"),
        r#"{"page":{"size":"Letter","columns":2},"styles":{"body":{"sizePt":12.0}}}"#,
    )
    .unwrap();
    fs::write(
        dir.join("brand.json"),
        r##"{"page":{"size":"Legal"},"brand":{"primary":"#112233"}}"##,
    )
    .unwrap();
    let metadata = json!({
        "formatProfile": "brand",
        "layout": { "pageSize": "A5", "margins": "wide" },
        "brand": { "name": "Example Corp" },
    });
    let options = json!({
        "format": {
            "page": { "orientation": "landscape" },
            "styles": { "body": { "color": "#ff0000" } }
        }
    });
    let (profile, warnings) = resolve(metadata, Some(&options), Some(workspace.path()));
    assert_eq!(warnings, Vec::<String>::new());
    // front matter beats the named profile
    assert_eq!(profile.page.size, "A5");
    // the named profile beats the workspace default
    assert_eq!(profile.brand.primary.as_deref(), Some("#112233"));
    // the workspace default survives where nothing overrides it
    assert_eq!(profile.page.columns, 2);
    assert_eq!(profile.styles.body.size_pt, Some(12.0));
    // legacy layout margins
    assert_eq!(profile.page.margins_mm, [31.75, 31.75, 31.75, 31.75]);
    // the export option wins at the leaf
    assert_eq!(profile.page.orientation, "landscape");
    assert_eq!(profile.styles.body.color.as_deref(), Some("#ff0000"));
    // front matter brand
    assert_eq!(profile.brand.name.as_deref(), Some("Example Corp"));
}

#[test]
fn legacy_wide_margins_give_31_75() {
    let (profile, warnings) = resolve(json!({ "layout": { "margins": "wide" } }), None, None);
    assert_eq!(warnings, Vec::<String>::new());
    assert_eq!(profile.page.margins_mm, [31.75, 31.75, 31.75, 31.75]);
}

#[test]
fn normal_margins_give_25_4_and_numeric_margins_pass_through() {
    let (profile, _) = resolve(json!({ "layout": { "margins": "normal" } }), None, None);
    assert_eq!(profile.page.margins_mm, [25.4, 25.4, 25.4, 25.4]);
    let (profile, _) = resolve(
        json!({ "layout": { "margins": [10, 20, 30, 40] } }),
        None,
        None,
    );
    assert_eq!(profile.page.margins_mm, [10.0, 20.0, 30.0, 40.0]);
}

#[test]
fn path_traversal_in_format_profile_is_refused() {
    let workspace = tempfile::TempDir::new().unwrap();
    profile_dir(workspace.path());
    fs::write(
        workspace.path().join("secret.json"),
        r#"{"page":{"size":"Legal"}}"#,
    )
    .unwrap();
    let (profile, warnings) = resolve(
        json!({ "formatProfile": "../secret" }),
        None,
        Some(workspace.path()),
    );
    assert_eq!(profile.page.size, default_format_profile().page.size);
    assert!(warnings
        .iter()
        .any(|w| w.contains("invalid format profile name")));
}

#[test]
fn a_missing_named_profile_warns_and_is_skipped() {
    let workspace = tempfile::TempDir::new().unwrap();
    profile_dir(workspace.path());
    let (profile, warnings) = resolve(
        json!({ "formatProfile": "absent" }),
        None,
        Some(workspace.path()),
    );
    assert_eq!(profile.page.size, "A4");
    assert!(warnings.iter().any(|w| w.contains("was not found")));
}

#[test]
fn invalid_leaves_are_rejected_with_a_warning() {
    let options = json!({
        "format": {
            "page": { "size": "A3", "columns": 3, "marginsMm": [1, 2] },
            "styles": { "body": { "sizePt": 200.0, "color": "red" } },
            "brand": { "primary": "#12345" }
        }
    });
    let (profile, warnings) = resolve(json!({}), Some(&options), None);
    let default = default_format_profile();
    assert_eq!(profile.page.size, default.page.size);
    assert_eq!(profile.page.columns, default.page.columns);
    assert_eq!(profile.page.margins_mm, default.page.margins_mm);
    assert_eq!(profile.styles.body.size_pt, default.styles.body.size_pt);
    assert_eq!(profile.styles.body.color, None);
    assert_eq!(profile.brand.primary, None);
    assert!(warnings.len() >= 5, "{warnings:?}");
}

#[test]
fn an_unknown_key_is_rejected_for_a_layer() {
    let options = json!({ "format": { "page": { "size": "A4", "bogus": true } } });
    let (profile, warnings) = resolve(json!({}), Some(&options), None);
    assert_eq!(profile.page.size, "A4");
    assert!(warnings.iter().any(|w| w.contains("export format option")));
}

#[test]
fn the_compiler_response_carries_the_resolved_format() {
    let response = compile(CompileRequest {
        text: "---\ntitle: T\nlayout:\n  pageSize: Letter\n  margins: narrow\n---\n# T".to_string(),
        file_path: None,
    });
    assert_eq!(response.format.page.size, "Letter");
    assert_eq!(response.format.page.margins_mm, [12.7, 12.7, 12.7, 12.7]);
}

#[test]
fn format_css_emits_page_and_scoped_rules() {
    use crate::format::{default_format_profile, format_css};
    let mut profile = default_format_profile();
    profile.styles.h2.color = Some("#123456".to_string());
    profile.styles.body.font = Some("Weird\"}Font".to_string());
    profile.page.size = "Letter".to_string();
    profile.page.orientation = "landscape".to_string();

    let unscoped = format_css(&profile, "");
    assert!(
        unscoped.contains("h2 { font-size: 17pt; line-height: 1.2; color: #123456 }"),
        "{unscoped}"
    );
    assert!(
        unscoped.contains("@page { size: letter landscape; margin: 25.4mm 25.4mm 25.4mm 25.4mm }"),
        "{unscoped}"
    );
    // The brace stays inside the quoted font string.
    assert!(
        unscoped.contains(r#"font-family: "Weird\"}Font""#),
        "{unscoped}"
    );

    let scoped = format_css(&profile, ".preview-content");
    assert!(scoped.contains(".preview-content h2 {"), "{scoped}");
    assert!(!scoped.contains("@page"), "{scoped}");
}

#[test]
fn the_h2_colour_reaches_html_and_epub_css() {
    use crate::export::{render_epub_bytes, render_full_html};
    let response = compile(CompileRequest {
        text: "---\ntitle: T\nformat:\n  styles:\n    h2:\n      color: \"#ff00aa\"\n---\n# T\n\n## Sub".to_string(),
        file_path: None,
    });
    let html = render_full_html(&response, &json!({}));
    assert!(
        html.contains("#ff00aa"),
        "HTML CSS should carry the profile"
    );
    let epub = render_epub_bytes(&response, &response.export_manifest, &json!({})).expect("epub");
    let css = zip_entry_text(&epub, "OEBPS/styles/neditor.css");
    assert!(css.contains("#ff00aa"), "EPUB CSS should carry the profile");
}

#[test]
fn docx_styles_carry_the_profile_heading_size() {
    use crate::export::render_docx_bytes;
    let response = compile(CompileRequest {
        text:
            "---\ntitle: T\nformat:\n  styles:\n    h1:\n      sizePt: 20\n---\n# Heading\n\nBody."
                .to_string(),
        file_path: None,
    });
    let docx = render_docx_bytes(&response, &json!({})).expect("docx");
    let styles = zip_entry_text(&docx, "word/styles.xml");
    let heading1 = styles
        .split("w:styleId=\"Heading1\"")
        .nth(1)
        .and_then(|rest| rest.split("</w:style>").next())
        .expect("Heading1 style");
    assert!(heading1.contains(r#"<w:sz w:val="40"/>"#), "{heading1}");
    let document = zip_entry_text(&docx, "word/document.xml");
    assert!(document.contains(r#"<w:pStyle w:val="Heading1"/>"#));
}

#[test]
fn docx_a5_landscape_dimensions_are_swapped() {
    use crate::export::render_docx_bytes;
    let response = compile(CompileRequest {
        text: "---\ntitle: T\nformat:\n  page:\n    size: A5\n    orientation: landscape\n---\n# T"
            .to_string(),
        file_path: None,
    });
    let docx = render_docx_bytes(&response, &json!({})).expect("docx");
    let document = zip_entry_text(&docx, "word/document.xml");
    let section = document
        .split("<w:pgSz")
        .nth(1)
        .and_then(|rest| rest.split("/>").next())
        .expect("page size");
    assert!(section.contains(r#"w:w="11906""#), "{section}");
    assert!(section.contains(r#"w:h="8391""#), "{section}");
}

#[test]
fn the_profile_commands_round_trip() {
    let dir = tempfile::TempDir::new().unwrap();
    let doc = dir.path().join("doc.md");
    fs::write(
        &doc,
        "---\nformat:\n  page:\n    size: A5\n---\n# T\n\nBody.\n",
    )
    .unwrap();
    let saved = crate::format::format_profile_save(
        Some(path_to_string(dir.path())),
        "client".to_string(),
        path_to_string(&doc),
    )
    .unwrap();
    assert!(saved.ends_with("client.json"));
    let stored: Value = serde_json::from_str(&fs::read_to_string(&saved).unwrap()).unwrap();
    assert_eq!(stored["page"]["size"], "A5");

    crate::format::format_profile_apply("client".to_string(), path_to_string(&doc)).unwrap();
    let text = fs::read_to_string(&doc).unwrap();
    assert!(text.contains("formatProfile: client"), "{text}");
    assert!(text.contains("Body."), "the body is untouched");
}

#[test]
fn a_bad_profile_slug_is_rejected() {
    let dir = tempfile::TempDir::new().unwrap();
    let doc = dir.path().join("doc.md");
    fs::write(&doc, "# T").unwrap();
    assert!(
        crate::format::format_profile_apply("../escape".to_string(), path_to_string(&doc)).is_err()
    );
    assert!(
        crate::format::format_profile_save(None, "Bad Slug".to_string(), path_to_string(&doc))
            .is_err()
    );
}
