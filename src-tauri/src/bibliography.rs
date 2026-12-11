use crate::{
    compiler_support::{collect_fence_bodies_with_lines, fenced_code_marker},
    diagnostics::{diag, with_range, DocumentDiagnostic},
    escape_html, path_to_string,
};
use serde::Serialize;
use serde_json::Value;
use std::{
    collections::{BTreeMap, BTreeSet, HashMap, HashSet},
    fs,
    path::{Path, PathBuf},
};

#[derive(Debug, Clone, Serialize)]
pub(crate) struct BibliographyEntry {
    pub(crate) key: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) entry_type: Option<String>,
    pub(crate) title: String,
    pub(crate) author: Option<String>,
    pub(crate) issued: Option<String>,
    #[serde(skip_serializing_if = "BTreeMap::is_empty")]
    pub(crate) fields: BTreeMap<String, String>,
    pub(crate) raw: String,
    pub(crate) source_file: Option<String>,
    pub(crate) line: Option<usize>,
    pub(crate) column: Option<usize>,
    pub(crate) end_column: Option<usize>,
}

#[derive(Debug, Clone, Serialize)]
pub(crate) struct CitationReference {
    pub(crate) key: String,
    pub(crate) locator: Option<String>,
    pub(crate) raw: String,
    pub(crate) line: usize,
    pub(crate) column: usize,
    pub(crate) end_column: usize,
}

pub(crate) fn collect_bibliography(
    text: &str,
    metadata: &Value,
    root_path: Option<&Path>,
    source_text: Option<&str>,
    root_file: Option<&str>,
    diagnostics: &mut Vec<DocumentDiagnostic>,
) -> Vec<BibliographyEntry> {
    let mut sources = collect_fence_bodies_with_lines(text, "bibtex")
        .into_iter()
        .map(|(line, body)| BibliographySource {
            body,
            source_file: None,
            start_line: line + 1,
        })
        .collect::<Vec<_>>();
    sources.extend(
        collect_fence_bodies_with_lines(text, "hayagriva")
            .into_iter()
            .map(|(line, body)| BibliographySource {
                body,
                source_file: None,
                start_line: line + 1,
            }),
    );
    sources.extend(
        collect_fence_bodies_with_lines(text, "bibliography")
            .into_iter()
            .map(|(line, body)| BibliographySource {
                body,
                source_file: None,
                start_line: line + 1,
            }),
    );
    for path in bibliography_source_paths(metadata) {
        let base = root_path
            .and_then(Path::parent)
            .map(Path::to_path_buf)
            .unwrap_or_else(|| PathBuf::from("."));
        let bibliography_path = base.join(path);
        match fs::read_to_string(&bibliography_path) {
            Ok(contents) => sources.push(BibliographySource {
                body: contents,
                source_file: Some(path_to_string(&bibliography_path)),
                start_line: 1,
            }),
            Err(err) => diagnostics.push(missing_bibliography_file_diagnostic(
                path,
                &bibliography_path,
                &err,
                source_text,
                root_file,
            )),
        }
    }

    sources
        .into_iter()
        .flat_map(|source| {
            parse_bibliography_source_with_origin(
                &source.body,
                source.source_file.as_deref(),
                source.start_line,
            )
        })
        .collect()
}

fn missing_bibliography_file_diagnostic(
    requested_path: &str,
    resolved_path: &Path,
    err: &std::io::Error,
    source_text: Option<&str>,
    root_file: Option<&str>,
) -> DocumentDiagnostic {
    let mut diagnostic = diag(
        "error",
        format!(
            "Missing bibliography file {}: {err}",
            resolved_path.display()
        ),
        root_file
            .map(ToString::to_string)
            .or_else(|| Some(path_to_string(resolved_path))),
        None,
        Some("Create the bibliography file or update front matter bibliography paths."),
    );
    diagnostic
        .related
        .push(format!("bibliography_path: {requested_path}"));
    diagnostic
        .related
        .push(format!("resolved_path: {}", resolved_path.display()));
    if let Some((line, column, end_column)) =
        source_text.and_then(|text| front_matter_value_range(text, requested_path))
    {
        diagnostic.line = Some(line);
        diagnostic = with_range(diagnostic, column, Some(line), end_column);
    }
    diagnostic
}

fn front_matter_value_range(text: &str, value: &str) -> Option<(usize, usize, usize)> {
    if value.is_empty() || !text.starts_with("---\n") {
        return None;
    }
    for (line_index, line) in text.lines().enumerate().skip(1) {
        if line.trim() == "---" {
            break;
        }
        if let Some(column_index) = line.find(value) {
            let column = column_index + 1;
            return Some((line_index + 1, column, column + value.len()));
        }
    }
    None
}

fn bibliography_source_paths(metadata: &Value) -> Vec<&str> {
    let mut paths = Vec::new();
    for key in [
        "bibliography",
        "bibliographies",
        "citationSources",
        "citation_sources",
    ] {
        collect_bibliography_paths(metadata.get(key), &mut paths);
    }
    paths
}

fn collect_bibliography_paths<'a>(value: Option<&'a Value>, paths: &mut Vec<&'a str>) {
    match value {
        Some(Value::String(path)) => paths.push(path),
        Some(Value::Array(values)) => {
            for value in values {
                collect_bibliography_paths(Some(value), paths);
            }
        }
        Some(Value::Object(object)) => {
            if let Some(path) = object
                .get("path")
                .or_else(|| object.get("file"))
                .and_then(Value::as_str)
            {
                paths.push(path);
            }
        }
        _ => {}
    }
}

struct BibliographySource {
    body: String,
    source_file: Option<String>,
    start_line: usize,
}

pub(crate) fn parse_bibliography_source(body: &str) -> Vec<BibliographyEntry> {
    parse_bibliography_source_with_origin(body, None, 1)
}

fn parse_bibliography_source_with_origin(
    body: &str,
    source_file: Option<&str>,
    start_line: usize,
) -> Vec<BibliographyEntry> {
    if let Ok(entries) = parse_csl_json_bibliography(body, source_file, start_line) {
        return entries;
    }
    if let Ok(entries) = parse_hayagriva_yaml_bibliography(body, source_file, start_line) {
        return entries;
    }
    let mut entries = Vec::new();
    for entry in bibtex_entry_slices(body) {
        let key = entry.raw_key.trim();
        if !key.is_empty() {
            let key_offset = entry.key_offset + leading_whitespace_len(entry.raw_key);
            let (line, column) = source_position_for_offset(body, start_line, key_offset);
            let title = bibtex_field(entry.raw, "title").unwrap_or_else(|| entry.kind.to_string());
            let fields = bibtex_fields(entry.raw);
            entries.push(BibliographyEntry {
                key: key.to_string(),
                entry_type: Some(entry.kind.to_ascii_lowercase()),
                title,
                author: bibtex_field(entry.raw, "author"),
                issued: bibtex_issued_year(entry.raw),
                fields,
                raw: entry.raw.to_string(),
                source_file: source_file.map(ToString::to_string),
                line: Some(line),
                column: Some(column),
                end_column: Some(column + key.len()),
            });
        }
    }
    entries
}

pub(crate) fn duplicate_bibliography_keys(bibliography: &[BibliographyEntry]) -> Vec<String> {
    let mut seen = HashSet::new();
    let mut duplicates = BTreeSet::new();
    for entry in bibliography {
        if !seen.insert(entry.key.as_str()) {
            duplicates.insert(entry.key.clone());
        }
    }
    duplicates.into_iter().collect()
}

struct BibtexEntrySlice<'a> {
    kind: &'a str,
    raw_key: &'a str,
    raw: &'a str,
    key_offset: usize,
}

fn bibtex_entry_slices(body: &str) -> Vec<BibtexEntrySlice<'_>> {
    let mut entries = Vec::new();
    let mut search_from = 0usize;
    while let Some(relative_at) = body[search_from..].find('@') {
        let at = search_from + relative_at;
        let mut kind_start = at + 1;
        while let Some(ch) = body[kind_start..].chars().next() {
            if !ch.is_whitespace() {
                break;
            }
            kind_start += ch.len_utf8();
        }
        let kind_end = body[kind_start..]
            .char_indices()
            .find_map(|(index, ch)| (!is_bibtex_identifier_char(ch)).then_some(kind_start + index))
            .unwrap_or(body.len());
        let kind = body[kind_start..kind_end].trim();
        if kind.is_empty() {
            search_from = at + 1;
            continue;
        }
        let mut open_index = kind_end;
        while let Some(ch) = body[open_index..].chars().next() {
            if !ch.is_whitespace() {
                break;
            }
            open_index += ch.len_utf8();
        }
        let Some(open) = body[open_index..].chars().next() else {
            break;
        };
        if !matches!(open, '{' | '(') {
            search_from = open_index + open.len_utf8();
            continue;
        }
        let content_start = open_index + open.len_utf8();
        let Some(close_index) = find_bibtex_entry_close(body, open_index, open) else {
            break;
        };
        let content = &body[content_start..close_index];
        if !matches!(
            kind.to_ascii_lowercase().as_str(),
            "comment" | "preamble" | "string"
        ) {
            if let Some(comma_index) = find_top_level_bibtex_comma(content) {
                entries.push(BibtexEntrySlice {
                    kind,
                    raw_key: &content[..comma_index],
                    raw: &content[comma_index + 1..],
                    key_offset: content_start,
                });
            }
        }
        search_from = close_index + 1;
    }
    entries
}

fn find_bibtex_entry_close(body: &str, open_index: usize, open: char) -> Option<usize> {
    let mut delimiter_depth = 0usize;
    let mut brace_depth = 0usize;
    let mut in_quote = false;
    let mut escaped = false;
    for (index, ch) in body[open_index..].char_indices() {
        let absolute_index = open_index + index;
        if in_quote {
            if escaped {
                escaped = false;
            } else if ch == '\\' {
                escaped = true;
            } else if ch == '"' {
                in_quote = false;
            }
            continue;
        }
        if ch == '"' {
            in_quote = true;
            continue;
        }
        if ch == '{' {
            brace_depth += 1;
            if open == '{' {
                delimiter_depth += 1;
            }
            continue;
        }
        if ch == '}' {
            brace_depth = brace_depth.saturating_sub(1);
            if open == '{' {
                delimiter_depth = delimiter_depth.saturating_sub(1);
                if delimiter_depth == 0 {
                    return Some(absolute_index);
                }
            }
            continue;
        }
        if open == '(' && ch == '(' {
            delimiter_depth += 1;
            continue;
        }
        if open == '(' && ch == ')' && brace_depth == 0 {
            delimiter_depth = delimiter_depth.saturating_sub(1);
            if delimiter_depth == 0 {
                return Some(absolute_index);
            }
        }
    }
    None
}

fn find_top_level_bibtex_comma(content: &str) -> Option<usize> {
    let mut brace_depth = 0usize;
    let mut in_quote = false;
    let mut escaped = false;
    for (index, ch) in content.char_indices() {
        if in_quote {
            if escaped {
                escaped = false;
            } else if ch == '\\' {
                escaped = true;
            } else if ch == '"' {
                in_quote = false;
            }
            continue;
        }
        match ch {
            '"' => in_quote = true,
            '{' => brace_depth += 1,
            '}' => brace_depth = brace_depth.saturating_sub(1),
            ',' if brace_depth == 0 => return Some(index),
            _ => {}
        }
    }
    None
}

fn parse_hayagriva_yaml_bibliography(
    body: &str,
    source_file: Option<&str>,
    start_line: usize,
) -> Result<Vec<BibliographyEntry>, serde_yaml::Error> {
    let spans = hayagriva_entry_spans(body, start_line);
    if !spans.is_empty() {
        return Ok(spans
            .into_iter()
            .map(|span| {
                let entry = serde_yaml::from_str::<Value>(&span.body).unwrap_or(Value::Null);
                BibliographyEntry {
                    key: span.key.clone(),
                    entry_type: bibliography_entry_type(&entry),
                    title: entry
                        .get("title")
                        .and_then(Value::as_str)
                        .unwrap_or(&span.key)
                        .to_string(),
                    author: yaml_author(&entry),
                    issued: yaml_issued_year(&entry),
                    fields: bibliography_fields_from_value(&entry),
                    raw: span.body,
                    source_file: source_file.map(ToString::to_string),
                    line: Some(span.line),
                    column: Some(span.column),
                    end_column: Some(span.column + span.key.len()),
                }
            })
            .collect());
    }

    let value = serde_yaml::from_str::<Value>(body)?;
    let entries = value
        .as_object()
        .into_iter()
        .flat_map(|entries| entries.iter())
        .map(|(key, entry)| {
            let title = entry
                .get("title")
                .and_then(Value::as_str)
                .unwrap_or(key)
                .to_string();
            let location = bibliography_key_location(body, key, start_line);
            BibliographyEntry {
                key: key.to_string(),
                entry_type: bibliography_entry_type(entry),
                title,
                author: yaml_author(entry),
                issued: yaml_issued_year(entry),
                fields: bibliography_fields_from_value(entry),
                raw: serde_yaml::to_string(entry).unwrap_or_default(),
                source_file: source_file.map(ToString::to_string),
                line: location.map(|location| location.0),
                column: location.map(|location| location.1),
                end_column: location.map(|location| location.1 + key.len()),
            }
        })
        .collect();
    Ok(entries)
}

fn parse_csl_json_bibliography(
    body: &str,
    source_file: Option<&str>,
    start_line: usize,
) -> Result<Vec<BibliographyEntry>, serde_json::Error> {
    let value = serde_json::from_str::<Value>(body)?;
    let mut occurrence_counts = BTreeMap::<String, usize>::new();
    let entries = csl_json_entries(&value)
        .into_iter()
        .filter_map(|entry| {
            let key = entry
                .get("id")
                .or_else(|| entry.get("citation-key"))
                .and_then(Value::as_str)?;
            let occurrence = occurrence_counts.entry(key.to_string()).or_insert(0);
            let location =
                bibliography_key_location_for_occurrence(body, key, start_line, *occurrence);
            *occurrence += 1;
            let title = entry
                .get("title")
                .and_then(Value::as_str)
                .unwrap_or(key)
                .to_string();
            Some(BibliographyEntry {
                key: key.to_string(),
                entry_type: bibliography_entry_type(entry),
                title,
                author: csl_author(entry),
                issued: csl_issued_year(entry),
                fields: bibliography_fields_from_value(entry),
                raw: entry.to_string(),
                source_file: source_file.map(ToString::to_string),
                line: location.map(|location| location.0),
                column: location.map(|location| location.1),
                end_column: location.map(|location| location.1 + key.len()),
            })
        })
        .collect();
    Ok(entries)
}

fn csl_json_entries(value: &Value) -> Vec<&Value> {
    if let Some(entries) = value.as_array() {
        return entries.iter().collect();
    }
    if let Some(object) = value.as_object() {
        for key in ["items", "references", "bibliography", "data"] {
            if let Some(entries) = object.get(key).and_then(Value::as_array) {
                return entries.iter().collect();
            }
        }
        if object.contains_key("id") || object.contains_key("citation-key") {
            return vec![value];
        }
    }
    Vec::new()
}

struct HayagrivaEntrySpan {
    key: String,
    body: String,
    line: usize,
    column: usize,
}

fn hayagriva_entry_spans(body: &str, start_line: usize) -> Vec<HayagrivaEntrySpan> {
    let mut starts = Vec::new();
    let mut byte_offset = 0usize;
    for (line_index, line) in body.lines().enumerate() {
        let trimmed = line.trim();
        if !line
            .chars()
            .next()
            .map(|ch| ch.is_whitespace())
            .unwrap_or(false)
            && !trimmed.is_empty()
            && !trimmed.starts_with('#')
            && trimmed.ends_with(':')
        {
            let key = trimmed.trim_end_matches(':').trim();
            if !key.is_empty()
                && key
                    .chars()
                    .all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '_' | '-' | ':' | '.'))
            {
                let column = line.find(key).map(|index| index + 1).unwrap_or(1);
                starts.push((byte_offset, line_index, key.to_string(), column));
            }
        }
        byte_offset += line.len()
            + if body[byte_offset + line.len()..].starts_with("\r\n") {
                2
            } else {
                1
            };
    }
    starts
        .iter()
        .enumerate()
        .map(|(index, (offset, line_index, key, column))| {
            let next_offset = starts
                .get(index + 1)
                .map(|(next_offset, _, _, _)| *next_offset)
                .unwrap_or(body.len());
            let raw = &body[*offset..next_offset];
            let body_start = raw
                .find('\n')
                .map(|newline| newline + 1)
                .unwrap_or(raw.len());
            HayagrivaEntrySpan {
                key: key.clone(),
                body: raw[body_start..].trim_end().to_string(),
                line: start_line + line_index,
                column: *column,
            }
        })
        .collect()
}

fn leading_whitespace_len(text: &str) -> usize {
    text.len() - text.trim_start().len()
}

fn source_position_for_offset(body: &str, start_line: usize, offset: usize) -> (usize, usize) {
    let mut line = start_line;
    let mut column = 1usize;
    for (index, ch) in body.char_indices() {
        if index >= offset {
            break;
        }
        if ch == '\n' {
            line += 1;
            column = 1;
        } else {
            column += 1;
        }
    }
    (line, column)
}

fn bibliography_key_location(body: &str, key: &str, start_line: usize) -> Option<(usize, usize)> {
    bibliography_key_location_for_occurrence(body, key, start_line, 0)
}

fn bibliography_key_location_for_occurrence(
    body: &str,
    key: &str,
    start_line: usize,
    occurrence: usize,
) -> Option<(usize, usize)> {
    if key.is_empty() {
        return None;
    }
    let is_ident = |ch: char| ch.is_ascii_alphanumeric() || matches!(ch, '_' | '-');
    let mut seen = 0usize;
    for (index, line) in body.lines().enumerate() {
        let mut search_from = 0usize;
        while let Some(relative_col) = line[search_from..].find(key) {
            let column_index = search_from + relative_col;
            let end_index = column_index + key.len();
            // Start boundary: char before key must not be an ident char
            let start_ok = line[..column_index]
                .chars()
                .next_back()
                .map(|c| !is_ident(c))
                .unwrap_or(true);
            // End boundary: char after key must not be an ident char
            let end_ok = line[end_index..]
                .chars()
                .next()
                .map(|c| !is_ident(c))
                .unwrap_or(true);
            if start_ok && end_ok {
                if seen == occurrence {
                    return Some((start_line + index, column_index + 1));
                }
                seen += 1;
            }
            search_from = end_index.max(search_from + 1);
        }
    }
    None
}

fn yaml_author(entry: &Value) -> Option<String> {
    entry.get("author").and_then(|author| match author {
        Value::String(value) => Some(value.clone()),
        Value::Object(author) => author_name_from_object(author),
        Value::Array(values) => {
            let names: Vec<String> = values
                .iter()
                .filter_map(|value| match value {
                    Value::String(value) => Some(value.clone()),
                    Value::Object(author) => author_name_from_object(author),
                    _ => None,
                })
                .collect();
            if names.is_empty() {
                None
            } else {
                Some(names.join(" and "))
            }
        }
        _ => None,
    })
}

fn yaml_issued_year(entry: &Value) -> Option<String> {
    ["date", "year", "issued"]
        .into_iter()
        .find_map(|field| entry.get(field))
        .and_then(year_from_value)
}

fn bibtex_field(raw: &str, field: &str) -> Option<String> {
    let field_start = find_bibtex_field(raw, field)?;
    let after_field = field_start + field.len();
    let equals_offset = raw[after_field..].find('=')? + after_field;
    let value_start = raw[equals_offset + 1..]
        .char_indices()
        .find(|(_, ch)| !ch.is_whitespace())
        .map(|(index, _)| equals_offset + 1 + index)?;
    let value = parse_bibtex_value(&raw[value_start..]);
    Some(clean_bibliography_value(&value)).filter(|value| !value.is_empty())
}

fn bibtex_fields(raw: &str) -> BTreeMap<String, String> {
    let mut fields = BTreeMap::new();
    let mut index = 0usize;
    while index < raw.len() {
        let Some((field_start, field_ch)) = raw[index..]
            .char_indices()
            .find(|(_, ch)| is_bibtex_identifier_char(*ch))
        else {
            break;
        };
        let field_start = index + field_start;
        let field_end = raw[field_start..]
            .char_indices()
            .find_map(|(offset, ch)| {
                (!is_bibtex_identifier_char(ch)).then_some(field_start + offset)
            })
            .unwrap_or(raw.len());
        let field = raw[field_start..field_end].trim().to_ascii_lowercase();
        if field.is_empty() {
            index = field_start + field_ch.len_utf8();
            continue;
        }
        let after_field = &raw[field_end..];
        let Some((equals_offset, _)) = after_field.char_indices().find(|(_, ch)| *ch == '=') else {
            index = field_end;
            continue;
        };
        if after_field[..equals_offset]
            .chars()
            .any(|ch| !ch.is_whitespace())
        {
            index = field_end;
            continue;
        }
        let equals_index = field_end + equals_offset;
        let Some((value_offset, _)) = raw[equals_index + 1..]
            .char_indices()
            .find(|(_, ch)| !ch.is_whitespace())
        else {
            break;
        };
        let value_start = equals_index + 1 + value_offset;
        let value = parse_bibtex_value(&raw[value_start..]);
        let cleaned = clean_bibliography_value(&value);
        if !cleaned.is_empty() {
            fields.insert(field, cleaned);
        }
        index = value_start + value.len().max(1);
    }
    fields
}

fn find_bibtex_field(raw: &str, field: &str) -> Option<usize> {
    for (index, _) in raw.char_indices() {
        let Some(candidate) = raw.get(index..index + field.len()) else {
            continue;
        };
        if !candidate.eq_ignore_ascii_case(field) {
            continue;
        }
        let before = raw[..index].chars().next_back();
        if before.is_some_and(is_bibtex_identifier_char) {
            continue;
        }
        let after = &raw[index + field.len()..];
        if after
            .chars()
            .find(|ch| !ch.is_whitespace())
            .is_some_and(|ch| ch == '=')
        {
            return Some(index);
        }
    }
    None
}

fn parse_bibtex_value(value: &str) -> String {
    let Some(first) = value.chars().next() else {
        return String::new();
    };
    if first == '{' {
        let mut depth = 0usize;
        let mut end = value.len();
        for (index, ch) in value.char_indices() {
            match ch {
                '{' => depth += 1,
                '}' => {
                    depth = depth.saturating_sub(1);
                    if depth == 0 {
                        end = index + ch.len_utf8();
                        break;
                    }
                }
                _ => {}
            }
        }
        return value[..end].to_string();
    }
    if first == '"' {
        let mut escaped = false;
        for (index, ch) in value.char_indices().skip(1) {
            if escaped {
                escaped = false;
                continue;
            }
            if ch == '\\' {
                escaped = true;
                continue;
            }
            if ch == '"' {
                return value[..index + ch.len_utf8()].to_string();
            }
        }
        return value.to_string();
    }
    value
        .split([',', '\n'])
        .next()
        .unwrap_or_default()
        .to_string()
}

fn is_bibtex_identifier_char(ch: char) -> bool {
    ch.is_ascii_alphanumeric() || matches!(ch, '_' | '-')
}

fn clean_bibliography_value(value: &str) -> String {
    let trimmed = value
        .trim()
        .trim_matches(&['{', '}', ',', '"'][..])
        .trim()
        .to_string();
    trimmed
        .replace("\\&", "&")
        .replace(['{', '}'], "")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

fn bibtex_issued_year(raw: &str) -> Option<String> {
    bibtex_field(raw, "year").or_else(|| {
        bibtex_field(raw, "date").and_then(|date| {
            let year = date.chars().take(4).collect::<String>();
            (year.len() == 4 && year.chars().all(|ch| ch.is_ascii_digit())).then_some(year)
        })
    })
}

fn csl_author(entry: &Value) -> Option<String> {
    csl_people(entry, "author")
}

fn csl_issued_year(entry: &Value) -> Option<String> {
    entry.get("issued").and_then(year_from_value)
}

fn bibliography_entry_type(entry: &Value) -> Option<String> {
    ["type", "genre", "entry-type", "entry_type"]
        .into_iter()
        .find_map(|key| entry.get(key).and_then(Value::as_str))
        .map(ToString::to_string)
        .filter(|value| !value.trim().is_empty())
}

fn bibliography_fields_from_value(entry: &Value) -> BTreeMap<String, String> {
    let mut fields = BTreeMap::new();
    let Some(object) = entry.as_object() else {
        return fields;
    };
    for (key, value) in object {
        if matches!(
            key.as_str(),
            "id" | "citation-key" | "title" | "author" | "issued"
        ) {
            continue;
        }
        if let Some(value) = bibliography_field_value(value) {
            fields.insert(key.to_string(), value);
        }
    }
    enrich_csl_field_aliases(entry, &mut fields);
    fields
}

fn enrich_csl_field_aliases(entry: &Value, fields: &mut BTreeMap<String, String>) {
    for (source, target) in [
        ("DOI", "doi"),
        ("URL", "url"),
        ("page", "pages"),
        ("page-first", "pages"),
        ("issue", "number"),
        ("container-title", "journal"),
        ("publisher-place", "address"),
        ("collection-title", "series"),
    ] {
        if let Some(value) = fields.get(source).cloned() {
            fields.entry(target.to_string()).or_insert(value);
        }
    }
    if let Some(editor) = csl_people(entry, "editor") {
        fields.entry("editor".to_string()).or_insert(editor);
    }
    if let Some(issued) = entry.get("issued").and_then(csl_date_value) {
        fields.entry("issued-date".to_string()).or_insert(issued);
    }
}

fn csl_people(entry: &Value, key: &str) -> Option<String> {
    let people = entry
        .get(key)
        .and_then(Value::as_array)?
        .iter()
        .filter_map(|person| {
            person
                .as_object()
                .and_then(author_name_from_object)
                .or_else(|| {
                    person
                        .get("literal")
                        .and_then(Value::as_str)
                        .or_else(|| person.get("family").and_then(Value::as_str))
                        .or_else(|| person.get("name").and_then(Value::as_str))
                        .map(ToString::to_string)
                })
        })
        .filter(|name| !name.trim().is_empty())
        .collect::<Vec<_>>();
    (!people.is_empty()).then(|| people.join(" and "))
}

fn bibliography_field_value(value: &Value) -> Option<String> {
    match value {
        Value::String(value) => Some(value.clone()).filter(|value| !value.trim().is_empty()),
        Value::Number(value) => Some(value.to_string()),
        Value::Bool(value) => Some(value.to_string()),
        Value::Array(values) => {
            let items = values
                .iter()
                .filter_map(bibliography_field_value)
                .collect::<Vec<_>>();
            (!items.is_empty()).then(|| items.join("; "))
        }
        Value::Object(object) => object
            .get("raw")
            .or_else(|| object.get("literal"))
            .or_else(|| object.get("date"))
            .and_then(bibliography_field_value)
            .or_else(|| year_from_value(value))
            .or_else(|| Some(format!("{{{} fields}}", object.len()))),
        Value::Null => None,
    }
}

fn author_name_from_object(author: &serde_json::Map<String, Value>) -> Option<String> {
    if let Some(literal) = author.get("literal").and_then(Value::as_str) {
        return Some(literal.to_string());
    }
    if let Some(name) = author.get("name").and_then(Value::as_str) {
        return Some(name.to_string());
    }
    let given = author
        .get("given")
        .and_then(Value::as_str)
        .unwrap_or("")
        .trim();
    let family = author
        .get("family")
        .and_then(Value::as_str)
        .unwrap_or("")
        .trim();
    match (given.is_empty(), family.is_empty()) {
        (false, false) => Some(format!("{given} {family}")),
        (false, true) => Some(given.to_string()),
        (true, false) => Some(family.to_string()),
        (true, true) => None,
    }
}

fn year_from_value(value: &Value) -> Option<String> {
    match value {
        Value::String(value) => first_year(value),
        Value::Number(value) => Some(value.to_string()).filter(|year| is_year(year)),
        Value::Object(object) => object
            .get("date-parts")
            .and_then(Value::as_array)
            .and_then(|date_parts| date_parts.first())
            .and_then(Value::as_array)
            .and_then(|first_date| first_date.first())
            .and_then(year_from_value)
            .or_else(|| {
                ["raw", "literal", "date", "year"]
                    .into_iter()
                    .filter_map(|key| object.get(key))
                    .find_map(year_from_value)
            }),
        _ => None,
    }
}

fn csl_date_value(value: &Value) -> Option<String> {
    match value {
        Value::String(value) => Some(value.trim().to_string()).filter(|value| !value.is_empty()),
        Value::Number(value) => Some(value.to_string()).filter(|year| is_year(year)),
        Value::Object(object) => object
            .get("date-parts")
            .and_then(Value::as_array)
            .and_then(|date_parts| date_parts.first())
            .and_then(Value::as_array)
            .map(|parts| {
                parts
                    .iter()
                    .filter_map(|part| match part {
                        Value::String(value) => Some(value.trim().to_string()),
                        Value::Number(value) => Some(value.to_string()),
                        _ => None,
                    })
                    .filter(|part| !part.is_empty())
                    .collect::<Vec<_>>()
                    .join("-")
            })
            .filter(|date| !date.is_empty())
            .or_else(|| {
                ["raw", "literal", "date", "year"]
                    .into_iter()
                    .filter_map(|key| object.get(key))
                    .find_map(csl_date_value)
            }),
        _ => None,
    }
}

fn first_year(value: &str) -> Option<String> {
    value
        .split(|ch: char| !ch.is_ascii_digit())
        .find(|part| is_year(part))
        .map(ToString::to_string)
}

fn is_year(value: &str) -> bool {
    value.len() == 4 && value.chars().all(|ch| ch.is_ascii_digit())
}

pub(crate) fn collect_citation_references(text: &str) -> Vec<CitationReference> {
    let mut citations = Vec::new();
    let mut fence_marker: Option<String> = None;
    for (index, line) in text.lines().enumerate() {
        if let Some(ref marker) = fence_marker {
            if line.trim_start().starts_with(marker.as_str()) {
                fence_marker = None;
            }
            continue;
        }
        if let Some(marker) = fenced_code_marker(line) {
            fence_marker = Some(marker);
            continue;
        }
        let mut search_from = 0usize;
        while let Some(relative_start) = line[search_from..].find('[') {
            let start = search_from + relative_start;
            let inside_start = start + 1;
            let Some(relative_end) = line[inside_start..].find(']') else {
                break;
            };
            let inside = &line[inside_start..inside_start + relative_end];
            if inside.contains('@') {
                citations.extend(citation_references_from_bracket(
                    inside,
                    index + 1,
                    inside_start + 1,
                ));
            }
            search_from = inside_start + relative_end + 1;
        }
    }
    citations
}

pub(crate) fn citation_keys_from_references(references: &[CitationReference]) -> Vec<String> {
    let mut citations = BTreeSet::new();
    for reference in references {
        citations.insert(reference.key.clone());
    }
    citations.into_iter().collect()
}

fn citation_references_from_bracket(
    text: &str,
    line: usize,
    bracket_content_column: usize,
) -> Vec<CitationReference> {
    let mut references = Vec::new();
    let mut rest = text;
    let mut consumed = 0usize;
    while let Some(index) = rest.find('@') {
        let after_at = &rest[index + 1..];
        let key = after_at
            .chars()
            .take_while(|ch| is_citation_key_char(*ch))
            .collect::<String>();
        let key_len = key.len();
        if !key.is_empty() {
            let column = bracket_content_column + consumed + index;
            let after_key = &after_at[key_len..];
            let locator_end = after_key.find('@').unwrap_or(after_key.len());
            let locator = after_key[..locator_end]
                .trim()
                .trim_start_matches([',', ';'])
                .trim()
                .trim_end_matches(';')
                .trim();
            references.push(CitationReference {
                key,
                locator: (!locator.is_empty()).then(|| locator.to_string()),
                raw: text.to_string(),
                line,
                column,
                end_column: column + key_len + 1,
            });
        }
        let advance = index + 1 + key_len;
        consumed += advance;
        rest = &rest[advance..];
    }
    references
}

fn is_citation_key_char(ch: char) -> bool {
    ch.is_ascii_alphanumeric() || matches!(ch, '_' | '-' | ':' | '.' | '/')
}

pub(crate) fn render_citations(
    markdown: &str,
    bibliography: &[BibliographyEntry],
    style: &str,
) -> String {
    let context = CitationRenderContext::new(bibliography);
    let mut lines = Vec::new();
    let mut fence_marker: Option<String> = None;
    for line in markdown.lines() {
        if let Some(ref marker) = fence_marker {
            lines.push(line.to_string());
            if line.trim_start().starts_with(marker.as_str()) {
                fence_marker = None;
            }
            continue;
        }
        if let Some(marker) = fenced_code_marker(line) {
            lines.push(line.to_string());
            fence_marker = Some(marker);
            continue;
        }
        lines.push(render_citation_line(line, &context, style));
    }
    let mut output = lines.join("\n");
    if markdown.ends_with('\n') {
        output.push('\n');
    }
    output
}

struct CitationRenderContext<'a> {
    entries: HashMap<&'a str, &'a BibliographyEntry>,
    numbers: HashMap<&'a str, usize>,
}

impl<'a> CitationRenderContext<'a> {
    fn new(bibliography: &'a [BibliographyEntry]) -> Self {
        Self {
            entries: bibliography
                .iter()
                .map(|entry| (entry.key.as_str(), entry))
                .collect(),
            numbers: bibliography
                .iter()
                .enumerate()
                .map(|(index, entry)| (entry.key.as_str(), index + 1))
                .collect(),
        }
    }
}

fn render_citation_line(line: &str, context: &CitationRenderContext<'_>, style: &str) -> String {
    let mut output = String::with_capacity(line.len());
    let mut rest = line;
    while let Some(start) = rest.find('[') {
        output.push_str(&rest[..start]);
        let after_start = &rest[start + 1..];
        let Some(end) = after_start.find(']') else {
            output.push_str(&rest[start..]);
            return output;
        };
        let inside = &after_start[..end];
        if inside.contains('@') {
            let references = citation_references_from_bracket(inside, 0, 1);
            output.push_str(&render_citation_span(&references, context, style));
        } else {
            output.push('[');
            output.push_str(inside);
            output.push(']');
        }
        rest = &after_start[end + 1..];
    }
    output.push_str(rest);
    output
}

fn render_citation_span(
    references: &[CitationReference],
    context: &CitationRenderContext<'_>,
    style: &str,
) -> String {
    if references.is_empty() {
        return String::new();
    }
    let keys = references
        .iter()
        .map(|reference| reference.key.as_str())
        .collect::<Vec<_>>()
        .join(" ");
    let label = references
        .iter()
        .map(|reference| {
            let mut label = citation_label(reference, context, style);
            if let Some(locator) = &reference.locator {
                label.push_str(", ");
                label.push_str(locator);
            }
            label
        })
        .collect::<Vec<_>>()
        .join("; ");
    let details = references
        .iter()
        .map(|reference| {
            let title = context
                .entries
                .get(reference.key.as_str())
                .map(|entry| entry.title.as_str())
                .unwrap_or("missing bibliography entry");
            match &reference.locator {
                Some(locator) => format!("@{} ({locator}): {title}", reference.key),
                None => format!("@{}: {title}", reference.key),
            }
        })
        .collect::<Vec<_>>()
        .join("; ");
    let display_label = if is_numeric_citation_style(style) {
        format!("[{label}]")
    } else {
        format!("({label})")
    };
    format!(
        "<span class=\"citation\" tabindex=\"0\" title=\"{}\" aria-label=\"Citation: {}\" data-citation-keys=\"{}\" data-citation-detail=\"{}\">{}</span>",
        escape_html(&details),
        escape_html(&details),
        escape_html(&keys),
        escape_html(&details),
        escape_html(&display_label)
    )
}

fn citation_label(
    reference: &CitationReference,
    context: &CitationRenderContext<'_>,
    style: &str,
) -> String {
    if is_numeric_citation_style(style) {
        return context
            .numbers
            .get(reference.key.as_str())
            .map(|number| number.to_string())
            .unwrap_or_else(|| reference.key.clone());
    }
    let entry = context.entries.get(reference.key.as_str()).copied();
    let Some(entry) = entry else {
        return reference.key.clone();
    };
    match style {
        "key" => format!("@{}", reference.key),
        "apa" | "chicago-author-date" => match (&entry.author, &entry.issued) {
            (Some(author), Some(year)) => format!("{} {year}", citation_author_label(author)),
            (Some(author), None) => citation_author_label(author),
            (None, Some(year)) => year.clone(),
            (None, None) => entry.title.clone(),
        },
        "harvard" => match (&entry.author, &entry.issued) {
            (Some(author), Some(year)) => format!("{}, {year}", citation_author_label(author)),
            (Some(author), None) => citation_author_label(author),
            (None, Some(year)) => year.clone(),
            (None, None) => entry.title.clone(),
        },
        "mla" => entry
            .author
            .as_deref()
            .map(citation_author_label)
            .unwrap_or_else(|| entry.title.clone()),
        "author-year" => match (&entry.author, &entry.issued) {
            (Some(author), Some(year)) => format!("{author} {year}"),
            (Some(author), None) => author.clone(),
            (None, Some(year)) => year.clone(),
            (None, None) => entry.title.clone(),
        },
        _ => entry.title.clone(),
    }
}

pub(crate) fn is_numeric_citation_style(style: &str) -> bool {
    matches!(
        style,
        "numeric"
            | "ieee"
            | "vancouver"
            | "nature"
            | "ama"
            | "elsevier-vancouver"
            | "chicago-notes"
            | "acm"
            | "acs"
    )
}

pub(crate) fn citation_author_label(author: &str) -> String {
    let authors = author
        .split(" and ")
        .map(str::trim)
        .filter(|part| !part.is_empty())
        .map(author_family_name)
        .collect::<Vec<_>>();
    match authors.as_slice() {
        [] => author.trim().to_string(),
        [single] => single.clone(),
        [first, second] => format!("{first} and {second}"),
        [first, ..] => format!("{first} et al."),
    }
}

pub(crate) fn bibliography_entry_markdown(
    index: usize,
    entry: &BibliographyEntry,
    style: &str,
) -> String {
    match style {
        "numeric" => format!("- [{}] **{}**. {}", index + 1, entry.key, entry.title),
        "ieee" => format!(
            "- [{}] **{}**. {}",
            index + 1,
            entry.key,
            ieee_reference(entry)
        ),
        "vancouver" => format!(
            "- [{}] **{}**. {}",
            index + 1,
            entry.key,
            vancouver_reference(entry)
        ),
        "nature" => format!(
            "- [{}] **{}**. {}",
            index + 1,
            entry.key,
            nature_reference(entry)
        ),
        "ama" => format!(
            "- [{}] **{}**. {}",
            index + 1,
            entry.key,
            ama_reference(entry)
        ),
        "elsevier-vancouver" => format!(
            "- [{}] **{}**. {}",
            index + 1,
            entry.key,
            elsevier_vancouver_reference(entry)
        ),
        "apa" => format!("- **{}**. {}", entry.key, apa_reference(entry)),
        "chicago-author-date" => format!(
            "- **{}**. {}",
            entry.key,
            chicago_author_date_reference(entry)
        ),
        "chicago-notes" => format!(
            "- [{}] **{}**. {}",
            index + 1,
            entry.key,
            chicago_notes_reference(entry)
        ),
        "mla" => format!("- **{}**. {}", entry.key, mla_reference(entry)),
        "harvard" => format!("- **{}**. {}", entry.key, harvard_reference(entry)),
        "acm" => format!(
            "- [{}] **{}**. {}",
            index + 1,
            entry.key,
            acm_reference(entry)
        ),
        "acs" => format!(
            "- [{}] **{}**. {}",
            index + 1,
            entry.key,
            acs_reference(entry)
        ),
        "author-year" => {
            let author_year = [entry.author.as_deref(), entry.issued.as_deref()]
                .into_iter()
                .flatten()
                .collect::<Vec<_>>()
                .join(" ");
            if author_year.is_empty() {
                format!("- **{}**. {}", entry.key, entry.title)
            } else {
                format!("- **{}**. {}. {}", entry.key, author_year, entry.title)
            }
        }
        _ => format!("- **{}**. {}", entry.key, entry.title),
    }
}

fn author_family_name(author: &str) -> String {
    let trimmed = author.trim();
    if let Some((family, _rest)) = trimmed.split_once(',') {
        let family = family.trim();
        if !family.is_empty() {
            return family.to_string();
        }
    }
    let parts = trimmed.split_whitespace().collect::<Vec<_>>();
    if parts.len() > 1 {
        parts
            .last()
            .unwrap_or(&trimmed)
            .trim_matches('.')
            .to_string()
    } else {
        trimmed.to_string()
    }
}

fn apa_reference(entry: &BibliographyEntry) -> String {
    let mut parts = Vec::new();
    match (&entry.author, &entry.issued) {
        (Some(author), Some(year)) => parts.push(format!("{} ({year}).", sentence_author(author))),
        (Some(author), None) => parts.push(sentence_author(author)),
        (None, Some(year)) => parts.push(format!("({year}).")),
        (None, None) => {}
    }
    parts.push(ensure_period(&entry.title));
    if let Some(source) = apa_publication_source(entry) {
        parts.push(ensure_period(&source));
    } else if let Some(publisher) = publisher_or_institution(entry) {
        parts.push(ensure_period(publisher));
    }
    if let Some(link) = doi_or_url_reference(entry, true) {
        parts.push(link);
    }
    parts.join(" ")
}

fn chicago_author_date_reference(entry: &BibliographyEntry) -> String {
    let mut parts = Vec::new();
    match (&entry.author, &entry.issued) {
        (Some(author), Some(year)) => parts.push(format!("{} {year}.", sentence_author(author))),
        (Some(author), None) => parts.push(sentence_author(author)),
        (None, Some(year)) => parts.push(ensure_period(year)),
        (None, None) => {}
    }
    parts.push(ensure_period(&entry.title));
    if let Some(source) = chicago_publication_source(entry) {
        parts.push(ensure_period(&source));
    } else if let Some(publisher) = publisher_or_institution(entry) {
        parts.push(ensure_period(publisher));
    }
    if let Some(link) = doi_or_url_reference(entry, true) {
        parts.push(link);
    }
    parts.join(" ")
}

fn mla_reference(entry: &BibliographyEntry) -> String {
    let mut parts = Vec::new();
    if let Some(author) = entry.author.as_deref() {
        parts.push(sentence_author(author));
    }
    if journal_or_container(entry).is_some() {
        parts.push(format!("\"{}.\"", entry.title));
    } else {
        parts.push(format!("<em>{}</em>.", entry.title));
    }
    if let Some(source) = mla_publication_source(entry) {
        parts.push(ensure_period(&source));
    } else if let Some(year) = entry.issued.as_deref() {
        parts.push(ensure_period(year));
    }
    if let Some(link) = doi_or_url_reference(entry, true) {
        parts.push(link);
    }
    parts.join(" ")
}

fn ieee_reference(entry: &BibliographyEntry) -> String {
    let mut value = String::new();
    if let Some(author) = entry.author.as_deref() {
        value.push_str(&normalize_reference_author(author));
        value.push_str(", ");
    }
    value.push('"');
    value.push_str(&entry.title);
    value.push_str(",\"");
    if let Some(source) = ieee_publication_source(entry) {
        value.push(' ');
        value.push_str(&source);
    } else if let Some(year) = entry.issued.as_deref() {
        value.push(' ');
        value.push_str(year);
    }
    value.push('.');
    value
}

fn vancouver_reference(entry: &BibliographyEntry) -> String {
    let mut parts = Vec::new();
    if let Some(author) = entry.author.as_deref() {
        parts.push(sentence_author(author));
    }
    parts.push(ensure_period(&entry.title));
    if let Some(container) = journal_or_container(entry) {
        parts.push(ensure_period(container));
    } else if let Some(publisher) = publisher_or_institution(entry) {
        parts.push(ensure_period(publisher));
    }
    if let Some(source) = year_volume_issue_pages(entry) {
        parts.push(ensure_period(&source));
    } else if let Some(year) = entry.issued.as_deref() {
        parts.push(ensure_period(year));
    }
    if let Some(link) = doi_or_url_reference(entry, false) {
        parts.push(link);
    }
    parts.join(" ")
}

fn nature_reference(entry: &BibliographyEntry) -> String {
    let mut parts = Vec::new();
    if let Some(author) = entry.author.as_deref() {
        parts.push(sentence_author(author));
    }
    parts.push(ensure_period(&entry.title));
    if let Some(container) = journal_or_container(entry) {
        let mut source = container.to_string();
        if let Some(volume) = entry_field(entry, &["volume"]) {
            source.push(' ');
            source.push_str(volume);
        }
        if let Some(pages) = entry_field(entry, &["pages", "page"]) {
            source.push_str(", ");
            source.push_str(pages);
        }
        if let Some(year) = entry.issued.as_deref() {
            source.push_str(&format!(" ({year})"));
        }
        parts.push(ensure_period(&source));
    } else if let Some(year) = entry.issued.as_deref() {
        parts.push(ensure_period(year));
    }
    if let Some(doi) = entry_field(entry, &["doi"]) {
        parts.push(format!("doi: {}", clean_doi(doi)));
    } else if let Some(url) = entry_field(entry, &["url", "URL"]) {
        parts.push(url.to_string());
    }
    parts.join(" ")
}

fn ama_reference(entry: &BibliographyEntry) -> String {
    let mut parts = Vec::new();
    if let Some(author) = entry.author.as_deref() {
        parts.push(sentence_author(author));
    }
    parts.push(ensure_period(&entry.title));
    if let Some(container) = journal_or_container(entry) {
        parts.push(ensure_period(container));
    } else if let Some(publisher) = publisher_or_institution(entry) {
        parts.push(ensure_period(publisher));
    }
    if let Some(source) = year_volume_issue_pages(entry) {
        parts.push(ensure_period(&source));
    } else if let Some(year) = entry.issued.as_deref() {
        parts.push(ensure_period(year));
    }
    if let Some(doi) = entry_field(entry, &["doi"]) {
        parts.push(format!("doi:{}", clean_doi(doi)));
    } else if let Some(url) = entry_field(entry, &["url", "URL"]) {
        parts.push(url.to_string());
    }
    parts.join(" ")
}

fn elsevier_vancouver_reference(entry: &BibliographyEntry) -> String {
    let mut parts = Vec::new();
    if let Some(author) = entry.author.as_deref() {
        parts.push(sentence_author(author));
    }
    parts.push(ensure_period(&entry.title));
    if let Some(container) = journal_or_container(entry) {
        let mut source = container.to_string();
        if let Some(year) = entry.issued.as_deref() {
            source.push_str(&format!(". {year}"));
        }
        if let Some(volume) = entry_field(entry, &["volume"]) {
            source.push(';');
            source.push_str(volume);
        }
        if let Some(issue) = entry_field(entry, &["number", "issue"]) {
            source.push('(');
            source.push_str(issue);
            source.push(')');
        }
        if let Some(pages) = entry_field(entry, &["pages", "page"]) {
            source.push(':');
            source.push_str(pages);
        }
        parts.push(ensure_period(&source));
    } else if let Some(year) = entry.issued.as_deref() {
        parts.push(ensure_period(year));
    }
    if let Some(doi) = entry_field(entry, &["doi"]) {
        parts.push(format!("doi:{}", clean_doi(doi)));
    }
    parts.join(" ")
}

fn journal_or_container(entry: &BibliographyEntry) -> Option<&str> {
    entry_field(
        entry,
        &["journal", "journaltitle", "container-title", "booktitle"],
    )
}

fn publisher_or_institution(entry: &BibliographyEntry) -> Option<&str> {
    entry_field(
        entry,
        &["publisher", "institution", "organization", "school"],
    )
}

fn apa_publication_source(entry: &BibliographyEntry) -> Option<String> {
    let container = journal_or_container(entry)?;
    let mut source = container.to_string();
    if let Some(volume) = entry_field(entry, &["volume"]) {
        source.push_str(", ");
        source.push_str(volume);
        if let Some(issue) = entry_field(entry, &["number", "issue"]) {
            source.push('(');
            source.push_str(issue);
            source.push(')');
        }
    }
    if let Some(pages) = entry_field(entry, &["pages", "page"]) {
        source.push_str(", ");
        source.push_str(pages);
    }
    Some(source)
}

fn chicago_publication_source(entry: &BibliographyEntry) -> Option<String> {
    let container = journal_or_container(entry)?;
    let mut source = container.to_string();
    if let Some(volume) = entry_field(entry, &["volume"]) {
        source.push(' ');
        source.push_str(volume);
    }
    if let Some(issue) = entry_field(entry, &["number", "issue"]) {
        source.push_str(" (");
        source.push_str(issue);
        source.push(')');
    }
    if let Some(pages) = entry_field(entry, &["pages", "page"]) {
        source.push_str(": ");
        source.push_str(pages);
    }
    Some(source)
}

fn mla_publication_source(entry: &BibliographyEntry) -> Option<String> {
    let container = journal_or_container(entry)?;
    let mut pieces = vec![format!("<em>{container}</em>")];
    if let Some(volume) = entry_field(entry, &["volume"]) {
        pieces.push(format!("vol. {volume}"));
    }
    if let Some(issue) = entry_field(entry, &["number", "issue"]) {
        pieces.push(format!("no. {issue}"));
    }
    if let Some(year) = entry.issued.as_deref() {
        pieces.push(year.to_string());
    }
    if let Some(pages) = entry_field(entry, &["pages", "page"]) {
        pieces.push(format!("pp. {pages}"));
    }
    Some(pieces.join(", "))
}

fn ieee_publication_source(entry: &BibliographyEntry) -> Option<String> {
    let container = journal_or_container(entry)?;
    let mut pieces = vec![container.to_string()];
    if let Some(volume) = entry_field(entry, &["volume"]) {
        pieces.push(format!("vol. {volume}"));
    }
    if let Some(issue) = entry_field(entry, &["number", "issue"]) {
        pieces.push(format!("no. {issue}"));
    }
    if let Some(pages) = entry_field(entry, &["pages", "page"]) {
        pieces.push(format!("pp. {pages}"));
    }
    if let Some(year) = entry.issued.as_deref() {
        pieces.push(year.to_string());
    }
    if let Some(link) = doi_or_url_reference(entry, false) {
        pieces.push(link);
    }
    Some(pieces.join(", "))
}

fn year_volume_issue_pages(entry: &BibliographyEntry) -> Option<String> {
    let mut value = String::new();
    if let Some(year) = entry.issued.as_deref() {
        value.push_str(year);
    }
    if let Some(volume) = entry_field(entry, &["volume"]) {
        if !value.is_empty() {
            value.push(';');
        }
        value.push_str(volume);
    }
    if let Some(issue) = entry_field(entry, &["number", "issue"]) {
        value.push('(');
        value.push_str(issue);
        value.push(')');
    }
    if let Some(pages) = entry_field(entry, &["pages", "page"]) {
        value.push(':');
        value.push_str(pages);
    }
    (!value.is_empty()).then_some(value)
}

fn doi_or_url_reference(entry: &BibliographyEntry, spaced_doi: bool) -> Option<String> {
    entry_field(entry, &["doi", "DOI"])
        .map(|doi| {
            if spaced_doi {
                format!("doi: {}", clean_doi(doi))
            } else {
                format!("doi:{}", clean_doi(doi))
            }
        })
        .or_else(|| entry_field(entry, &["url", "URL"]).map(ToString::to_string))
}

fn entry_field<'a>(entry: &'a BibliographyEntry, fields: &[&str]) -> Option<&'a str> {
    fields
        .iter()
        .find_map(|field| entry.fields.get(*field).map(String::as_str))
        .map(str::trim)
        .filter(|value| !value.is_empty())
}

fn clean_doi(value: &str) -> &str {
    value
        .trim()
        .trim_start_matches("https://doi.org/")
        .trim_start_matches("http://doi.org/")
        .trim_start_matches("doi:")
        .trim()
}

fn ensure_period(value: &str) -> String {
    let trimmed = value.trim();
    if trimmed.ends_with(['.', '!', '?']) {
        trimmed.to_string()
    } else {
        format!("{trimmed}.")
    }
}

fn normalize_reference_author(author: &str) -> String {
    author
        .split(" and ")
        .map(str::trim)
        .filter(|part| !part.is_empty())
        .map(str::to_string)
        .collect::<Vec<_>>()
        .join(" and ")
}

fn sentence_author(author: &str) -> String {
    let normalized = normalize_reference_author(author);
    if normalized.ends_with(['.', '!', '?']) {
        normalized
    } else {
        format!("{normalized}.")
    }
}

// ── Author-name parsing and formatting helpers ─────────────────────────────

/// Split a single author string into (family, given).
/// Handles "Family, Given" (BibTeX inverted) and "Given Family" (natural order).
fn parse_author_parts(author: &str) -> (&str, Option<&str>) {
    let trimmed = author.trim();
    if let Some(comma) = trimmed.find(',') {
        let family = trimmed[..comma].trim();
        let given = trimmed[comma + 1..].trim();
        return (family, (!given.is_empty()).then_some(given));
    }
    // "Given [Middle] Family" — last whitespace-delimited token is the family name
    if let Some(space) = trimmed.rfind(|ch: char| ch.is_whitespace()) {
        let family = trimmed[space..].trim();
        let given = trimmed[..space].trim();
        return (family, (!given.is_empty()).then_some(given));
    }
    (trimmed, None)
}

/// Convert a given-name string to period-separated initials.
/// "Michael Edward" → "M. E."   "J." → "J."
fn given_to_initials(given: &str) -> String {
    given
        .split_whitespace()
        .filter_map(|part| {
            part.trim_end_matches('.')
                .chars()
                .next()
                .map(|ch| format!("{ch}."))
        })
        .collect::<Vec<_>>()
        .join(" ")
}

/// Format an " and "-delimited author string as "Family, G. M.; Family2, G. M."
/// Used by ACS (threshold 10) and similar semicolon-separated styles.
fn format_authors_initials_semicolon(authors_str: &str, et_al_threshold: usize) -> String {
    let authors: Vec<&str> = authors_str
        .split(" and ")
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .collect();
    if authors.is_empty() {
        return authors_str.to_string();
    }
    let (display, et_al) = if authors.len() > et_al_threshold {
        (&authors[..1], true)
    } else {
        (authors.as_slice(), false)
    };
    let mut parts: Vec<String> = display
        .iter()
        .map(|a| {
            let (family, given) = parse_author_parts(a);
            match given {
                Some(g) => format!("{family}, {}", given_to_initials(g)),
                None => family.to_string(),
            }
        })
        .collect();
    if et_al {
        parts.push("et al.".to_string());
    }
    parts.join("; ")
}

/// Format an " and "-delimited author string as "Family, G. M. and Family2, G. M."
/// Used by Harvard (threshold 6).
fn format_authors_initials_and(authors_str: &str, et_al_threshold: usize) -> String {
    let authors: Vec<&str> = authors_str
        .split(" and ")
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .collect();
    if authors.is_empty() {
        return authors_str.to_string();
    }
    let (display, et_al) = if authors.len() > et_al_threshold {
        (&authors[..1], true)
    } else {
        (authors.as_slice(), false)
    };
    let parts: Vec<String> = display
        .iter()
        .map(|a| {
            let (family, given) = parse_author_parts(a);
            match given {
                Some(g) => format!("{family}, {}", given_to_initials(g)),
                None => family.to_string(),
            }
        })
        .collect();
    let result = match parts.as_slice() {
        [] => String::new(),
        [single] => single.clone(),
        [first, second] => format!("{first} and {second}"),
        _ => {
            let (last, rest) = parts.split_last().unwrap();
            format!("{}, and {last}", rest.join(", "))
        }
    };
    if et_al {
        format!("{result} et al.")
    } else {
        result
    }
}

/// Convert "Family, Given" → "Given Family" (no-op if already natural order).
fn invert_author_name(author: &str) -> String {
    let trimmed = author.trim();
    if trimmed.contains(',') {
        let (family, given) = parse_author_parts(trimmed);
        match given {
            Some(g) => format!("{g} {family}"),
            None => family.to_string(),
        }
    } else {
        trimmed.to_string()
    }
}

/// Format authors for Chicago notes: first author inverted, remaining natural order.
/// "Doe, Jane and Smith, John" → "Doe, Jane, and John Smith"
fn format_authors_chicago_notes(authors_str: &str) -> String {
    let authors: Vec<&str> = authors_str
        .split(" and ")
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .collect();
    match authors.as_slice() {
        [] => authors_str.to_string(),
        [single] => single.to_string(),
        [first, rest @ ..] => {
            let normals: Vec<String> = rest.iter().map(|a| invert_author_name(a)).collect();
            let (last, prev) = normals.split_last().unwrap();
            if prev.is_empty() {
                format!("{first}, and {last}")
            } else {
                format!("{first}, {}, and {last}", prev.join(", "))
            }
        }
    }
}

/// Format authors for ACM: all in natural order ("Given Family"), "and" before last.
/// "Doe, Jane and Smith, John" → "Jane Doe and John Smith"
fn format_authors_acm(authors_str: &str) -> String {
    let authors: Vec<&str> = authors_str
        .split(" and ")
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .collect();
    if authors.is_empty() {
        return authors_str.to_string();
    }
    let parts: Vec<String> = authors.iter().map(|a| invert_author_name(a)).collect();
    match parts.as_slice() {
        [] => String::new(),
        [single] => single.clone(),
        [first, second] => format!("{first} and {second}"),
        _ => {
            let (last, rest) = parts.split_last().unwrap();
            format!("{}, and {last}", rest.join(", "))
        }
    }
}

// ── Harvard ────────────────────────────────────────────────────────────────

fn harvard_reference(entry: &BibliographyEntry) -> String {
    let mut parts = Vec::new();
    let author_str = entry
        .author
        .as_deref()
        .map(|a| format_authors_initials_and(a, 6));
    match (&author_str, &entry.issued) {
        (Some(author), Some(year)) => parts.push(format!("{author} ({year}).")),
        (Some(author), None) => parts.push(ensure_period(author)),
        (None, Some(year)) => parts.push(format!("({year}).")),
        (None, None) => {}
    }
    parts.push(ensure_period(&entry.title));
    if let Some(source) = harvard_publication_source(entry) {
        parts.push(ensure_period(&source));
    } else if let Some(publisher) = publisher_or_institution(entry) {
        parts.push(ensure_period(publisher));
    }
    if let Some(link) = doi_or_url_reference(entry, true) {
        parts.push(link);
    }
    parts.join(" ")
}

fn harvard_publication_source(entry: &BibliographyEntry) -> Option<String> {
    let container = journal_or_container(entry)?;
    let mut source = container.to_string();
    if let Some(volume) = entry_field(entry, &["volume"]) {
        source.push_str(", ");
        source.push_str(volume);
        if let Some(issue) = entry_field(entry, &["number", "issue"]) {
            source.push('(');
            source.push_str(issue);
            source.push(')');
        }
    }
    if let Some(pages) = entry_field(entry, &["pages", "page"]) {
        source.push_str(", pp. ");
        source.push_str(pages);
    }
    Some(source)
}

// ── Chicago notes-bibliography ─────────────────────────────────────────────

fn chicago_notes_reference(entry: &BibliographyEntry) -> String {
    let mut parts = Vec::new();
    if let Some(author) = entry.author.as_deref() {
        parts.push(ensure_period(&format_authors_chicago_notes(author)));
    }
    // Article/chapter titles in double quotes; book/thesis titles plain.
    let title = if journal_or_container(entry).is_some() {
        format!("\"{}\"", entry.title)
    } else {
        entry.title.clone()
    };
    if let Some(source) = chicago_notes_publication_source(entry) {
        parts.push(format!("{title}."));
        parts.push(ensure_period(&source));
    } else {
        parts.push(ensure_period(&title));
        match (publisher_or_institution(entry), entry.issued.as_deref()) {
            (Some(publisher), Some(year)) => {
                parts.push(ensure_period(&format!("{publisher}, {year}")))
            }
            (Some(publisher), None) => parts.push(ensure_period(publisher)),
            (None, Some(year)) => parts.push(ensure_period(year)),
            (None, None) => {}
        }
    }
    if let Some(doi) = entry_field(entry, &["doi", "DOI"]) {
        parts.push(ensure_period(&format!("doi:{}", clean_doi(doi))));
    } else if let Some(url) = entry_field(entry, &["url", "URL"]) {
        parts.push(ensure_period(url));
    }
    parts.join(" ")
}

fn chicago_notes_publication_source(entry: &BibliographyEntry) -> Option<String> {
    let container = journal_or_container(entry)?;
    let mut source = container.to_string();
    if let Some(volume) = entry_field(entry, &["volume"]) {
        source.push(' ');
        source.push_str(volume);
    }
    if let Some(issue) = entry_field(entry, &["number", "issue"]) {
        source.push_str(", no. ");
        source.push_str(issue);
    }
    if let Some(year) = entry.issued.as_deref() {
        source.push_str(&format!(" ({year})"));
    }
    if let Some(pages) = entry_field(entry, &["pages", "page"]) {
        source.push_str(": ");
        source.push_str(pages);
    }
    Some(source)
}

// ── ACM ───────────────────────────────────────────────────────────────────

fn acm_reference(entry: &BibliographyEntry) -> String {
    let mut parts = Vec::new();
    if let Some(author) = entry.author.as_deref() {
        parts.push(ensure_period(&format_authors_acm(author)));
    }
    if let Some(year) = entry.issued.as_deref() {
        parts.push(format!("{year}."));
    }
    parts.push(ensure_period(&entry.title));
    if let Some(source) = acm_publication_source(entry) {
        parts.push(ensure_period(&source));
    } else if let Some(publisher) = publisher_or_institution(entry) {
        parts.push(ensure_period(publisher));
    }
    if let Some(link) = doi_or_url_reference(entry, false) {
        parts.push(link);
    }
    parts.join(" ")
}

fn acm_publication_source(entry: &BibliographyEntry) -> Option<String> {
    let container = journal_or_container(entry)?;
    let mut source = container.to_string();
    if let Some(volume) = entry_field(entry, &["volume"]) {
        source.push(' ');
        source.push_str(volume);
    }
    if let Some(issue) = entry_field(entry, &["number", "issue"]) {
        source.push_str(", ");
        source.push_str(issue);
    }
    if let Some(year) = entry.issued.as_deref() {
        source.push_str(&format!(" ({year})"));
    }
    if let Some(pages) = entry_field(entry, &["pages", "page"]) {
        source.push_str(", ");
        source.push_str(pages);
    }
    Some(source)
}

// ── ACS ───────────────────────────────────────────────────────────────────

fn acs_reference(entry: &BibliographyEntry) -> String {
    let mut parts = Vec::new();
    if let Some(author) = entry.author.as_deref() {
        // ACS: "Family, G. M.; Family2, G. M." — threshold 10 before et al.
        parts.push(format_authors_initials_semicolon(author, 10));
    }
    parts.push(ensure_period(&entry.title));
    if let Some(source) = acs_publication_source(entry) {
        parts.push(ensure_period(&source));
    } else if let Some(publisher) = publisher_or_institution(entry) {
        parts.push(ensure_period(publisher));
    }
    if let Some(link) = doi_or_url_reference(entry, false) {
        parts.push(link);
    }
    parts.join(" ")
}

fn acs_publication_source(entry: &BibliographyEntry) -> Option<String> {
    let container = journal_or_container(entry)?;
    let mut source = container.to_string();
    if let Some(year) = entry.issued.as_deref() {
        source.push(' ');
        source.push_str(year);
    }
    if let Some(volume) = entry_field(entry, &["volume"]) {
        source.push_str(", ");
        source.push_str(volume);
    }
    if let Some(pages) = entry_field(entry, &["pages", "page"]) {
        source.push_str(", ");
        source.push_str(pages);
    }
    Some(source)
}
