//! Fake local-runtime HTTP server for tests: replays a fixture directory of
//! `routes.json` plus body files on a loopback `tiny_http` server, and
//! records every request (method, path, headers, body) for assertions.
//! Test builds only; see `tests/fixtures/runtimes/README.md`.
use std::{
    io::{Cursor, Read},
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
};

use serde::Deserialize;
use tiny_http::{Header, Response, Server};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Recorded {
    pub method: String,
    pub path: String,
    pub headers: Vec<(String, String)>,
    pub body: String,
}

pub struct FakeRuntime {
    pub base: String,
    pub requests: Arc<Mutex<Vec<Recorded>>>,
}

impl FakeRuntime {
    pub fn requests(&self) -> Vec<Recorded> {
        self.requests.lock().expect("recorded requests").clone()
    }

    pub fn request_count(&self) -> usize {
        self.requests.lock().expect("recorded requests").len()
    }

    pub fn last_request(&self) -> Option<Recorded> {
        self.requests().last().cloned()
    }
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Route {
    method: String,
    path: String,
    status: u16,
    body_file: String,
    #[serde(default)]
    chunked: bool,
}

struct LoadedRoute {
    method: String,
    path: String,
    status: tiny_http::StatusCode,
    body: Vec<u8>,
    chunked: bool,
    content_type: &'static str,
}

fn resolve_fixture_dir(fixture_dir: &str) -> PathBuf {
    let given = Path::new(fixture_dir);
    for candidate in [
        given.to_path_buf(),
        PathBuf::from("..").join(given),
        PathBuf::from("../..").join(given),
    ] {
        if candidate.join("routes.json").is_file() {
            return candidate;
        }
    }
    given.to_path_buf()
}

fn content_type_for(body_file: &str) -> &'static str {
    if body_file.ends_with(".ndjson") {
        "application/x-ndjson"
    } else if body_file.ends_with(".sse") {
        "text/event-stream"
    } else {
        "application/json"
    }
}

/// Serve `fixture_dir` (a directory holding `routes.json` plus body files)
/// on a loopback port. The directory may be given relative to the repo root
/// or to the crate root; both are tried.
pub fn serve(fixture_dir: &str) -> FakeRuntime {
    let dir = resolve_fixture_dir(fixture_dir);
    let routes_text = std::fs::read_to_string(dir.join("routes.json"))
        .unwrap_or_else(|error| panic!("fake runtime routes.json in {}: {error}", dir.display()));
    let routes: Vec<Route> = serde_json::from_str(&routes_text).expect("routes.json parses");
    let loaded: Vec<LoadedRoute> = routes
        .into_iter()
        .map(|route| {
            let body = std::fs::read(dir.join(&route.body_file))
                .unwrap_or_else(|error| panic!("fake runtime body {}: {error}", route.body_file));
            LoadedRoute {
                method: route.method.to_ascii_uppercase(),
                path: route.path,
                status: tiny_http::StatusCode(route.status),
                chunked: route.chunked,
                content_type: content_type_for(&route.body_file),
                body,
            }
        })
        .collect();

    let server = Server::http("127.0.0.1:0").expect("fake runtime server");
    let base = format!("http://{}", server.server_addr());
    let requests: Arc<Mutex<Vec<Recorded>>> = Arc::new(Mutex::new(Vec::new()));
    let recorded = requests.clone();
    std::thread::spawn(move || {
        for mut request in server.incoming_requests() {
            let method = request.method().to_string();
            let url = request.url().to_string();
            let path = url.split('?').next().unwrap_or("").to_string();
            let headers: Vec<(String, String)> = request
                .headers()
                .iter()
                .map(|header| {
                    (
                        header.field.as_str().to_string(),
                        header.value.as_str().to_string(),
                    )
                })
                .collect();
            let mut body = String::new();
            let _ = request.as_reader().read_to_string(&mut body);
            recorded.lock().expect("recorded requests").push(Recorded {
                method: method.clone(),
                path: path.clone(),
                headers,
                body,
            });
            let response = match loaded
                .iter()
                .find(|route| route.method == method && route.path == path)
            {
                Some(route) => {
                    let content_type =
                        Header::from_bytes(&b"Content-Type"[..], route.content_type.as_bytes())
                            .expect("content type header");
                    if route.chunked {
                        Response::new(
                            route.status,
                            vec![content_type],
                            Cursor::new(route.body.clone()),
                            None,
                            None,
                        )
                    } else {
                        let length = route.body.len();
                        Response::new(
                            route.status,
                            vec![content_type],
                            Cursor::new(route.body.clone()),
                            Some(length),
                            None,
                        )
                    }
                }
                None => Response::from_string("{\"error\":\"no route\"}").with_status_code(404),
            };
            let _ = request.respond(response);
        }
    });
    FakeRuntime { base, requests }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn serves_a_route() {
        let fake = serve("tests/fixtures/runtimes/ollama/handwritten");
        let value: serde_json::Value = crate::ai::http::client()
            .get(format!("{}/api/version", fake.base))
            .send()
            .await
            .expect("request")
            .json()
            .await
            .expect("json");
        assert_eq!(value["version"], serde_json::json!("0.9.0-handwritten"));
        let recorded = fake.requests();
        assert_eq!(recorded.len(), 1);
        assert_eq!(recorded[0].method, "GET");
        assert_eq!(recorded[0].path, "/api/version");
    }

    #[tokio::test]
    async fn records_headers_and_body() {
        let fake = serve("tests/fixtures/runtimes/ollama/handwritten");
        let response = crate::ai::http::client()
            .post(format!("{}/api/chat", fake.base))
            .header("Authorization", "Bearer test-key")
            .header("X-Probe", "fake-runtime")
            .json(&serde_json::json!({ "model": "llama-test", "messages": [] }))
            .send()
            .await
            .expect("request");
        assert_eq!(response.status().as_u16(), 200);
        let text = response.text().await.expect("stream text");
        assert!(text.contains("\"content\":\"Hel\""), "stream: {text}");

        let recorded = fake.last_request().expect("recorded");
        assert_eq!(recorded.method, "POST");
        assert_eq!(recorded.path, "/api/chat");
        assert!(
            recorded
                .headers
                .iter()
                .any(|(name, value)| name.eq_ignore_ascii_case("authorization")
                    && value == "Bearer test-key"),
            "headers: {:?}",
            recorded.headers
        );
        assert!(
            recorded.body.contains("\"model\":\"llama-test\""),
            "body: {}",
            recorded.body
        );
    }

    #[tokio::test]
    async fn unmatched_route_is_404_and_still_recorded() {
        let fake = serve("tests/fixtures/runtimes/vllm/handwritten");
        let response = crate::ai::http::client()
            .get(format!("{}/v1/nope", fake.base))
            .send()
            .await
            .expect("request");
        assert_eq!(response.status().as_u16(), 404);
        assert_eq!(fake.request_count(), 1);
    }
}
