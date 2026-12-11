use std::{
    collections::HashMap,
    sync::{Mutex, OnceLock},
    time::{Duration, Instant},
};

use serde_json::Value;

use super::locality::ModelFacts;

const REQUEST_TIMEOUT: Duration = Duration::from_secs(5);
const CACHE_TTL: Duration = Duration::from_secs(60);

fn cache() -> &'static Mutex<HashMap<String, (Instant, ModelFacts)>> {
    static CACHE: OnceLock<Mutex<HashMap<String, (Instant, ModelFacts)>>> = OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

fn cached(key: &str) -> Option<ModelFacts> {
    let cache = cache().lock().ok()?;
    let (fetched_at, facts) = cache.get(key)?;
    (fetched_at.elapsed() < CACHE_TTL).then(|| facts.clone())
}

fn remember(key: String, facts: &ModelFacts) {
    if let Ok(mut cache) = cache().lock() {
        cache.insert(key, (Instant::now(), facts.clone()));
    }
}

fn model_entry<'a>(tags: &'a Value, model: &str) -> Option<&'a Value> {
    tags.get("models")?.as_array()?.iter().find(|entry| {
        entry.get("name").and_then(Value::as_str) == Some(model)
            || entry.get("model").and_then(Value::as_str) == Some(model)
    })
}

async fn fetch(base: &reqwest::Url, model: &str) -> Result<ModelFacts, ()> {
    let client = crate::ai::http::client();
    let tags: Value = client
        .get(base.join("/api/tags").map_err(|_| ())?)
        .timeout(REQUEST_TIMEOUT)
        .send()
        .await
        .map_err(|_| ())?
        .error_for_status()
        .map_err(|_| ())?
        .json()
        .await
        .map_err(|_| ())?;
    let entry = model_entry(&tags, model);
    let digest = entry
        .and_then(|entry| entry.get("digest"))
        .and_then(Value::as_str)
        .unwrap_or("");
    let key = format!("{base}|{model}|{digest}");
    if let Some(facts) = cached(&key) {
        return Ok(facts);
    }
    let mut facts = ModelFacts {
        remote_host: entry
            .and_then(|entry| entry.get("remote_host"))
            .and_then(Value::as_str)
            .map(str::to_string),
        remote_model: entry
            .and_then(|entry| entry.get("remote_model"))
            .and_then(Value::as_str)
            .map(str::to_string),
        distributed: entry
            .and_then(|entry| entry.get("distributed"))
            .and_then(Value::as_bool)
            .unwrap_or(false),
        ..ModelFacts::default()
    };
    let show: Value = client
        .post(base.join("/api/show").map_err(|_| ())?)
        .timeout(REQUEST_TIMEOUT)
        .json(&serde_json::json!({ "model": model }))
        .send()
        .await
        .map_err(|_| ())?
        .error_for_status()
        .map_err(|_| ())?
        .json()
        .await
        .map_err(|_| ())?;
    facts.shown = true;
    let capabilities = show.get("capabilities").and_then(Value::as_array);
    let has_capability = |name: &str| {
        capabilities
            .map(|values| {
                values
                    .iter()
                    .any(|capability| capability.as_str() == Some(name))
            })
            .unwrap_or(false)
    };
    facts.thinking = has_capability("thinking");
    facts.tools = has_capability("tools");
    facts.vision = has_capability("vision");
    if facts.remote_host.is_none() {
        facts.remote_host = show
            .get("remote_host")
            .and_then(Value::as_str)
            .map(str::to_string);
    }
    if facts.remote_model.is_none() {
        facts.remote_model = show
            .get("remote_model")
            .and_then(Value::as_str)
            .map(str::to_string);
    }
    remember(key, &facts);
    Ok(facts)
}

/// Facts for one Ollama model. Any error gives `shown: false`.
pub async fn ollama_facts(base: &reqwest::Url, model: &str) -> ModelFacts {
    fetch(base, model).await.unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use std::{
        sync::{
            atomic::{AtomicUsize, Ordering},
            Arc,
        },
        thread,
    };

    use tiny_http::{Header, Response, Server};

    use super::*;

    struct Probe {
        address: reqwest::Url,
        tags: Arc<AtomicUsize>,
        show: Arc<AtomicUsize>,
        digest: Arc<Mutex<String>>,
    }

    fn start_probe() -> Probe {
        let server = Server::http("127.0.0.1:0").expect("test server");
        let address =
            reqwest::Url::parse(&format!("http://{}", server.server_addr())).expect("url");
        let tags = Arc::new(AtomicUsize::new(0));
        let show = Arc::new(AtomicUsize::new(0));
        let digest = Arc::new(Mutex::new("digest-1".to_string()));
        let tags_counter = tags.clone();
        let show_counter = show.clone();
        let digest_value = digest.clone();
        thread::spawn(move || {
            for request in server.incoming_requests() {
                let json_header =
                    Header::from_bytes(&b"Content-Type"[..], &b"application/json"[..])
                        .expect("header");
                if request.url().starts_with("/api/tags") {
                    tags_counter.fetch_add(1, Ordering::SeqCst);
                    let digest = digest_value.lock().expect("digest").clone();
                    let body = serde_json::json!({ "models": [{ "name": "llama-test", "digest": digest, "remote_host": "cloud.example.com" }] }).to_string();
                    let _ = request.respond(Response::from_string(body).with_header(json_header));
                } else if request.url().starts_with("/api/show") {
                    show_counter.fetch_add(1, Ordering::SeqCst);
                    let _ = request.respond(
                        Response::from_string("{\"details\":{}}").with_header(json_header),
                    );
                } else {
                    let _ = request.respond(Response::from_string("{}").with_header(json_header));
                }
            }
        });
        Probe {
            address,
            tags,
            show,
            digest,
        }
    }

    #[tokio::test]
    async fn remote_fields_are_parsed() {
        let probe = start_probe();
        let facts = ollama_facts(&probe.address, "llama-test").await;
        assert!(facts.shown);
        assert_eq!(facts.remote_host.as_deref(), Some("cloud.example.com"));
    }

    #[tokio::test]
    async fn a_second_call_within_the_minute_sends_no_show() {
        let probe = start_probe();
        ollama_facts(&probe.address, "llama-test").await;
        assert_eq!(probe.show.load(Ordering::SeqCst), 1);
        ollama_facts(&probe.address, "llama-test").await;
        assert_eq!(probe.tags.load(Ordering::SeqCst), 2);
        assert_eq!(probe.show.load(Ordering::SeqCst), 1);
    }

    #[tokio::test]
    async fn a_changed_digest_refetches() {
        let probe = start_probe();
        ollama_facts(&probe.address, "llama-test").await;
        *probe.digest.lock().expect("digest") = "digest-2".to_string();
        ollama_facts(&probe.address, "llama-test").await;
        assert_eq!(probe.show.load(Ordering::SeqCst), 2);
    }

    #[tokio::test]
    async fn an_unreachable_server_is_not_shown() {
        let facts = ollama_facts(
            &reqwest::Url::parse("http://127.0.0.1:9").expect("url"),
            "missing",
        )
        .await;
        assert!(!facts.shown);
    }
}
