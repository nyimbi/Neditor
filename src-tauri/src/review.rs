use serde::Serialize;

#[derive(Debug, Serialize)]
pub(crate) struct ReviewComment {
    pub(crate) line: usize,
    #[serde(skip_serializing)]
    pub(crate) column: Option<usize>,
    #[serde(skip_serializing)]
    pub(crate) end_column: Option<usize>,
    pub(crate) author: String,
    pub(crate) created_at: String,
    #[serde(skip_serializing)]
    pub(crate) has_author: bool,
    #[serde(skip_serializing)]
    pub(crate) has_created_at: bool,
    pub(crate) id: Option<String>,
    pub(crate) state: String,
    pub(crate) text: String,
}

#[derive(Debug, Serialize)]
pub(crate) struct ChangeNote {
    pub(crate) line: usize,
    #[serde(skip_serializing)]
    pub(crate) column: Option<usize>,
    #[serde(skip_serializing)]
    pub(crate) end_column: Option<usize>,
    pub(crate) author: String,
    pub(crate) created_at: String,
    #[serde(skip_serializing)]
    pub(crate) has_author: bool,
    #[serde(skip_serializing)]
    pub(crate) has_created_at: bool,
    pub(crate) text: String,
}

pub(crate) fn collect_comments(text: &str) -> Vec<ReviewComment> {
    text.lines()
        .enumerate()
        .filter_map(|(index, line)| {
            let content = line
                .trim()
                .strip_prefix("<!-- comment:")?
                .strip_suffix("-->")?;
            let mut comment = parse_review_comment(index + 1, content);
            let (column, end_column) = html_comment_range(line, "<!-- comment:")?;
            comment.column = Some(column);
            comment.end_column = Some(end_column);
            Some(comment)
        })
        .collect()
}

pub(crate) fn collect_change_notes(text: &str) -> Vec<ChangeNote> {
    text.lines()
        .enumerate()
        .filter_map(|(index, line)| {
            let content = line
                .trim()
                .strip_prefix("<!-- change:")?
                .strip_suffix("-->")?;
            let mut note = parse_change_note(index + 1, content);
            let (column, end_column) = html_comment_range(line, "<!-- change:")?;
            note.column = Some(column);
            note.end_column = Some(end_column);
            Some(note)
        })
        .collect()
}

pub(crate) fn parse_review_comment(line: usize, content: &str) -> ReviewComment {
    let mut author = "local".to_string();
    let mut created_at = String::new();
    let mut has_author = false;
    let mut has_created_at = false;
    let mut id: Option<String> = None;
    let mut state = "unresolved".to_string();
    let mut text_parts: Vec<String> = Vec::new();
    let mut in_body = false;

    for part in content.split('|').map(str::trim) {
        if in_body {
            text_parts.push(part.to_string());
            continue;
        }
        if part.is_empty() {
            continue;
        }
        if part == "resolved" || part == "unresolved" {
            state = part.to_string();
        } else if let Some(value) = part
            .strip_prefix("id:")
            .or_else(|| part.strip_prefix("id="))
        {
            id = Some(value.trim().to_string()).filter(|value| !value.is_empty());
        } else if let Some(value) = part
            .strip_prefix("author:")
            .or_else(|| part.strip_prefix("author="))
        {
            author = value.trim().to_string();
            has_author = true;
        } else if let Some(value) = part
            .strip_prefix("at:")
            .or_else(|| part.strip_prefix("at="))
            .or_else(|| part.strip_prefix("createdAt:"))
            .or_else(|| part.strip_prefix("createdAt="))
        {
            created_at = value.trim().to_string();
            has_created_at = true;
        } else {
            // The first unrecognised field starts the body; everything
            // after it is body too, even when it looks like a field.
            in_body = true;
            text_parts.push(part.to_string());
        }
    }

    ReviewComment {
        line,
        column: None,
        end_column: None,
        author,
        created_at,
        has_author,
        has_created_at,
        id,
        state,
        text: text_parts.join(" | "),
    }
}

pub(crate) fn parse_change_note(line: usize, content: &str) -> ChangeNote {
    let mut author = "local".to_string();
    let mut created_at = String::new();
    let mut has_author = false;
    let mut has_created_at = false;
    let mut text_parts = Vec::new();

    for part in content
        .split('|')
        .map(str::trim)
        .filter(|part| !part.is_empty())
    {
        if let Some(value) = part
            .strip_prefix("author:")
            .or_else(|| part.strip_prefix("author="))
        {
            author = value.trim().to_string();
            has_author = true;
        } else if let Some(value) = part
            .strip_prefix("at:")
            .or_else(|| part.strip_prefix("at="))
            .or_else(|| part.strip_prefix("createdAt:"))
            .or_else(|| part.strip_prefix("createdAt="))
        {
            created_at = value.trim().to_string();
            has_created_at = true;
        } else {
            text_parts.push(part.to_string());
        }
    }

    ChangeNote {
        line,
        column: None,
        end_column: None,
        author,
        created_at,
        has_author,
        has_created_at,
        text: text_parts.join(" | "),
    }
}

fn html_comment_range(line: &str, prefix: &str) -> Option<(usize, usize)> {
    let start = line.find(prefix)?;
    let end = line[start..].find("-->")? + start + "-->".len();
    Some((start + 1, end + 1))
}
