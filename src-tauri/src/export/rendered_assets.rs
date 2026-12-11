//! MathML rendered by the webview and passed to the exporter in options.

use std::collections::HashMap;

use serde_json::Value;

/// MathML by hash, as `options.renderedAssets`.
#[derive(Debug, Default)]
pub(crate) struct RenderedAssets {
    map: HashMap<String, String>,
}

impl RenderedAssets {
    /// Read `options.renderedAssets`; unsafe MathML is dropped.
    pub(crate) fn from_options(options: &Value) -> Self {
        let mut map = HashMap::new();
        if let Some(object) = options.get("renderedAssets").and_then(Value::as_object) {
            for (hash, value) in object {
                if let Some(mathml) = value.as_str().and_then(safe_mathml) {
                    map.insert(hash.clone(), mathml.to_string());
                }
            }
        }
        Self { map }
    }

    pub(crate) fn get(&self, hash: &str) -> Option<&str> {
        self.map.get(hash).map(String::as_str)
    }

    pub(crate) fn is_empty(&self) -> bool {
        self.map.is_empty()
    }
}

/// Accept MathML only: it must be a whole `<math>` element without scripts,
/// `href` or event-handler attributes.
pub(crate) fn safe_mathml(value: &str) -> Option<&str> {
    let trimmed = value.trim();
    if !trimmed.starts_with("<math") || !trimmed.ends_with("</math>") {
        return None;
    }
    let lower = trimmed.to_ascii_lowercase();
    if lower.contains("<script") || lower.contains("href") {
        return None;
    }
    if has_event_attribute(trimmed) {
        return None;
    }
    Some(trimmed)
}

fn has_event_attribute(html: &str) -> bool {
    let mut rest = html;
    while let Some(open) = rest.find('<') {
        let Some(close) = rest[open..].find('>') else {
            break;
        };
        let tag = &rest[open..open + close];
        for token in tag.split(|c: char| c.is_whitespace() || c == '>' || c == '/') {
            if let Some((name, _)) = token.split_once('=') {
                let name = name.to_ascii_lowercase();
                if name.starts_with("on") && name.len() > 2 {
                    return true;
                }
            }
        }
        rest = &rest[open + close + 1..];
    }
    false
}

/// FNV-1a over `D:` or `I:` plus the TeX; the TypeScript twin is `mathHash`.
pub(crate) fn math_hash(tex: &str, display: bool) -> String {
    let mut hash: u32 = 0x811c9dc5;
    let prefix = if display { "D:" } else { "I:" };
    for byte in prefix.bytes().chain(tex.bytes()) {
        hash ^= u32::from(byte);
        hash = hash.wrapping_mul(0x01000193);
    }
    format!("{hash:08x}")
}

fn html_unescape(text: &str) -> String {
    text.replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&amp;", "&")
}

/// Replace each `data-katex` element's content with its MathML. Returns the
/// HTML and how many elements had no rendered asset.
pub(crate) fn apply_mathml(html: &str, assets: &RenderedAssets) -> (String, usize) {
    let mut out = String::with_capacity(html.len());
    let mut rest = html;
    let mut missing = 0usize;
    loop {
        let Some(attr) = rest.find("data-katex=\"") else {
            out.push_str(rest);
            break;
        };
        let value_start = attr + "data-katex=\"".len();
        let Some(value_len) = rest[value_start..].find('"') else {
            out.push_str(rest);
            break;
        };
        let value_end = value_start + value_len;
        let tex = html_unescape(&rest[value_start..value_end]);
        let Some(tag_len) = rest[value_end..].find('>') else {
            out.push_str(rest);
            break;
        };
        let tag_end = value_end + tag_len;
        let display = rest[..tag_end].contains("data-katex-display");
        let content_start = tag_end + 1;
        let Some(content_len) = rest[content_start..].find("</span>") else {
            out.push_str(rest);
            break;
        };
        let content_end = content_start + content_len;
        out.push_str(&rest[..content_start]);
        match assets.get(&math_hash(&tex, display)) {
            Some(mathml) => out.push_str(mathml),
            None => {
                missing += 1;
                out.push_str(&rest[content_start..content_end]);
            }
        }
        out.push_str("</span>");
        rest = &rest[content_end + "</span>".len()..];
    }
    (out, missing)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn hashes_match_the_typescript_twin() {
        // Values pinned from the TypeScript implementation.
        assert_eq!(math_hash("x^2", false), "186f6fae");
        assert_eq!(math_hash("x^2", true), "25e905c5");
    }

    #[test]
    fn safe_mathml_accepts_plain_math() {
        assert!(safe_mathml("<math><mi>x</mi></math>").is_some());
        assert!(safe_mathml(" <math></math> ").is_some());
    }

    #[test]
    fn safe_mathml_rejects_scripts_handlers_and_href() {
        assert!(safe_mathml("<math><script>alert(1)</script></math>").is_none());
        assert!(safe_mathml("<math><mi onclick=\"x\">y</mi></math>").is_none());
        assert!(safe_mathml("<math><a href=\"x\">y</a></math>").is_none());
        assert!(safe_mathml("<div></div>").is_none());
        assert!(safe_mathml("<math>open").is_none());
    }

    #[test]
    fn options_parse_and_apply() {
        let html = "<p><span class=\"math-rendered\" data-katex=\"x\">x</span></p>";
        let options =
            json!({ "renderedAssets": { math_hash("x", false): "<math><mi>x</mi></math>" } });
        let assets = RenderedAssets::from_options(&options);
        let (out, missing) = apply_mathml(html, &assets);
        assert_eq!(missing, 0);
        assert!(out.contains("<math><mi>x</mi></math>"));
        assert!(!out.contains(">x</span>"));
    }

    #[test]
    fn a_missing_hash_keeps_the_tex() {
        let html = "<span class=\"math-rendered\" data-katex=\"y\">y</span>";
        let (out, missing) = apply_mathml(html, &RenderedAssets::default());
        assert_eq!(missing, 1);
        assert!(out.contains(">y</span>"));
    }
}
