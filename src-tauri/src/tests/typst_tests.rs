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
    assert!(source.text.starts_with("#set page(paper: us-letter"));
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
        ("$$\nx = 1\n$$", "$ x = 1 $"),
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
