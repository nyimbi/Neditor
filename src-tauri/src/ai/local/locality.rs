use std::net::IpAddr;

use serde::Serialize;

/// The local runtime a request is aimed at.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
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
    pub thinking: bool,
    pub tools: bool,
    pub vision: bool,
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
    user_trusts_url: bool,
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
    let host = || url.host_str().unwrap_or("").to_string();
    match kind {
        RuntimeKind::Ollama => {
            if facts.shown {
                Locality::Local
            } else {
                remote(host())
            }
        }
        RuntimeKind::Omlx => {
            if facts.distributed {
                remote(host())
            } else {
                Locality::Local
            }
        }
        RuntimeKind::LlamaCpp | RuntimeKind::Vllm | RuntimeKind::Strata | RuntimeKind::Unsloth => {
            Locality::Local
        }
        // A generic loopback endpoint can proxy a cloud service, so its
        // address proves nothing; only the user's trust tick makes it local.
        RuntimeKind::Generic | RuntimeKind::LmStudio => {
            if user_trusts_url {
                Locality::Local
            } else {
                remote(host())
            }
        }
    }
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
    fn an_unshowable_model_is_remote() {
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
    fn a_shown_model_on_loopback_is_local() {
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
    fn an_omlx_model_is_remote_only_when_distributed() {
        let loopback = url("http://127.0.0.1:8080");
        assert_eq!(
            classify_locality(&loopback, RuntimeKind::Omlx, &facts(), false),
            Locality::Local
        );
        let mut distributed = facts();
        distributed.distributed = true;
        assert!(matches!(
            classify_locality(&loopback, RuntimeKind::Omlx, &distributed, false),
            Locality::Remote { .. }
        ));
    }

    #[test]
    fn local_runtimes_on_loopback_are_local() {
        let loopback = url("http://127.0.0.1:8080");
        for kind in [
            RuntimeKind::LlamaCpp,
            RuntimeKind::Vllm,
            RuntimeKind::Strata,
            RuntimeKind::Unsloth,
        ] {
            assert_eq!(
                classify_locality(&loopback, kind, &facts(), false),
                Locality::Local,
                "{kind:?}"
            );
        }
    }

    #[test]
    fn generic_and_lm_studio_need_the_trust_tick() {
        let loopback = url("http://127.0.0.1:1234");
        for kind in [RuntimeKind::Generic, RuntimeKind::LmStudio] {
            assert!(matches!(
                classify_locality(&loopback, kind, &facts(), false),
                Locality::Remote { .. }
            ));
            assert_eq!(
                classify_locality(&loopback, kind, &facts(), true),
                Locality::Local
            );
        }
    }

    #[test]
    fn trust_does_not_make_a_lan_url_local() {
        let lan = url("http://192.168.1.5:1234");
        for kind in [RuntimeKind::Generic, RuntimeKind::LmStudio] {
            assert!(matches!(
                classify_locality(&lan, kind, &facts(), true),
                Locality::Remote { .. }
            ));
        }
    }
}
