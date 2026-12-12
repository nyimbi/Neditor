//! Presentation format profile: page setup, type styles, brand and citation
//! style, resolved leaf by leaf from several layers.

use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::diagnostics::{diag, DocumentDiagnostic};

const MARGIN_WORDS: &[(&str, f64)] = &[
    ("narrow", 12.7),
    ("compact", 12.7),
    ("normal", 25.4),
    ("wide", 31.75),
];

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct FormatProfile {
    pub(crate) version: u32,
    pub(crate) name: String,
    pub(crate) page: PageFormat,
    pub(crate) styles: StylesFormat,
    pub(crate) brand: BrandFormat,
    pub(crate) citations: CitationsFormat,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct PageFormat {
    pub(crate) size: String,
    pub(crate) orientation: String,
    pub(crate) margins_mm: [f64; 4],
    pub(crate) columns: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct StyleFormat {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) font: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) size_pt: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) line_height: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) color: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) space_before_pt: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) space_after_pt: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) align: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct StylesFormat {
    pub(crate) body: StyleFormat,
    pub(crate) h1: StyleFormat,
    pub(crate) h2: StyleFormat,
    pub(crate) h3: StyleFormat,
    pub(crate) h4: StyleFormat,
    pub(crate) h5: StyleFormat,
    pub(crate) h6: StyleFormat,
    pub(crate) caption: StyleFormat,
    pub(crate) quote: StyleFormat,
    pub(crate) code: StyleFormat,
    pub(crate) table: StyleFormat,
    pub(crate) footnote: StyleFormat,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct BrandFormat {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) name: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) logo: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) primary: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) accent: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct CitationsFormat {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) csl_style: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct PartialFormatProfile {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) version: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) name: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) page: Option<PartialPageFormat>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) styles: Option<PartialStylesFormat>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) brand: Option<PartialBrandFormat>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) citations: Option<PartialCitationsFormat>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct PartialPageFormat {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) size: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) orientation: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) margins_mm: Option<Vec<f64>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) columns: Option<u32>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct PartialStylesFormat {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) body: Option<PartialStyleFormat>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) h1: Option<PartialStyleFormat>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) h2: Option<PartialStyleFormat>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) h3: Option<PartialStyleFormat>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) h4: Option<PartialStyleFormat>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) h5: Option<PartialStyleFormat>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) h6: Option<PartialStyleFormat>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) caption: Option<PartialStyleFormat>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) quote: Option<PartialStyleFormat>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) code: Option<PartialStyleFormat>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) table: Option<PartialStyleFormat>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) footnote: Option<PartialStyleFormat>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct PartialStyleFormat {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) font: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) size_pt: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) line_height: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) color: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) space_before_pt: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) space_after_pt: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) align: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct PartialBrandFormat {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) name: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) logo: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) primary: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) accent: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct PartialCitationsFormat {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) csl_style: Option<String>,
}

fn style(size: f64, line_height: f64) -> StyleFormat {
    StyleFormat {
        font: None,
        size_pt: Some(size),
        line_height: Some(line_height),
        color: None,
        space_before_pt: None,
        space_after_pt: None,
        align: None,
    }
}

/// A4 portrait, 25.4 mm margins, one column, with the documented type sizes.
pub(crate) fn default_format_profile() -> FormatProfile {
    let heading = |size: f64| style(size, 1.2);
    FormatProfile {
        version: 1,
        name: "default".to_string(),
        page: PageFormat {
            size: "A4".to_string(),
            orientation: "portrait".to_string(),
            margins_mm: [25.4, 25.4, 25.4, 25.4],
            columns: 1,
        },
        styles: StylesFormat {
            body: style(11.0, 1.4),
            h1: heading(22.0),
            h2: heading(17.0),
            h3: heading(14.0),
            h4: heading(12.0),
            h5: heading(11.0),
            h6: heading(11.0),
            caption: style(9.0, 1.2),
            quote: style(11.0, 1.4),
            code: style(9.5, 1.2),
            table: style(11.0, 1.2),
            footnote: style(9.0, 1.2),
        },
        brand: BrandFormat {
            name: None,
            logo: None,
            primary: None,
            accent: None,
        },
        citations: CitationsFormat { csl_style: None },
    }
}

fn warn(diagnostics: &mut Vec<DocumentDiagnostic>, message: String) {
    diagnostics.push(diag("warning", message, None, None, None));
}

fn is_slug(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 64
        && value
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

/// Deep-merge `layer` into `base`: objects leaf by leaf, arrays replace.
fn merge(base: &mut Value, layer: Value) {
    match (base, layer) {
        (Value::Object(base), Value::Object(layer)) => {
            for (key, value) in layer {
                match base.get_mut(&key) {
                    Some(existing) => merge(existing, value),
                    None => {
                        base.insert(key, value);
                    }
                }
            }
        }
        (base, layer) => *base = layer,
    }
}

fn partial_layer(
    value: &Value,
    label: &str,
    diagnostics: &mut Vec<DocumentDiagnostic>,
) -> Option<Value> {
    if !value.is_object() {
        warn(
            diagnostics,
            format!("Ignored {label}: expected a JSON object."),
        );
        return None;
    }
    match serde_json::from_value::<PartialFormatProfile>(value.clone()) {
        Ok(partial) => serde_json::to_value(partial).ok(),
        Err(error) => {
            warn(diagnostics, format!("Ignored {label}: {error}."));
            None
        }
    }
}

fn read_layer(
    path: &Path,
    required: bool,
    diagnostics: &mut Vec<DocumentDiagnostic>,
) -> Option<Value> {
    let text = match std::fs::read_to_string(path) {
        Ok(text) => text,
        Err(_) => {
            if required {
                warn(
                    diagnostics,
                    format!("Format profile was not found: {}.", path.display()),
                );
            }
            return None;
        }
    };
    match serde_json::from_str::<Value>(&text) {
        Ok(value) => partial_layer(
            &value,
            &format!("format profile {}", path.display()),
            diagnostics,
        ),
        Err(error) => {
            warn(
                diagnostics,
                format!(
                    "Format profile is not valid JSON ({}): {error}.",
                    path.display()
                ),
            );
            None
        }
    }
}

fn lookup<'a>(value: &'a Value, path: &[&str]) -> Option<&'a Value> {
    let mut current = value;
    for key in path {
        current = current.get(*key)?;
    }
    Some(current)
}

fn set(value: &mut Value, path: &[&str], leaf: Value) {
    let mut current = value;
    for key in &path[..path.len() - 1] {
        let Some(next) = current.get_mut(*key) else {
            return;
        };
        current = next;
    }
    if let Some(slot) = current.get_mut(path[path.len() - 1]) {
        *slot = leaf;
    }
}

fn valid_hex(value: &str) -> bool {
    value.len() == 7 && value.starts_with('#') && value[1..].chars().all(|c| c.is_ascii_hexdigit())
}

fn fix(
    merged: &mut Value,
    default: &Value,
    path: &[&str],
    check: impl Fn(&Value) -> bool,
    label: &str,
    diagnostics: &mut Vec<DocumentDiagnostic>,
) {
    let Some(current) = lookup(merged, path) else {
        return;
    };
    if check(current) {
        return;
    }
    warn(
        diagnostics,
        format!("Ignored an invalid {label}: {current}."),
    );
    match lookup(default, path) {
        Some(fallback) => {
            let fallback = fallback.clone();
            set(merged, path, fallback);
        }
        None => remove(merged, path),
    }
}

fn remove(value: &mut Value, path: &[&str]) {
    let mut current = value;
    for key in &path[..path.len() - 1] {
        let Some(next) = current.get_mut(*key) else {
            return;
        };
        current = next;
    }
    if let Some(map) = current.as_object_mut() {
        map.remove(path[path.len() - 1]);
    }
}

fn validate(merged: &mut Value, diagnostics: &mut Vec<DocumentDiagnostic>) {
    let default = serde_json::to_value(default_format_profile()).expect("default profile");
    fix(
        merged,
        &default,
        &["page", "size"],
        |v| matches!(v.as_str(), Some("A4" | "Letter" | "Legal" | "A5")),
        "page size",
        diagnostics,
    );
    fix(
        merged,
        &default,
        &["page", "orientation"],
        |v| matches!(v.as_str(), Some("portrait" | "landscape")),
        "page orientation",
        diagnostics,
    );
    fix(
        merged,
        &default,
        &["page", "columns"],
        |v| matches!(v.as_u64(), Some(1 | 2)),
        "column count",
        diagnostics,
    );
    for (index, path) in [
        ["page", "marginsMm", "0"],
        ["page", "marginsMm", "1"],
        ["page", "marginsMm", "2"],
        ["page", "marginsMm", "3"],
    ]
    .iter()
    .enumerate()
    {
        let _ = index;
        if let Some(margins) = lookup(merged, &["page", "marginsMm"]).and_then(Value::as_array) {
            if margins.len() != 4
                || margins
                    .iter()
                    .any(|m| !matches!(m.as_f64(), Some(x) if (0.0..=100.0).contains(&x)))
            {
                warn(
                    diagnostics,
                    "Ignored page margins: four numbers from 0 to 100 mm are required.".to_string(),
                );
                let fallback = lookup(&default, &["page", "marginsMm"]).cloned().unwrap();
                set(merged, &["page", "marginsMm"], fallback);
            }
        }
        let _ = path;
        break;
    }
    let style_names = [
        "body", "h1", "h2", "h3", "h4", "h5", "h6", "caption", "quote", "code", "table", "footnote",
    ];
    for name in style_names {
        fix(
            merged,
            &default,
            &["styles", name, "sizePt"],
            |v| matches!(v.as_f64(), Some(x) if (4.0..=96.0).contains(&x)),
            "font size",
            diagnostics,
        );
        fix(
            merged,
            &default,
            &["styles", name, "color"],
            |v| v.as_str().map(valid_hex).unwrap_or(false),
            "colour",
            diagnostics,
        );
    }
    for path in [["brand", "primary"], ["brand", "accent"]] {
        fix(
            merged,
            &default,
            &path,
            |v| v.as_str().map(valid_hex).unwrap_or(false),
            "brand colour",
            diagnostics,
        );
    }
}

fn apply_front_matter(
    merged: &mut Value,
    metadata: &Value,
    diagnostics: &mut Vec<DocumentDiagnostic>,
) {
    if let Some(format) = metadata.get("format") {
        if let Some(layer) = partial_layer(format, "front matter format", diagnostics) {
            merge(merged, layer);
        }
    }
    if let Some(layout) = metadata.get("layout") {
        if let Some(size) = layout.get("pageSize") {
            merge(merged, json!({ "page": { "size": size } }));
        }
        if let Some(orientation) = layout.get("orientation") {
            merge(merged, json!({ "page": { "orientation": orientation } }));
        }
        if let Some(margins) = layout.get("margins") {
            let value = match margins {
                Value::Number(n) => n.as_f64().map(|mm| vec![mm, mm, mm, mm]),
                Value::String(word) => MARGIN_WORDS
                    .iter()
                    .find(|(name, _)| *name == word.to_ascii_lowercase())
                    .map(|(_, mm)| vec![*mm, *mm, *mm, *mm]),
                Value::Array(_) => margins.as_array().map(|_| Vec::new()),
                _ => None,
            };
            let mm = match margins {
                Value::Array(values) => {
                    Some(values.iter().filter_map(Value::as_f64).collect::<Vec<_>>())
                }
                _ => value,
            };
            if let Some(mm) = mm {
                merge(merged, json!({ "page": { "marginsMm": mm } }));
            }
        }
    }
    if let Some(brand) = metadata.get("brand") {
        for (from, to) in [
            ("name", "name"),
            ("logo", "logo"),
            ("color", "primary"),
            ("primary", "primary"),
            ("accent", "accent"),
        ] {
            if let Some(value) = brand.get(from) {
                merge(merged, json!({ "brand": { to: value } }));
            }
        }
    }
}

/// Resolve the presentation profile. Precedence, highest first: export option
/// `format`; front matter (`format`, `layout.*`, `brand.*`); the profile named
/// by front matter `formatProfile`; the workspace default
/// `.neditor/profiles/default.json`; the built-in default.
pub(crate) fn resolve_format(
    metadata: &Value,
    export_format: Option<&Value>,
    workspace_root: Option<&Path>,
    diagnostics: &mut Vec<DocumentDiagnostic>,
) -> FormatProfile {
    let mut merged = serde_json::to_value(default_format_profile()).expect("default profile");

    if let Some(root) = workspace_root {
        let path = root.join(".neditor").join("profiles").join("default.json");
        if let Some(layer) = read_layer(&path, false, diagnostics) {
            merge(&mut merged, layer);
        }
    }

    let named = metadata
        .get("formatProfile")
        .and_then(Value::as_str)
        .or_else(|| metadata.get("format").and_then(Value::as_str));
    if let Some(name) = named {
        if is_slug(name) {
            if let Some(root) = workspace_root {
                let path = root
                    .join(".neditor")
                    .join("profiles")
                    .join(format!("{name}.json"));
                if let Some(layer) = read_layer(&path, true, diagnostics) {
                    merge(&mut merged, layer);
                }
            }
        } else {
            warn(
                diagnostics,
                format!("Ignored an invalid format profile name: {name}."),
            );
        }
    }

    apply_front_matter(&mut merged, metadata, diagnostics);

    if let Some(options) = export_format {
        if let Some(format) = options.get("format") {
            if let Some(layer) = partial_layer(format, "export format option", diagnostics) {
                merge(&mut merged, layer);
            }
        }
    }

    validate(&mut merged, diagnostics);
    match serde_json::from_value::<FormatProfile>(merged) {
        Ok(profile) => profile,
        Err(error) => {
            warn(
                diagnostics,
                format!("Ignored an invalid format profile: {error}."),
            );
            default_format_profile()
        }
    }
}

/// CSS for a format profile. `scope` prefixes each selector (for example
/// `.preview-content`); `@page` is emitted only when the scope is empty.
pub(crate) fn format_css(profile: &FormatProfile, scope: &str) -> String {
    let mut rules: Vec<String> = Vec::new();
    let prefixed = |selectors: &str| -> String {
        selectors
            .split(',')
            .map(str::trim)
            .map(|selector| {
                if scope.is_empty() {
                    selector.to_string()
                } else {
                    format!("{scope} {selector}")
                }
            })
            .collect::<Vec<_>>()
            .join(", ")
    };
    let style_rule = |selectors: &str, style: &StyleFormat| -> Option<String> {
        let mut declarations: Vec<String> = Vec::new();
        if let Some(font) = &style.font {
            declarations.push(format!(
                "font-family: {}",
                serde_json::to_string(font).expect("font string")
            ));
        }
        if let Some(size) = style.size_pt {
            declarations.push(format!("font-size: {size}pt"));
        }
        if let Some(line_height) = style.line_height {
            declarations.push(format!("line-height: {line_height}"));
        }
        if let Some(color) = &style.color {
            declarations.push(format!("color: {color}"));
        }
        if let Some(before) = style.space_before_pt {
            declarations.push(format!("margin-top: {before}pt"));
        }
        if let Some(after) = style.space_after_pt {
            declarations.push(format!("margin-bottom: {after}pt"));
        }
        if let Some(align) = &style.align {
            declarations.push(format!("text-align: {align}"));
        }
        if declarations.is_empty() {
            None
        } else {
            Some(format!(
                "{} {{ {} }}",
                prefixed(selectors),
                declarations.join("; ")
            ))
        }
    };

    let styles = &profile.styles;
    for (selectors, style) in [
        ("body", &styles.body),
        ("h1", &styles.h1),
        ("h2", &styles.h2),
        ("h3", &styles.h3),
        ("h4", &styles.h4),
        ("h5", &styles.h5),
        ("h6", &styles.h6),
        ("blockquote", &styles.quote),
        ("pre, code", &styles.code),
        ("figcaption, caption", &styles.caption),
        (".footnotes", &styles.footnote),
        ("table", &styles.table),
    ] {
        if let Some(rule) = style_rule(selectors, style) {
            rules.push(rule);
        }
    }

    if scope.is_empty() {
        let size = match profile.page.size.as_str() {
            "Letter" => "letter",
            "Legal" => "legal",
            "A5" => "A5",
            _ => "A4",
        };
        let margins = profile
            .page
            .margins_mm
            .iter()
            .map(|margin| format!("{margin}mm"))
            .collect::<Vec<_>>()
            .join(" ");
        rules.push(format!(
            "@page {{ size: {size} {}; margin: {margins} }}",
            if profile.page.orientation == "landscape" {
                "landscape"
            } else {
                "portrait"
            }
        ));
    }
    rules.join("\n")
}

// ── Shared with the CLI and the format_profile_* commands ──────────────────

pub(crate) fn front_matter_range(text: &str) -> Option<std::ops::Range<usize>> {
    let first_end = text.find('\n')?;
    if text[..first_end].trim_end() != "---" {
        return None;
    }
    let mut offset = first_end + 1;
    for line in text[offset..].split_inclusive('\n') {
        let trimmed = line.trim_end_matches(['\r', '\n']);
        if trimmed == "---" || trimmed == "..." {
            return Some(first_end + 1..offset);
        }
        offset += line.len();
    }
    None
}

pub(crate) fn front_matter_metadata(text: &str) -> Value {
    front_matter_range(text)
        .and_then(|range| serde_yaml::from_str::<Value>(&text[range]).ok())
        .unwrap_or_else(|| json!({}))
}

/// Set one front matter key, leaving the body byte identical (CRLF kept).
pub(crate) fn set_front_matter_key(text: &str, key: &str, value: &str) -> String {
    let newline = if text.contains("\r\n") { "\r\n" } else { "\n" };
    let Some(range) = front_matter_range(text) else {
        return format!("---{newline}{key}: {value}{newline}---{newline}{text}");
    };
    let mut lines: Vec<String> = text[range.clone()]
        .split_inclusive('\n')
        .map(str::to_string)
        .collect();
    let mut replaced = false;
    for line in &mut lines {
        if line.split(':').next().unwrap_or("").trim() != key {
            continue;
        }
        let ending = if line.ends_with("\r\n") {
            "\r\n"
        } else if line.ends_with('\n') {
            "\n"
        } else {
            ""
        };
        *line = format!("{key}: {value}{ending}");
        replaced = true;
        break;
    }
    if !replaced {
        let insert_at = lines
            .iter()
            .rposition(|line| !line.trim().is_empty())
            .map(|index| index + 1)
            .unwrap_or(0);
        lines.insert(insert_at, format!("{key}: {value}{newline}"));
    }
    let mut out = String::with_capacity(text.len());
    out.push_str(&text[..range.start]);
    out.extend(lines);
    out.push_str(&text[range.end..]);
    out
}

pub(crate) fn format_profiles_dir(workspace: Option<&Path>) -> PathBuf {
    workspace
        .map(|workspace| workspace.join(".neditor").join("profiles"))
        .unwrap_or_else(|| PathBuf::from(".neditor").join("profiles"))
}

pub(crate) fn resolved_profile_json(
    source: &Path,
    workspace: Option<&Path>,
) -> Result<(String, String), String> {
    let text = fs::read_to_string(source).map_err(|error| error.to_string())?;
    let metadata = front_matter_metadata(&text);
    let workspace_root = workspace
        .map(Path::to_path_buf)
        .or_else(|| source.parent().map(Path::to_path_buf));
    let mut diagnostics = Vec::new();
    let profile =
        crate::format::resolve_format(&metadata, None, workspace_root.as_deref(), &mut diagnostics);
    let value = serde_json::to_value(&profile).map_err(|error| error.to_string())?;
    Ok((
        text,
        serde_json::to_string(&value).map_err(|error| error.to_string())?,
    ))
}

fn checked_slug(slug: &str) -> Result<(), String> {
    if is_slug(slug) {
        Ok(())
    } else {
        Err("Format profile slug must match ^[a-z0-9-]{1,64}$.".to_string())
    }
}

/// Save a document's resolved profile under `<workspace>/.neditor/profiles/`.
#[tauri::command]
pub(crate) fn format_profile_save(
    workspace_root: Option<String>,
    slug: String,
    document_path: String,
) -> Result<String, String> {
    checked_slug(&slug)?;
    let source = Path::new(&document_path);
    let workspace = workspace_root
        .map(PathBuf::from)
        .or_else(|| source.parent().map(Path::to_path_buf));
    let (_text, profile) = resolved_profile_json(source, workspace.as_deref())?;
    let directory = format_profiles_dir(workspace.as_deref());
    fs::create_dir_all(&directory).map_err(|error| error.to_string())?;
    let path = directory.join(format!("{slug}.json"));
    fs::write(&path, format!("{profile}\n")).map_err(|error| error.to_string())?;
    Ok(path.display().to_string())
}

/// Set `formatProfile` in a document's front matter, leaving the body alone.
#[tauri::command]
pub(crate) fn format_profile_apply(slug: String, document_path: String) -> Result<(), String> {
    checked_slug(&slug)?;
    let target = Path::new(&document_path);
    let text = fs::read_to_string(target).map_err(|error| error.to_string())?;
    fs::write(target, set_front_matter_key(&text, "formatProfile", &slug))
        .map_err(|error| error.to_string())
}
