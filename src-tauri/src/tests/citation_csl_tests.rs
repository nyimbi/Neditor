use super::*;
use crate::bibliography::{parse_bibliography_source, CitationReference};
use crate::citations_csl::{
    apply_citations, legacy_requested, render_csl, resolve_style, to_library,
};

const CANONICAL: &[&str] = &["apa", "chicago-author-date", "ieee", "mla", "vancouver"];

fn twenty_entries() -> Vec<crate::bibliography::BibliographyEntry> {
    let mut yaml = String::new();
    for i in 0..20 {
        let family = ["Doe", "Roe", "Poe", "Noe", "Loe"][i % 5];
        yaml.push_str(&format!(
            "k{i}:\n  title: Study number {i}\n  type: article-journal\n  author:\n    - family: {family}\n      given: Jane\n  issued: \"{}\"\n  journal: Journal of Testing\n  volume: \"{i}\"\n  pages: \"10--20\"\n",
            2000 + i
        ));
    }
    parse_bibliography_source(&yaml)
}

fn references(entries: &[crate::bibliography::BibliographyEntry]) -> Vec<CitationReference> {
    entries
        .iter()
        .enumerate()
        .map(|(i, entry)| CitationReference {
            key: entry.key.clone(),
            locator: None,
            raw: format!("@{}", entry.key),
            line: 1,
            column: i + 1,
            end_column: i + 2,
        })
        .collect()
}

#[test]
fn canonical_style_names_all_resolve() {
    for name in CANONICAL {
        assert!(resolve_style(name, None).is_some(), "{name} should resolve");
    }
    assert!(resolve_style("not-a-style", None).is_none());
}

#[test]
fn a_csl_path_outside_the_workspace_is_refused() {
    let root = tempfile::TempDir::new().unwrap();
    std::fs::write(root.path().join("ok.csl"), "<style></style>").unwrap();
    let outside = tempfile::TempDir::new().unwrap();
    std::fs::write(outside.path().join("secret.csl"), "<style></style>").unwrap();
    let escape = format!(
        "../{}",
        outside.path().file_name().unwrap().to_string_lossy()
    );
    assert!(resolve_style(&format!("{escape}/secret.csl"), Some(root.path())).is_none());
    // A malformed style inside the workspace also resolves to none.
    assert!(resolve_style("ok.csl", Some(root.path())).is_none());
}

#[test]
fn twenty_entries_render_across_five_styles() {
    let entries = twenty_entries();
    assert_eq!(entries.len(), 20);
    let (library, failed) = to_library(&entries);
    assert!(failed.is_empty(), "failed: {failed:?}");
    assert_eq!(library.iter().count(), 20);
    let refs = references(&entries);

    for name in CANONICAL {
        let style = resolve_style(name, None).expect("style");
        let rendered = render_csl(&library, &refs, &style);
        assert_eq!(rendered.citations.len(), 20, "{name} citations");
        assert_eq!(rendered.bibliography.len(), 20, "{name} bibliography");
        assert!(
            rendered.citations.iter().all(|c| !c.trim().is_empty()),
            "{name} has an empty citation"
        );
        assert!(
            rendered.bibliography.iter().all(|b| !b.trim().is_empty()),
            "{name} has an empty bibliography entry"
        );
    }
}

#[test]
fn apa_citation_is_author_date_and_bibliography_is_markdown_italics() {
    let entries = twenty_entries();
    let (library, _failed) = to_library(&entries);
    let style = resolve_style("apa", None).unwrap();
    let rendered = render_csl(&library, &references(&entries), &style);
    {
        let one = &entries[..1];
        let (lib1, _) = to_library(one);
        let r1 = render_csl(&lib1, &references(one), &style);
        eprintln!("ONE cit={:?} bib={:?}", r1.citations[0], r1.bibliography[0]);
        let full = hayagriva::citationberg::Style::Independent(style.clone());
        if let Ok(xml) = full.to_xml() {
            let start = xml.find("macro name=\"date-issued-year\"").unwrap_or(0);
            eprintln!("STYLEXML: {}", &xml[start..(start + 2000).min(xml.len())]);
        }
    }
    assert!(
        rendered.citations[0].contains("Doe"),
        "{:?}",
        rendered.citations[0]
    );
    assert!(
        rendered.citations[0].contains("2000"),
        "{:?}",
        rendered.citations[0]
    );
    assert!(
        rendered
            .bibliography
            .iter()
            .any(|entry| entry.contains("*")),
        "APA italicises the journal title"
    );
}

#[test]
fn ieee_citation_is_numeric() {
    let entries = twenty_entries();
    let (library, _) = to_library(&entries);
    let style = resolve_style("ieee", None).unwrap();
    let rendered = render_csl(&library, &references(&entries), &style);
    assert!(
        rendered.citations[0].contains('1'),
        "{:?}",
        rendered.citations[0]
    );
}

#[test]
fn the_legacy_option_switches_the_engine() {
    assert!(legacy_requested(Some(
        &serde_json::json!({ "citationEngine": "legacy" })
    )));
    assert!(!legacy_requested(Some(&serde_json::json!({}))));
    assert!(!legacy_requested(None));
}

#[test]
fn a_missing_key_is_left_as_written() {
    let (markdown, missing) = apply_citations(
        "Known [@doe2024] and missing [@nope].",
        &["(Doe, 2024)".to_string()],
    );
    assert_eq!(markdown, "Known (Doe, 2024) and missing [@nope].");
    assert_eq!(missing, vec!["[@nope]".to_string()]);
}

#[test]
fn brackets_inside_code_are_untouched() {
    let (markdown, missing) =
        apply_citations("```\n[@a]\n```\n\nText [@a].", &["(A, 2024)".to_string()]);
    assert!(markdown.contains("```\n[@a]\n```"));
    assert!(markdown.contains("Text (A, 2024)."));
    assert!(missing.is_empty());
}

#[test]
fn the_compiler_uses_csl_and_honours_the_legacy_switch() {
    let text = "---\ntitle: T\ncitationStyle: apa\n---\n# T\nClaim [@doe2024].\n\n```bibtex\n@article{doe2024, title={A Study}, author={Doe, Jane}, year={2024}, journal={Journal of Testing}}\n```\n".to_string();
    let request = || CompileRequest {
        text: text.clone(),
        file_path: None,
    };
    let csl = compile_with_options(request(), &serde_json::json!({}));
    let legacy = compile_with_options(
        request(),
        &serde_json::json!({ "citationEngine": "legacy" }),
    );
    assert_ne!(csl.html, legacy.html);
    assert!(csl.html.contains("Doe"));
    assert!(legacy.html.contains("Doe"));
}

#[test]
fn an_unrendered_citation_warns() {
    let text = "---\ntitle: T\ncitationStyle: apa\n---\n# T\nClaim [@missing].\n\n```bibtex\n@article{doe2024, title={A Study}, author={Doe, Jane}, year={2024}}\n```\n".to_string();
    let response = compile(CompileRequest {
        text,
        file_path: None,
    });
    assert!(response.diagnostics.iter().any(|diagnostic| diagnostic
        .message
        .contains("Citation could not be rendered")));
}
