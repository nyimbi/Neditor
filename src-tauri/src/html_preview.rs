use crate::{escape_html, SourceMapEntry};
use pulldown_cmark::{
    html, BlockQuoteKind, CodeBlockKind, CowStr, Event, HeadingLevel, Options, Parser, Tag, TagEnd,
};
use std::{collections::BTreeMap, collections::HashMap};

/// The source files behind the generated Markdown, for `data-source-file`.
pub(crate) struct SourceContext<'a> {
    pub map: &'a [SourceMapEntry],
    pub files: &'a [String],
}

impl SourceContext<'_> {
    /// Attributes for a generated line, or an empty string when it cannot be mapped.
    pub(crate) fn attributes_for_line(&self, generated_line: usize) -> String {
        let index = match self
            .map
            .binary_search_by_key(&generated_line, |entry| entry.generated_line)
        {
            Ok(index) => index,
            Err(0) => return String::new(),
            Err(index) => index - 1,
        };
        let entry = &self.map[index];
        let file = self
            .files
            .iter()
            .position(|path| path == &entry.source_file)
            .unwrap_or(0);
        format!(
            " data-source-line=\"{}\" data-source-file=\"{}\"",
            entry.source_line, file
        )
    }

    /// Attributes for the generated line holding `offset`, or an empty string.
    fn attributes(&self, offset: usize, line_starts: &[usize]) -> String {
        let generated_line = line_starts.partition_point(|start| *start <= offset).max(1);
        self.attributes_for_line(generated_line)
    }
}

fn line_starts(markdown: &str) -> Vec<usize> {
    let mut starts = vec![0usize];
    for (index, byte) in markdown.bytes().enumerate() {
        if byte == b'\n' {
            starts.push(index + 1);
        }
    }
    starts
}

fn heading_start(
    level: HeadingLevel,
    id: Option<CowStr<'_>>,
    classes: &[CowStr<'_>],
    attrs: &[(CowStr<'_>, Option<CowStr<'_>>)],
    attributes: &str,
) -> String {
    let mut output = format!("<{level}");
    if let Some(id) = id {
        output.push_str(&format!(" id=\"{}\"", escape_html(&id)));
    }
    let mut classes = classes.iter();
    if let Some(class) = classes.next() {
        output.push_str(" class=\"");
        output.push_str(&escape_html(class));
        for class in classes {
            output.push(' ');
            output.push_str(&escape_html(class));
        }
        output.push('"');
    }
    for (name, value) in attrs {
        output.push(' ');
        output.push_str(&escape_html(name));
        match value {
            Some(value) => {
                output.push_str("=\"");
                output.push_str(&escape_html(value));
                output.push('"');
            }
            None => output.push_str("=\"\""),
        }
    }
    output.push_str(attributes);
    output.push('>');
    output
}

pub(crate) fn markdown_to_html(
    markdown: &str,
    heading_anchors: &[&str],
    glossary: &BTreeMap<String, String>,
    source: &SourceContext,
    dialect: crate::dialect::Dialect,
) -> String {
    let options = dialect.parser_options();
    let starts = line_starts(markdown);
    let mut heading_index = 0usize;
    let mut footnote_numbers: HashMap<String, usize> = HashMap::new();
    let mut events: Vec<Event> = Vec::new();
    // Some(true): a bracketed wiki link is open; Some(false): a hash wiki
    // link already wrote its whole anchor, so its text is skipped.
    let mut wiki_link: Option<bool> = None;
    for (event, range) in Parser::new_ext(markdown, options).into_offset_iter() {
        let attributes = || source.attributes(range.start, &starts);
        match event {
            Event::Start(Tag::Link {
                link_type: pulldown_cmark::LinkType::WikiLink { .. },
                dest_url,
                ..
            }) => {
                let target = dest_url.to_string();
                match target.split_once('#') {
                    Some((document, heading)) => {
                        wiki_link = Some(false);
                        events.push(Event::Html(
                            format!(
                                "<a class=\"wiki-link\" data-wiki-target=\"{}\" href=\"#\">{} › {}</a>",
                                escape_html(&target),
                                escape_html(document),
                                escape_html(heading)
                            )
                            .into(),
                        ));
                    }
                    None => {
                        wiki_link = Some(true);
                        events.push(Event::Html(
                            format!(
                                "<a class=\"wiki-link\" data-wiki-target=\"{}\" href=\"#\">[[",
                                escape_html(&target)
                            )
                            .into(),
                        ));
                    }
                }
            }
            Event::End(TagEnd::Link) => match wiki_link.take() {
                Some(true) => events.push(Event::Html("]]</a>".into())),
                Some(false) => {}
                None => events.push(Event::End(TagEnd::Link)),
            },
            Event::Text(text) if wiki_link == Some(false) => {
                let _ = text;
            }
            Event::Start(tag) => {
                // With nothing to inject, keep pulldown-cmark's own rendering
                // (and its whitespace) exactly.
                if attributes().is_empty() {
                    let passthrough = match &tag {
                        Tag::Paragraph
                        | Tag::Item
                        | Tag::Table(_)
                        | Tag::TableHead
                        | Tag::TableRow
                        | Tag::BlockQuote(_)
                        | Tag::CodeBlock(_) => true,
                        Tag::Heading {
                            id, classes, attrs, ..
                        } => {
                            id.is_none()
                                && classes.is_empty()
                                && attrs.is_empty()
                                && heading_anchors.get(heading_index).is_none()
                        }
                        _ => false,
                    };
                    if passthrough {
                        events.push(Event::Start(tag));
                        continue;
                    }
                }
                let opening = match tag {
                    Tag::Paragraph => Some(format!("<p{}>", attributes())),
                    Tag::Heading {
                        level,
                        id,
                        classes,
                        attrs,
                    } => {
                        let id = id.or_else(|| {
                            heading_anchors
                                .get(heading_index)
                                .map(|anchor| CowStr::from(anchor.to_string()))
                        });
                        heading_index += 1;
                        Some(heading_start(level, id, &classes, &attrs, &attributes()))
                    }
                    Tag::Item => Some(format!("<li{}>", attributes())),
                    Tag::BlockQuote(kind) => {
                        let class = match kind {
                            None => "",
                            Some(BlockQuoteKind::Note) => " class=\"markdown-alert-note\"",
                            Some(BlockQuoteKind::Tip) => " class=\"markdown-alert-tip\"",
                            Some(BlockQuoteKind::Important) => {
                                " class=\"markdown-alert-important\""
                            }
                            Some(BlockQuoteKind::Warning) => " class=\"markdown-alert-warning\"",
                            Some(BlockQuoteKind::Caution) => " class=\"markdown-alert-caution\"",
                        };
                        Some(format!("<blockquote{class}{}>\n", attributes()))
                    }
                    Tag::CodeBlock(info) => {
                        let class = match info {
                            CodeBlockKind::Fenced(info) => {
                                let language = info.split(' ').next().unwrap_or("");
                                if language.is_empty() {
                                    String::new()
                                } else {
                                    format!(" class=\"language-{}\"", escape_html(language))
                                }
                            }
                            CodeBlockKind::Indented => String::new(),
                        };
                        Some(format!("<pre><code{class}{}>", attributes()))
                    }
                    Tag::Table(_) => Some(format!("<table{}>", attributes())),
                    Tag::TableHead => Some(format!("<thead><tr{}>", attributes())),
                    Tag::TableRow => Some(format!("<tr{}>", attributes())),
                    Tag::FootnoteDefinition(name) => {
                        let next = footnote_numbers.len() + 1;
                        let number = *footnote_numbers.entry(name.to_string()).or_insert(next);
                        Some(format!(
                            "<div class=\"footnote-definition\" id=\"{}\"{}><sup class=\"footnote-definition-label\">{number}</sup>",
                            escape_html(&name),
                            attributes()
                        ))
                    }
                    other => {
                        events.push(Event::Start(other));
                        continue;
                    }
                };
                if let Some(opening) = opening {
                    events.push(Event::Html(opening.into()));
                }
            }
            Event::DisplayMath(text) => {
                let escaped = escape_html(&text);
                events.push(Event::Html(
                    format!(
                        "<span class=\"math-rendered math-display\" data-katex=\"{escaped}\" data-katex-display{}>",
                        attributes()
                    )
                    .into(),
                ));
                events.push(Event::Html(escaped.into()));
                events.push(Event::Html("</span>".into()));
            }
            Event::InlineMath(text) => {
                let escaped = escape_html(&text);
                events.push(Event::Html(
                    format!(
                        "<span class=\"math-rendered\" data-katex=\"{escaped}\"{}>",
                        attributes()
                    )
                    .into(),
                ));
                events.push(Event::Html(escaped.into()));
                events.push(Event::Html("</span>".into()));
            }
            other => events.push(other),
        }
    }
    let events = if dialect.autolinks() {
        autolink_events(events)
    } else {
        events
    };
    let mut html_output = String::new();
    html::push_html(&mut html_output, events.into_iter());
    if !dialect.neditor_passes() {
        return html_output;
    }
    let html_output = wrap_embeds(&html_output);
    let html_with_glossary = annotate_glossary_terms(&html_output, glossary);
    format_ai_source_blocks(&html_with_glossary)
}

/// Wrap embedded content in a read-only container with a source link.
fn wrap_embeds(html: &str) -> String {
    let mut out = String::new();
    let mut rest = html;
    loop {
        let Some(start) = rest.find("<!-- begin embed: ") else {
            out.push_str(rest);
            break;
        };
        let after = &rest[start + "<!-- begin embed: ".len()..];
        let Some(end) = after.find(" -->") else {
            out.push_str(rest);
            break;
        };
        let path = &after[..end];
        out.push_str(&rest[..start]);
        rest = &after[end + 4..];
        out.push_str(&format!(
            "<div class=\"embed\" data-source-file=\"{}\"><p class=\"embed-source\"><a href=\"#\">From {}</a></p>",
            escape_html(path),
            escape_html(path)
        ));
        let end_marker = format!("<!-- end embed: {path} -->");
        if let Some(close) = rest.find(&end_marker) {
            out.push_str(&rest[..close]);
            out.push_str("</div>");
            rest = &rest[close + end_marker.len()..];
        }
    }
    out
}

/// Turn bare `http://`, `https://` and `www.` runs outside links and code
/// into autolink events. A URL ends at whitespace or `<`; trailing
/// `.,:;!?)` characters are excluded, except a `)` that balances a `(`.
fn autolink_events(events: Vec<Event>) -> Vec<Event> {
    let mut out = Vec::new();
    let mut in_link = false;
    for event in events {
        match &event {
            Event::Start(Tag::Link { .. }) => in_link = true,
            Event::End(TagEnd::Link) => in_link = false,
            Event::Text(text) if !in_link => {
                for part in split_autolinks(text.as_ref()) {
                    out.push(part);
                }
                continue;
            }
            _ => {}
        }
        out.push(event);
    }
    out
}

fn split_autolinks(text: &str) -> Vec<Event<'static>> {
    let mut out: Vec<Event<'static>> = Vec::new();
    let mut rest = text;
    loop {
        let next = ["https://", "http://", "www."]
            .iter()
            .filter_map(|prefix| rest.find(prefix))
            .min();
        let Some(position) = next else {
            break;
        };
        let (before, candidate) = rest.split_at(position);
        if !before.is_empty() {
            out.push(Event::Text(CowStr::from(before.to_string())));
        }
        let end = candidate
            .find(|c: char| c.is_whitespace() || c == '<')
            .unwrap_or(candidate.len());
        let run = &candidate[..end];
        let mut cut = run.len();
        loop {
            let piece = &run[..cut];
            match piece.chars().last() {
                Some(')') => {
                    if piece.matches(')').count() > piece.matches('(').count() {
                        cut -= 1;
                    } else {
                        break;
                    }
                }
                Some(c) if ".,:;!?".contains(c) => cut -= 1,
                _ => break,
            }
        }
        if cut == 0 {
            out.push(Event::Text(CowStr::from(run[..1].to_string())));
            rest = &candidate[1..];
            continue;
        }
        let url = &run[..cut];
        let destination = if url.starts_with("www.") {
            format!("http://{url}")
        } else {
            url.to_string()
        };
        out.push(Event::Start(Tag::Link {
            link_type: pulldown_cmark::LinkType::Autolink,
            dest_url: CowStr::from(destination),
            title: CowStr::from(""),
            id: CowStr::from(""),
        }));
        out.push(Event::Text(CowStr::from(url.to_string())));
        out.push(Event::End(TagEnd::Link));
        rest = &candidate[cut..];
    }
    if !rest.is_empty() {
        out.push(Event::Text(CowStr::from(rest.to_string())));
    }
    out
}

/// Remove the preview-only `data-source-*` attributes from tags, never from
/// text or code content.
pub(crate) fn strip_source_attributes(html: &str) -> String {
    let mut output = String::with_capacity(html.len());
    let mut rest = html;
    while let Some(start) = rest.find('<') {
        output.push_str(&rest[..start]);
        let Some(end) = rest[start..].find('>') else {
            output.push_str(&rest[start..]);
            return output;
        };
        output.push_str(&strip_attributes_from_tag(&rest[start..start + end + 1]));
        rest = &rest[start + end + 1..];
    }
    output.push_str(rest);
    output
}

fn strip_attributes_from_tag(tag: &str) -> String {
    let mut output = tag.to_string();
    for attribute in ["data-source-line", "data-source-file"] {
        let needle = format!(" {attribute}=\"");
        while let Some(start) = output.find(&needle) {
            let value_start = start + needle.len();
            let Some(value_end) = output[value_start..].find('"') else {
                break;
            };
            output.replace_range(start..value_start + value_end + 1, "");
        }
    }
    output
}

fn annotate_glossary_terms(html: &str, glossary: &BTreeMap<String, String>) -> String {
    if glossary.is_empty() {
        return html.to_string();
    }
    let terms = glossary
        .iter()
        .filter(|(term, _)| !term.trim().is_empty())
        .map(|(term, definition)| (term.as_str(), definition.as_str()))
        .collect::<Vec<_>>();
    if terms.is_empty() {
        return html.to_string();
    }

    let mut output = String::with_capacity(html.len());
    let mut text_segment = String::new();
    let mut in_tag = false;
    for ch in html.chars() {
        if ch == '<' {
            if !text_segment.is_empty() {
                output.push_str(&annotate_glossary_text_segment(&text_segment, &terms));
                text_segment.clear();
            }
            in_tag = true;
            output.push(ch);
        } else if ch == '>' {
            in_tag = false;
            output.push(ch);
        } else if in_tag {
            output.push(ch);
        } else {
            text_segment.push(ch);
        }
    }
    if !text_segment.is_empty() {
        output.push_str(&annotate_glossary_text_segment(&text_segment, &terms));
    }
    output
}

fn annotate_glossary_text_segment(segment: &str, terms: &[(&str, &str)]) -> String {
    let mut output = String::with_capacity(segment.len());
    let mut index = 0;
    while index < segment.len() {
        if let Some((term, definition)) = terms
            .iter()
            .filter(|(term, _)| segment[index..].starts_with(*term))
            .filter(|(term, _)| glossary_term_has_boundaries(segment, index, index + term.len()))
            .max_by_key(|(term, _)| term.len())
        {
            let matched = &segment[index..index + term.len()];
            output.push_str(&format!(
                "<span class=\"glossary-term\" tabindex=\"0\" title=\"{}\" data-definition=\"{}\">{}</span>",
                escape_html(definition),
                escape_html(definition),
                matched
            ));
            index += term.len();
        } else if let Some(ch) = segment[index..].chars().next() {
            output.push(ch);
            index += ch.len_utf8();
        } else {
            break;
        }
    }
    output
}

fn glossary_term_has_boundaries(segment: &str, start: usize, end: usize) -> bool {
    let before = segment[..start].chars().next_back();
    let after = segment[end..].chars().next();
    !before.is_some_and(is_word_char) && !after.is_some_and(is_word_char)
}

fn is_word_char(ch: char) -> bool {
    ch.is_alphanumeric() || ch == '_'
}

fn format_ai_source_blocks(html: &str) -> String {
    let mut out = html.to_string();
    let aliases = [
        "language-ai-source",
        "language-ai_source",
        "language-ai-provenance",
        "language-ai_provenance",
        "language-llm-source",
        "language-llm_source",
        "language-llm-provenance",
        "language-llm_provenance",
    ];
    for alias in aliases {
        let needle = format!("<pre><code class=\"{}\"", alias);
        let mut search_from = 0usize;
        while let Some(rel) = out[search_from..].find(&needle) {
            let start = search_from + rel;
            let content_start = start + needle.len();
            let Some(open_end) = out[content_start..].find('>') else {
                break;
            };
            let content_start = content_start + open_end + 1;
            let Some(end_rel) = out[content_start..].find("</code></pre>") else {
                break;
            };
            let end = content_start + end_rel;
            let body = out[content_start..end].to_string();
            let replacement = format!(
                "<aside class=\"ai-source-block\"><div class=\"ai-source-block-header\"><span class=\"ai-source-badge\">AI source</span><span class=\"ai-source-sub\">Provenance metadata (review only)</span></div><pre class=\"ai-source-block-body\"><code>{}</code></pre></aside>",
                body
            );
            out.replace_range(start..end + "</code></pre>".len(), &replacement);
            search_from = start + replacement.len();
        }
    }
    out
}
