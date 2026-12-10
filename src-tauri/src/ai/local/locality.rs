use std::net::IpAddr;

/// The local runtime a request is aimed at.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RuntimeKind {
    Ollama,
    Omlx,
    Unsloth,
    Strata,
    LlamaCpp,
    Vllm,
    LmStudio,
    Generic,
}

/// What the runtime reports about a model, from `/api/show` and `/api/tags`.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct ModelFacts {
    pub shown: bool,
    pub remote_host: Option<String>,
    pub remote_model: Option<String>,
    pub distributed: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Locality {
    Local,
    Remote { host: String },
}

/// `127.0.0.0/8`, `::1` and the literal `localhost`; no DNS lookup.
pub fn is_loopback(url: &reqwest::Url) -> bool {
    match url.host_str() {
        Some("localhost") => true,
        Some(host) => host
            .trim_start_matches('[')
            .trim_end_matches(']')
            .parse::<IpAddr>()
            .map(|address| address.is_loopback())
            .unwrap_or(false),
        None => false,
    }
}

fn remote(host: impl Into<String>) -> Locality {
    Locality::Remote { host: host.into() }
}

pub fn classify_locality(
    url: &reqwest::Url,
    kind: RuntimeKind,
    facts: &ModelFacts,
    _user_trusts_url: bool,
) -> Locality {
    if !is_loopback(url) {
        return remote(url.host_str().unwrap_or(""));
    }
    if let Some(host) = &facts.remote_host {
        return remote(host.clone());
    }
    if let Some(model) = &facts.remote_model {
        return remote(model.clone());
    }
    if kind == RuntimeKind::Ollama {
        if !facts.shown {
            return remote(url.host_str().unwrap_or(""));
        }
        return Locality::Local;
    }
    // Every other runtime stays remote until L10.1's table lands.
    remote(url.host_str().unwrap_or(""))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn url(value: &str) -> reqwest::Url {
        reqwest::Url::parse(value).expect("url")
    }

    fn facts() -> ModelFacts {
        ModelFacts {
            shown: true,
            ..ModelFacts::default()
        }
    }

    #[test]
    fn a_loopback_cloud_model_is_remote() {
        let mut reported = facts();
        reported.remote_host = Some("cloud.example.com".to_string());
        assert_eq!(
            classify_locality(
                &url("http://127.0.0.1:11434"),
                RuntimeKind::Ollama,
                &reported,
                false
            ),
            remote("cloud.example.com")
        );
    }

    #[test]
    fn an_unshowable_ollama_model_is_remote() {
        let mut reported = facts();
        reported.shown = false;
        assert!(matches!(
            classify_locality(
                &url("http://127.0.0.1:11434"),
                RuntimeKind::Ollama,
                &reported,
                false
            ),
            Locality::Remote { .. }
        ));
    }

    #[test]
    fn a_lan_address_is_remote() {
        assert!(matches!(
            classify_locality(
                &url("http://192.168.1.5:11434"),
                RuntimeKind::Ollama,
                &facts(),
                false
            ),
            Locality::Remote { .. }
        ));
    }

    #[test]
    fn a_shown_ollama_model_on_loopback_is_local() {
        assert_eq!(
            classify_locality(
                &url("http://127.0.0.1:11434"),
                RuntimeKind::Ollama,
                &facts(),
                false
            ),
            Locality::Local
        );
        assert_eq!(
            classify_locality(
                &url("http://[::1]:11434"),
                RuntimeKind::Ollama,
                &facts(),
                true
            ),
            Locality::Local
        );
    }

    #[test]
    fn localhost_example_com_is_not_loopback() {
        assert!(!is_loopback(&url("http://localhost.example.com")));
        assert!(is_loopback(&url("http://localhost:1234")));
        assert!(is_loopback(&url("http://127.8.9.10")));
        assert!(!is_loopback(&url("http://10.0.0.2")));
    }

    #[test]
    fn other_runtimes_are_remote_until_the_table() {
        assert!(matches!(
            classify_locality(
                &url("http://127.0.0.1:1234"),
                RuntimeKind::LmStudio,
                &facts(),
                true
            ),
            Locality::Remote { .. }
        ));
    }
}
