use super::*;

#[test]
fn approved_documents_require_approval_metadata() {
    let response = compile(CompileRequest {
        text: "---\ntitle: Approved\nstatus: approved\n---\n# Approved\n".to_string(),
        file_path: None,
    });

    assert!(response
        .diagnostics
        .iter()
        .any(|diagnostic| diagnostic.message.contains("missing approval metadata")));
}

#[test]
fn validation_requires_version_metadata() {
    let response = compile(CompileRequest {
        text: "---\ntitle: Versioned\nstatus: approved\napprovedBy: QA\n---\n# Versioned\n"
            .to_string(),
        file_path: None,
    });

    assert!(response
        .diagnostics
        .iter()
        .any(|diagnostic| diagnostic.message == "Missing version metadata."));
}

#[test]
fn validation_rejects_unknown_release_status() {
    let response = compile(CompileRequest {
        text: "---\ntitle: Status\nversion: 1.0.0\nstatus: final\n---\n# Status\n".to_string(),
        file_path: None,
    });

    assert!(response
        .diagnostics
        .iter()
        .any(|diagnostic| diagnostic.message == "Invalid document status: final"));
}

#[test]
fn validation_accepts_case_insensitive_release_statuses() {
    let response = compile(CompileRequest {
        text: "---\ntitle: Published\nversion: 1.0.0\nstatus: PUBLISHED\napprovedBy: QA\napprovedAt: 2026-05-26\n---\n# Published\n".to_string(),
        file_path: None,
    });

    assert!(!response
        .diagnostics
        .iter()
        .any(|diagnostic| diagnostic.message == "Invalid document status: PUBLISHED"));
    assert!(!response
        .diagnostics
        .iter()
        .any(|diagnostic| diagnostic.message.contains("missing approval metadata")));
}

#[test]
fn approved_documents_require_approval_timestamp() {
    let response = compile(CompileRequest {
            text: "---\ntitle: Approved\nversion: 1.0.0\nstatus: published\napprovedBy: QA\n---\n# Approved\n".to_string(),
            file_path: None,
        });

    assert!(response
        .diagnostics
        .iter()
        .any(|diagnostic| diagnostic.message.contains("missing approval metadata")));
}

fn fix_of(response: &CompileResponse, id: &str) -> Option<Value> {
    response
        .diagnostics
        .iter()
        .find(|diagnostic| diagnostic.fix.as_ref().map(|fix| fix.id.as_str()) == Some(id))
        .and_then(|diagnostic| diagnostic.fix.as_ref())
        .map(|fix| fix.args.clone())
}

#[test]
fn document_checks_attach_fixes() {
    let response = compile(CompileRequest {
        text: "---\ntitle: T\n---\n# A\n\n### C\n\n![](missing.png)\n\nTODO finish this\n"
            .to_string(),
        file_path: None,
    });
    let heading = fix_of(&response, "fixHeadingLevel").expect("heading fix");
    assert_eq!(heading["level"], 2);
    let alt = fix_of(&response, "addAltText").expect("alt fix");
    assert_eq!(alt["src"], "missing.png");
    let todo = fix_of(&response, "resolveTodo").expect("todo fix");
    assert!(todo["line"].as_u64().unwrap_or(0) >= 1);
}

#[test]
fn a_missing_title_and_citation_offer_fixes() {
    let response = compile(CompileRequest {
        text: "---\nstatus: draft\n---\n# T\n\nClaim [@missing2020].\n\n```bibtex\n@article{doe2024, title={A}, author={Doe}, year={2024}}\n```\n"
            .to_string(),
        file_path: None,
    });
    let title = fix_of(&response, "addFrontMatter").expect("title fix");
    assert_eq!(title["key"], "title");
    let citation = fix_of(&response, "addCitation").unwrap_or_else(|| {
        panic!(
            "citation fix: {:?}",
            response
                .diagnostics
                .iter()
                .map(|d| (&d.message, d.fix.is_some()))
                .collect::<Vec<_>>()
        )
    });
    assert_eq!(citation["key"], "missing2020");
}

#[test]
fn a_missing_include_offers_create_file() {
    let response = compile(CompileRequest {
        text: "# T\n\n!include missing/chapter.md\n".to_string(),
        file_path: None,
    });
    let fix = fix_of(&response, "createFile").expect("include fix");
    assert!(fix["path"]
        .as_str()
        .unwrap_or_default()
        .contains("chapter.md"));
}

#[test]
fn mixed_citation_syntax_and_low_contrast_warn() {
    let response = compile(CompileRequest {
        text: "---\ntitle: T\nformat:\n  styles:\n    h1:\n      color: \"#dddddd\"\n---\n# T\n\nCites [@doe2024] and {@sec:one}.\n\n```bibtex\n@article{doe2024, title={A}, author={Doe}, year={2024}}\n```\n"
            .to_string(),
        file_path: None,
    });
    assert!(response
        .diagnostics
        .iter()
        .any(|diagnostic| diagnostic.message.contains("Mixed citation syntax")));
    assert!(response
        .diagnostics
        .iter()
        .any(|diagnostic| diagnostic.message.contains("Low contrast for h1")));
}
