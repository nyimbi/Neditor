//! `word/styles.xml` from the format profile.
//!
//! Sizes are half points, spacing is in twentieths of a point, and
//! `w:line` is `round(lineHeight * 240)`.

use crate::format::{FormatProfile, StyleFormat};

fn half_points(size: f64) -> i64 {
    (size * 2.0).round() as i64
}

fn twentieths(points: f64) -> i64 {
    (points * 20.0).round() as i64
}

fn paragraph_properties(style: &StyleFormat) -> String {
    let mut properties = String::new();
    if let Some(before) = style.space_before_pt {
        properties.push_str(&format!(
            r#"<w:spacing w:before="{}"/>"#,
            twentieths(before)
        ));
    }
    if let Some(after) = style.space_after_pt {
        properties.push_str(&format!(r#"<w:spacing w:after="{}"/>"#, twentieths(after)));
    }
    if let Some(line_height) = style.line_height {
        properties.push_str(&format!(
            r#"<w:spacing w:line="{}" w:lineRule="auto"/>"#,
            (line_height * 240.0).round() as i64
        ));
    }
    if let Some(align) = &style.align {
        properties.push_str(&format!(r#"<w:jc w:val="{}"/>"#, align));
    }
    properties
}

fn run_properties(style: &StyleFormat) -> String {
    let mut properties = String::new();
    if let Some(font) = &style.font {
        properties.push_str(&format!(
            r#"<w:rFonts w:ascii="{}" w:hAnsi="{}"/>"#,
            crate::escape_xml(font),
            crate::escape_xml(font)
        ));
    }
    if let Some(size) = style.size_pt {
        properties.push_str(&format!(
            r#"<w:sz w:val="{}"/><w:szCs w:val="{}"/>"#,
            half_points(size),
            half_points(size)
        ));
    }
    if let Some(color) = &style.color {
        properties.push_str(&format!(
            r#"<w:color w:val="{}"/>"#,
            color.trim_start_matches('#')
        ));
    }
    properties
}

fn style(id: &str, kind: &str, name: &str, style: &StyleFormat) -> String {
    format!(
        r#"<w:style w:type="{kind}" w:styleId="{id}"><w:name w:val="{name}"/><w:pPr>{}</w:pPr><w:rPr>{}</w:rPr></w:style>"#,
        paragraph_properties(style),
        run_properties(style)
    )
}

/// The complete styles part for a format profile.
pub(crate) fn render_docx_styles(format: &FormatProfile) -> String {
    let styles = &format.styles;
    let mut body = String::new();
    body.push_str(&style("Normal", "paragraph", "Normal", &styles.body));
    for (level, heading) in [
        (1, &styles.h1),
        (2, &styles.h2),
        (3, &styles.h3),
        (4, &styles.h4),
        (5, &styles.h5),
        (6, &styles.h6),
    ] {
        body.push_str(&style(
            &format!("Heading{level}"),
            "paragraph",
            &format!("heading {level}"),
            heading,
        ));
    }
    body.push_str(&style("Caption", "paragraph", "caption", &styles.caption));
    body.push_str(&style("Quote", "paragraph", "Quote", &styles.quote));
    body.push_str(&style("Code", "paragraph", "Code", &styles.code));
    body.push_str(&style("TableGrid", "table", "Table Grid", &styles.table));
    body.push_str(&style(
        "FootnoteText",
        "paragraph",
        "footnote text",
        &styles.footnote,
    ));
    format!(
        r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">{body}</w:styles>"#
    )
}
