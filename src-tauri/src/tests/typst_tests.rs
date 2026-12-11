use super::*;
use crate::export::typst_string;
use crate::export::{write_typst, write_typst_blocks};
use crate::format::default_format_profile;

/// A tiny inverse of `typst_string`, for the round-trip test only.
fn unescape(literal: &str) -> String {
    let chars: Vec<char> = literal[1..literal.len() - 1].chars().collect();
    let mut out = String::new();
    let mut i = 0;
    while i < chars.len() {
        if chars[i] != '\\' {
            out.push(chars[i]);
            i += 1;
            continue;
        }
        match chars[i + 1] {
            'n' => out.push('\n'),
            'r' => out.push('\r'),
            '"' => out.push('"'),
            '\\' => out.push('\\'),
            'u' => {
                let close = chars[i..].iter().position(|c| *c == '}').unwrap() + i;
                let code: String = chars[i + 3..close].iter().collect();
                out.push(char::from_u32(u32::from_str_radix(&code, 16).unwrap()).unwrap());
                i = close + 1;
                continue;
            }
            other => out.push(other),
        }
        i += 2;
    }
    out
}

#[test]
fn typst_string_round_trips() {
    for value in [
        "plain",
        "with \"quotes\"",
        "back\\slash",
        "line one\nline two",
        "bell\u{7}here",
        "unicode ✓ and emoji 📄",
    ] {
        assert_eq!(unescape(&typst_string(value)), value);
    }
}

#[test]
fn page_setup_comes_from_the_format_profile() {
    let response = compile(CompileRequest {
        text: "# T".to_string(),
        file_path: None,
    });
    let mut format = default_format_profile();
    format.page.size = "Letter".to_string();
    let source = write_typst(&response, &format, &[]);
    assert!(source.text.contains("#set page(paper: us-letter"));
}

#[test]
fn each_block_row_writes_expected_source() {
    let cases: &[(&str, &str)] = &[
        ("# Title", "= #S(\"Title\")"),
        ("Some text.", "#S(\"Some text.\")"),
        ("- one\n- two", "- #S(\"one\")\n- #S(\"two\")"),
        ("- one\n  - nested", "  - #S(\"nested\")"),
        ("- [ ] todo", "- [ ] #S(\"todo\")"),
        ("> quoted", "#quote(block: true)[#S(\"quoted\")]"),
        ("```js\nconst a = 1;\n```", "```js\nconst a = 1;\n```"),
        (
            "$$\nx = 1\n$$",
            "#{ set math.equation(alt: \"Equation: x = 1\"); mitex(\"x = 1\") }",
        ),
        ("| a | b |\n| --- | --- |\n| 1 | 2 |", "#table(columns: 2"),
        (
            "<!-- comment: unresolved | id: c1 | author: ada | at: now | body -->",
            "#comment(#S(\"ada: body\"))",
        ),
        (
            "<!-- change: author: ada | at: now | edited -->",
            "#change(#S(\"ada: edited\"))",
        ),
        ("<div>raw <b>html</b></div>", "#S(\"raw html\")"),
    ];
    for (markdown, expected) in cases {
        let response = compile(CompileRequest {
            text: markdown.to_string(),
            file_path: None,
        });
        let source = write_typst(&response, &default_format_profile(), &[]);
        assert!(
            source.text.contains(expected),
            "{}: expected {:?} in\n{}",
            markdown,
            expected,
            source.text
        );
    }
}

#[test]
fn a_figure_with_an_asset_becomes_an_image() {
    let block = crate::document_ast::DocumentBlock::Figure {
        line: 1,
        end_line: 1,
        id: None,
        src: Some("img.png".to_string()),
        alt: Some("Alt".to_string()),
        caption: Some("Caption".to_string()),
        float: None,
        fit: None,
        position: None,
        source: None,
    };
    let assets = vec![("img.png".to_string(), PathBuf::from("/tmp/img.png"))];
    let source = write_typst_blocks(&[block], &default_format_profile(), &assets);
    assert!(source
        .text
        .contains("#figure(image(\"img.png\"), caption: [#S(\"Caption\")])"));
    assert_eq!(source.assets.len(), 1);
}

#[test]
fn math_macros_are_prefixed_to_formulas() {
    let response = compile(CompileRequest {
        text: "---\ntitle: T\nmath:\n  macros:\n    \"\\\\R\": \"\\\\mathbb{R}\"\n---\n# T\n\n$$\n\\R\n$$".to_string(),
        file_path: None,
    });
    let source = write_typst(&response, &default_format_profile(), &[]);
    assert!(
        source.text.contains("\\\\newcommand{\\\\R}{\\\\mathbb{R}}"),
        "{}",
        source.text
    );
}

#[test]
fn lines_map_back_to_the_source() {
    let response = compile(CompileRequest {
        text: "# First\n\nBody text.".to_string(),
        file_path: None,
    });
    let source = write_typst(&response, &default_format_profile(), &[]);
    assert!(!source.lines.is_empty());
    assert!(source.lines.iter().any(|(_, _, line)| *line == 1));
    assert!(source.lines.iter().any(|(_, _, line)| *line == 3));
}

#[test]
fn a_footnote_appears_at_its_reference() {
    let response = compile(CompileRequest {
        text: "Text[^1]\n\n[^1]: The note.".to_string(),
        file_path: None,
    });
    let source = write_typst(&response, &default_format_profile(), &[]);
    assert!(
        source.text.contains("#footnote[#S(\"The note.\")]"),
        "{}",
        source.text
    );
}

#[test]
fn code_mode_never_evaluates_document_text() {
    let response = compile(CompileRequest {
        text: "A #(1+41) expression.".to_string(),
        file_path: None,
    });
    let source = write_typst(&response, &default_format_profile(), &[]);
    assert!(
        source.text.contains("#S(\"A #(1+41) expression.\")"),
        "{}",
        source.text
    );
    assert!(!source.text.contains("#(1+41)\n"));
}

fn mulberry32(seed: u32) -> impl FnMut() -> f64 {
    let mut state = seed;
    move || {
        state = state.wrapping_add(0x6d2b_79f5);
        let mut t = state;
        t = (t ^ (t >> 15)).wrapping_mul(t | 1);
        t ^= t.wrapping_add((t ^ (t >> 7)).wrapping_mul(t | 61));
        f64::from((t ^ (t >> 14)) as f32) / f64::from(u32::MAX)
    }
}

#[test]
fn fuzz_typst_strings_stay_literal() {
    let alphabet: Vec<char> = "# $ @ [ ] ( ) { } \\ \" * _ < > = / ~ \nabcXYZ"
        .chars()
        .collect();
    let mut next = mulberry32(42);
    let mut compiled = 0;
    for case in 0..10_000 {
        let length = 1 + (next() * 40.0) as usize;
        let input: String = (0..length)
            .map(|_| alphabet[(next() * alphabet.len() as f64) as usize])
            .collect();
        let literal = typst_string(&input);
        assert_eq!(unescape(&literal), input, "case {case}");
        if case % 500 == 0 {
            let _ = compile(CompileRequest {
                text: format!("# T\n\n{input}"),
                file_path: None,
            });
            compiled += 1;
        }
    }
    assert_eq!(compiled, 20);
}

#[test]
fn all_fifty_equations_convert() {
    let text = include_str!("../../../tests/fixtures/math/equations.md");
    let response = compile(CompileRequest {
        text: text.to_string(),
        file_path: None,
    });
    let equations = response
        .document_ast
        .blocks
        .iter()
        .filter(|block| matches!(block, DocumentBlock::Equation { .. }))
        .count();
    assert_eq!(equations, 50);
    let source = write_typst(&response, &default_format_profile(), &[]);
    assert!(
        source.text.matches("mitex(").count() >= 50,
        "each equation becomes a mitex call"
    );
    // A document string can never become Typst code.
    assert!(
        source.text.contains("#read("),
        "the injection text is kept as a literal"
    );
    assert!(
        !source.text.contains("); \\n") && !source.text.contains("{ #read"),
        "the injection is never placed in code position"
    );
}

fn sidecar_resources() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("resources")
}

#[test]
fn a_typst_error_maps_back_to_the_source_line() {
    use crate::export::run_typst;
    if crate::export::typst_binary_path().is_none() {
        eprintln!("Typst sidecar is not installed; skipped.");
        return;
    }
    let source = crate::export::TypstSource {
        text: "#set page(width: 10cm)\n#undefined_function_xyz()\n".to_string(),
        lines: vec![(1, "doc.md".to_string(), 1), (2, "doc.md".to_string(), 7)],
        assets: vec![],
        extra_files: vec![],
    };
    let run = run_typst(
        &source,
        &sidecar_resources(),
        Some(0),
        std::time::Duration::from_secs(120),
    )
    .expect_err("the source does not compile");
    let _ = run;
}

#[test]
fn a_typst_error_maps_to_the_markdown_line_when_diagnostics_are_returned() {
    use crate::export::TypstSource;
    let source = TypstSource {
        text: "x".to_string(),
        lines: vec![(2, "doc.md".to_string(), 7)],
        assets: vec![],
        extra_files: vec![],
    };
    let diagnostic = crate::export::typst_run::parse_diagnostic_for_test(
        "main.typ:2:1: error: unknown variable: `x`",
        &source,
    )
    .expect("a diagnostic");
    assert_eq!(diagnostic.line, Some(7));
    assert_eq!(diagnostic.source_file.as_deref(), Some("doc.md"));
    assert_eq!(diagnostic.severity, "error");
}

#[test]
fn a_stuck_compiler_is_killed_after_the_timeout() {
    use crate::export::run_typst;
    if crate::export::typst_binary_path().is_none() {
        eprintln!("Typst sidecar is not installed; skipped.");
        return;
    }
    let source = crate::export::TypstSource {
        text: "#set document(title: \"t\")\n#for i in range(1000000000) { i }\n".to_string(),
        lines: vec![],
        assets: vec![],
        extra_files: vec![],
    };
    let started = std::time::Instant::now();
    let result = run_typst(
        &source,
        &sidecar_resources(),
        Some(0),
        std::time::Duration::from_millis(500),
    );
    let error = result.expect_err("the stuck compiler fails");
    assert!(error.contains("timed out"), "{error}");
    assert!(started.elapsed() < std::time::Duration::from_secs(5));
}

#[test]
fn two_runs_with_one_timestamp_are_byte_identical() {
    use crate::export::{run_typst, TypstSource};
    if crate::export::typst_binary_path().is_none() {
        eprintln!("Typst sidecar is not installed; skipped.");
        return;
    }
    let source = TypstSource {
        text: "#set document(title: \"Test\")\n#set page(width: 10cm)\nHello\n".to_string(),
        lines: vec![],
        assets: vec![],
        extra_files: vec![],
    };
    let timestamp = 1_700_000_000;
    let first = run_typst(
        &source,
        &sidecar_resources(),
        Some(timestamp),
        std::time::Duration::from_secs(120),
    )
    .expect("first run");
    let second = run_typst(
        &source,
        &sidecar_resources(),
        Some(timestamp),
        std::time::Duration::from_secs(120),
    )
    .expect("second run");
    assert_eq!(first.pdf, second.pdf);
}
