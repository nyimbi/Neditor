use std::{sync::OnceLock, time::Duration};

static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();

/// The one HTTP client for provider traffic: no redirects, a 10 s connect
/// timeout and no total timeout (streams run for as long as they need).
pub(crate) fn client() -> reqwest::Client {
    CLIENT
        .get_or_init(|| {
            reqwest::Client::builder()
                .redirect(reqwest::redirect::Policy::none())
                .connect_timeout(Duration::from_secs(10))
                .build()
                .expect("build the AI HTTP client")
        })
        .clone()
}

/// ceil(utf8 bytes / 3), the same rule used by the TypeScript context budget.
pub(crate) fn estimate_tokens(text: &str) -> u32 {
    ((text.len() + 2) / 3) as u32
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn estimate_tokens_is_ceiling_bytes_over_three() {
        assert_eq!(estimate_tokens(""), 0);
        assert_eq!(estimate_tokens("ab"), 1);
        assert_eq!(estimate_tokens("abc"), 1);
        assert_eq!(estimate_tokens("abcd"), 2);
        // Multi-byte characters count bytes, not chars.
        assert_eq!(estimate_tokens("é"), 1);
        assert_eq!(estimate_tokens("日本"), 2);
    }
}
