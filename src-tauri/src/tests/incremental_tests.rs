use super::*;
use crate::incremental::split_segments;
use crate::incremental::summary::summarise;
use std::collections::HashMap;

fn workspace(root_text: &str, child_text: &str) -> tempfile::TempDir {
    let dir = tempfile::TempDir::new().unwrap();
    fs::write(dir.path().join("root.md"), root_text).unwrap();
    fs::write(dir.path().join("child.md"), child_text).unwrap();
    dir
}

#[test]
fn the_three_include_forms_all_split() {
    for form in [
        "!include child.md",
        "{{include child.md}}",
        "<!-- include: child.md -->",
    ] {
        let root = format!("Before.\n\n{form}\n\nAfter.\n");
        let dir = workspace(&root, "Child line one.\nChild line two.\n");
        let segments = split_segments(dir.path(), &HashMap::new());
        let texts: Vec<String> = segments.iter().map(|s| s.text.clone()).collect();
        assert!(texts.iter().any(|t| t.contains("Before.")), "{form}");
        assert!(texts.iter().any(|t| t.contains("After.")), "{form}");
        assert!(
            texts.iter().any(|t| t.contains("Child line one.")),
            "{form}: {texts:?}"
        );
        // The include line itself is not part of any segment.
        assert!(!texts.iter().any(|t| t.contains("include")), "{form}");
    }
}

#[test]
fn an_overlay_wins_over_disk() {
    let dir = workspace("Root.\n\n!include child.md\n", "On disk.\n");
    let mut overlays = HashMap::new();
    overlays.insert(dir.path().join("child.md"), "Unsaved buffer.".to_string());
    let segments = split_segments(dir.path(), &overlays);
    let texts: Vec<String> = segments.iter().map(|s| s.text.clone()).collect();
    assert!(texts.iter().any(|t| t.contains("Unsaved buffer.")));
    assert!(!texts.iter().any(|t| t.contains("On disk.")));
}

#[test]
fn a_cycle_terminates() {
    let dir = tempfile::TempDir::new().unwrap();
    fs::write(dir.path().join("a.md"), "A.\n\n!include b.md\n").unwrap();
    fs::write(dir.path().join("b.md"), "B.\n\n!include a.md\n").unwrap();
    let segments = split_segments(&dir.path().join("a.md"), &HashMap::new());
    assert!(segments.iter().any(|s| s.text.contains("A.")));
    assert!(segments.iter().any(|s| s.text.contains("B.")));
}

#[test]
fn a_segment_summary_collects_its_parts() {
    let dir = tempfile::TempDir::new().unwrap();
    let path = dir.path().join("doc.md");
    fs::write(
        &path,
        "# Title {#sec:one}\n\n```calc\nrevenue = 100\ncost = 40\n```\n\nMargin {{=revenue - cost}} for {{client}}.\n\nA claim [@doe2024] with a note[^1].\n\n[^1]: The note.\n\n$$x = 1$$\n\n| a | b |\n| --- | --- |\n| 1 | 2 |\n\n[TOC]\n\nSee {@sec:one}.\n",
    )
    .unwrap();
    let segments = split_segments(&path, &HashMap::new());
    assert_eq!(segments.len(), 1);
    let summary = summarise(&segments[0]);
    assert_eq!(summary.calc_definitions.len(), 2);
    assert_eq!(
        summary.calc_definitions[0],
        (4, "revenue = 100".to_string())
    );
    assert!(summary.variables_used.contains("client"));
    assert!(summary.variables_used.contains("revenue"));
    assert!(summary
        .headings
        .iter()
        .any(|(_, level, text, id)| *level == 1
            && text == "Title"
            && id.as_deref() == Some("sec:one")));
    assert!(summary.labels.iter().any(|(_, id)| id == "sec:one"));
    assert!(summary.label_refs.contains("sec:one"));
    assert_eq!(summary.citations.len(), 1);
    assert_eq!(
        summary.footnotes,
        vec![("1".to_string(), "The note.".to_string())]
    );
    assert_eq!(summary.footnote_refs, vec!["1".to_string()]);
    assert_eq!(summary.equation_count, 1);
    assert_eq!(summary.tables.len(), 1);
    assert!(summary.markers.contains("[TOC]"));
    assert!(!summary.fence_open_at_end);
    assert_eq!(summary.key.unwrap().hex().len(), 64);
}

#[test]
fn an_unclosed_fence_is_reported() {
    let dir = tempfile::TempDir::new().unwrap();
    let path = dir.path().join("doc.md");
    fs::write(&path, "Text.\n\n```\nunclosed\n").unwrap();
    let segments = split_segments(&path, &HashMap::new());
    assert!(summarise(&segments[0]).fence_open_at_end);
}
