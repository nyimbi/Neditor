use super::*;

#[test]
fn compiler_resolves_metadata_variables_transforms_and_manifest() {
    let response = compile(CompileRequest {
        text: sample_document(),
        file_path: None,
    });

    assert_eq!(response.semantic.title, "Test Report");
    assert_eq!(response.semantic.status, "approved");
    assert!(response.compiled_markdown.contains("Prepared for Acme."));
    assert!(response.compiled_markdown.contains("Margin: 60.00%"));
    assert!(response.compiled_markdown.contains("After tax: $42.00"));
    assert!(response.compiled_markdown.contains("Healthy score: 60"));
    assert!(response.compiled_markdown.contains("Discount: 12.50%"));
    assert!(response.html.contains("Table of Contents"));
    assert!(response.html.contains("transform-table"));
    assert!(response.html.contains("<h1 id=\"test-report\""));
    assert!(response.html.contains("href=\"#test-report\""));
    assert!(response.index_terms.iter().any(|term| term == "ARR"));
    assert_eq!(response.export_manifest.document_version, "1.2.0");
    let csv_artifact = response
        .transform_artifacts
        .iter()
        .find(|artifact| artifact.name == "csv")
        .expect("csv transform artifact");
    assert!(!csv_artifact.output_hash.is_empty());
    assert!(csv_artifact.source.contains("Region,Revenue"));
    assert!(csv_artifact.source_line.is_some_and(|line| line > 1));
    assert!(csv_artifact.end_source_line >= csv_artifact.source_line);
    assert_eq!(
        csv_artifact.options.get("caption").and_then(Value::as_str),
        Some("Regional revenue")
    );
    assert_eq!(
        csv_artifact.options.get("audited").and_then(Value::as_bool),
        Some(true)
    );
    let manifest_csv_artifact = response
        .export_manifest
        .transform_artifacts
        .iter()
        .find(|artifact| artifact.get("name").and_then(Value::as_str) == Some("csv"))
        .expect("csv manifest artifact");
    assert_eq!(
        manifest_csv_artifact
            .get("sourceHash")
            .and_then(Value::as_str),
        Some(csv_artifact.source_hash.as_str())
    );
    assert_eq!(
        manifest_csv_artifact.get("source").and_then(Value::as_str),
        Some(csv_artifact.source.as_str())
    );
    assert_eq!(
        manifest_csv_artifact
            .get("sourceFile")
            .and_then(Value::as_str),
        csv_artifact.source_file.as_deref()
    );
    assert_eq!(
        manifest_csv_artifact
            .get("sourceLine")
            .and_then(Value::as_u64),
        csv_artifact.source_line.map(|line| line as u64)
    );
    assert_eq!(
        manifest_csv_artifact
            .get("endSourceLine")
            .and_then(Value::as_u64),
        csv_artifact.end_source_line.map(|line| line as u64)
    );
    assert_eq!(
        manifest_csv_artifact
            .get("options")
            .and_then(|options| options.get("caption"))
            .and_then(Value::as_str),
        Some("Regional revenue")
    );
    assert_eq!(
        manifest_csv_artifact
            .get("outputHash")
            .and_then(Value::as_str),
        Some(csv_artifact.output_hash.as_str())
    );
    assert!(manifest_csv_artifact
        .get("cacheKey")
        .and_then(Value::as_str)
        .is_some_and(|cache_key| !cache_key.is_empty()));
    assert_eq!(
        manifest_csv_artifact
            .get("executionKind")
            .and_then(Value::as_str),
        Some("embedded")
    );
    assert_eq!(
        manifest_csv_artifact
            .get("inputMode")
            .and_then(Value::as_str),
        Some("embedded")
    );
    assert_eq!(
        manifest_csv_artifact
            .get("engineVersion")
            .and_then(Value::as_str),
        Some(env!("CARGO_PKG_VERSION"))
    );
    assert!(response
        .formula_graph
        .iter()
        .any(|formula| formula.name == "profit" && formula.value == Some(60.0)));
    let profit_formula = response
        .formula_graph
        .iter()
        .find(|formula| formula.name == "profit")
        .expect("profit formula");
    assert!(matches!(
        profit_formula.ast.as_ref(),
        Some(calculations::FormulaAstNode::Binary { op, .. }) if op == "-"
    ));
    assert!(response
        .formula_graph
        .iter()
        .any(|formula| formula.name == "healthy" && formula.value == Some(1.0)));
    assert!(response
        .formula_graph
        .iter()
        .any(|formula| formula.name == "target_met" && formula.value == Some(1.0)));
    assert!(response
        .formula_graph
        .iter()
        .any(|formula| formula.name == "cost_match" && formula.value == Some(1.0)));
    assert!(response
        .formula_graph
        .iter()
        .any(|formula| formula.name == "spread" && formula.value == Some(1.0)));
    assert!(response.formula_graph.iter().any(|formula| {
        formula.name == "discount"
            && (formula.value.unwrap_or_default() - 0.125).abs() < f64::EPSILON
    }));
}

#[test]
fn compiler_pipeline_orders_source_semantic_preview_and_manifest_phases() {
    let unique = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .expect("system time should be after epoch")
        .as_nanos();
    let root = std::env::temp_dir().join(format!("neditor-pipeline-test-{unique}"));
    let chapters = root.join("chapters");
    fs::create_dir_all(&chapters).expect("create pipeline chapters");
    fs::create_dir_all(root.join(".neditor")).expect("create pipeline settings");
    fs::write(
        root.join(".neditor").join("variables.yaml"),
        "profile:\n  owner: Strategy Office\n",
    )
    .expect("write project variables");
    let child_path = chapters.join("findings.md");
    fs::write(
        &child_path,
        "## Included Findings {#sec:findings}\n\nIncluded ARR evidence is cited [@doe2026]. Working capital{#index:Liquidity} matters.\n",
    )
    .expect("write included findings");
    let root_path = root.join("pipeline.md");
    let root_text = r#"---
title: Pipeline Proof
version: 2.0.0
status: approved
approvedBy: QA
toc: true
client: Acme Holdings
citationStyle: author-year
index:
  enabled: true
  terms:
    - Liquidity
---
# Pipeline Proof

[TOC]

Owner: {{profile.owner}}
Client: {{client}}

!include chapters/findings.md

See {@sec:findings}.

```calc
revenue = 250
cost = 100
profit = revenue - cost
```

Profit: {{=profit | currency}}

```csv caption="Pipeline table"
Metric,Value
Revenue,250
Cost,100
```

[INDEX]

[BIBLIOGRAPHY]

```bibtex
@article{doe2026,
 title={Pipeline Evidence},
 author={Doe},
 year={2026}
}
```
"#;
    fs::write(&root_path, root_text).expect("write pipeline root");

    let response = compile(CompileRequest {
        text: root_text.to_string(),
        file_path: Some(path_to_string(&root_path)),
    });

    assert_eq!(response.semantic.title, "Pipeline Proof");
    assert_eq!(response.semantic.status, "approved");
    assert!(response
        .diagnostics
        .iter()
        .all(|diagnostic| diagnostic.severity != "error"));
    assert!(response
        .compiled_markdown
        .contains("Owner: Strategy Office"));
    assert!(response.compiled_markdown.contains("Client: Acme Holdings"));
    assert!(response.compiled_markdown.contains("Included ARR evidence"));
    assert!(response.compiled_markdown.contains("Profit: $150.00"));
    assert!(response.compiled_markdown.contains("## Table of Contents"));
    assert!(response.compiled_markdown.contains("## Index"));
    assert!(response
        .compiled_markdown
        .contains("- **doe2026**. Doe 2026. Pipeline Evidence"));
    assert!(response
        .compiled_markdown
        .contains("See [Section findings](#sec:findings)."));
    assert!(response.html.contains("<h1 id=\"pipeline-proof\""));
    assert!(response.html.contains("transform-table"));
    assert!(response.html.contains("Pipeline Evidence"));
    assert!(response
        .include_graph
        .iter()
        .any(|edge| edge.child == path_to_string(&child_path) && edge.depth == 1));
    assert!(response
        .source_map
        .iter()
        .any(|entry| entry.source_file == path_to_string(&child_path)));
    assert!(response
        .semantic
        .headings
        .iter()
        .any(|heading| heading.text == "Included Findings" && heading.anchor == "sec:findings"));
    assert!(response
        .semantic
        .citations
        .iter()
        .any(|citation| citation == "doe2026"));
    assert!(response
        .semantic
        .cross_references
        .iter()
        .any(|reference| reference.key == "sec:findings" && reference.resolved));
    assert!(response.index_terms.iter().any(|term| term == "Liquidity"));
    assert!(response
        .formula_graph
        .iter()
        .any(|formula| formula.name == "profit" && formula.value == Some(150.0)));
    assert!(response
        .transform_artifacts
        .iter()
        .any(|artifact| artifact.name == "csv"
            && artifact.options.get("caption").and_then(Value::as_str) == Some("Pipeline table")));
    assert_eq!(response.export_manifest.document_title, "Pipeline Proof");
    assert_eq!(response.export_manifest.document_version, "2.0.0");
    assert!(response
        .export_manifest
        .included_files
        .iter()
        .any(|file| file.path == path_to_string(&child_path)));
    assert_eq!(
        response.export_manifest.source_map.len(),
        response.source_map.len()
    );
    assert_eq!(
        response.export_manifest.transform_artifacts.len(),
        response.transform_artifacts.len()
    );

    fs::remove_dir_all(root).expect("clean pipeline test dir");
}

#[test]
fn compiler_renders_empty_bibliography_placeholder() {
    let response = compile(CompileRequest {
        text: "---\ntitle: Empty Bibliography\nversion: 1.0.0\nstatus: approved\napprovedBy: QA\napprovedAt: 2026-05-20\n---\n# Empty Bibliography\n\n[BIBLIOGRAPHY]\n"
            .to_string(),
        file_path: None,
    });

    assert!(response
        .compiled_markdown
        .contains("## Bibliography\n\n_No bibliography entries found._"));
    assert!(response.html.contains("No bibliography entries found."));
    assert!(response.diagnostics.iter().any(|diagnostic| {
        diagnostic.message
            == "Generated bibliography was requested but no bibliography entries were found."
    }));
}

#[test]
fn compiler_ignores_generated_section_markers_inside_code_fences() {
    let response = compile(CompileRequest {
        text: "---\ntitle: Marker Examples\nversion: 1.0.0\nstatus: approved\napprovedBy: QA\napprovedAt: 2026-05-20\n---\n# Marker Examples\n\n```markdown\n[TOC]\n[INDEX]\n[GLOSSARY]\n[BIBLIOGRAPHY]\n[LIST_OF_FIGURES]\n[LIST_OF_TABLES]\n```\n\nAcme Strategy appears here.\nAcme Strategy appears again.\n\n[INDEX]\n"
            .to_string(),
        file_path: None,
    });

    assert!(response.compiled_markdown.contains(
        "```markdown\n[TOC]\n[INDEX]\n[GLOSSARY]\n[BIBLIOGRAPHY]\n[LIST_OF_FIGURES]\n[LIST_OF_TABLES]\n```"
    ));
    assert!(response.compiled_markdown.contains("## Index"));
    assert!(!response.compiled_markdown.contains("## Table of Contents"));
    assert!(!response.compiled_markdown.contains("## Bibliography"));
    assert!(!response.compiled_markdown.contains("## Glossary"));
    assert!(!response.compiled_markdown.contains("## List of Figures"));
    assert!(!response.compiled_markdown.contains("## List of Tables"));
    assert!(!response.diagnostics.iter().any(|diagnostic| diagnostic
        .message
        .contains("Generated bibliography was requested")));
}

#[test]
fn compiler_supports_default_document_variables() {
    let response = compile(CompileRequest {
            text: "---\ntitle: Defaults\nstatus: approved\napprovedBy: QA\nclient: Acme\n---\n# Defaults\nPrepared for {{client | default:Fallback}} in {{region | default:\"East Africa\"}}.\nStill missing {{owner}}.\n".to_string(),
            file_path: None,
        });

    assert!(response
        .compiled_markdown
        .contains("Prepared for Acme in East Africa."));
    let missing_owner = response
        .diagnostics
        .iter()
        .find(|diagnostic| {
            diagnostic
                .message
                .contains("Missing document variable: owner")
        })
        .expect("missing owner diagnostic");
    assert_eq!(missing_owner.line, Some(9));
    assert_eq!(missing_owner.column, Some(15));
    assert_eq!(missing_owner.end_line, Some(9));
    assert_eq!(missing_owner.end_column, Some(24));
    assert_eq!(missing_owner.source_file.as_deref(), Some("untitled.md"));
    assert!(!response
        .diagnostics
        .iter()
        .any(|diagnostic| diagnostic.message.contains("region")));
}

#[test]
fn compiler_reports_malformed_front_matter_with_source_ranges() {
    let invalid = compile(CompileRequest {
        text: "---\ntitle: [unterminated\nstatus: approved\n---\n# Invalid\n".to_string(),
        file_path: None,
    });
    let yaml_error = invalid
        .diagnostics
        .iter()
        .find(|diagnostic| diagnostic.message.starts_with("Invalid YAML front matter:"))
        .expect("invalid YAML front matter diagnostic");
    assert_eq!(yaml_error.severity, "error");
    assert_eq!(yaml_error.source_file.as_deref(), Some("untitled.md"));
    assert!(yaml_error.line.is_some_and(|line| line >= 2));
    assert!(yaml_error.column.is_some());
    assert_eq!(yaml_error.end_line, yaml_error.line);
    assert!(yaml_error.end_column.is_some());
    assert!(yaml_error
        .suggestion
        .as_deref()
        .is_some_and(|suggestion| suggestion.contains("Fix the YAML syntax")));

    let non_mapping = compile(CompileRequest {
        text: "---\n- title\n- status\n---\n# Non Mapping\n".to_string(),
        file_path: None,
    });
    let shape_error = non_mapping
        .diagnostics
        .iter()
        .find(|diagnostic| diagnostic.message == "YAML front matter must be a mapping.")
        .expect("non-mapping front matter diagnostic");
    assert_eq!(shape_error.severity, "error");
    assert_eq!(shape_error.source_file.as_deref(), Some("untitled.md"));
    assert_eq!(shape_error.line, Some(2));
    assert_eq!(shape_error.column, Some(1));
    assert_eq!(shape_error.end_line, Some(2));
    assert!(shape_error.end_column.is_some_and(|column| column > 1));
    assert!(shape_error
        .suggestion
        .as_deref()
        .is_some_and(|suggestion| suggestion.contains("key-value YAML")));
}

#[test]
fn compiler_formats_document_variables_and_reports_bad_filters() {
    let response = compile(CompileRequest {
        text: "---\ntitle: Variable Filters\nstatus: approved\napprovedBy: QA\nclient: acme holdings\nregion: ' east africa '\nbudget: 1234.6\nmargin: 0.275\n---\n# Variable Filters\nClient: {{client | title}}\nRegion: {{region | trim | upper}}\nBudget: {{budget | currency}}\nMargin: {{margin | percent}}\nRounded: {{budget | round}}\nMissing: {{owner | default:'strategy office' | title}}\nBad filter: {{client | snake}}\nBad numeric: {{client | currency}}\n".to_string(),
        file_path: None,
    });

    assert!(response.compiled_markdown.contains("Client: Acme Holdings"));
    assert!(response.compiled_markdown.contains("Region: EAST AFRICA"));
    assert!(response.compiled_markdown.contains("Budget: $1234.60"));
    assert!(response.compiled_markdown.contains("Margin: 27.50%"));
    assert!(response.compiled_markdown.contains("Rounded: 1235"));
    assert!(response
        .compiled_markdown
        .contains("Missing: Strategy Office"));
    assert!(response
        .compiled_markdown
        .contains("Bad filter: acme holdings"));
    assert!(response
        .compiled_markdown
        .contains("Bad numeric: acme holdings"));

    let unsupported = response
        .diagnostics
        .iter()
        .find(|diagnostic| {
            diagnostic
                .message
                .contains("Unsupported document variable filter 'snake' for client")
        })
        .expect("unsupported variable filter diagnostic");
    assert_eq!(unsupported.severity, "warning");
    assert_eq!(unsupported.source_file.as_deref(), Some("untitled.md"));
    assert!(unsupported.column.is_some());
    assert!(unsupported
        .suggestion
        .as_deref()
        .is_some_and(|suggestion| suggestion.contains("supported filters")));
    assert!(response.diagnostics.iter().any(|diagnostic| {
        diagnostic
            .message
            .contains("Cannot apply numeric document variable filter 'currency' to client")
            && diagnostic
                .suggestion
                .as_deref()
                .is_some_and(|suggestion| suggestion.contains("numeric values"))
    }));
    assert!(!response.diagnostics.iter().any(|diagnostic| diagnostic
        .message
        .contains("Missing document variable: owner")));
}

#[test]
fn compiler_handles_document_variable_filter_edge_cases() {
    let response = compile(CompileRequest {
        text: "---\ntitle: Variable Filter Edges\nstatus: approved\napprovedBy: QA\nclient: Acme HOLDINGS\nbudgetText: '$1,234.60'\nmarginText: '27.5%'\n---\n# Variable Filter Edges\nUpper alias: {{client | uppercase}}\nLower alias: {{client | lowercase}}\nTitle alias: {{client | titlecase}}\nCurrency string: {{budgetText | currency}}\nRounded string: {{budgetText | round}}\nPercent string: {{marginText | percent}}\nDefault equals: {{owner | default=Strategy Office | upper}}\nDefault space: {{reviewer | default Strategy Lead | title}}\n".to_string(),
        file_path: None,
    });

    assert!(response
        .compiled_markdown
        .contains("Upper alias: ACME HOLDINGS"));
    assert!(response
        .compiled_markdown
        .contains("Lower alias: acme holdings"));
    assert!(response
        .compiled_markdown
        .contains("Title alias: Acme Holdings"));
    assert!(response
        .compiled_markdown
        .contains("Currency string: $1234.60"));
    assert!(response.compiled_markdown.contains("Rounded string: 1235"));
    assert!(response
        .compiled_markdown
        .contains("Percent string: 27.50%"));
    assert!(response
        .compiled_markdown
        .contains("Default equals: STRATEGY OFFICE"));
    assert!(response
        .compiled_markdown
        .contains("Default space: Strategy Lead"));
    assert!(response
        .diagnostics
        .iter()
        .all(|diagnostic| !diagnostic.message.contains("document variable filter")));
}

#[test]
fn compiler_resolves_literal_dotted_front_matter_keys() {
    let response = compile(CompileRequest {
        text: "---\ntitle: Dotted Keys\nstatus: approved\napprovedBy: QA\nclient.name: Acme Holdings\nclient.owner: Strategy Office\nprofile:\n  name: Nested Profile\nprofile.name: Literal Profile\nprofile.owner: Dotted Owner\nlayout.header: Board Pack\n---\n# Dotted Keys\nClient: {{client.name}}\nOwner: {{client.owner}}\nProfile: {{profile.name}}\nProfile Owner: {{profile.owner}}\nHeader: {{layout.header}}\nMissing: {{layout.footer | default=No footer}}\n".to_string(),
        file_path: None,
    });

    assert!(response.compiled_markdown.contains("Client: Acme Holdings"));
    assert!(response
        .compiled_markdown
        .contains("Owner: Strategy Office"));
    assert!(response
        .compiled_markdown
        .contains("Profile: Nested Profile"));
    assert!(response
        .compiled_markdown
        .contains("Profile Owner: Dotted Owner"));
    assert!(response.compiled_markdown.contains("Header: Board Pack"));
    assert!(response.compiled_markdown.contains("Missing: No footer"));
    assert!(!response
        .diagnostics
        .iter()
        .any(|diagnostic| diagnostic.message.contains("Missing document variable")));
}

#[test]
fn compiler_strips_yaml_tags_from_front_matter_metadata() {
    let unique = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .expect("system time should be after epoch")
        .as_nanos();
    let root = std::env::temp_dir().join(format!("neditor-tagged-front-matter-test-{unique}"));
    fs::create_dir_all(root.join("data")).expect("create data dir");
    fs::write(
        root.join("data").join("tagged.csv"),
        "Region,Revenue\nEast,100\nWest,80\n",
    )
    .expect("write tagged data source");
    let doc = root.join("tagged.md");

    let response = compile(CompileRequest {
        text: "---\ntitle: !docs!title Tagged Metadata\nstatus: approved\napprovedBy: QA\nclient: !docs!client Acme Holdings\nbudget: !<tag:yaml.org,2002:int> 1250\naccount: !docs!account {owner: Strategy Office, tier: Enterprise}\ndataSources: !docs!sources\n  - !docs!source {name: Tagged Revenue, path: data/tagged.csv, type: csv}\n---\n# Tagged\nClient: {{client}}\nOwner: {{account.owner}}\nTier: {{account.tier}}\nBudget: {{budget | currency}}\n".to_string(),
        file_path: Some(path_to_string(&doc)),
    });

    assert!(
        response.compiled_markdown.contains("Client: Acme Holdings"),
        "compiled markdown:\n{}\ndiagnostics: {:?}",
        response.compiled_markdown,
        response.diagnostics
    );
    assert!(response
        .compiled_markdown
        .contains("Owner: Strategy Office"));
    assert!(response.compiled_markdown.contains("Tier: Enterprise"));
    assert!(response.compiled_markdown.contains("Budget: $1250.00"));
    assert!(response
        .compiled_markdown
        .contains("## Data Source: Tagged Revenue"));
    assert!(response.html.contains("<td>East</td>"));
    assert!(response.html.contains(">100</td>"));
    assert!(response
        .include_graph
        .iter()
        .any(|edge| edge.child.ends_with("data/tagged.csv")));
    assert_eq!(response.metadata["title"], "Tagged Metadata");
    assert_eq!(response.metadata["account"]["owner"], "Strategy Office");
    assert!(response
        .diagnostics
        .iter()
        .all(|diagnostic| !diagnostic.message.contains("front matter")));

    fs::remove_dir_all(root).expect("clean tagged front matter test dir");
}

#[test]
fn calc_blocks_resolve_forward_refs_and_report_cycles() {
    let response = compile(CompileRequest {
            text: "---\ntitle: Calc Graph\nstatus: approved\napprovedBy: QA\n---\n# Calc Graph\n```calc\nprofit = revenue - cost\ncost = 40\nrevenue = 100\ncycle_a = cycle_b + 1\ncycle_b = cycle_a + 1\n```\n\nProfit: {{=profit | round}}\n".to_string(),
            file_path: None,
        });

    assert!(response.compiled_markdown.contains("Profit: 60"));
    assert!(response
        .formula_graph
        .iter()
        .any(|formula| formula.name == "profit" && formula.value == Some(60.0)));
    assert!(response
        .formula_dependency_edges
        .iter()
        .any(|edge| edge.from == "profit" && edge.to == "revenue"));
    assert!(response
        .formula_dependency_edges
        .iter()
        .any(|edge| edge.from == "profit" && edge.to == "cost"));
    assert!(response.formula_graph.iter().any(|formula| {
        formula.name == "cycle_a"
            && formula
                .error
                .as_deref()
                .is_some_and(|error| error.contains("#CYCLE? cycle_a -> cycle_b -> cycle_a"))
    }));
    let cycle_diagnostic = response
        .diagnostics
        .iter()
        .find(|diagnostic| {
            diagnostic
                .message
                .contains("#CYCLE? cycle_a -> cycle_b -> cycle_a")
        })
        .expect("cycle diagnostic");
    assert_eq!(cycle_diagnostic.source_file.as_deref(), Some("untitled.md"));
    assert_eq!(cycle_diagnostic.line, Some(11));
    assert_eq!(cycle_diagnostic.column, Some(1));
    assert_eq!(cycle_diagnostic.end_line, Some(11));
    assert_eq!(cycle_diagnostic.end_column, Some(22));
    assert!(cycle_diagnostic
        .related
        .iter()
        .any(|related| related == "formula_name:cycle_a"));
    assert!(cycle_diagnostic
        .related
        .iter()
        .any(|related| related == "dependency:cycle_b"));
}

#[test]
fn inline_formula_diagnostics_include_source_ranges() {
    let response = compile(CompileRequest {
            text: "---\ntitle: Formula Diagnostics\nstatus: approved\napprovedBy: QA\n---\n# Formula Diagnostics\nBad: {{=missing + 1}}\n"
                .to_string(),
            file_path: None,
        });

    let diagnostic = response
        .diagnostics
        .iter()
        .find(|diagnostic| diagnostic.message.contains("Inline formula error"))
        .expect("inline formula diagnostic");
    assert_eq!(diagnostic.line, Some(7));
    assert_eq!(diagnostic.column, Some(6));
    assert_eq!(diagnostic.end_line, Some(7));
    assert_eq!(diagnostic.end_column, Some(22));
    assert_eq!(diagnostic.source_file.as_deref(), Some("untitled.md"));
}

#[test]
fn compiler_loads_project_level_variables_without_overriding_front_matter() {
    let unique = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .expect("system time should be after epoch")
        .as_nanos();
    let root = std::env::temp_dir().join(format!("neditor-project-vars-test-{unique}"));
    fs::create_dir_all(root.join(".neditor")).expect("create project vars dir");
    fs::write(
        root.join(".neditor").join("variables.yaml"),
        "variables: !docs!vars\n  client: !docs!client Project Client\n  region: !docs!region West\n  owner: !docs!owner Strategy Office\n  review:\n    lead: !docs!person QA Lead\n  profile:\n    name: Project Profile\n    address:\n      city: Nairobi\n      country: Kenya\n  profile.owner: !docs!person Project Dotted Owner\n  layout.header: Project Header\n",
    )
    .expect("write project variables");
    let doc = root.join("docs").join("report.md");
    fs::create_dir_all(doc.parent().expect("doc parent")).expect("create docs dir");
    fs::write(&doc, "# Report").expect("write doc");

    let response = compile(CompileRequest {
            text: "---\ntitle: Project Vars\nstatus: approved\napprovedBy: QA\nclient: Front Matter Client\nprofile:\n  name: Front Profile\n  address:\n    city: Lagos\n---\n# Project Vars\nPrepared for {{client}} in {{region}} by {{owner}} with {{review.lead}}.\nProfile {{profile.name}} in {{profile.address.city}}, {{profile.address.country}} by {{profile.owner}}.\nHeader {{layout.header}}.\n".to_string(),
            file_path: Some(path_to_string(&doc)),
        });

    assert!(response
        .compiled_markdown
        .contains("Prepared for Front Matter Client in West by Strategy Office with QA Lead."));
    assert!(response
        .compiled_markdown
        .contains("Profile Front Profile in Lagos, Kenya by Project Dotted Owner."));
    assert!(response
        .compiled_markdown
        .contains("Header Project Header."));
    assert_eq!(response.metadata["client"], "Front Matter Client");
    assert_eq!(response.metadata["region"], "West");
    assert_eq!(response.metadata["review"]["lead"], "QA Lead");
    assert_eq!(response.metadata["profile"]["name"], "Front Profile");
    assert_eq!(response.metadata["profile"]["address"]["city"], "Lagos");
    assert_eq!(response.metadata["profile"]["address"]["country"], "Kenya");
    assert_eq!(response.metadata["profile.owner"], "Project Dotted Owner");
    assert_eq!(response.metadata["layout.header"], "Project Header");
    fs::remove_dir_all(root).expect("clean project vars test dir");
}

#[test]
fn compiler_loads_front_matter_csv_data_sources() {
    let unique = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .expect("system time should be after epoch")
        .as_nanos();
    let root = std::env::temp_dir().join(format!("neditor-data-source-test-{unique}"));
    fs::create_dir_all(root.join("data")).expect("create data dir");
    fs::write(
        root.join("data").join("revenue.csv"),
        "Region,Revenue\n\"East\nCoast\",100\nWest,\"=SUM(B1,80)\"\n",
    )
    .expect("write csv data source");

    let response = compile(CompileRequest {
            text: "---\ntitle: Data Source\nstatus: approved\napprovedBy: QA\ndataSources:\n  - name: Revenue\n    path: data/revenue.csv\n    type: csv\n---\n# Data Source\n".to_string(),
            file_path: Some(path_to_string(&root.join("report.md"))),
        });

    assert!(response
        .compiled_markdown
        .contains("## Data Source: Revenue"));
    assert!(response.html.contains(">180</td>"));
    assert!(response.html.contains("East\nCoast"));
    assert!(response
        .include_graph
        .iter()
        .any(|edge| edge.child.ends_with("data/revenue.csv")));
    assert!(response
        .export_manifest
        .include_graph
        .iter()
        .any(|edge| edge.child.ends_with("data/revenue.csv") && edge.depth == 0));
    assert!(response
        .export_manifest
        .included_files
        .iter()
        .any(|file| file.path.ends_with("data/revenue.csv")));
    assert!(response.export_manifest.source_hash.starts_with("sha256:"));
    assert!(response
        .export_manifest
        .included_files
        .iter()
        .all(|file| file.hash.starts_with("sha256:")));
    fs::remove_dir_all(root).expect("clean data source test dir");
}

#[test]
fn compiler_loads_front_matter_json_and_yaml_data_sources() {
    let unique = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .expect("system time should be after epoch")
        .as_nanos();
    let root = std::env::temp_dir().join(format!("neditor-structured-data-source-{unique}"));
    fs::create_dir_all(root.join("data")).expect("create structured data dir");
    fs::write(
        root.join("data").join("accounts.json"),
        r#"[{"name":"Acme","arr":1200},{"name":"Globex","arr":900}]"#,
    )
    .expect("write json data source");
    fs::write(
        root.join("data").join("settings.yml"),
        "region: East Africa\nowner: Strategy Office\nthresholds:\n  warn: 0.7\n",
    )
    .expect("write yaml data source");
    fs::write(
        root.join("data").join("targets.tsv"),
        "Metric\tValue\nARR\t300\n",
    )
    .expect("write tsv data source");

    let response = compile(CompileRequest {
        text: "---\ntitle: Structured Data Sources\nstatus: approved\napprovedBy: QA\ndataSources:\n  - name: Accounts\n    path: data/accounts.json\n  - title: Settings\n    file: data/settings.yml\ntsvFiles:\n  - data/targets.tsv\n---\n# Structured Data Sources\n".to_string(),
        file_path: Some(path_to_string(&root.join("report.md"))),
    });

    assert!(!response
        .diagnostics
        .iter()
        .any(|diagnostic| diagnostic.severity == "error"));
    assert!(response.html.contains("Data Source: Accounts"));
    assert!(response
        .html
        .contains("class=\"transform-table transform-json\""));
    assert!(response.html.contains("<td>Acme</td>"));
    assert!(response.html.contains("<td>1200</td>"));
    assert!(response.html.contains("Data Source: Settings"));
    assert!(response.html.contains("transform-yaml structured-tree"));
    assert!(response.html.contains("<dt>region</dt>"));
    assert!(response.html.contains("Data Source: targets"));
    assert!(response.html.contains("<td>ARR</td>"));
    assert!(response
        .html
        .contains("class=\"numeric\" data-format=\"number\" data-value=\"300\">300</td>"));
    assert!(response
        .transform_artifacts
        .iter()
        .any(|artifact| artifact.name == "json" && artifact.source.contains("Globex")));
    assert!(response
        .transform_artifacts
        .iter()
        .any(|artifact| artifact.name == "yaml" && artifact.source.contains("thresholds")));
    assert!(response
        .transform_artifacts
        .iter()
        .any(|artifact| artifact.name == "tsv" && artifact.source.contains("Metric\tValue")));
    assert!(response
        .include_graph
        .iter()
        .any(|edge| edge.child.ends_with("data/accounts.json")));
    assert!(response
        .export_manifest
        .included_files
        .iter()
        .any(|file| file.path.ends_with("data/settings.yml")));

    fs::remove_dir_all(root).expect("clean structured data source test dir");
}

#[test]
fn compiler_loads_front_matter_xlsx_data_sources() {
    let unique = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .expect("system time should be after epoch")
        .as_nanos();
    let root = std::env::temp_dir().join(format!("neditor-xlsx-data-source-{unique}"));
    fs::create_dir_all(root.join("data")).expect("create xlsx data dir");
    let xlsx_path = root.join("data").join("forecast.xlsx");
    crate::data_exchange::export_markdown_tables(crate::data_exchange::ExportMarkdownTablesRequest {
        markdown: "Table: Forecast\n| Region | Revenue | Risk |\n| --- | ---: | --- |\n| East | 120 | Low |\n| West | 95 | Watch |\n\nTable: Risk Sheet\n| Risk | Owner |\n| --- | --- |\n| Scope | PMO |\n| Funding | Finance |\n".to_string(),
        output_path: path_to_string(&xlsx_path),
        format: "xlsx".to_string(),
        table_index: None,
    })
    .expect("write xlsx data source");

    let response = compile(CompileRequest {
        text: "---\ntitle: XLSX Data Source\nstatus: approved\napprovedBy: QA\ndataSources:\n  - name: Forecast Workbook\n    path: data/forecast.xlsx\n    type: xlsx\n    sheet: Risk Sheet\nxlsxFiles:\n  - data/forecast.xlsx\n---\n# XLSX Data Source\n".to_string(),
        file_path: Some(path_to_string(&root.join("report.md"))),
    });

    assert!(!response
        .diagnostics
        .iter()
        .any(|diagnostic| diagnostic.severity == "error"));
    assert!(response.html.contains("Data Source: Forecast Workbook"));
    assert!(response.html.contains("<td>Scope</td>"));
    assert!(response.html.contains("<td>PMO</td>"));
    assert!(response.html.contains("Data Source: forecast"));
    assert!(response.html.contains("<td>East</td>"));
    assert!(response.html.contains("<td>120</td>"));
    assert!(response
        .compiled_markdown
        .contains("Table: Forecast Workbook"));
    assert!(response
        .include_graph
        .iter()
        .any(|edge| edge.child.ends_with("data/forecast.xlsx")));
    assert!(response
        .export_manifest
        .included_files
        .iter()
        .any(|file| file.path.ends_with("data/forecast.xlsx")));
    assert!(response
        .diagnostics
        .iter()
        .any(|diagnostic| diagnostic.severity == "info"
            && diagnostic
                .message
                .contains("Imported formulas are read from cached worksheet values")));

    fs::remove_dir_all(root).expect("clean xlsx data source test dir");
}

#[test]
fn compiler_reports_malformed_front_matter_data_sources() {
    let unique = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .expect("system time should be after epoch")
        .as_nanos();
    let root = std::env::temp_dir().join(format!("neditor-bad-data-source-{unique}"));
    fs::create_dir_all(root.join("data")).expect("create bad data source dir");

    let response = compile(CompileRequest {
        text: "---\ntitle: Bad Data Sources\nstatus: approved\napprovedBy: QA\ndataSources:\n  - name: Missing path\n    type: json\n  - path: data/report.parquet\n    type: parquet\n  - path: data/missing.json\n    type: json\n---\n# Bad Data Sources\n".to_string(),
        file_path: Some(path_to_string(&root.join("report.md"))),
    });

    let missing_path = response
        .diagnostics
        .iter()
        .find(|diagnostic| {
            diagnostic.severity == "warning"
                && diagnostic.message == "Data source entry is missing a path."
        })
        .expect("missing-path data source diagnostic");
    assert!(missing_path
        .related
        .iter()
        .any(|related| related == "data_source_name: Missing path"));
    assert!(missing_path
        .related
        .iter()
        .any(|related| related == "data_source_type: json"));
    let unsupported = response
        .diagnostics
        .iter()
        .find(|diagnostic| {
            diagnostic.severity == "warning"
                && diagnostic
                    .message
                    .contains("Unsupported data source type 'parquet'")
        })
        .expect("unsupported data source diagnostic");
    assert!(unsupported
        .related
        .iter()
        .any(|related| related == "data_source_path: data/report.parquet"));
    assert!(unsupported
        .related
        .iter()
        .any(|related| related == "data_source_type: parquet"));
    assert!(unsupported
        .suggestion
        .as_deref()
        .is_some_and(|suggestion| suggestion.contains("csv, tsv, json, yaml, or xlsx")));
    let unreadable = response
        .diagnostics
        .iter()
        .find(|diagnostic| {
            diagnostic.severity == "error"
                && diagnostic.message.contains("Unable to read data source")
                && diagnostic.message.contains("data/missing.json")
        })
        .expect("unreadable data source diagnostic");
    assert!(unreadable
        .related
        .iter()
        .any(|related| related == "data_source_path: data/missing.json"));
    assert!(unreadable
        .related
        .iter()
        .any(|related| related == "data_source_type: json"));
    assert!(unreadable
        .related
        .iter()
        .any(|related| related.starts_with("resolved_path: ")));
    assert!(response.transform_artifacts.is_empty());

    fs::remove_dir_all(root).expect("clean bad data source test dir");
}

#[test]
fn compiler_blocks_data_sources_outside_document_folder() {
    let unique = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .expect("system time should be after epoch")
        .as_nanos();
    let root = std::env::temp_dir().join(format!("neditor-unsafe-data-source-{unique}"));
    fs::create_dir_all(root.join("docs")).expect("create unsafe data source dir");
    fs::write(root.join("secrets.csv"), "Key,Value\nToken,secret\n")
        .expect("write outside data source");
    fs::write(root.join("docs").join("safe.csv"), "Key,Value\nPublic,ok\n")
        .expect("write safe data source");

    let response = compile(CompileRequest {
        text: "---\ntitle: Unsafe Data Sources\nstatus: approved\napprovedBy: QA\ndataSources:\n  - name: Parent escape\n    path: ../secrets.csv\n    type: csv\n  - name: Absolute escape\n    path: /tmp/neditor-secret.csv\n    type: csv\n  - name: Safe data\n    path: safe.csv\n    type: csv\n---\n# Unsafe Data Sources\n".to_string(),
        file_path: Some(path_to_string(&root.join("docs").join("report.md"))),
    });

    let path_errors = response
        .diagnostics
        .iter()
        .filter(|diagnostic| {
            diagnostic.severity == "error"
                && diagnostic
                    .message
                    .contains("Data source path must stay relative")
        })
        .collect::<Vec<_>>();
    assert_eq!(path_errors.len(), 2, "{:#?}", response.diagnostics);
    assert!(path_errors
        .iter()
        .any(|diagnostic| diagnostic.message.contains("../secrets.csv")));
    assert!(path_errors
        .iter()
        .any(|diagnostic| diagnostic.message.contains("/tmp/neditor-secret.csv")));
    assert!(path_errors.iter().any(|diagnostic| {
        diagnostic
            .related
            .iter()
            .any(|related| related == "data_source_name: Parent escape")
            && diagnostic
                .related
                .iter()
                .any(|related| related == "data_source_path: ../secrets.csv")
    }));
    assert!(path_errors.iter().any(|diagnostic| {
        diagnostic
            .related
            .iter()
            .any(|related| related == "data_source_name: Absolute escape")
            && diagnostic
                .related
                .iter()
                .any(|related| related == "data_source_path: /tmp/neditor-secret.csv")
    }));
    assert!(response.html.contains("Data Source: Safe data"));
    assert!(response.html.contains("<td>Public</td>"));
    assert!(!response.html.contains("Token"));
    assert!(response
        .include_graph
        .iter()
        .any(|edge| edge.child.ends_with("docs/safe.csv")));
    assert!(!response
        .include_graph
        .iter()
        .any(|edge| edge.child.ends_with("secrets.csv")));

    fs::remove_dir_all(root).expect("clean unsafe data source test dir");
}

#[cfg(unix)]
#[test]
fn compiler_blocks_symlinked_data_sources_outside_document_folder() {
    use std::os::unix::fs::symlink;

    let unique = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .expect("system time should be after epoch")
        .as_nanos();
    let root = std::env::temp_dir().join(format!("neditor-symlink-data-source-{unique}"));
    fs::create_dir_all(root.join("docs").join("data")).expect("create symlink data source dir");
    fs::write(root.join("secrets.csv"), "Key,Value\nToken,secret\n")
        .expect("write symlink target data source");
    symlink(
        root.join("secrets.csv"),
        root.join("docs").join("data").join("outside.csv"),
    )
    .expect("create data source symlink");

    let response = compile(CompileRequest {
        text: "---\ntitle: Symlink Data Source\nstatus: approved\napprovedBy: QA\ndataSources:\n  - name: Linked outside\n    path: data/outside.csv\n    type: csv\n---\n# Symlink Data Source\n".to_string(),
        file_path: Some(path_to_string(&root.join("docs").join("report.md"))),
    });

    assert!(response.diagnostics.iter().any(|diagnostic| {
        diagnostic.severity == "error"
            && diagnostic
                .message
                .contains("Data source path must stay relative")
            && diagnostic.message.contains("data/outside.csv")
    }));
    assert!(!response.html.contains("Token"));
    assert!(response.include_graph.is_empty());

    fs::remove_dir_all(root).expect("clean symlink data source test dir");
}

#[test]
fn compiler_honors_toc_depth_and_numbering() {
    let response = compile(CompileRequest {
            text: "---\ntitle: TOC\nstatus: approved\napprovedBy: QA\ntoc:\n  enabled: true\n  depth: 2\n  numbered: true\n---\n# Alpha\n## Beta\n### Gamma\n## Delta\n".to_string(),
            file_path: None,
        });

    assert!(response.compiled_markdown.contains("- [1 Alpha](#alpha)"));
    assert!(response.compiled_markdown.contains("  - [1.1 Beta](#beta)"));
    assert!(response
        .compiled_markdown
        .contains("  - [1.2 Delta](#delta)"));
    assert!(!response.compiled_markdown.contains("[1.1.1 Gamma](#gamma)"));
    let docx = render_docx_bytes(&response, &json!({})).expect("docx bytes");
    let docx_document = zip_entry_text(&docx, "word/document.xml");
    assert!(docx_document.contains(r#"w:instr="TOC \o &quot;1-2&quot; \h \z \u""#));
    assert!(!docx_document.contains("#alpha"));
}

#[test]
fn compiler_generates_lists_of_figures_and_tables() {
    let response = compile(CompileRequest {
        text: [
            "---",
            "title: Caption Lists",
            "status: approved",
            "approvedBy: QA",
            "captionLists:",
            "  figures: true",
            "  tables: true",
            "---",
            "# Caption Lists",
            "",
            "![Architecture](architecture.svg){#fig:architecture caption=\"System architecture\"}",
            "",
            "![Fallback alt](fallback.svg){#fig:fallback}",
            "",
            "Table: Revenue by region {#tbl:revenue}",
            "| Region | Revenue |",
            "| --- | ---: |",
            "| East | 120 |",
            "",
            "```md",
            "![Example](example.svg){#fig:example caption=\"Example only\"}",
            "Table: Example table {#tbl:example}",
            "| A | B |",
            "| --- | --- |",
            "```",
        ]
        .join("\n"),
        file_path: None,
    });

    assert!(response
        .compiled_markdown
        .contains("## List of Figures\n\n- [Figure 1: System architecture](#fig:architecture)"));
    assert!(response
        .compiled_markdown
        .contains("- [Figure 2: Fallback alt](#fig:fallback)"));
    assert!(response
        .compiled_markdown
        .contains("## List of Tables\n\n- [Table 1: Revenue by region](#tbl:revenue)"));
    assert!(!response
        .compiled_markdown
        .contains("Figure 3: Example only"));
    assert!(!response
        .compiled_markdown
        .contains("Table 2: Example table"));
    assert!(response.html.contains("List of Figures"));
    assert!(response.html.contains("Figure 1: System architecture"));
    assert!(response.html.contains("Table 1: Revenue by region"));

    let docx = render_docx_bytes(&response, &json!({})).expect("docx bytes");
    let docx_document = zip_entry_text(&docx, "word/document.xml");
    assert!(docx_document.contains("List of Figures"));
    assert!(docx_document.contains("Figure 1: System architecture"));
    assert!(docx_document.contains("List of Tables"));
    assert!(docx_document.contains("Table 1: Revenue by region"));
}

#[test]
fn compiler_adds_glossary_hover_terms_to_preview_html() {
    let response = compile(CompileRequest {
            text: "---\ntitle: Glossary Hover\nstatus: approved\napprovedBy: QA\n---\n# Glossary Hover\nARR informs planning.\n\n```glossary\nARR: Annual recurring revenue.\n```\n".to_string(),
            file_path: None,
        });

    assert!(response.html.contains("class=\"glossary-term\""));
    assert!(response
        .html
        .contains("title=\"Annual recurring revenue.\""));
    assert!(response.html.contains(">ARR</span> informs planning"));
}

#[test]
fn compiler_generates_glossary_sections_from_marker_and_metadata() {
    let response = compile(CompileRequest {
            text: "---\ntitle: Glossary Section\nstatus: approved\napprovedBy: QA\n---\n# Glossary Section\nARR informs planning.\n\n[GLOSSARY]\n\n```glossary\nARR: Annual recurring revenue.\nCAC: Customer acquisition cost.\n```\n".to_string(),
            file_path: None,
        });

    assert!(response
        .compiled_markdown
        .contains("## Glossary\n\n- **ARR**: Annual recurring revenue."));
    assert!(response
        .compiled_markdown
        .contains("- **CAC**: Customer acquisition cost."));
    assert!(!response.compiled_markdown.contains("[GLOSSARY]"));
    assert!(response.html.contains("<h2 id=\"glossary\""));
    assert!(response.html.contains("Annual recurring revenue."));
    assert!(response.html.contains("class=\"glossary-term\""));

    let docx = render_docx_bytes(&response, &json!({})).expect("docx glossary bytes");
    let docx_document = zip_entry_text(&docx, "word/document.xml");
    assert!(docx_document.contains("Glossary"));
    assert!(docx_document.contains("Customer acquisition cost."));

    let metadata_response = compile(CompileRequest {
            text: "---\ntitle: Front Matter Glossary\nstatus: approved\napprovedBy: QA\nglossary:\n  enabled: true\n---\n# Front Matter Glossary\n\n```glossary\nARR: Annual recurring revenue.\n```\n".to_string(),
            file_path: None,
        });

    assert!(metadata_response
        .compiled_markdown
        .starts_with("## Glossary\n\n- **ARR**: Annual recurring revenue."));
}

#[test]
fn compiler_collects_tilde_fenced_glossary_and_bibliography() {
    let response = compile(CompileRequest {
        text: "---\ntitle: Tilde Fences\nversion: 1.0.0\nstatus: approved\napprovedBy: QA\napprovedAt: 2026-05-20\ncitationStyle: author-year\n---\n# Tilde Fences\nARR and source-backed claims matter [@doe2026].\n\n[GLOSSARY]\n\n~~~glossary\nARR: Annual recurring revenue.\n~~~\n\n[BIBLIOGRAPHY]\n\n~~~bibtex\n@article{doe2026,\n title={Evidence Based Reports},\n author={Doe},\n year={2026}\n}\n~~~\n"
            .to_string(),
        file_path: None,
    });

    assert_eq!(
        response.semantic.glossary.get("ARR").map(String::as_str),
        Some("Annual recurring revenue.")
    );
    assert!(response
        .bibliography
        .iter()
        .any(|entry| entry.key == "doe2026"
            && entry.title == "Evidence Based Reports"
            && entry.author.as_deref() == Some("Doe")
            && entry.issued.as_deref() == Some("2026")));
    assert!(response.html.contains("class=\"glossary-term\""));
    assert!(response
        .compiled_markdown
        .contains("- **ARR**: Annual recurring revenue."));
    assert!(response
        .compiled_markdown
        .contains("- **doe2026**. Doe 2026. Evidence Based Reports"));
    assert!(!response
        .diagnostics
        .iter()
        .any(|diagnostic| diagnostic.message.contains("Missing citation source")));
}

#[test]
fn compiler_ignores_extension_blocks_inside_fenced_examples() {
    let response = compile(CompileRequest {
        text: "---\ntitle: Extension Examples\nversion: 1.0.0\nstatus: approved\napprovedBy: QA\napprovedAt: 2026-05-20\n---\n# Extension Examples\nClaim [@real2026]. FakeTerm is shown only in an example.\n\n```markdown\n```glossary\nFakeTerm: Should remain example text.\n```\n\n```bibtex\n@article{fake2026, title={Example Only}}\n```\n```\n\n```bibtex\n@article{real2026,\n title={Real Evidence},\n author={Doe},\n year={2026}\n}\n```\n\n[BIBLIOGRAPHY]\n"
            .to_string(),
        file_path: None,
    });

    assert!(response
        .bibliography
        .iter()
        .any(|entry| entry.key == "real2026"));
    assert!(!response
        .bibliography
        .iter()
        .any(|entry| entry.key == "fake2026"));
    assert!(!response.semantic.glossary.contains_key("FakeTerm"));
    assert!(response
        .compiled_markdown
        .contains("- **real2026**. Real Evidence"));
    assert!(!response.compiled_markdown.contains("- **fake2026**"));
    assert!(!response.html.contains("class=\"glossary-term\""));
    assert!(!response
        .diagnostics
        .iter()
        .any(|diagnostic| diagnostic.message.contains("Missing citation source")));
}

#[test]
fn compiler_renders_tilde_transform_fences_and_ignores_examples() {
    let response = compile(CompileRequest {
        text: "---\ntitle: Transform Fences\nversion: 1.0.0\nstatus: approved\napprovedBy: QA\napprovedAt: 2026-05-20\n---\n# Transform Fences\n\n```markdown\n```chart\ntype: bar\ntitle: Fake Chart\ndata:\n  - label: Placeholder\n    value: 999\nx: label\ny: value\n```\n```\n\n~~~chart\ntype: bar\ntitle: Real Chart\ndata:\n  - label: Q1\n    value: 10\n  - label: Q2\n    value: 14\nx: label\ny: value\n~~~\n"
            .to_string(),
        file_path: None,
    });

    let chart_artifacts = response
        .transform_artifacts
        .iter()
        .filter(|artifact| artifact.name == "chart")
        .collect::<Vec<_>>();
    assert_eq!(chart_artifacts.len(), 1);
    assert!(chart_artifacts[0].source.contains("Real Chart"));
    assert!(!chart_artifacts[0].source.contains("Fake Chart"));
    assert!(response.compiled_markdown.contains("Real Chart"));
    assert!(response
        .compiled_markdown
        .contains("```chart\ntype: bar\ntitle: Fake Chart"));
}

#[test]
fn compiler_preserves_figure_float_semantics() {
    let response = compile(CompileRequest {
            text: "---\ntitle: Floating Figure\nstatus: approved\napprovedBy: QA\n---\n# Floating Figure\n![Diagram](data:image/svg+xml;base64,PHN2Zy8+){#fig:float caption=\"Floating diagram\" float=\"right\"}\n".to_string(),
            file_path: None,
        });

    assert!(response.html.contains("figure-float-right"));
    assert!(response.html.contains("data-float=\"right\""));
    assert!(response.document_ast.blocks.iter().any(|block| {
        matches!(
            block,
            DocumentBlock::Figure {
                id,
                caption,
                float,
                ..
            } if id.as_deref() == Some("fig:float")
                && caption.as_deref() == Some("Floating diagram")
                && float.as_deref() == Some("right")
        )
    }));

    let exported = export::export_text(&response, &json!({}));
    assert!(exported.contains("float=right"));

    let full_html = render_full_html(&response, &json!({}));
    assert!(full_html.contains("figure-float-right"));
    assert!(full_html.contains("float:right"));

    let docx = render_docx_bytes(&response, &json!({})).expect("docx bytes");
    let docx_document = zip_entry_text(&docx, "word/document.xml");
    assert!(docx_document.contains("float=right"));
    assert!(docx_document.contains(r#"<w:jc w:val="right"/>"#));

    let pptx = render_pptx_bytes(&response, &json!({})).expect("pptx bytes");
    let floating_slide = zip_entry_texts_with_prefix(&pptx, "ppt/slides/")
        .into_iter()
        .find(|slide| slide.contains(r#"r:embed="rIdImage1""#))
        .expect("floating figure slide");
    assert!(floating_slide.contains(r#"<a:off x="5029200""#));

    let pdf = render_pdf_bytes(&response, &json!({}));
    let pdf_text = String::from_utf8_lossy(&pdf);
    assert!(pdf_text.contains("287 627 240 135 re S"));
}

#[test]
fn compiler_generates_linked_index_with_exclusions_and_proper_terms() {
    let response = compile(CompileRequest {
            text: "---\ntitle: Index\nstatus: approved\napprovedBy: QA\nindexExclude:\n  - internal draft\n---\n# Market Analysis\nAcme Strategy appears here. **Working Capital** matters.\n\n~~~markdown\nHidden Product appears here.\nHidden Product appears again.\n**Hidden Bold** should not be indexed.\n{#index:Hidden Marker}\n~~~\n\n## Follow Up\nAcme Strategy returns. Internal Draft should stay out. Working capital{#index:Liquidity} marker.\n\n[INDEX]\n".to_string(),
            file_path: None,
        });

    assert!(response
        .index_terms
        .iter()
        .any(|term| term == "Acme Strategy"));
    assert!(response.index_terms.iter().any(|term| term == "Liquidity"));
    assert!(response
        .index_terms
        .iter()
        .any(|term| term == "Working Capital"));
    assert!(!response
        .index_terms
        .iter()
        .any(|term| term == "Internal Draft"));
    assert!(!response
        .index_terms
        .iter()
        .any(|term| term == "Hidden Product"));
    assert!(!response
        .index_terms
        .iter()
        .any(|term| term == "Hidden Bold"));
    assert!(!response
        .index_terms
        .iter()
        .any(|term| term == "Hidden Marker"));
    assert!(response.html.contains("href=\"#market-analysis\""));
    assert!(response.html.contains("Acme Strategy"));
    assert!(response.html.contains("Liquidity"));
    assert!(!response.html.contains("{#index:Liquidity}"));
}

#[test]
fn compiler_generates_index_from_front_matter_without_marker() {
    let response = compile(CompileRequest {
            text: "---\ntitle: Front Matter Index\nstatus: approved\napprovedBy: QA\nindex:\n  enabled: true\n  terms:\n    - Buyer Intent\n    - Strategy Office\n    - term: Executive Sponsor\n      anchor: market-analysis\n  exclude:\n    - secret plan\n---\n# Market Analysis\nAcme Strategy appears here. **Working Capital** matters.\n\n~~~markdown\nBuyer Intent appears in a sample and should not anchor metadata terms here.\n~~~\n\n## Follow Up\nAcme Strategy returns. Buyer Intent is a single-use metadata term. Secret Plan should stay out. Working capital{#index:Liquidity} marker.\n".to_string(),
            file_path: None,
        });

    assert!(response.compiled_markdown.starts_with("## Index\n\n"));
    assert!(response
        .compiled_markdown
        .contains("- [Acme Strategy](#market-analysis)"));
    assert!(response
        .compiled_markdown
        .contains("- [Liquidity](#follow-up)"));
    assert!(response
        .compiled_markdown
        .contains("- [Working Capital](#market-analysis)"));
    assert!(response
        .compiled_markdown
        .contains("- [Buyer Intent](#follow-up)"));
    assert!(response
        .compiled_markdown
        .contains("- [Executive Sponsor](#market-analysis)"));
    assert!(response.compiled_markdown.contains("- Strategy Office"));
    assert!(!response
        .index_terms
        .iter()
        .any(|term| term == "Secret Plan"));
    assert!(response
        .index_terms
        .iter()
        .any(|term| term == "Strategy Office"));
    assert!(!response.compiled_markdown.contains("{#index:Liquidity}"));
    assert!(response.html.contains("<h2 id=\"index\""));
}

#[test]
fn compiler_parses_review_comment_metadata() {
    let response = compile(CompileRequest {
            text: "---\ntitle: Review\nstatus: approved\napprovedBy: QA\n---\n# Review\n<!-- comment: unresolved | author: Dana | at: 2026-05-18T10:00:00Z | Clarify the risk note. -->\n<!-- change: author: Dana | at: 2026-05-18T11:00:00Z | Updated the risk note. -->\n".to_string(),
            file_path: None,
        });
    let comment = response.semantic.comments.first().expect("review comment");
    let change_note = response.semantic.change_notes.first().expect("change note");

    assert_eq!(comment.state, "unresolved");
    assert_eq!(comment.author, "Dana");
    assert_eq!(comment.created_at, "2026-05-18T10:00:00Z");
    assert_eq!(comment.text, "Clarify the risk note.");
    assert_eq!(change_note.author, "Dana");
    assert_eq!(change_note.created_at, "2026-05-18T11:00:00Z");
    assert_eq!(change_note.text, "Updated the risk note.");
    assert!(response.document_ast.blocks.iter().any(|block| {
        matches!(
            block,
            DocumentBlock::ReviewComment { comment, .. }
                if comment.author == "Dana"
                    && comment.state == "unresolved"
                    && comment.text == "Clarify the risk note."
        )
    }));
    assert!(response.document_ast.blocks.iter().any(|block| {
        matches!(
            block,
            DocumentBlock::ChangeNote { note, .. }
                if note.author == "Dana" && note.text == "Updated the risk note."
        )
    }));
    let unresolved_comment_diagnostic = response
        .diagnostics
        .iter()
        .find(|diagnostic| diagnostic.message.contains("unresolved review comments"))
        .expect("unresolved comment diagnostic");
    assert_eq!(unresolved_comment_diagnostic.severity, "error");
    assert_eq!(unresolved_comment_diagnostic.line, Some(7));
    assert_eq!(unresolved_comment_diagnostic.column, Some(1));
    assert!(unresolved_comment_diagnostic.end_column.is_some_and(
        |end_column| end_column > unresolved_comment_diagnostic.column.unwrap_or_default()
    ));
    assert_eq!(
        unresolved_comment_diagnostic.source_file.as_deref(),
        Some("untitled.md")
    );
    assert!(unresolved_comment_diagnostic
        .related
        .iter()
        .any(|related| related.contains("Clarify the risk note")));
}

#[test]
fn compiler_reports_missing_include_without_panicking() {
    let response = compile(CompileRequest {
        text: "!include missing/chapter.md\n".to_string(),
        file_path: None,
    });

    let diagnostic = response
        .diagnostics
        .iter()
        .find(|diagnostic| {
            diagnostic.severity == "error" && diagnostic.message.contains("Missing include file")
        })
        .expect("missing include diagnostic");
    assert_eq!(diagnostic.source_file.as_deref(), Some("untitled.md"));
    assert_eq!(diagnostic.line, Some(1));
    assert_eq!(diagnostic.column, Some(10));
    assert_eq!(diagnostic.end_line, Some(1));
    assert_eq!(diagnostic.end_column, Some(28));
    assert!(diagnostic
        .suggestion
        .as_deref()
        .is_some_and(|suggestion| suggestion.contains("Create the file")));
    assert!(diagnostic
        .related
        .iter()
        .any(|related| related.contains("missing/chapter.md")));
}

#[test]
fn compiler_reports_circular_and_too_deep_includes() {
    let unique = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .expect("system time should be after epoch")
        .as_nanos();
    let root = std::env::temp_dir().join(format!("neditor-include-guards-{unique}"));
    let cycle_dir = root.join("cycle");
    let depth_dir = root.join("depth");
    fs::create_dir_all(&cycle_dir).expect("create cycle dir");
    fs::create_dir_all(&depth_dir).expect("create depth dir");

    fs::write(cycle_dir.join("a.md"), "# A\n!include b.md\n").expect("write cycle a");
    fs::write(cycle_dir.join("b.md"), "# B\n!include a.md\n").expect("write cycle b");
    let cycle_root = root.join("cycle-root.md");
    fs::write(&cycle_root, "# Root\n!include cycle/a.md\n").expect("write cycle root");
    let cycle_response = compile(CompileRequest {
        text: fs::read_to_string(&cycle_root).expect("read cycle root"),
        file_path: Some(path_to_string(&cycle_root)),
    });

    let cycle_diagnostic = cycle_response
        .diagnostics
        .iter()
        .find(|diagnostic| diagnostic.message == "Circular include detected.")
        .expect("circular include diagnostic");
    assert_eq!(cycle_diagnostic.severity, "error");
    assert_eq!(
        cycle_diagnostic.source_file.as_deref(),
        Some(path_to_string(&cycle_dir.join("b.md")).as_str())
    );
    assert_eq!(cycle_diagnostic.line, Some(2));
    assert_eq!(cycle_diagnostic.column, Some(10));
    assert_eq!(cycle_diagnostic.end_line, Some(2));
    assert_eq!(cycle_diagnostic.end_column, Some(14));
    assert!(cycle_diagnostic
        .suggestion
        .as_deref()
        .is_some_and(|suggestion| suggestion.contains("Remove the cycle")));
    assert!(cycle_diagnostic
        .related
        .iter()
        .any(|related| related.contains("Include target:")));
    assert!(cycle_response
        .include_graph
        .iter()
        .any(|edge| edge.depth == 1 && edge.child.ends_with("cycle/a.md")));
    assert!(cycle_response
        .include_graph
        .iter()
        .any(|edge| edge.depth == 2 && edge.child.ends_with("cycle/b.md")));

    for index in 0..18 {
        let next = index + 1;
        let body = if index < 17 {
            format!("# Depth {index}\n!include include-{next:02}.md\n")
        } else {
            format!("# Depth {index}\n")
        };
        fs::write(depth_dir.join(format!("include-{index:02}.md")), body)
            .expect("write depth include");
    }
    let depth_root = root.join("depth-root.md");
    fs::write(&depth_root, "# Root\n!include depth/include-00.md\n").expect("write depth root");
    let depth_response = compile(CompileRequest {
        text: fs::read_to_string(&depth_root).expect("read depth root"),
        file_path: Some(path_to_string(&depth_root)),
    });

    let depth_diagnostic = depth_response
        .diagnostics
        .iter()
        .find(|diagnostic| diagnostic.message == "Maximum include depth exceeded.")
        .expect("maximum include depth diagnostic");
    assert_eq!(depth_diagnostic.severity, "error");
    assert!(depth_diagnostic
        .suggestion
        .as_deref()
        .is_some_and(|suggestion| suggestion.contains("Reduce nested include directives")));
    assert!(depth_response
        .include_graph
        .iter()
        .any(|edge| edge.depth == 17));
    assert!(!depth_response.compiled_markdown.contains("Depth 17"));

    fs::remove_dir_all(root).expect("clean include guard test dir");
}

#[test]
fn compiler_reports_unreadable_include_targets_with_context() {
    let unique = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .expect("system time should be after epoch")
        .as_nanos();
    let root = std::env::temp_dir().join(format!("neditor-unreadable-include-{unique}"));
    let include_dir = root.join("chapters").join("directory.md");
    fs::create_dir_all(&include_dir).expect("create directory include target");
    let root_doc = root.join("root.md");
    fs::write(&root_doc, "# Root\n!include chapters/directory.md\n")
        .expect("write unreadable include root");

    let response = compile(CompileRequest {
        text: fs::read_to_string(&root_doc).expect("read unreadable include root"),
        file_path: Some(path_to_string(&root_doc)),
    });

    let diagnostic = response
        .diagnostics
        .iter()
        .find(|diagnostic| {
            diagnostic
                .message
                .starts_with("Unable to read include file:")
        })
        .expect("unreadable include diagnostic");
    assert_eq!(diagnostic.severity, "error");
    assert_eq!(diagnostic.line, Some(2));
    assert_eq!(diagnostic.column, Some(10));
    assert_eq!(diagnostic.end_line, Some(2));
    assert_eq!(diagnostic.end_column, Some(31));
    assert_eq!(
        diagnostic.source_file.as_deref(),
        Some(path_to_string(&root_doc).as_str())
    );
    assert!(diagnostic
        .suggestion
        .as_deref()
        .is_some_and(|suggestion| suggestion.contains("Check file permissions")));
    assert!(diagnostic
        .related
        .iter()
        .any(|related| related == "Include target: chapters/directory.md"));
    assert!(diagnostic
        .related
        .iter()
        .any(|related| related.contains("Resolved path:")));

    fs::remove_dir_all(root).expect("clean unreadable include test dir");
}

#[test]
fn compiler_reports_broken_local_markdown_links() {
    let unique = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .expect("system time should be after epoch")
        .as_nanos();
    let root = std::env::temp_dir().join(format!("neditor-link-test-{unique}"));
    fs::create_dir_all(root.join("docs")).expect("create link test dir");
    fs::write(root.join("docs").join("existing.md"), "# Existing").expect("write linked doc");

    let response = compile(CompileRequest {
            text: "---\ntitle: Links\nstatus: approved\napprovedBy: QA\nbrand:\n  logo: docs/missing-logo.svg\n---\n# Links\nRead [existing](docs/existing.md), [missing](docs/missing.md), [section](#links), and [web](https://example.com).\n![Missing image](docs/missing.png)\n\n```md\n[example link](docs/code-missing.md)\n![Example image](docs/code-missing.png)\n```\n".to_string(),
            file_path: Some(path_to_string(&root.join("root.md"))),
        });
    let root_doc = path_to_string(&root.join("root.md"));

    let broken_link = response
        .diagnostics
        .iter()
        .find(|diagnostic| diagnostic.message.contains("Broken link path"))
        .expect("broken link diagnostic");
    assert_eq!(broken_link.line, Some(9));
    assert!(broken_link.column.is_some());
    assert!(broken_link.end_column > broken_link.column);
    assert_eq!(broken_link.source_file.as_deref(), Some(root_doc.as_str()));
    assert!(broken_link
        .related
        .iter()
        .any(|related| related.contains("docs/missing.md")));
    assert_eq!(
        response
            .diagnostics
            .iter()
            .filter(|diagnostic| diagnostic.message.contains("Broken link path"))
            .count(),
        1
    );
    assert!(!response
        .diagnostics
        .iter()
        .any(|diagnostic| diagnostic.message.contains("code-missing")));
    let broken_image = response
        .diagnostics
        .iter()
        .find(|diagnostic| diagnostic.message.contains("Broken image path"))
        .expect("broken image diagnostic");
    assert_eq!(broken_image.severity, "warning");
    assert_eq!(broken_image.line, Some(10));
    assert!(broken_image.column.is_some());
    assert!(broken_image.end_column > broken_image.column);
    assert_eq!(broken_image.source_file.as_deref(), Some(root_doc.as_str()));
    assert!(broken_image
        .suggestion
        .as_deref()
        .is_some_and(|suggestion| suggestion.contains("Create the image file")));
    assert!(broken_image
        .related
        .iter()
        .any(|related| related.contains("docs/missing.png")));
    let broken_logo = response
        .diagnostics
        .iter()
        .find(|diagnostic| diagnostic.message.contains("Broken logo path"))
        .expect("broken logo diagnostic");
    assert_eq!(broken_logo.line, Some(6));
    assert!(broken_logo.column.is_some());
    assert!(broken_logo.end_column > broken_logo.column);
    assert_eq!(broken_logo.source_file.as_deref(), Some(root_doc.as_str()));
    assert!(broken_logo
        .related
        .iter()
        .any(|related| related.contains("docs/missing-logo.svg")));
    fs::remove_dir_all(root).expect("clean link test dir");
}

#[test]
fn compiler_renders_filtered_placeholder_as_empty_for_missing_variable() {
    // Spec section 8: {{key | filter}} must render (produce output) even when the
    // variable is missing from front matter.  Without a filter the raw {{key}}
    // placeholder is kept as a visible reminder; with a filter the result is an
    // empty string so the filter syntax does not appear verbatim in output.
    let response = compile(CompileRequest {
        text: concat!(
            "---\n",
            "status: approved\n",
            "client: Acme\n",
            "---\n",
            "# Filter Render\n",
            "Missing upper: {{missing | upper}}\n",
            "Missing lower: {{missing | lower}}\n",
            "Missing trim: {{missing | trim}}\n",
            "Missing currency: {{missingNum | currency}}\n",
            "No filter: {{alsoMissing}}\n",
            "Present: {{client | title}}\n",
            "Default: {{owner | default:'Strategy' | upper}}\n",
        )
        .to_string(),
        file_path: None,
    });

    // Filtered missing variables render as empty string (no raw {{...}} in output)
    assert!(
        response.compiled_markdown.contains("Missing upper: \n"),
        "filtered missing variable must render as empty"
    );
    assert!(
        response.compiled_markdown.contains("Missing lower: \n"),
        "lowercase filter on missing must render as empty"
    );
    assert!(
        response.compiled_markdown.contains("Missing trim: \n"),
        "trim filter on missing must render as empty"
    );
    assert!(
        response.compiled_markdown.contains("Missing currency: \n"),
        "currency filter on missing must render as empty"
    );
    // Unfiltered missing variable keeps the {{key}} passthrough
    assert!(
        response
            .compiled_markdown
            .contains("No filter: {{alsoMissing}}"),
        "unfiltered missing variable must pass through as {{key}}"
    );
    // Present and default-with-filter still work
    assert!(response.compiled_markdown.contains("Present: Acme"));
    assert!(response.compiled_markdown.contains("Default: STRATEGY"));

    // Missing variable diagnostics are emitted regardless of filter presence
    let missing_msgs: Vec<_> = response
        .diagnostics
        .iter()
        .filter(|d| d.message.contains("Missing document variable"))
        .map(|d| d.message.as_str())
        .collect();
    assert!(
        missing_msgs.iter().any(|m| m.contains("missing")),
        "missing variable with filter should emit diagnostic"
    );
    assert!(
        missing_msgs.iter().any(|m| m.contains("missingNum")),
        "missing numeric variable with filter should emit diagnostic"
    );
    assert!(
        missing_msgs.iter().any(|m| m.contains("alsoMissing")),
        "unfiltered missing variable should emit diagnostic"
    );
    // owner has a default so no missing diagnostic
    assert!(
        !response
            .diagnostics
            .iter()
            .any(|d| d.message.contains("Missing document variable: owner")),
        "variable with default must not emit missing diagnostic"
    );
}

#[test]
fn preview_source_lines_follow_front_matter() {
    let text = "---\ntitle: Source Lines\nstatus: draft\n---\n# Heading\n\nBody paragraph.\n";
    let response = compile(CompileRequest {
        text: text.to_string(),
        file_path: None,
    });
    assert!(
        response
            .html
            .contains("<h1 id=\"heading\" data-source-line=\"5\" data-source-file=\"0\">"),
        "{}",
        response.html
    );
    assert!(
        response
            .html
            .contains("<p data-source-line=\"7\" data-source-file=\"0\">"),
        "{}",
        response.html
    );
}

#[test]
fn preview_source_lines_follow_includes() {
    let unique = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .expect("system time should be after epoch")
        .as_nanos();
    let root = std::env::temp_dir().join(format!("neditor-source-lines-test-{unique}"));
    let chapters = root.join("chapters");
    fs::create_dir_all(&chapters).expect("create source line chapters");
    let child = chapters.join("intro.md");
    fs::write(&child, "# Included\n\nChild body.\n").expect("write included source");
    let root_path = root.join("root.md");
    let root_text = "# Root\n\n!include chapters/intro.md\n\nAfter include.\n";
    fs::write(&root_path, root_text).expect("write source line root");

    let response = compile(CompileRequest {
        text: root_text.to_string(),
        file_path: Some(path_to_string(&root_path)),
    });

    assert!(
        response
            .html
            .contains("<h1 id=\"included\" data-source-line=\"1\" data-source-file=\"1\">"),
        "{}",
        response.html
    );
    assert!(
        response
            .html
            .contains("<p data-source-line=\"3\" data-source-file=\"1\">"),
        "{}",
        response.html
    );
    assert!(
        response
            .html
            .contains("<p data-source-line=\"5\" data-source-file=\"0\">"),
        "{}",
        response.html
    );
    fs::remove_dir_all(root).expect("clean source line test dir");
}

#[test]
fn preview_source_lines_on_tables_and_list_items() {
    let text = "- first\n- second\n\n| a | b |\n| --- | --- |\n| 1 | 2 |\n";
    let response = compile(CompileRequest {
        text: text.to_string(),
        file_path: None,
    });
    for expected in [
        "<li data-source-line=\"1\"",
        "<li data-source-line=\"2\"",
        "<thead><tr data-source-line=\"4\"",
        "<tr data-source-line=\"6\"",
    ] {
        assert!(
            response.html.contains(expected),
            "missing {expected}: {}",
            response.html
        );
    }
}

#[test]
fn preview_keeps_an_explicit_heading_id() {
    let text = "# Custom {#my-id}\n\n# Other\n";
    let response = compile(CompileRequest {
        text: text.to_string(),
        file_path: None,
    });
    assert!(
        response.html.contains("<h1 id=\"my-id\""),
        "{}",
        response.html
    );
    assert!(
        response.html.contains("<h1 id=\"other\""),
        "{}",
        response.html
    );
}

#[test]
fn dialect_gating_changes_what_is_rendered() {
    let commonmark = compile(CompileRequest {
        text: "---\ndialect: commonmark\n---\n# T\n\n!include missing.md\n\nInline $x$ math.\n\n| a | b |\n| --- | --- |\n| 1 | 2 |\n"
            .to_string(),
        file_path: None,
    });
    assert!(commonmark.html.contains("!include missing.md"));
    assert!(commonmark.html.contains("$x$"));
    assert!(!commonmark.html.contains("<table"));
    assert!(commonmark.include_graph.is_empty());

    let gfm = compile(CompileRequest {
        text: "---\ndialect: gfm\n---\n# T\n\n| a | b |\n| --- | --- |\n| 1 | 2 |\n\nVisit https://example.com now.\n"
            .to_string(),
        file_path: None,
    });
    assert!(gfm.html.contains("<table"));
    assert!(gfm
        .html
        .contains("<a href=\"https://example.com\">https://example.com</a>"));

    let unknown = compile(CompileRequest {
        text: "---\ndialect: klingon\n---\n# T\n".to_string(),
        file_path: None,
    });
    assert!(unknown
        .diagnostics
        .iter()
        .any(|diagnostic| diagnostic.message.contains("Unknown Markdown dialect")));

    let plain = compile(CompileRequest {
        text: "# T\n\nHello".to_string(),
        file_path: None,
    });
    assert!(plain.html.contains("<h1"));
    assert!(plain.html.contains("Hello"));
}

#[test]
fn wiki_links_render_from_parser_events() {
    let response = compile(CompileRequest {
        text: "# T\n\nSee [[doc-a]] and [[doc-b|the display]] and [[doc-c#Intro Section]].\n\n`[[code]]` stays code.\n".to_string(),
        file_path: None,
    });
    assert!(
        response
            .html
            .contains("<a class=\"wiki-link\" data-wiki-target=\"doc-a\" href=\"#\">[[doc-a]]</a>"),
        "{}",
        response.html
    );
    assert!(response.html.contains(
        "<a class=\"wiki-link\" data-wiki-target=\"doc-b\" href=\"#\">[[the display]]</a>"
    ));
    assert!(response
        .html
        .contains("<a class=\"wiki-link\" data-wiki-target=\"doc-c#Intro Section\" href=\"#\">doc-c › Intro Section</a>"));
    assert!(response.html.contains("<code>[[code]]</code>"));
}

#[test]
fn an_embed_expands_and_wraps_for_the_preview() {
    let dir = tempfile::TempDir::new().expect("temp dir");
    fs::write(dir.path().join("child.md"), "# Child\n\nEmbedded body.").expect("child");
    let root = dir.path().join("root.md");
    let text = "Before.\n\n![[child.md]]\n\nAfter.\n";
    fs::write(&root, text).expect("root");
    let response = compile(CompileRequest {
        text: text.to_string(),
        file_path: Some(path_to_string(&root)),
    });
    assert!(response.html.contains("Embedded body."));
    assert!(response
        .html
        .contains("<div class=\"embed\" data-source-file="));
    assert!(response.html.contains("From "));
    assert!(response.compiled_markdown.contains("Embedded body."));
}

#[test]
fn an_embed_cycle_reports_once() {
    let dir = tempfile::TempDir::new().expect("temp dir");
    fs::write(dir.path().join("a.md"), "A start.\n\n![[b.md]]\n").expect("a");
    fs::write(dir.path().join("b.md"), "B start.\n\n![[a.md]]\n").expect("b");
    let root = dir.path().join("root.md");
    let text = "![[a.md]]\n";
    fs::write(&root, text).expect("root");
    let response = compile(CompileRequest {
        text: text.to_string(),
        file_path: Some(path_to_string(&root)),
    });
    let cycles = response
        .diagnostics
        .iter()
        .filter(|diagnostic| diagnostic.message.contains("Circular embed"))
        .count();
    assert_eq!(cycles, 1, "{:?}", response.diagnostics);
}

#[test]
fn an_embed_outside_the_workspace_is_refused() {
    let dir = tempfile::TempDir::new().expect("temp dir");
    let outside = tempfile::TempDir::new().expect("outside");
    fs::write(outside.path().join("secret.md"), "secret").expect("secret");
    let root = dir.path().join("root.md");
    let text = "![[../secret.md]]\n";
    fs::write(&root, text).expect("root");
    let response = compile(CompileRequest {
        text: text.to_string(),
        file_path: Some(path_to_string(&root)),
    });
    assert!(!response.html.contains("secret"));
    assert!(response
        .diagnostics
        .iter()
        .any(|diagnostic| diagnostic.message.contains("escapes")
            || diagnostic.message.contains("Cannot resolve")));
}

#[test]
fn a_missing_wiki_target_warns_with_a_fix() {
    let response = compile(CompileRequest {
        text: "# T\n\nSee [[missing-doc]].\n\n`[[code-target]]` is code.\n".to_string(),
        file_path: None,
    });
    let missing = response
        .diagnostics
        .iter()
        .find(|diagnostic| {
            diagnostic
                .message
                .contains("Linked target not found: missing-doc")
        })
        .expect("missing target diagnostic");
    assert_eq!(
        missing.fix.as_ref().map(|fix| fix.id.as_str()),
        Some("createFile")
    );
    assert!(!response
        .diagnostics
        .iter()
        .any(|diagnostic| diagnostic.message.contains("code-target")));
}

#[test]
fn endnotes_move_footnotes_to_the_end() {
    let response = compile(CompileRequest {
        text: "---\ntitle: T\nlayout:\n  notes: endnotes\n---\n# T\n\nBody with a note[^1].\n\nMore body.\n\n[^1]: Note text.\n"
            .to_string(),
        file_path: None,
    });
    let kinds: Vec<&str> = response
        .document_ast
        .blocks
        .iter()
        .map(|block| match block {
            DocumentBlock::Heading { .. } => "heading",
            DocumentBlock::Footnotes { .. } => "footnotes",
            _ => "other",
        })
        .collect();
    let count = kinds.len();
    assert_eq!(&kinds[count - 2..], &["heading", "footnotes"]);
    assert_eq!(
        response
            .document_ast
            .blocks
            .iter()
            .filter(|block| matches!(block, DocumentBlock::Footnotes { .. }))
            .count(),
        1
    );
}

#[test]
fn footnotes_stay_in_place_by_default() {
    let response = compile(CompileRequest {
        text: "# T\n\nBody[^1].\n\n[^1]: Note text.\n".to_string(),
        file_path: None,
    });
    let kinds: Vec<&str> = response
        .document_ast
        .blocks
        .iter()
        .map(|block| match block {
            DocumentBlock::Heading { .. } => "heading",
            DocumentBlock::Footnotes { .. } => "footnotes",
            _ => "other",
        })
        .collect();
    assert_eq!(kinds.last(), Some(&"footnotes"));
    assert!(!kinds[..kinds.len() - 1].contains(&"footnotes"));
}

#[test]
fn document_fields_expand_in_the_compiled_markdown() {
    let response = compile(CompileRequest {
        text: "---\ntitle: Field Title\nauthor: Ada\n---\n# {{title}}\n\nBy {{author}}.\n"
            .to_string(),
        file_path: None,
    });
    assert!(response.compiled_markdown.contains("# Field Title"));
    assert!(response.compiled_markdown.contains("By Ada."));
}
