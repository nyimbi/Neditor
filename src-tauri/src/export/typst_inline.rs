//! Inline content to Typst.
//!
//! Every piece of document text goes through `typst_string`, so user text is
//! never Typst markup or code.

use std::collections::BTreeMap;

use pulldown_cmark::{Event, Parser, Tag, TagEnd};

use crate::dialect::Dialect;
use crate::document_ast::InlineNode;
use crate::export::typst_string;

/// State the inline converter needs: footnote text by key.
pub(crate) struct InlineContext<'a> {
    pub(crate) footnotes: &'a BTreeMap<String, String>,
}

impl<'a> InlineContext<'a> {
    pub(crate) fn new(footnotes: &'a BTreeMap<String, String>) -> Self {
        Self { footnotes }
    }
}

fn s(text: &str) -> String {
    format!("#S({})", typst_string(text))
}

fn math(tex: &str) -> String {
    format!(
        "#{{ set math.equation(alt: {}); mi({}) }}",
        typst_string(tex),
        typst_string(tex)
    )
}

fn footnote(key: &str, ctx: &InlineContext) -> String {
    match ctx.footnotes.get(key) {
        Some(text) => {
            let mut nested = InlineContext::new(ctx.footnotes);
            format!("#footnote[{}]", inline(text, &mut nested))
        }
        None => String::new(),
    }
}

fn link(destination: &str, body: String) -> String {
    if let Some(anchor) = destination.strip_prefix('#') {
        format!("#link(label({}))[{}]", typst_string(anchor), body)
    } else {
        format!("#link({})[{}]", typst_string(destination), body)
    }
}

/// Convert a Markdown inline string with pulldown-cmark.
pub(crate) fn inline(text: &str, ctx: &mut InlineContext) -> String {
    let events: Vec<Event> = Parser::new_ext(text, Dialect::Neditor.parser_options()).collect();
    let mut out = String::new();
    for event in &events {
        out.push_str(&event_text(event, ctx));
    }
    out
}

fn event_text(event: &Event, ctx: &mut InlineContext) -> String {
    match event {
        Event::Text(text) => s(text),
        Event::Code(text) => format!("#raw({})", typst_string(text)),
        Event::InlineHtml(html) | Event::Html(html) => html_text(html, ctx),
        Event::SoftBreak => "#\" \"".to_string(),
        Event::HardBreak => "#linebreak()".to_string(),
        Event::Rule => String::new(),
        Event::InlineMath(tex) | Event::DisplayMath(tex) => math(tex),
        Event::Start(tag) => start(tag),
        Event::End(tag) => end(tag),
        Event::FootnoteReference(key) => footnote(key, ctx),
        Event::TaskListMarker(checked) => {
            format!("#S({}) ", typst_string(if *checked { "☑" } else { "☐" }))
        }
    }
}

fn start(tag: &Tag) -> String {
    match tag {
        Tag::Strong => "#strong[".to_string(),
        Tag::Emphasis => "#emph[".to_string(),
        Tag::Strikethrough => "#strike[".to_string(),
        Tag::Link { dest_url, .. } => {
            if let Some(anchor) = dest_url.strip_prefix('#') {
                format!("#link(label({}))[", typst_string(anchor))
            } else {
                format!("#link({})[", typst_string(dest_url))
            }
        }
        Tag::Image {
            dest_url, title, ..
        } => format!(
            "#box(image({}, alt: {}))",
            typst_string(dest_url),
            typst_string(title)
        ),
        // Block events inside an inline string contribute only their text.
        _ => String::new(),
    }
}

fn end(tag: &TagEnd) -> String {
    match tag {
        TagEnd::Strong | TagEnd::Emphasis | TagEnd::Strikethrough | TagEnd::Link => "]".to_string(),
        _ => String::new(),
    }
}

fn html_text(html: &str, ctx: &mut InlineContext) -> String {
    use crate::document_ast::{
        parse_cross_reference_inline, parse_html_citation_inline,
        parse_html_footnote_reference_inline,
    };
    if let Some(citation) = parse_html_citation_inline(html) {
        return s(&citation.raw);
    }
    if let Some(reference) = parse_cross_reference_inline(html) {
        return format!(
            "#link(label({}))[{}]",
            typst_string(&reference.key),
            s(&reference.key)
        );
    }
    if let Some(footnote) = parse_html_footnote_reference_inline(html) {
        return footnote_text(&footnote.key, ctx);
    }
    s(&strip_tags(html))
}

fn footnote_text(key: &str, ctx: &InlineContext) -> String {
    footnote(key, ctx)
}

fn strip_tags(html: &str) -> String {
    let mut out = String::new();
    let mut in_tag = false;
    for ch in html.chars() {
        match ch {
            '<' => in_tag = true,
            '>' => in_tag = false,
            ch if !in_tag => out.push(ch),
            _ => {}
        }
    }
    out
}

/// Convert one parsed inline node.
pub(crate) fn inline_node(node: &InlineNode, ctx: &mut InlineContext) -> String {
    match node {
        InlineNode::Text { text } => s(text),
        InlineNode::Strong { text } => {
            let mut nested = InlineContext::new(ctx.footnotes);
            format!("#strong[{}]", inline(text, &mut nested))
        }
        InlineNode::Emphasis { text } => {
            let mut nested = InlineContext::new(ctx.footnotes);
            format!("#emph[{}]", inline(text, &mut nested))
        }
        InlineNode::Code { text } => format!("#raw({})", typst_string(text)),
        InlineNode::Link { text, url } => {
            let mut nested = InlineContext::new(ctx.footnotes);
            let body = inline(text, &mut nested);
            link(url, body)
        }
        InlineNode::Citation { raw, .. } => s(raw),
        InlineNode::CrossReference { key, raw } => {
            format!("#link(label({}))[{}]", typst_string(key), s(raw))
        }
        InlineNode::FootnoteReference { key, .. } => footnote_text(key, ctx),
        InlineNode::Math { tex, .. } => math(tex),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn with_empty<T>(f: impl FnOnce(&BTreeMap<String, String>) -> T) -> T {
        let empty = BTreeMap::new();
        f(&empty)
    }

    #[test]
    fn bold_inside_a_link_keeps_nesting() {
        let out = with_empty(|footnotes| {
            let mut ctx = InlineContext::new(footnotes);
            inline("[**bold**](https://example.com)", &mut ctx)
        });
        assert_eq!(out, "#link(\"https://example.com\")[#strong[#S(\"bold\")]]");
    }

    #[test]
    fn an_anchor_link_uses_a_label() {
        let out = with_empty(|footnotes| {
            let mut ctx = InlineContext::new(footnotes);
            inline("[see](#sec-one)", &mut ctx)
        });
        assert_eq!(out, "#link(label(\"sec-one\"))[#S(\"see\")]");
    }

    #[test]
    fn code_is_raw() {
        let empty = BTreeMap::new();
        let mut ctx = InlineContext::new(&empty);
        assert_eq!(inline("`a#b`", &mut ctx), "#raw(\"a#b\")");
    }

    #[test]
    fn math_uses_code_mode() {
        let empty = BTreeMap::new();
        let mut ctx = InlineContext::new(&empty);
        assert_eq!(
            inline("$x$", &mut ctx),
            "#{ set math.equation(alt: \"x\"); mi(\"x\") }"
        );
    }

    #[test]
    fn a_footnote_appears_at_its_reference() {
        let mut footnotes = BTreeMap::new();
        footnotes.insert("1".to_string(), "The note.".to_string());
        let mut ctx = InlineContext::new(&footnotes);
        let out = inline("Text[^1]\n\n[^1]: The note.", &mut ctx);
        assert!(out.contains("#footnote[#S(\"The note.\")]"), "{out}");
        assert!(out.starts_with("#S(\"Text\")"));
    }

    #[test]
    fn soft_and_hard_breaks() {
        let empty = BTreeMap::new();
        let mut ctx = InlineContext::new(&empty);
        assert_eq!(inline("a\nb", &mut ctx), "#S(\"a\")#\" \"#S(\"b\")");
        assert_eq!(inline("a  \nb", &mut ctx), "#S(\"a\")#linebreak()#S(\"b\")");
    }

    #[test]
    fn inline_node_conversion() {
        let empty = BTreeMap::new();
        let mut ctx = InlineContext::new(&empty);
        assert_eq!(
            inline_node(
                &InlineNode::Strong {
                    text: "bold".to_string()
                },
                &mut ctx
            ),
            "#strong[#S(\"bold\")]"
        );
        assert_eq!(
            inline_node(
                &InlineNode::Math {
                    tex: "x".to_string(),
                    display: false
                },
                &mut ctx
            ),
            "#{ set math.equation(alt: \"x\"); mi(\"x\") }"
        );
    }
}
