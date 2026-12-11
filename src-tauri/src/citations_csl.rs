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
