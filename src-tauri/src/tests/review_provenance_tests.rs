use super::*;

#[test]
fn compiler_tracks_ai_assisted_section_review_status() {
    let source = "---\ntitle: AI Review\nstatus: approved\napprovedBy: QA\n---\n<!-- ai-assisted: status=needs-review | source=ChatGPT | promptSummary=Drafted risk language -->\n# Risk Review\nBody.\n\n<!-- ai-assisted: status=human-reviewed | reviewedBy=Jane Doe | reviewedAt=2026-05-18 | source=Claude | promptSummary=Edited executive summary -->\n## Executive Summary\nReviewed body.\n";
    let response = compile(CompileRequest {
        text: source.to_string(),
        file_path: None,
    });

    assert_eq!(response.semantic.ai_assisted_sections.len(), 2);
    assert_eq!(
        response.semantic.ai_assisted_sections[0].heading,
        "Risk Review"
    );
    assert_eq!(
        response.semantic.ai_assisted_sections[0].prompt_summary,
        "Drafted risk language"
    );
    assert_eq!(
        response.semantic.ai_assisted_sections[1].reviewed_by,
        "Jane Doe"
    );
    assert_eq!(
        response.semantic.ai_assisted_sections[1].heading,
        "Executive Summary"
    );
    assert!(response.diagnostics.iter().any(|diagnostic| diagnostic
        .message
        .contains("AI-assisted sections that are not human-reviewed")));
    let ai_review_diagnostic = response
        .diagnostics
        .iter()
        .find(|diagnostic| {
            diagnostic
                .message
                .contains("AI-assisted sections that are not human-reviewed")
        })
        .expect("AI review diagnostic");
    assert_eq!(ai_review_diagnostic.severity, "error");
    assert_eq!(ai_review_diagnostic.line, Some(6));
    assert_eq!(
        ai_review_diagnostic.source_file.as_deref(),
        Some("untitled.md")
    );

    let report = prepare_for_export(PrepareExportRequest {
        text: source.to_string(),
        file_path: None,
        target: "pdf".to_string(),
        options: json!({ "includeProvenance": true }),
    });
    assert!(!report.ready);
    assert!(report.diagnostics.iter().any(|diagnostic| diagnostic
        .message
        .contains("AI-assisted sections that are not human-reviewed")));
}

#[test]
fn compiler_accepts_ai_assisted_section_metadata_aliases() {
    let response = compile(CompileRequest {
            text: "---\ntitle: AI Section Aliases\nstatus: approved\napprovedBy: QA\n---\n<!-- ai-assisted: status=human-reviewed | reviewed_by=Jane Doe | reviewed_at=2026-05-19 | source=OpenAI | prompt_summary=Alias section prompt -->\n# AI Section Aliases\nReviewed body.\n"
                .to_string(),
            file_path: None,
        });

    let section = response
        .semantic
        .ai_assisted_sections
        .first()
        .expect("ai-assisted section");
    assert_eq!(section.reviewed_by, "Jane Doe");
    assert_eq!(section.reviewed_at, "2026-05-19");
    assert_eq!(section.prompt_summary, "Alias section prompt");
    assert!(!response.diagnostics.iter().any(|diagnostic| diagnostic
        .message
        .contains("AI-assisted sections that are not human-reviewed")));
}

#[test]
fn compiler_accepts_ai_source_metadata_aliases() {
    let response = compile(CompileRequest {
            text: "---\ntitle: AI Source Aliases\nstatus: approved\napprovedBy: QA\n---\n# AI Source Aliases\n```ai-source\nprovider: OpenAI\nmodel: ChatGPT\ndate: 2026-05-18\nprompt_summary: Alias prompt\nreviewer: Jane Doe\nreviewed_at: 2026-05-19T09:00:00Z\nstatus: human-reviewed\n```\n"
                .to_string(),
            file_path: None,
        });

    let source = response
        .semantic
        .ai_sources
        .first()
        .expect("ai source metadata");
    assert_eq!(source.prompt_summary, "Alias prompt");
    assert_eq!(source.reviewed_by, "Jane Doe");
    assert_eq!(source.reviewed_at, "2026-05-19T09:00:00Z");
    assert!(!response.diagnostics.iter().any(|diagnostic| diagnostic
        .message
        .contains("AI-assisted sections that are not human-reviewed")));
}

#[test]
fn compiler_accepts_ai_provenance_block_name_aliases() {
    let response = compile(CompileRequest {
            text: "---\ntitle: AI Block Aliases\nstatus: approved\napprovedBy: QA\n---\n# AI Block Aliases\n```ai-provenance\naiProvider: OpenAI\nmodelName: gpt-5.4\ngeneratedAt: 2026-05-19T09:00:00Z\npromptSummary: Alias provenance block\nreviewedBy: Jane Doe\nreviewedAt: 2026-05-19T10:00:00Z\nstatus: human-reviewed\n```\n\n```llm-source\ntool: Claude\ndeployment: claude-approved\ncreatedAt: 2026-05-19T09:30:00Z\nprompt: Secondary alias block\nreviewer: Sam Reviewer\nreviewDate: 2026-05-19T10:30:00Z\nstatus: human-reviewed\n```\n"
                .to_string(),
            file_path: None,
        });

    assert_eq!(response.semantic.ai_sources.len(), 2);
    assert_eq!(response.semantic.ai_sources[0].provider, "OpenAI");
    assert_eq!(response.semantic.ai_sources[0].model, "gpt-5.4");
    assert_eq!(response.semantic.ai_sources[0].date, "2026-05-19T09:00:00Z");
    assert_eq!(response.semantic.ai_sources[1].provider, "Claude");
    assert_eq!(response.semantic.ai_sources[1].model, "claude-approved");
    assert_eq!(
        response.semantic.ai_sources[1].prompt_summary,
        "Secondary alias block"
    );
}

#[test]
fn compiler_collects_tilde_ai_sources_and_ignores_examples() {
    let response = compile(CompileRequest {
        text: "---\ntitle: AI Fence Handling\nversion: 1.0.0\nstatus: approved\napprovedBy: QA\napprovedAt: 2026-05-20\n---\n# AI Fence Handling\n\n```markdown\n```ai-source\nprovider: Example Only\nstatus: needs-review\n```\n```\n\n~~~llm-source\ntool: Claude\ndeployment: approved-claude\ngeneratedAt: 2026-05-20T09:00:00Z\nprompt: Reviewed provenance\nreviewer: QA\nreviewDate: 2026-05-20T10:00:00Z\nstatus: human-reviewed\n~~~\n"
            .to_string(),
        file_path: None,
    });

    assert_eq!(response.semantic.ai_sources.len(), 1);
    let source = response
        .semantic
        .ai_sources
        .first()
        .expect("semantic ai source");
    assert_eq!(source.provider, "Claude");
    assert_eq!(source.model, "approved-claude");
    assert_eq!(source.prompt_summary, "Reviewed provenance");
    assert_eq!(source.reviewed_by, "QA");

    let ast_sources = response
        .document_ast
        .blocks
        .iter()
        .filter_map(|block| match block {
            DocumentBlock::AiSource { provenance, .. } => Some(provenance),
            _ => None,
        })
        .collect::<Vec<_>>();
    assert_eq!(ast_sources.len(), 1);
    assert_eq!(ast_sources[0].provider, "Claude");
}

#[test]
fn compiler_accepts_ai_assisted_comment_marker_aliases() {
    let response = compile(CompileRequest {
            text: "---\ntitle: AI Comment Aliases\nstatus: approved\napprovedBy: QA\n---\n<!-- ai-generated: status=human-reviewed | reviewer=Jane Doe | reviewedAt=2026-05-19 | provider=OpenAI | prompt=Generated intro -->\n# AI Comment Aliases\nReviewed body.\n\n<!-- llm-assisted: human-reviewed | reviewedBy=Sam Reviewer | reviewed_at=2026-05-20 | source=Claude | prompt_summary=Edited section -->\n## Reviewed Section\nReviewed section.\n"
                .to_string(),
            file_path: None,
        });

    assert_eq!(response.semantic.ai_assisted_sections.len(), 2);
    assert_eq!(response.semantic.ai_assisted_sections[0].source, "OpenAI");
    assert_eq!(
        response.semantic.ai_assisted_sections[0].prompt_summary,
        "Generated intro"
    );
    assert_eq!(
        response.semantic.ai_assisted_sections[1].reviewed_by,
        "Sam Reviewer"
    );
    assert!(!response.diagnostics.iter().any(|diagnostic| diagnostic
        .message
        .contains("AI-assisted sections that are not human-reviewed")));
}

#[test]
fn document_ast_accepts_ai_source_metadata_aliases() {
    let response = compile(CompileRequest {
            text: "---\ntitle: AI AST Aliases\nstatus: approved\napprovedBy: QA\n---\n# AI AST Aliases\n```ai-source\nprovider: OpenAI\nmodel: ChatGPT\ndate: 2026-05-18\nprompt: Alias prompt\nreviewer: Jane Doe\nreviewDate: 2026-05-19T09:00:00Z\nstatus: human-reviewed\n```\n"
                .to_string(),
            file_path: None,
        });

    let ast_source = response
        .document_ast
        .blocks
        .iter()
        .find_map(|block| match block {
            DocumentBlock::AiSource { provenance, .. } => Some(provenance),
            _ => None,
        })
        .expect("ai source AST block");
    assert_eq!(ast_source.prompt_summary, "Alias prompt");
    assert_eq!(ast_source.reviewed_by, "Jane Doe");
    assert_eq!(ast_source.reviewed_at, "2026-05-19T09:00:00Z");
}

#[test]
fn document_ast_accepts_ai_provenance_block_name_aliases() {
    let response = compile(CompileRequest {
            text: "---\ntitle: AI AST Block Aliases\nstatus: approved\napprovedBy: QA\n---\n# AI AST Block Aliases\n~~~llm-provenance\ntool: Gemini\nmodelName: approved-gemini\ngeneratedAt: 2026-05-19T09:00:00Z\nprompt: Alias prompt\nreviewer: Jane Doe\nreviewDate: 2026-05-19T10:00:00Z\nstatus: human-reviewed\n~~~\n"
                .to_string(),
            file_path: None,
        });

    let ast_source = response
        .document_ast
        .blocks
        .iter()
        .find_map(|block| match block {
            DocumentBlock::AiSource { provenance, .. } => Some(provenance),
            _ => None,
        })
        .expect("ai source AST alias block");
    assert_eq!(ast_source.provider, "Gemini");
    assert_eq!(ast_source.model, "approved-gemini");
    assert_eq!(ast_source.date, "2026-05-19T09:00:00Z");
    assert_eq!(ast_source.prompt_summary, "Alias prompt");
}

#[derive(serde::Deserialize)]
struct MarkerRow {
    marker: String,
    parsed: MarkerParsed,
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct MarkerParsed {
    state: String,
    id: Option<String>,
    author: String,
    created_at: String,
    text: String,
}

#[test]
fn parse_review_comment_matches_the_shared_fixture() {
    let rows: Vec<MarkerRow> =
        serde_json::from_str(include_str!("../../../tests/fixtures/review/markers.json"))
            .expect("markers fixture");
    assert!(!rows.is_empty());
    for row in rows {
        let content = row
            .marker
            .trim()
            .strip_prefix("<!-- comment:")
            .expect("comment marker")
            .strip_suffix("-->")
            .expect("closed marker");
        let parsed = crate::review::parse_review_comment(1, content);
        assert_eq!(parsed.state, row.parsed.state, "{}", row.marker);
        assert_eq!(parsed.id, row.parsed.id, "{}", row.marker);
        assert_eq!(parsed.author, row.parsed.author, "{}", row.marker);
        assert_eq!(parsed.created_at, row.parsed.created_at, "{}", row.marker);
        assert_eq!(parsed.text, row.parsed.text, "{}", row.marker);
    }
}
