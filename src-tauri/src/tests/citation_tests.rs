use super::*;

#[test]
fn compiler_loads_external_bibliography_and_validates_cross_refs() {
    let unique = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .expect("system time should be after epoch")
        .as_nanos();
    let root = std::env::temp_dir().join(format!("neditor-bib-test-{unique}"));
    fs::create_dir_all(&root).expect("create bib test dir");
    fs::write(
            root.join("refs.bib"),
            "@book{porter1985,\n title={Competitive Advantage},\n author={Porter},\n year={1985}\n}\n@article{doe2026,\n title={Evidence Based Reports},\n author={Doe},\n date={2026-04-01}\n}",
        )
        .expect("write bibliography");
    fs::write(root.join("diagram.svg"), "<svg></svg>").expect("write figure");

    let response = compile(CompileRequest {
            text: "---\ntitle: Cited\nstatus: approved\napprovedBy: QA\nbibliography: refs.bib\ncitationStyle: author-year\n---\n# Cited\nClaim [@porter1985, p. 42; @doe2026].\n\n![Diagram](diagram.svg){#fig:diagram caption=\"System diagram\"}\nSee {@fig:diagram} and {@fig:missing}.\n\n![Missing](missing.png){#fig:missing-image caption=\"Missing image\"}".to_string(),
            file_path: Some(path_to_string(&root.join("root.md"))),
        });

    assert_eq!(response.bibliography.len(), 2);
    assert!(response
        .bibliography
        .iter()
        .any(|entry| entry.key == "doe2026" && entry.issued.as_deref() == Some("2026")));
    assert_eq!(response.semantic.citations, vec!["doe2026", "porter1985"]);
    assert!(response
        .semantic
        .citation_references
        .iter()
        .any(|citation| {
            citation.key == "porter1985"
                && citation.locator.as_deref() == Some("p. 42")
                && citation.column == 8
                && citation.end_column > citation.column
        }));
    assert!(response.html.contains("Porter 1985, p. 42; Doe 2026"));
    assert!(response.html.contains(
        "title=\"@porter1985 (p. 42): Competitive Advantage; @doe2026: Evidence Based Reports\""
    ));
    assert!(response
            .html
            .contains("aria-label=\"Citation: @porter1985 (p. 42): Competitive Advantage; @doe2026: Evidence Based Reports\""));
    assert!(response.html.contains("<figure"));
    assert!(response.html.contains("System diagram"));
    assert!(response
        .diagnostics
        .iter()
        .any(|diagnostic| diagnostic.message.contains("Broken image path")));
    assert!(response
        .semantic
        .cross_references
        .iter()
        .any(|reference| reference.key == "fig:diagram"
            && reference.resolved
            && reference.line == 12));
    let broken_cross_reference = response
        .diagnostics
        .iter()
        .find(|diagnostic| {
            diagnostic
                .message
                .contains("Broken cross reference: fig:missing")
        })
        .expect("broken cross-reference diagnostic");
    assert_eq!(broken_cross_reference.line, Some(12));
    assert!(broken_cross_reference.column.is_some());
    assert!(broken_cross_reference.end_column > broken_cross_reference.column);
    assert!(broken_cross_reference
        .related
        .iter()
        .any(|related| related.contains("{@fig:missing}")));
    fs::remove_dir_all(root).expect("clean bib test dir");
}

#[test]
fn compiler_reports_missing_bibliography_file_with_front_matter_range() {
    let unique = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .expect("system time should be after epoch")
        .as_nanos();
    let root = std::env::temp_dir().join(format!("neditor-missing-bib-test-{unique}"));
    fs::create_dir_all(&root).expect("create missing bib test dir");

    let response = compile(CompileRequest {
            text: "---\ntitle: Missing Bibliography\nstatus: approved\napprovedBy: QA\nbibliography: refs/missing.bib\n---\n# Missing Bibliography\nClaim [@missing2026].\n".to_string(),
            file_path: Some(path_to_string(&root.join("root.md"))),
        });

    let diagnostic = response
        .diagnostics
        .iter()
        .find(|diagnostic| diagnostic.message.contains("Missing bibliography file"))
        .expect("missing bibliography diagnostic");
    assert_eq!(
        diagnostic.source_file.as_deref(),
        Some(path_to_string(&root.join("root.md")).as_str())
    );
    assert_eq!(diagnostic.line, Some(5));
    assert_eq!(diagnostic.end_line, Some(5));
    assert_eq!(diagnostic.column, Some(15));
    assert_eq!(diagnostic.end_column, Some(31));
    assert!(diagnostic
        .suggestion
        .as_deref()
        .is_some_and(|suggestion| suggestion.contains("Create the bibliography file")));
    assert!(diagnostic
        .related
        .iter()
        .any(|related| related == "bibliography_path: refs/missing.bib"));
    assert!(diagnostic
        .related
        .iter()
        .any(|related| related.contains("refs/missing.bib")));

    fs::remove_dir_all(root).expect("clean missing bib test dir");
}

#[test]
fn citation_references_ignore_fenced_examples() {
    let response = compile(CompileRequest {
        text: "---\ntitle: Fenced Citations\nstatus: approved\napprovedBy: QA\n---\n# Fenced Citations\nClaim [@real2026].\n\n```md\nExample [@not-real] should stay literal.\n```\n\n```bibtex\n@article{real2026,\n title={Real Evidence},\n author={Doe},\n year={2026}\n}\n```\n"
            .to_string(),
        file_path: None,
    });

    assert_eq!(response.semantic.citations, vec!["real2026"]);
    assert!(response
        .semantic
        .citation_references
        .iter()
        .all(|reference| reference.key != "not-real"));
    assert!(!response
        .diagnostics
        .iter()
        .any(|diagnostic| diagnostic.message.contains("not-real")));
    assert!(response
        .compiled_markdown
        .contains("Example [@not-real] should stay literal."));
}

#[test]
fn compile_options_supply_default_citation_style() {
    let response = compile_with_options(
            CompileRequest {
                text: "Claim [@porter1985].\n\n```bibtex\n@book{porter1985,\n title={Competitive Advantage},\n author={Porter},\n year={1985}\n}\n```".to_string(),
                file_path: None,
            },
            &json!({ "defaultCitationStyle": "author-year" }),
        );

    assert_eq!(
        response
            .metadata
            .get("citationStyle")
            .and_then(Value::as_str),
        Some("author-year")
    );
    assert!(response.html.contains("Porter 1985"));
}

#[test]
fn compile_options_do_not_override_document_citation_style() {
    let response = compile_with_options(
            CompileRequest {
                text: "---\ncitationStyle: key\n---\nClaim [@porter1985].\n\n```bibtex\n@book{porter1985,\n title={Competitive Advantage},\n author={Porter},\n year={1985}\n}\n```".to_string(),
                file_path: None,
            },
            &json!({ "defaultCitationStyle": "author-year" }),
        );

    assert_eq!(
        response
            .metadata
            .get("citationStyle")
            .and_then(Value::as_str),
        Some("key")
    );
    assert!(response.html.contains("@porter1985"));
}

#[test]
fn compile_options_supply_numeric_default_citation_style() {
    let response = compile_with_options(
            CompileRequest {
                text: "Claim [@porter1985].\n\n```bibtex\n@book{porter1985,\n title={Competitive Advantage},\n author={Porter},\n year={1985}\n}\n```".to_string(),
                file_path: None,
            },
            &json!({ "defaultCitationStyle": "numeric" }),
        );

    assert_eq!(
        response
            .metadata
            .get("citationStyle")
            .and_then(Value::as_str),
        Some("numeric")
    );
    assert!(response.html.contains("[1]"));
}

#[test]
fn compile_options_supply_csl_alias_default_citation_style() {
    let response = compile_with_options(
            CompileRequest {
                text: "Claim [@porter1985].\n\n```bibtex\n@book{porter1985,\n title={Competitive Advantage},\n author={Porter},\n year={1985}\n}\n```".to_string(),
                file_path: None,
            },
            &json!({ "defaultCitationStyle": "apa", "citationEngine": "legacy" }),
        );

    assert_eq!(
        response
            .metadata
            .get("citationStyle")
            .and_then(Value::as_str),
        Some("apa")
    );
    assert!(response.html.contains("Porter 1985"));
    assert!(!response
        .diagnostics
        .iter()
        .any(|diagnostic| diagnostic.message.contains("Unsupported citation style")));
}

#[test]
fn compiler_renders_numeric_citations_and_numbered_bibliography() {
    let response = compile(CompileRequest {
            text: "---\ntitle: Numeric Citations\nstatus: approved\napprovedBy: QA\ncitationStyle: numeric\n---\n# Numeric Citations\nSingle [@porter1985].\nMultiple [@porter1985, p. 42; @doe2026].\n\n```bibtex\n@book{porter1985,\n title={Competitive Advantage},\n author={Porter},\n year={1985}\n}\n@article{doe2026,\n title={Evidence Based Reports},\n author={Doe},\n year={2026}\n}\n```\n\n[BIBLIOGRAPHY]\n".to_string(),
            file_path: None,
        });

    assert!(response.html.contains("[1]"));
    assert!(response.html.contains("[1, p. 42; 2]"));
    assert!(response.html.contains("[1] <strong>porter1985</strong>"));
    assert!(response.html.contains("[2] <strong>doe2026</strong>"));
    assert!(!response
        .diagnostics
        .iter()
        .any(|diagnostic| diagnostic.message.contains("Unsupported citation style")));
}

#[test]
fn compiler_warns_and_falls_back_for_unsupported_csl_style() {
    let response = compile(CompileRequest {
            text: "---\ntitle: Unsupported CSL\nstatus: approved\napprovedBy: QA\ncslStyle: experimental-csl-style\n---\n# Unsupported CSL\nClaim [@porter1985].\n\n```bibtex\n@book{porter1985,\n title={Competitive Advantage},\n author={Porter},\n year={1985}\n}\n```\n[BIBLIOGRAPHY]".to_string(),
            file_path: None,
        });

    assert!(response.diagnostics.iter().any(|diagnostic| diagnostic
        .message
        .contains("Unsupported citation style: experimental-csl-style")));
    assert!(response.html.contains("(Competitive Advantage)"));
    assert!(!response.html.contains("(Porter 1985)"));
}

#[test]
fn compiler_maps_common_csl_style_aliases_to_native_renderers() {
    let apa = compile_with_options(CompileRequest {
            text: "---\ntitle: APA Alias\nstatus: approved\napprovedBy: QA\ncslStyle: apa\n---\n# APA Alias\nClaim [@porter1985].\n\n```bibtex\n@book{porter1985,\n title={Competitive Advantage},\n author={Porter},\n year={1985}\n}\n```\n[BIBLIOGRAPHY]".to_string(),
            file_path: None,
        }, &json!({ "citationEngine": "legacy" }));
    assert!(apa.html.contains("(Porter 1985)"));
    assert!(!apa
        .diagnostics
        .iter()
        .any(|diagnostic| diagnostic.message.contains("Unsupported citation style")));

    let ieee = compile_with_options(CompileRequest {
            text: "---\ntitle: IEEE Alias\nstatus: approved\napprovedBy: QA\ncitationStyle: ieee\n---\n# IEEE Alias\nClaim [@porter1985].\n\n```bibtex\n@book{porter1985,\n title={Competitive Advantage},\n author={Porter},\n year={1985}\n}\n```\n[BIBLIOGRAPHY]".to_string(),
            file_path: None,
        }, &json!({ "citationEngine": "legacy" }));
    assert!(ieee.html.contains("[1]"));
    assert!(ieee.html.contains("[1] <strong>porter1985</strong>"));
    assert!(!ieee
        .diagnostics
        .iter()
        .any(|diagnostic| diagnostic.message.contains("Unsupported citation style")));
}

#[test]
fn compiler_preserves_common_citation_style_intent_in_bibliographies() {
    let source = |style: &str| {
        format!(
            "---\ntitle: Style Fidelity\nstatus: approved\napprovedBy: QA\ncitationStyle: {style}\n---\n# Style Fidelity\nClaim [@porter1985, p. 42].\n\n```bibtex\n@book{{porter1985,\n title={{Competitive Advantage}},\n author={{Porter, Michael E.}},\n year={{1985}}\n}}\n```\n[BIBLIOGRAPHY]\n"
        )
    };

    let apa = compile_with_options(
        CompileRequest {
            text: source("apa"),
            file_path: None,
        },
        &json!({ "citationEngine": "legacy" }),
    );
    assert!(apa.html.contains("(Porter 1985, p. 42)"));
    assert!(
        apa.compiled_markdown
            .contains("- **porter1985**. Porter, Michael E. (1985). Competitive Advantage."),
        "{}",
        apa.compiled_markdown
    );

    let chicago = compile_with_options(
        CompileRequest {
            text: source("chicago-author-date"),
            file_path: None,
        },
        &json!({ "citationEngine": "legacy" }),
    );
    assert!(chicago.html.contains("(Porter 1985, p. 42)"));
    assert!(chicago
        .compiled_markdown
        .contains("- **porter1985**. Porter, Michael E. 1985. Competitive Advantage."));

    let mla = compile_with_options(
        CompileRequest {
            text: source("mla"),
            file_path: None,
        },
        &json!({ "citationEngine": "legacy" }),
    );
    assert!(mla.html.contains("(Porter, p. 42)"));
    assert!(mla
        .compiled_markdown
        .contains("- **porter1985**. Porter, Michael E. <em>Competitive Advantage</em>. 1985."));

    let ieee = compile_with_options(
        CompileRequest {
            text: source("ieee"),
            file_path: None,
        },
        &json!({ "citationEngine": "legacy" }),
    );
    assert!(ieee.html.contains("[1, p. 42]"));
    assert!(
        ieee.compiled_markdown
            .contains("- [1] **porter1985**. Porter, Michael E., \"Competitive Advantage,\" 1985."),
        "{}",
        ieee.compiled_markdown
    );

    let vancouver = compile_with_options(
        CompileRequest {
            text: source("vancouver"),
            file_path: None,
        },
        &json!({ "citationEngine": "legacy" }),
    );
    assert!(vancouver.html.contains("[1, p. 42]"));
    assert!(vancouver
        .compiled_markdown
        .contains("- [1] **porter1985**. Porter, Michael E. Competitive Advantage. 1985."));

    for response in [apa, chicago, mla, ieee, vancouver] {
        assert!(!response
            .diagnostics
            .iter()
            .any(|diagnostic| diagnostic.message.contains("Unsupported citation style")));
    }
}

#[test]
fn compiler_preserves_scientific_and_medical_csl_alias_intent() {
    let source = |style: &str| {
        format!(
            "---\ntitle: Scientific Style Fidelity\nstatus: approved\napprovedBy: QA\ncitationStyle: {style}\n---\n# Scientific Style Fidelity\nClaim [@doe2026, sec. 2].\n\n```bibtex\n@article{{doe2026,\n title={{Evidence Based Reports}},\n author={{Doe, Jane}},\n year={{2026}},\n journal={{Business Evidence Review}},\n volume={{4}},\n number={{2}},\n pages={{10--18}},\n doi={{10.1000/example}}\n}}\n```\n[BIBLIOGRAPHY]\n"
        )
    };

    let nature = compile_with_options(
        CompileRequest {
            text: source("nature"),
            file_path: None,
        },
        &json!({ "citationEngine": "legacy" }),
    );
    assert!(nature.html.contains("[1, sec. 2]"));
    assert!(
        nature.compiled_markdown.contains(
            "- [1] **doe2026**. Doe, Jane. Evidence Based Reports. Business Evidence Review 4, 10--18 (2026). doi: 10.1000/example"
        ),
        "{}",
        nature.compiled_markdown
    );

    let ama = compile_with_options(
        CompileRequest {
            text: source("ama"),
            file_path: None,
        },
        &json!({ "citationEngine": "legacy" }),
    );
    assert!(ama.html.contains("[1, sec. 2]"));
    assert!(
        ama.compiled_markdown.contains(
            "- [1] **doe2026**. Doe, Jane. Evidence Based Reports. Business Evidence Review. 2026;4(2):10--18. doi:10.1000/example"
        ),
        "{}",
        ama.compiled_markdown
    );

    let elsevier = compile_with_options(
        CompileRequest {
            text: source("elsevier-vancouver"),
            file_path: None,
        },
        &json!({ "citationEngine": "legacy" }),
    );
    assert!(elsevier.html.contains("[1, sec. 2]"));
    assert!(
        elsevier.compiled_markdown.contains(
            "- [1] **doe2026**. Doe, Jane. Evidence Based Reports. Business Evidence Review. 2026;4(2):10--18. doi:10.1000/example"
        ),
        "{}",
        elsevier.compiled_markdown
    );

    for response in [nature, ama, elsevier] {
        assert!(!response
            .diagnostics
            .iter()
            .any(|diagnostic| diagnostic.message.contains("Unsupported citation style")));
    }
}

#[test]
fn compiler_loads_csl_json_bibliography() {
    let unique = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .expect("system time should be after epoch")
        .as_nanos();
    let root = std::env::temp_dir().join(format!("neditor-csl-test-{unique}"));
    fs::create_dir_all(&root).expect("create csl test dir");
    fs::write(
        root.join("refs.json"),
        r#"[{"id":"doe2026","title":"Evidence Based Reports"}]"#,
    )
    .expect("write csl bibliography");

    let response = compile(CompileRequest {
            text: "---\ntitle: CSL\nstatus: approved\napprovedBy: QA\nbibliography: refs.json\n---\n# CSL\nClaim [@doe2026].\n[BIBLIOGRAPHY]".to_string(),
            file_path: Some(path_to_string(&root.join("root.md"))),
        });

    assert_eq!(response.bibliography[0].key, "doe2026");
    assert!(response.html.contains("Evidence Based Reports"));
    assert!(!response
        .diagnostics
        .iter()
        .any(|diagnostic| diagnostic.message.contains("Broken citation")));
    fs::remove_dir_all(root).expect("clean csl test dir");
}

#[test]
fn compiler_parses_better_bibtex_edge_cases_without_splitting_at_symbols() {
    let response = compile(CompileRequest {
            text: "---\ntitle: Better BibTeX\nstatus: approved\napprovedBy: QA\ncitationStyle: author-year\n---\n# Better BibTeX\nClaim [@doe.2026, sec. 2].\n\n```bibtex\n@string{JOURNAL = \"Journal of Evidence\"}\n@comment{Exported by Zotero Better BibTeX}\n@article( doe.2026,\n  title = {Evidence {@} Scale, with {Protected} Terms},\n  author = {Doe, Jane and Smith, John},\n  year = {2026},\n  url = {https://example.test/@artifact}\n)\n```\n[BIBLIOGRAPHY]\n".to_string(),
            file_path: None,
        });

    assert_eq!(response.bibliography.len(), 1);
    let entry = response
        .bibliography
        .iter()
        .find(|entry| entry.key == "doe.2026")
        .expect("dotted BibTeX key");
    assert_eq!(entry.title, "Evidence @ Scale, with Protected Terms");
    assert_eq!(entry.author.as_deref(), Some("Doe, Jane and Smith, John"));
    assert_eq!(entry.issued.as_deref(), Some("2026"));
    assert_eq!(entry.line, Some(7));
    assert!(response
        .semantic
        .citation_references
        .iter()
        .any(
            |citation| citation.key == "doe.2026" && citation.locator.as_deref() == Some("sec. 2")
        ));
    assert!(response
        .html
        .contains("Doe, Jane and Smith, John 2026, sec. 2"));
    assert!(response
        .html
        .contains("Evidence @ Scale, with Protected Terms"));
    assert!(!response
        .bibliography
        .iter()
        .any(|entry| entry.key == "JOURNAL"));
}

#[test]
fn compiler_loads_csl_json_object_variants_with_full_author_dates() {
    let response = compile(CompileRequest {
            text: "---\ntitle: CSL Object\nstatus: approved\napprovedBy: QA\ncitationStyle: author-year\n---\n# CSL Object\nClaim [@smith.2026].\nSecond [@10.5555/example].\n\n```bibliography\n{\n  \"items\": [\n    {\n      \"citation-key\": \"smith.2026\",\n      \"title\": \"Object Wrapped Evidence\",\n      \"author\": [{\"given\": \"Jane\", \"family\": \"Smith\"}],\n      \"issued\": {\"raw\": \"2026-04-01\"}\n    },\n    {\n      \"id\": \"10.5555/example\",\n      \"title\": \"DOI Style Key\",\n      \"author\": [{\"literal\": \"Standards Board\"}],\n      \"issued\": {\"date-parts\": [[\"2025\", 5, 1]]}\n    }\n  ]\n}\n```\n[BIBLIOGRAPHY]\n".to_string(),
            file_path: None,
        });

    assert_eq!(response.bibliography.len(), 2);
    assert!(response.bibliography.iter().any(|entry| {
        entry.key == "smith.2026"
            && entry.author.as_deref() == Some("Jane Smith")
            && entry.issued.as_deref() == Some("2026")
    }));
    assert!(response.bibliography.iter().any(|entry| {
        entry.key == "10.5555/example"
            && entry.author.as_deref() == Some("Standards Board")
            && entry.issued.as_deref() == Some("2025")
    }));
    assert!(response.html.contains("Jane Smith 2026"));
    assert!(response.html.contains("Standards Board 2025"));
    assert!(response.html.contains("Object Wrapped Evidence"));
    assert!(response.html.contains("DOI Style Key"));
    assert!(!response
        .diagnostics
        .iter()
        .any(|diagnostic| diagnostic.message.contains("Broken citation")));

    let single = compile(CompileRequest {
        text: "---\ntitle: CSL Single\nstatus: approved\napprovedBy: QA\ncitationStyle: author-year\n---\n# CSL Single\nClaim [@single.2026].\n\n```bibliography\n{\"id\":\"single.2026\",\"title\":\"Single Object Entry\",\"author\":[{\"name\":\"One Author\"}],\"issued\":\"2026-02-03\"}\n```\n[BIBLIOGRAPHY]\n"
            .to_string(),
        file_path: None,
    });
    assert_eq!(single.bibliography.len(), 1);
    assert_eq!(single.bibliography[0].key, "single.2026");
    assert_eq!(single.bibliography[0].author.as_deref(), Some("One Author"));
    assert_eq!(single.bibliography[0].issued.as_deref(), Some("2026"));
    assert!(single.html.contains("One Author 2026"));
}

#[test]
fn compiler_uses_rich_csl_json_publication_metadata_in_native_styles() {
    let response = compile_with_options(CompileRequest {
            text: "---\ntitle: Rich CSL\nstatus: approved\napprovedBy: QA\ncitationStyle: nature\n---\n# Rich CSL\nClaim [@doe2026].\n\n```bibliography\n[\n  {\n    \"id\": \"doe2026\",\n    \"type\": \"article-journal\",\n    \"title\": \"Evidence Based Reports\",\n    \"author\": [{\"given\": \"Jane\", \"family\": \"Doe\"}, {\"given\": \"John\", \"family\": \"Smith\"}],\n    \"editor\": [{\"literal\": \"Standards Desk\"}],\n    \"issued\": {\"date-parts\": [[2026, 5, 21]]},\n    \"container-title\": \"Business Evidence Review\",\n    \"volume\": \"4\",\n    \"issue\": \"2\",\n    \"page\": \"10--18\",\n    \"DOI\": \"https://doi.org/10.1000/example\",\n    \"URL\": \"https://example.test/evidence\"\n  }\n]\n```\n[BIBLIOGRAPHY]\n".to_string(),
            file_path: None,
        }, &json!({ "citationEngine": "legacy" }));

    assert_eq!(response.bibliography.len(), 1);
    let entry = &response.bibliography[0];
    assert_eq!(entry.author.as_deref(), Some("Jane Doe and John Smith"));
    assert_eq!(entry.issued.as_deref(), Some("2026"));
    assert_eq!(
        entry.fields.get("journal").map(String::as_str),
        Some("Business Evidence Review")
    );
    assert_eq!(entry.fields.get("number").map(String::as_str), Some("2"));
    assert_eq!(
        entry.fields.get("pages").map(String::as_str),
        Some("10--18")
    );
    assert_eq!(
        entry.fields.get("doi").map(String::as_str),
        Some("https://doi.org/10.1000/example")
    );
    assert_eq!(
        entry.fields.get("editor").map(String::as_str),
        Some("Standards Desk")
    );
    assert_eq!(
        entry.fields.get("issued-date").map(String::as_str),
        Some("2026-5-21")
    );
    assert!(
        response.compiled_markdown.contains(
            "- [1] **doe2026**. Jane Doe and John Smith. Evidence Based Reports. Business Evidence Review 4, 10--18 (2026). doi: 10.1000/example"
        ),
        "{}",
        response.compiled_markdown
    );
}

#[test]
fn compiler_loads_hayagriva_yaml_bibliography() {
    let response = compile(CompileRequest {
            text: "---\ntitle: Hayagriva\nstatus: approved\napprovedBy: QA\ncitationStyle: author-year\n---\n# Hayagriva\nClaim [@porter1985].\n\n```hayagriva\nporter1985:\n  type: book\n  title: Competitive Advantage\n  author: Porter\n  date: 1985\n```\n[BIBLIOGRAPHY]".to_string(),
            file_path: None,
        });

    assert_eq!(response.bibliography.len(), 1);
    assert_eq!(response.bibliography[0].key, "porter1985");
    assert_eq!(response.bibliography[0].author.as_deref(), Some("Porter"));
    assert_eq!(response.bibliography[0].issued.as_deref(), Some("1985"));
    assert!(response.html.contains("Porter 1985"));
    assert!(response.html.contains("Competitive Advantage"));
}

#[test]
fn compiler_reports_duplicate_bibliography_keys() {
    let response = compile(CompileRequest {
            text: "---\ntitle: Duplicate Bibliography\nstatus: approved\napprovedBy: QA\n---\n# Duplicate Bibliography\nClaim [@porter1985].\n\n```bibtex\n@book{porter1985, title={Competitive Advantage}}\n@article{porter1985, title={Duplicate Entry}}\n```\n[BIBLIOGRAPHY]".to_string(),
            file_path: None,
        });

    assert_eq!(
        response.semantic.duplicate_bibliography_keys,
        vec!["porter1985".to_string()]
    );
    let duplicate = response
        .diagnostics
        .iter()
        .find(|diagnostic| diagnostic.message.contains("Duplicate bibliography key"))
        .expect("duplicate bibliography diagnostic");
    assert_eq!(duplicate.source_file.as_deref(), Some("untitled.md"));
    assert_eq!(duplicate.line, Some(11));
    assert_eq!(duplicate.column, Some(10));
    assert_eq!(duplicate.end_column, Some(20));
    assert!(duplicate
        .related
        .iter()
        .any(|related| related.contains("First occurrence: untitled.md:10")));
}

#[test]
fn compiler_reports_csl_and_hayagriva_duplicate_key_locations() {
    let csl = compile(CompileRequest {
        text: "---\ntitle: CSL Duplicate\nstatus: approved\napprovedBy: QA\n---\n# CSL Duplicate\nClaim [@dup2026].\n\n```bibliography\n[\n{\"id\":\"dup2026\",\"title\":\"First Entry\"},\n{\"id\":\"dup2026\",\"title\":\"Second Entry\"}\n]\n```\n[BIBLIOGRAPHY]"
            .to_string(),
        file_path: None,
    });
    let csl_duplicate = csl
        .diagnostics
        .iter()
        .find(|diagnostic| diagnostic.message.contains("Duplicate bibliography key"))
        .expect("CSL duplicate diagnostic");
    assert_eq!(csl_duplicate.line, Some(12));
    assert_eq!(csl_duplicate.column, Some(8));
    assert_eq!(csl_duplicate.end_column, Some(15));
    assert!(csl_duplicate
        .related
        .iter()
        .any(|related| related.contains("First occurrence: untitled.md:11")));

    let hayagriva = compile(CompileRequest {
        text: "---\ntitle: Hayagriva Duplicate\nstatus: approved\napprovedBy: QA\n---\n# Hayagriva Duplicate\nClaim [@dup2026].\n\n```hayagriva\ndup2026:\n  type: article\n  title: First Entry\ndup2026:\n  type: article\n  title: Second Entry\n```\n[BIBLIOGRAPHY]"
            .to_string(),
        file_path: None,
    });
    assert_eq!(
        hayagriva.semantic.duplicate_bibliography_keys,
        vec!["dup2026".to_string()]
    );
    let hayagriva_duplicate = hayagriva
        .diagnostics
        .iter()
        .find(|diagnostic| diagnostic.message.contains("Duplicate bibliography key"))
        .expect("Hayagriva duplicate diagnostic");
    assert_eq!(hayagriva_duplicate.line, Some(13));
    assert_eq!(hayagriva_duplicate.column, Some(1));
    assert_eq!(hayagriva_duplicate.end_column, Some(8));
    assert!(hayagriva_duplicate
        .related
        .iter()
        .any(|related| related.contains("First occurrence: untitled.md:10")));
}

#[test]
fn compiler_reports_duplicate_keys_across_external_bibliography_files() {
    let unique = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .expect("system time should be after epoch")
        .as_nanos();
    let root = std::env::temp_dir().join(format!("neditor-multi-bib-test-{unique}"));
    fs::create_dir_all(&root).expect("create multi bibliography test dir");
    let primary = root.join("refs-primary.bib");
    let secondary = root.join("refs-secondary.json");
    fs::write(
        &primary,
        "@book{dup2026,\n title={Primary Entry},\n author={One},\n year={2026}\n}",
    )
    .expect("write primary bibliography");
    fs::write(
        &secondary,
        "[\n{\"id\":\"dup2026\",\"title\":\"Secondary Entry\",\"author\":[{\"family\":\"Two\"}],\"issued\":{\"date-parts\":[[2026]]}}\n]",
    )
    .expect("write secondary bibliography");

    let response = compile(CompileRequest {
        text: "---\ntitle: Multi Bibliography\nstatus: approved\napprovedBy: QA\nbibliography:\n  - refs-primary.bib\n  - refs-secondary.json\ncitationStyle: author-year\n---\n# Multi Bibliography\nClaim [@dup2026].\n[BIBLIOGRAPHY]"
            .to_string(),
        file_path: Some(path_to_string(&root.join("root.md"))),
    });

    assert_eq!(response.bibliography.len(), 2);
    assert_eq!(
        response.semantic.duplicate_bibliography_keys,
        vec!["dup2026".to_string()]
    );
    let duplicate = response
        .diagnostics
        .iter()
        .find(|diagnostic| diagnostic.message.contains("Duplicate bibliography key"))
        .expect("external duplicate bibliography diagnostic");
    assert_eq!(
        duplicate.source_file.as_deref(),
        Some(path_to_string(&secondary).as_str())
    );
    assert_eq!(duplicate.line, Some(2));
    assert_eq!(duplicate.column, Some(8));
    assert_eq!(duplicate.end_column, Some(15));
    assert!(duplicate.related.iter().any(|related| {
        related.contains(&format!("First occurrence: {}:1", path_to_string(&primary)))
    }));
    assert!(response.html.contains("Two 2026"));
    fs::remove_dir_all(root).expect("clean multi bibliography test dir");
}

#[test]
fn citation_export_conformance_covers_required_cases() {
    let response = compile(CompileRequest {
            text: "---\ntitle: Citation Export\nstatus: approved\napprovedBy: QA\ncitationStyle: author-year\n---\n# Citation Export\nSingle [@porter1985].\nMultiple [@porter1985; @doe2026].\nLocator [@porter1985, p. 42].\nMissing [@missing2026].\nSecond [@doe2026].\n\n```bibtex\n@book{porter1985,\n title={Competitive Advantage},\n author={Porter},\n year={1985}\n}\n@article{doe2026,\n title={Evidence Based Reports},\n author={Doe},\n year={2026}\n}\n```\n\n[BIBLIOGRAPHY]\n".to_string(),
            file_path: None,
        });
    let options = json!({});

    assert_eq!(
        response.semantic.citations,
        vec!["doe2026", "missing2026", "porter1985"]
    );
    let broken_citation = response
        .diagnostics
        .iter()
        .find(|diagnostic| diagnostic.message.contains("Broken citation: missing2026"))
        .expect("broken citation diagnostic");
    assert_eq!(broken_citation.severity, "error");
    assert_eq!(broken_citation.source_file.as_deref(), Some("untitled.md"));
    assert_eq!(broken_citation.line, Some(11));
    assert_eq!(broken_citation.end_line, Some(11));
    assert_eq!(broken_citation.column, Some(10));
    assert!(broken_citation.end_column > broken_citation.column);
    assert!(broken_citation
        .suggestion
        .as_deref()
        .is_some_and(|suggestion| suggestion.contains("Add the key")));
    assert!(broken_citation
        .related
        .iter()
        .any(|related| related.contains("@missing2026")));

    let html = render_full_html(&response, &options);
    assert!(html.contains("Porter 1985"));
    assert!(html.contains("Porter 1985; Doe 2026"));
    assert!(html.contains("Porter 1985, p. 42"));
    assert!(html.contains("missing bibliography entry"));
    assert!(response
        .html
        .contains(r#"data-citation-detail="@porter1985: Competitive Advantage""#));
    assert!(html.contains("data-citation-detail"));
    assert!(html.contains("content:attr(data-citation-detail)"));
    assert!(html.contains("Bibliography"));
    assert!(html.contains("Competitive Advantage"));
    assert!(html.contains("Evidence Based Reports"));

    let docx = render_docx_bytes(&response, &options).expect("docx citation bytes");
    let docx_document = zip_entry_text(&docx, "word/document.xml");
    assert!(docx_document.contains("Porter 1985"));
    assert!(docx_document.contains("Porter 1985; Doe 2026"));
    assert!(docx_document.contains("Porter 1985, p. 42"));
    assert!(docx_document.contains("missing2026"));
    assert!(docx_document.contains("Competitive Advantage"));
    assert!(docx_document.contains("Evidence Based Reports"));
    assert!(docx_document.contains(r#"w:name="bib_porter1985""#));
    assert!(docx_document.contains(r#"w:name="bib_doe2026""#));
    assert!(docx_document.contains(r#"w:instr="CITATION porter1985 \l 1033""#));
    assert!(docx_document.contains(r#"w:instr="CITATION porter1985 \m doe2026 \l 1033""#));
    assert!(docx_document.contains(r#"w:instr="BIBLIOGRAPHY \l 1033""#));
    assert!(docx_document.contains(r#"<w:hyperlink w:anchor="bib_porter1985""#));
    assert!(docx_document.contains(r#"<w:hyperlink w:anchor="bib_doe2026""#));
    assert!(!docx_document.contains(r#"w:anchor="bib_missing2026""#));

    let pptx = render_pptx_bytes(&response, &options).expect("pptx citation bytes");
    let slides = zip_entry_texts_with_prefix(&pptx, "ppt/slides/");
    assert!(slides.iter().any(|slide| slide.contains("Porter 1985")));
    assert!(slides
        .iter()
        .any(|slide| slide.contains("Porter 1985; Doe 2026")));
    assert!(slides
        .iter()
        .any(|slide| slide.contains("Porter 1985, p. 42")));
    assert!(slides.iter().any(|slide| slide.contains("missing2026")));
    assert!(slides
        .iter()
        .any(|slide| slide.contains("Competitive Advantage")));
    assert!(slides
        .iter()
        .any(|slide| slide.contains("Evidence Based Reports")));
}

#[test]
fn document_ast_preserves_multiple_citation_keys() {
    let response = compile(CompileRequest {
            text: "---\ntitle: AST Citations\nstatus: approved\napprovedBy: QA\ncitationStyle: key\n---\n# AST Citations\nClaim [@porter1985, p. 42; @doe2026].\n\n```bibtex\n@book{porter1985,\n title={Competitive Advantage},\n author={Porter},\n year={1985}\n}\n@article{doe2026,\n title={Evidence Based Reports},\n author={Doe},\n year={2026}\n}\n```\n"
                .to_string(),
            file_path: None,
        });

    let citation = response
        .document_ast
        .blocks
        .iter()
        .find_map(|block| match block {
            DocumentBlock::Paragraph { inlines, .. } => {
                inlines.iter().find_map(|inline| match inline {
                    document_ast::InlineNode::Citation { key, keys, raw } => Some((key, keys, raw)),
                    _ => None,
                })
            }
            _ => None,
        })
        .expect("AST citation inline");

    assert_eq!(citation.0, "porter1985");
    assert_eq!(citation.1.as_slice(), ["porter1985", "doe2026"]);
    assert!(citation
        .2
        .contains("data-citation-keys=\"porter1985 doe2026\""));
}

// ── Spec 9.12 / 15: real CSL-style renderers ─────────────────────────────

#[test]
fn csl_style_harvard_renders_author_date_with_comma_and_initials() {
    // Harvard distinguishes from APA/Chicago by (a) comma between author and year
    // in the in-text citation and (b) using initials in the bibliography entry.
    let response = compile(CompileRequest {
        text: "---\ntitle: Harvard Style\nstatus: approved\napprovedBy: QA\ncitationStyle: harvard\n---\n# Harvard Style\nSingle [@porter1985, p. 42].\nTwo authors [@doe2026].\n\n```bibtex\n@book{porter1985,\n title={Competitive Advantage},\n author={Porter, Michael E.},\n year={1985}\n}\n@article{doe2026,\n title={Evidence Based Reports},\n author={Doe, Jane and Smith, John},\n year={2026},\n journal={Business Evidence Review},\n volume={4},\n number={2},\n pages={10--18},\n doi={10.1000/example}\n}\n```\n[BIBLIOGRAPHY]\n"
            .to_string(),
        file_path: None,
    });

    // In-text: "(Author, Year)" — comma distinguishes Harvard from APA "(Author Year)"
    assert!(
        response.html.contains("(Porter, 1985, p. 42)"),
        "expected '(Porter, 1985, p. 42)' in html:\n{}",
        response.html
    );
    assert!(
        response.html.contains("(Doe and Smith, 2026)"),
        "expected '(Doe and Smith, 2026)' in html:\n{}",
        response.html
    );
    // Bibliography: author with initials, year in parens after name
    assert!(
        response
            .compiled_markdown
            .contains("- **porter1985**. Porter, M. E. (1985). Competitive Advantage."),
        "{}",
        response.compiled_markdown
    );
    assert!(
        response.compiled_markdown.contains(
            "- **doe2026**. Doe, J. and Smith, J. (2026). Evidence Based Reports. Business Evidence Review, 4(2), pp. 10--18. doi: 10.1000/example"
        ),
        "{}",
        response.compiled_markdown
    );
    assert!(!response
        .diagnostics
        .iter()
        .any(|d| d.message.contains("Unsupported citation style")));
}

#[test]
fn csl_style_chicago_notes_renders_numeric_with_full_name_bibliography() {
    // Chicago notes-bibliography: numeric in-text, inverted first author,
    // article titles in double quotes, journal details with "no." for issue.
    let response = compile_with_options(CompileRequest {
        text: "---\ntitle: Chicago Notes\nstatus: approved\napprovedBy: QA\ncitationStyle: chicago-notes\n---\n# Chicago Notes\nClaim [@doe2026, p. 12].\n\n```bibtex\n@article{doe2026,\n title={Evidence Based Reports},\n author={Doe, Jane and Smith, John},\n year={2026},\n journal={Business Evidence Review},\n volume={4},\n number={2},\n pages={10--18},\n doi={10.1000/example}\n}\n```\n[BIBLIOGRAPHY]\n"
            .to_string(),
        file_path: None,
    }, &json!({ "citationEngine": "legacy" }));

    assert!(response.html.contains("[1, p. 12]"), "{}", response.html);
    assert!(
        response.compiled_markdown.contains(
            r#"- [1] **doe2026**. Doe, Jane, and John Smith. "Evidence Based Reports". Business Evidence Review 4, no. 2 (2026): 10--18. doi:10.1000/example."#
        ),
        "{}",
        response.compiled_markdown
    );
    assert!(!response
        .diagnostics
        .iter()
        .any(|d| d.message.contains("Unsupported citation style")));
}

#[test]
fn csl_style_acm_renders_natural_order_authors_and_year_prominent() {
    // ACM: numeric [N] in-text; all authors in natural (Given Family) order;
    // year appears after authors rather than at the end.
    let response = compile(CompileRequest {
        text: "---\ntitle: ACM Style\nstatus: approved\napprovedBy: QA\ncitationStyle: acm\n---\n# ACM Style\nSingle [@porter1985].\nArticle [@doe2026].\n\n```bibtex\n@book{porter1985,\n title={Competitive Advantage},\n author={Porter, Michael E.},\n year={1985}\n}\n@article{doe2026,\n title={Evidence Based Reports},\n author={Doe, Jane and Smith, John},\n year={2026},\n journal={Business Evidence Review},\n volume={4},\n number={2},\n pages={10--18},\n doi={10.1000/example}\n}\n```\n[BIBLIOGRAPHY]\n"
            .to_string(),
        file_path: None,
    });

    assert!(response.html.contains("[1]"), "{}", response.html);
    assert!(response.html.contains("[2]"), "{}", response.html);
    // Single author: inverted → natural (only one name, same either way)
    assert!(
        response
            .compiled_markdown
            .contains("- [1] **porter1985**. Michael E. Porter. 1985. Competitive Advantage."),
        "{}",
        response.compiled_markdown
    );
    // Two authors: all natural order, "and" before last
    assert!(
        response.compiled_markdown.contains(
            "- [2] **doe2026**. Jane Doe and John Smith. 2026. Evidence Based Reports. Business Evidence Review 4, 2 (2026), 10--18. doi:10.1000/example"
        ),
        "{}",
        response.compiled_markdown
    );
    assert!(!response
        .diagnostics
        .iter()
        .any(|d| d.message.contains("Unsupported citation style")));
}

#[test]
fn csl_style_acs_renders_semicolon_separated_initials_and_year_in_source() {
    // ACS: numeric [N] in-text; "Family, G. M.; Family2, G. M." author format;
    // year appears inside the journal source string (after journal name).
    let response = compile(CompileRequest {
        text: "---\ntitle: ACS Style\nstatus: approved\napprovedBy: QA\ncitationStyle: acs\n---\n# ACS Style\nClaim [@doe2026, sec. 3].\n\n```bibtex\n@article{doe2026,\n title={Evidence Based Reports},\n author={Doe, Jane and Smith, John},\n year={2026},\n journal={Business Evidence Review},\n volume={4},\n number={2},\n pages={10--18},\n doi={10.1000/example}\n}\n```\n[BIBLIOGRAPHY]\n"
            .to_string(),
        file_path: None,
    });

    assert!(response.html.contains("[1, sec. 3]"), "{}", response.html);
    assert!(
        response.compiled_markdown.contains(
            "- [1] **doe2026**. Doe, J.; Smith, J. Evidence Based Reports. Business Evidence Review 2026, 4, 10--18. doi:10.1000/example"
        ),
        "{}",
        response.compiled_markdown
    );
    assert!(!response
        .diagnostics
        .iter()
        .any(|d| d.message.contains("Unsupported citation style")));
}

#[test]
fn csl_all_ten_styles_recognized_without_unsupported_warning() {
    // Regression: every style in the spec-10 set must be accepted without a
    // "Unsupported citation style" diagnostic.
    let styles = [
        "apa",
        "mla",
        "chicago-author-date",
        "chicago-notes",
        "harvard",
        "ieee",
        "vancouver",
        "acm",
        "acs",
        "nature",
    ];
    let text_for = |style: &str| {
        format!(
            "---\ntitle: Style Check\nstatus: approved\napprovedBy: QA\ncitationStyle: {style}\n---\n# Style Check\nClaim [@porter1985].\n\n```bibtex\n@book{{porter1985, title={{Competitive Advantage}}, author={{Porter}}, year={{1985}}}}\n```\n[BIBLIOGRAPHY]\n"
        )
    };
    for style in styles {
        let response = compile(CompileRequest {
            text: text_for(style),
            file_path: None,
        });
        assert!(
            !response
                .diagnostics
                .iter()
                .any(|d| d.message.contains("Unsupported citation style")),
            "style '{style}' triggered unsupported-style warning"
        );
    }
}

fn csl_entry(key: &str, entry_type: &str) -> crate::bibliography::BibliographyEntry {
    crate::bibliography::BibliographyEntry {
        key: key.to_string(),
        entry_type: Some(entry_type.to_string()),
        title: format!("Title {key}"),
        author: Some("Doe, Jane".to_string()),
        issued: Some("2024".to_string()),
        fields: std::collections::BTreeMap::new(),
        raw: "{}".to_string(),
        source_file: None,
        line: None,
        column: None,
        end_column: None,
    }
}

#[test]
fn every_mapped_entry_type_builds_a_hayagriva_library() {
    let cases: &[(&str, &str)] = &[
        ("article-journal", "article"),
        ("article-newspaper", "article"),
        ("paper-conference", "article"),
        ("chapter", "chapter"),
        ("book", "book"),
        ("thesis", "thesis"),
        ("report", "report"),
        ("manual", "reference"),
        ("webpage", "web"),
        ("post-weblog", "blog"),
        ("patent", "patent"),
        ("legislation", "legislation"),
        ("misc", "misc"),
    ];
    for (index, (input, expected)) in cases.iter().enumerate() {
        let entry = csl_entry(&format!("k{index}"), input);
        assert_eq!(
            crate::citations_csl::hayagriva_type(&entry),
            *expected,
            "{input}"
        );
        let (library, failed) = crate::citations_csl::to_library(&[entry]);
        assert!(failed.is_empty(), "{input} failed to convert");
        assert_eq!(library.iter().count(), 1, "{input}");
    }
}

#[test]
fn a_braced_organisation_name_stays_unsplit() {
    let mut entry = csl_entry("org", "report");
    entry.author = Some("{Example Corp}".to_string());
    assert_eq!(
        crate::citations_csl::hayagriva_author(&entry).as_deref(),
        Some("Example Corp")
    );
}

#[test]
fn a_three_author_yaml_entry_keeps_three() {
    let entries = crate::bibliography::parse_bibliography_source(
        "tri:\n  title: Three\n  type: book\n  author:\n    - family: One\n      given: Ann\n    - family: Two\n      given: Bob\n    - family: Three\n      given: Cy\n",
    );
    let entry = entries
        .iter()
        .find(|entry| entry.key == "tri")
        .expect("entry");
    let author = entry.author.as_deref().expect("author");
    assert_eq!(author.matches(" and ").count(), 2, "{author}");
    assert!(author.contains("One") && author.contains("Two") && author.contains("Three"));
}
