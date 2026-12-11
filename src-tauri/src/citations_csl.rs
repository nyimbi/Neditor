//! Convert NEditor bibliography entries into a hayagriva library.
//!
//! The parsers in `bibliography.rs` stay; this module only maps their output
//! onto hayagriva's YAML format so the CSL processor can render it.

use serde_json::{json, Map, Value};

use crate::bibliography::BibliographyEntry;

/// Types hayagriva already knows; an entry type in this set passes through.
const KNOWN_TYPES: &[&str] = &[
    "article",
    "chapter",
    "book",
    "thesis",
    "report",
    "reference",
    "web",
    "blog",
    "patent",
    "legislation",
    "misc",
];

fn field<'a>(entry: &'a BibliographyEntry, names: &[&str]) -> Option<&'a str> {
    names
        .iter()
        .find_map(|name| entry.fields.get(*name).map(String::as_str))
        .map(str::trim)
        .filter(|value| !value.is_empty())
}

/// The hayagriva entry type for an entry, lowercased.
pub(crate) fn hayagriva_type(entry: &BibliographyEntry) -> String {
    let raw = entry
        .entry_type
        .as_deref()
        .unwrap_or("")
        .trim()
        .to_ascii_lowercase();
    let mapped = match raw.as_str() {
        "article" | "article-journal" | "article-magazine" | "article-newspaper"
        | "inproceedings" | "conference" | "paper-conference" => "article",
        "inbook" | "incollection" | "chapter" => "chapter",
        "book" => "book",
        "phdthesis" | "mastersthesis" | "thesis" => "thesis",
        "techreport" | "report" => "report",
        "manual" => "reference",
        "online" | "electronic" | "webpage" => "web",
        "post" | "post-weblog" => "blog",
        "patent" => "patent",
        "legislation" => "legislation",
        "" | "misc" | "unknown" => {
            if field(entry, &["url"]).is_some() {
                "web"
            } else {
                "misc"
            }
        }
        other => {
            if KNOWN_TYPES.contains(&other) {
                return other.to_string();
            }
            "misc"
        }
    };
    mapped.to_string()
}

/// A hayagriva name list: `Family, Given` joined with ` and `.
pub(crate) fn hayagriva_author(entry: &BibliographyEntry) -> Option<String> {
    if let Ok(Value::Object(object)) = serde_json::from_str::<Value>(&entry.raw) {
        if let Some(Value::Array(authors)) = object.get("author") {
            let names: Vec<String> = authors
                .iter()
                .filter_map(|author| match author {
                    Value::Object(person) => {
                        if let Some(literal) = person.get("literal").and_then(Value::as_str) {
                            return Some(literal.to_string());
                        }
                        let family = person.get("family").and_then(Value::as_str).unwrap_or("");
                        let given = person.get("given").and_then(Value::as_str).unwrap_or("");
                        if family.is_empty() {
                            None
                        } else if given.is_empty() {
                            Some(family.to_string())
                        } else {
                            Some(format!("{family}, {given}"))
                        }
                    }
                    Value::String(name) => Some(convert_name(name)),
                    _ => None,
                })
                .collect();
            if !names.is_empty() {
                return Some(names.join(" and "));
            }
        }
    }
    let author = entry.author.as_deref()?.trim();
    if author.is_empty() {
        return None;
    }
    let names: Vec<String> = author.split(" and ").map(convert_name).collect();
    Some(names.join(" and "))
}

/// One name as `Family, Given`. A comma already separates them; a wholly
/// braced name (an organisation) stays unsplit.
fn convert_name(name: &str) -> String {
    let name = name.trim();
    if name.starts_with('{') && name.ends_with('}') && name.len() >= 2 {
        return name[1..name.len() - 1].trim().to_string();
    }
    if name.contains(',') {
        return name.to_string();
    }
    let words: Vec<&str> = name.split_whitespace().collect();
    if words.len() < 2 {
        return name.to_string();
    }
    let family = words[words.len() - 1];
    let given = words[..words.len() - 1].join(" ");
    format!("{family}, {given}")
}

fn date_of(entry: &BibliographyEntry) -> Option<String> {
    let raw = field(entry, &["issued-date", "date"])
        .map(str::to_string)
        .or_else(|| entry.issued.clone())?;
    let mut digits: Vec<String> = raw
        .split(|c: char| !c.is_ascii_digit())
        .filter(|part| !part.is_empty())
        .map(str::to_string)
        .collect();
    if digits.first().map_or(true, |year| year.len() != 4) {
        return None;
    }
    if digits.len() == 1 {
        if let Some(month) = field(entry, &["month"]) {
            if let Ok(number) = month.parse::<u32>() {
                digits.push(format!("{number:02}"));
            }
        }
    }
    let mut parts = digits.into_iter();
    let year = parts.next()?;
    let month = parts.next().map(|m| format!("{:0>2}", m));
    let day = parts.next().map(|d| format!("{:0>2}", d));
    Some(match (month, day) {
        (Some(month), Some(day)) => format!("{year}-{month}-{day}"),
        (Some(month), None) => format!("{year}-{month}"),
        _ => year,
    })
}

fn parent_of(entry: &BibliographyEntry) -> Option<Value> {
    let container = field(entry, &["journal", "booktitle", "container-title"]);
    let entry_type = hayagriva_type(entry);
    let mut parent = Map::new();
    if let Some(title) = container {
        let parent_type = match entry_type.as_str() {
            "chapter" => "anthology",
            "article" if field(entry, &["booktitle"]).is_some() => "proceedings",
            "article" => "periodical",
            _ => "anthology",
        };
        parent.insert("type".into(), json!(parent_type));
        parent.insert("title".into(), json!(title));
    } else if entry_type == "book" {
        if let Some(series) = field(entry, &["series"]) {
            parent.insert("type".into(), json!("anthology"));
            parent.insert("title".into(), json!(series));
        }
    }
    if let Some(volume) = field(entry, &["volume"]) {
        parent.insert("volume".into(), json!(volume));
    }
    if let Some(issue) = field(entry, &["number", "issue"]) {
        parent.insert("issue".into(), json!(issue));
    }
    if parent.is_empty() {
        None
    } else {
        Some(Value::Object(parent))
    }
}

fn entry_yaml(entry: &BibliographyEntry) -> Option<String> {
    let mut map = Map::new();
    map.insert("type".into(), json!(hayagriva_type(entry)));
    map.insert("title".into(), json!(entry.title));
    if let Some(author) = hayagriva_author(entry) {
        map.insert("author".into(), json!(author));
    }
    if let Some(date) = date_of(entry) {
        map.insert("date".into(), json!(date));
    }
    if let Some(parent) = parent_of(entry) {
        map.insert("parent".into(), parent);
    }
    if let Some(edition) = field(entry, &["edition"]) {
        map.insert("edition".into(), json!(edition));
    }
    if let Some(pages) = field(entry, &["pages"]) {
        map.insert("page-range".into(), json!(pages.replace("--", "-")));
    }
    if let Some(publisher) = field(entry, &["publisher", "school", "institution"]) {
        map.insert("publisher".into(), json!(publisher));
    }
    if let Some(organization) = field(entry, &["organization"]) {
        map.insert("organization".into(), json!(organization));
    }
    if let Some(location) = field(entry, &["address", "location"]) {
        map.insert("location".into(), json!(location));
    }
    let mut serial = Map::new();
    for (name, target) in [("doi", "doi"), ("isbn", "isbn"), ("issn", "issn")] {
        if let Some(value) = field(entry, &[name]) {
            serial.insert(target.into(), json!(value));
        }
    }
    if !serial.is_empty() {
        map.insert("serial-number".into(), Value::Object(serial));
    }
    if let Some(url) = field(entry, &["url"]) {
        map.insert(
            "url".into(),
            match field(entry, &["urldate"]) {
                Some(date) => json!({ "value": url, "date": date }),
                None => json!(url),
            },
        );
    }
    if let Some(language) = field(entry, &["language", "langid"]) {
        map.insert("language".into(), json!(language));
    }

    let document = json!({ entry.key.clone(): Value::Object(map) });
    serde_yaml::to_string(&document).ok()
}

/// Build a hayagriva library from entries. Entries that fail to parse are
/// returned by key instead of being dropped silently.
pub(crate) fn to_library(entries: &[BibliographyEntry]) -> (hayagriva::Library, Vec<String>) {
    let mut library = hayagriva::Library::new();
    let mut failed = Vec::new();
    for entry in entries {
        let Some(yaml) = entry_yaml(entry) else {
            failed.push(entry.key.clone());
            continue;
        };
        match hayagriva::io::from_yaml_str(&yaml) {
            Ok(parsed) => {
                for item in parsed.iter() {
                    library.push(item);
                }
            }
            Err(_) => failed.push(entry.key.clone()),
        }
    }
    (library, failed)
}

/// Fully rendered CSL output: one string per citation bracket, in document
/// order, and the bibliography entries in style order.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub(crate) struct CslRendered {
    pub citations: Vec<String>,
    pub bibliography: Vec<String>,
}

/// Whether compile options ask for the legacy formatter.
pub(crate) fn legacy_requested(options: Option<&Value>) -> bool {
    options
        .and_then(|options| options.get("citationEngine"))
        .and_then(Value::as_str)
        == Some("legacy")
}

/// Resolve a CSL style specification.
///
/// A `.csl` path inside the workspace wins, then a style installed by id
/// (handled by the caller's style list), then the archived style for a
/// canonical CSL name such as `apa` or `chicago-author-date`.
pub(crate) fn resolve_style(
    spec: &str,
    workspace: Option<&std::path::Path>,
) -> Option<hayagriva::citationberg::IndependentStyle> {
    let spec = spec.trim();
    if spec.is_empty() {
        return None;
    }
    if spec.ends_with(".csl") {
        let root = workspace?;
        let root = std::fs::canonicalize(root).ok()?;
        let given = std::path::Path::new(spec);
        let path = if given.is_absolute() {
            given.to_path_buf()
        } else {
            root.join(given)
        };
        let path = std::fs::canonicalize(path).ok()?;
        if !path.starts_with(&root) {
            return None;
        }
        let xml = std::fs::read_to_string(path).ok()?;
        return match hayagriva::citationberg::Style::from_xml(&xml) {
            Ok(hayagriva::citationberg::Style::Independent(style)) => Some(style),
            _ => None,
        };
    }
    match hayagriva::archive::ArchivedStyle::by_name(spec)?.get() {
        hayagriva::citationberg::Style::Independent(style) => Some(style),
        _ => None,
    }
}

fn to_markdown(children: &hayagriva::ElemChildren) -> String {
    use hayagriva::citationberg::{FontStyle, FontWeight};
    let mut out = String::new();
    for child in &children.0 {
        match child {
            hayagriva::ElemChild::Text(text) => {
                let mut piece = text.text.clone();
                if text.formatting.font_style == FontStyle::Italic {
                    piece = format!("*{piece}*");
                }
                if text.formatting.font_weight == FontWeight::Bold {
                    piece = format!("**{piece}**");
                }
                out.push_str(&piece);
            }
            hayagriva::ElemChild::Elem(elem) => out.push_str(&to_markdown(&elem.children)),
            hayagriva::ElemChild::Markup(markup) => out.push_str(markup),
            hayagriva::ElemChild::Link { text, url } => {
                out.push_str(&format!("[{}]({url})", text.text));
            }
            hayagriva::ElemChild::Transparent { .. } => {}
        }
    }
    out
}

/// Render citations and the bibliography with a CSL style.
pub(crate) fn render_csl(
    library: &hayagriva::Library,
    references: &[crate::bibliography::CitationReference],
    style: &hayagriva::citationberg::IndependentStyle,
) -> CslRendered {
    use hayagriva::citationberg::taxonomy::Locator;
    use hayagriva::{BibliographyDriver, BibliographyRequest, CitationItem, CitationRequest};
    use hayagriva::{LocatorPayload, SpecificLocator};

    let entries: std::collections::HashMap<&str, &hayagriva::Entry> =
        library.iter().map(|entry| (entry.key(), entry)).collect();
    let locales = hayagriva::archive::locales();
    let mut driver = BibliographyDriver::new();

    // References from one bracket share its line and raw content.
    let mut start = 0usize;
    for end in 1..=references.len() {
        let boundary = end == references.len()
            || references[end].line != references[end - 1].line
            || references[end].raw != references[end - 1].raw;
        if !boundary {
            continue;
        }
        let bracket = &references[start..end];
        start = end;
        let mut items = Vec::new();
        for reference in bracket {
            let Some(entry) = entries.get(reference.key.as_str()) else {
                continue;
            };
            let mut item = CitationItem::with_entry(*entry);
            if let Some(locator) = reference.locator.as_deref() {
                item.locator = Some(SpecificLocator(
                    Locator::Custom,
                    LocatorPayload::Str(locator),
                ));
            }
            items.push(item);
        }
        if !items.is_empty() {
            driver.citation(CitationRequest::from_items(items, style, &locales));
        }
    }

    let rendered = driver.finish(BibliographyRequest::new(
        style,
        Some(hayagriva::citationberg::LocaleCode::en_us()),
        &locales,
    ));
    CslRendered {
        citations: rendered
            .citations
            .iter()
            .map(|citation| to_markdown(&citation.citation))
            .collect(),
        bibliography: rendered
            .bibliography
            .map(|bibliography| {
                bibliography
                    .items
                    .iter()
                    .map(|item| to_markdown(&item.content))
                    .collect()
            })
            .unwrap_or_default(),
    }
}

/// Replace each `[@...]` bracket outside code with the next rendered
/// citation. A bracket with no rendered citation is left as written and
/// reported.
pub(crate) fn apply_citations(markdown: &str, citations: &[String]) -> (String, Vec<String>) {
    let mut rendered = citations.iter();
    let mut missing = Vec::new();
    let mut out = String::new();
    let mut fence: Option<String> = None;
    for line in markdown.lines() {
        if let Some(marker) = &fence {
            out.push_str(line);
            out.push('\n');
            if line.trim_start().starts_with(marker.as_str()) {
                fence = None;
            }
            continue;
        }
        if let Some(marker) = crate::compiler_support::fenced_code_marker(line) {
            fence = Some(marker);
            out.push_str(line);
            out.push('\n');
            continue;
        }
        out.push_str(&replace_bracket_citations(
            line,
            &mut rendered,
            &mut missing,
        ));
        out.push('\n');
    }
    if !markdown.ends_with('\n') {
        out.pop();
    }
    (out, missing)
}

fn replace_bracket_citations(
    line: &str,
    rendered: &mut std::slice::Iter<'_, String>,
    missing: &mut Vec<String>,
) -> String {
    let mut out = String::new();
    let mut rest = line;
    while let Some(open) = rest.find('[') {
        out.push_str(&rest[..open]);
        let after = &rest[open + 1..];
        let Some(close) = after.find(']') else {
            out.push_str(&rest[open..]);
            return out;
        };
        let inside = &after[..close];
        let bracket = &rest[open..open + close + 2];
        if inside.contains('@') {
            match rendered.next() {
                Some(citation) if !citation.is_empty() => out.push_str(citation),
                _ => {
                    missing.push(bracket.to_string());
                    out.push_str(bracket);
                }
            }
        } else {
            out.push_str(bracket);
        }
        rest = &after[close + 1..];
    }
    out.push_str(rest);
    out
}
