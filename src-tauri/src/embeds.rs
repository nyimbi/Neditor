//! `![[target]]` embeds: a whole line is replaced by the embedded file's
//! content, sharing the include guards (containment, cycles, depth).

use std::path::Path;

#[derive(Debug)]
pub(crate) struct Embed {
    pub(crate) content: String,
    pub(crate) source_path: String,
}

/// The target of a line holding only `![[...]]`.
pub(crate) fn parse_embed_line(line: &str) -> Option<&str> {
    let trimmed = line.trim();
    let inner = trimmed.strip_prefix("![[")?.strip_suffix("]]")?;
    let inner = inner.trim();
    (!inner.is_empty()).then_some(inner)
}

/// The path part of an embed target (`file` in `file#anchor`).
pub(crate) fn embed_path(target: &str) -> &str {
    target
        .split_once('#')
        .map(|(path, _)| path)
        .unwrap_or(target)
        .trim()
}

/// Resolve an embed target relative to `root`, confined to it. An anchor is a
/// heading or a `^block` id.
pub(crate) fn resolve_embed(root: &Path, target: &str) -> Result<Embed, String> {
    let (path_part, anchor) = match target.split_once('#') {
        Some((path, anchor)) => (path.trim(), Some(anchor.trim())),
        None => (target.trim(), None),
    };
    let file = root.join(path_part);
    let canonical = file
        .canonicalize()
        .map_err(|error| format!("Cannot resolve embed: {error}"))?;
    let root_canonical = root
        .canonicalize()
        .map_err(|error| format!("Cannot resolve root: {error}"))?;
    if !canonical.starts_with(&root_canonical) {
        return Err("Embed path escapes workspace root".to_string());
    }
    let text = std::fs::read_to_string(&canonical)
        .map_err(|error| format!("Cannot read embed: {error}"))?;
    let content = match anchor {
        Some(anchor) if !anchor.is_empty() => crate::block_refs::extract_reference(&text, anchor)
            .map(|(block, _)| block)
            .ok_or_else(|| format!("Embed target not found: {target}"))?,
        _ => text,
    };
    Ok(Embed {
        content,
        source_path: canonical.to_string_lossy().to_string(),
    })
}

/// Remove embed markers and trailing `^block-id`s from Markdown bound for an
/// export. The preview keeps them. Marker lines become empty lines so source
/// line numbers stay aligned.
pub(crate) fn strip_export_markers(markdown: &str) -> String {
    let mut out = String::with_capacity(markdown.len());
    for line in markdown.lines() {
        let trimmed = line.trim();
        if trimmed.starts_with("<!-- begin embed:") || trimmed.starts_with("<!-- end embed:") {
            out.push('\n');
            continue;
        }
        let mut content = line;
        if let Some(space) = content.rfind(" ^") {
            let id = &content[space + 2..];
            if !id.is_empty()
                && id
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
            {
                content = content[..space].trim_end();
            }
        }
        out.push_str(content);
        out.push('\n');
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    fn workspace() -> (TempDir, std::path::PathBuf) {
        let dir = TempDir::new().unwrap();
        let document = dir.path().join("root.md");
        std::fs::write(&document, "# Root").unwrap();
        (dir, document)
    }

    #[test]
    fn a_block_id_resolves() {
        let (dir, _document) = workspace();
        let target = dir.path().join("other.md");
        std::fs::write(
            &target,
            "# Other\n\nFirst paragraph.\n\nSecond paragraph with detail. ^keep\n\nAfter.\n",
        )
        .unwrap();
        let embed = resolve_embed(dir.path(), "other.md#^keep").unwrap();
        assert_eq!(embed.content, "Second paragraph with detail.");
    }

    #[test]
    fn a_heading_section_resolves() {
        let (dir, _document) = workspace();
        let target = dir.path().join("other.md");
        std::fs::write(
            &target,
            "# Other\n\nIntro.\n\n## Part\n\nBody.\n\n## Next\n\nMore.\n",
        )
        .unwrap();
        let embed = resolve_embed(dir.path(), "other.md#Part").unwrap();
        assert!(embed.content.contains("## Part"));
        assert!(embed.content.contains("Body."));
        assert!(!embed.content.contains("More."));
    }

    #[test]
    fn a_full_file_embed_keeps_everything() {
        let (dir, _document) = workspace();
        std::fs::write(dir.path().join("all.md"), "# All\n\nText.").unwrap();
        let embed = resolve_embed(dir.path(), "all.md").unwrap();
        assert!(embed.content.contains("Text."));
    }

    #[test]
    fn an_embed_outside_the_workspace_is_refused() {
        let (dir, _document) = workspace();
        let outside = TempDir::new().unwrap();
        std::fs::write(outside.path().join("secret.md"), "secret").unwrap();
        let error = resolve_embed(dir.path(), "../secret.md").unwrap_err();
        assert!(!error.is_empty());
    }

    #[test]
    fn markers_and_block_ids_are_stripped_for_exports() {
        let markdown = "Text ^abc\n<!-- begin embed: /x.md -->\nEmbedded.\n<!-- end embed: /x.md -->\nKeep ^ not-an-id\n";
        let stripped = strip_export_markers(markdown);
        // One line in, one line out: marker lines become empty.
        assert_eq!(stripped, "Text\n\nEmbedded.\n\nKeep ^ not-an-id\n");
        assert_eq!(stripped.lines().count(), markdown.lines().count());
    }
}
