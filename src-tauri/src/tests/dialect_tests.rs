use super::*;
use crate::html_preview::{markdown_to_html, SourceContext};
use serde::Deserialize;
use std::collections::BTreeMap;

#[derive(Deserialize)]
struct Example {
    markdown: String,
    html: String,
    example: u32,
    section: String,
}

/// Examples that differ inside pulldown-cmark itself. Each has a reason.
/// The test fails when a listed example starts passing.
const KNOWN_UPSTREAM: &[(u32, &str)] = &[
    (
        12,
        "pulldown-cmark does not escape a quote as &quot; in text",
    ),
    (
        14,
        "pulldown-cmark does not escape a quote as &quot; in text",
    ),
    (
        27,
        "pulldown-cmark does not escape a quote as &quot; in text",
    ),
    (
        41,
        "pulldown-cmark does not escape a quote as &quot; in text",
    ),
    (
        91,
        "pulldown-cmark does not escape a quote as &quot; in text",
    ),
    (
        175,
        "pulldown-cmark does not put a newline after <li> before an HTML block",
    ),
    (
        209,
        "pulldown-cmark does not escape a quote as &quot; in text",
    ),
    (
        210,
        "pulldown-cmark does not escape a quote as &quot; in text",
    ),
    (
        211,
        "pulldown-cmark does not escape a quote as &quot; in text",
    ),
    (
        343,
        "pulldown-cmark does not escape a quote as &quot; in code spans",
    ),
    (
        352,
        "pulldown-cmark does not escape a quote as &quot; in text",
    ),
    (
        359,
        "pulldown-cmark does not escape a quote as &quot; in text",
    ),
    (
        363,
        "pulldown-cmark does not escape a quote as &quot; in text",
    ),
    (
        380,
        "pulldown-cmark does not escape a quote as &quot; in text",
    ),
    (
        385,
        "pulldown-cmark does not escape a quote as &quot; in text",
    ),
    (
        395,
        "pulldown-cmark does not escape a quote as &quot; in text",
    ),
    (
        508,
        "pulldown-cmark does not escape a quote as &quot; in text",
    ),
    (
        590,
        "pulldown-cmark does not escape a quote as &quot; in text",
    ),
    (
        619,
        "pulldown-cmark does not escape a quote as &quot; in text",
    ),
    (
        620,
        "pulldown-cmark does not escape a quote as &quot; in text",
    ),
    (
        624,
        "pulldown-cmark does not escape a quote as &quot; in text",
    ),
    (
        632,
        "pulldown-cmark does not escape a quote as &quot; in text",
    ),
];

fn render(markdown: &str) -> String {
    let html = markdown_to_html(
        markdown,
        &[],
        &BTreeMap::new(),
        &SourceContext {
            map: &[],
            files: &[],
        },
        crate::dialect::Dialect::CommonMark,
    );
    crate::html_preview::strip_source_attributes(&html)
}

#[test]
fn commonmark_examples_conform() {
    let examples: Vec<Example> =
        serde_json::from_str(include_str!("../../../tests/fixtures/commonmark/spec.json"))
            .expect("commonmark spec fixture");
    assert_eq!(examples.len(), 652);
    let known: std::collections::BTreeMap<u32, &str> = KNOWN_UPSTREAM.iter().copied().collect();
    let mut failures = Vec::new();
    for example in &examples {
        let actual = render(&example.markdown);
        let expected = &example.html;
        let passes = &actual == expected;
        if known.contains_key(&example.example) {
            if passes {
                failures.push(format!(
                    "example {} ({}) now passes; remove it from KNOWN_UPSTREAM",
                    example.example, example.section
                ));
            }
            continue;
        }
        if !passes {
            failures.push(format!(
                "example {} ({})\nmarkdown: {:?}\nexpected: {:?}\nactual:   {:?}",
                example.example, example.section, example.markdown, expected, actual
            ));
        }
    }
    if !failures.is_empty() {
        panic!(
            "{} of {} CommonMark examples differ:\n{}",
            failures.len(),
            examples.len(),
            failures.join("\n\n")
        );
    }
}

fn golden_path(dialect: &str) -> std::path::PathBuf {
    std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../tests/fixtures/dialects")
        .join(format!("{dialect}.html"))
}

#[test]
fn dialect_goldens_match() {
    use crate::dialect::Dialect;
    let sample = std::fs::read_to_string(
        std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../tests/fixtures/dialects/sample.md"),
    )
    .expect("sample.md");
    let update = std::env::var("UPDATE_GOLDEN").ok().as_deref() == Some("1");
    for (name, dialect) in [
        ("commonmark", Dialect::CommonMark),
        ("gfm", Dialect::Gfm),
        ("neditor", Dialect::Neditor),
    ] {
        let response = compile(CompileRequest {
            text: format!("---\ndialect: {name}\n---\n{sample}"),
            file_path: None,
        });
        let html = crate::html_preview::strip_source_attributes(&response.html);
        let path = golden_path(name);
        if update {
            std::fs::write(&path, &html).expect("write golden");
        }
        let expected = std::fs::read_to_string(&path).unwrap_or_default();
        assert_eq!(
            html, expected,
            "{name} golden differs; run UPDATE_GOLDEN=1 cargo test dialect_goldens_match"
        );
    }
}
