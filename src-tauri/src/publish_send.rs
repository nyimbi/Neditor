use std::net::IpAddr;

use reqwest::Method;

use crate::{ipc_error::IpcError, net_guard};

const MAX_BODY_BYTES: usize = 10 * 1024 * 1024;

fn blocked(message: impl Into<String>) -> IpcError {
    IpcError::new("publish.blocked", message)
}

fn invalid(message: impl Into<String>) -> IpcError {
    IpcError::new("publish.request", message)
}

fn is_loopback(url: &reqwest::Url) -> bool {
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

fn validate_target(
    raw_url: &str,
    raw_method: &str,
    body: &str,
    local_only: bool,
) -> Result<(reqwest::Url, Method), IpcError> {
    if local_only {
        return Err(blocked(
            "Publishing is refused while this workspace is local only.",
        ));
    }
    if body.len() > MAX_BODY_BYTES {
        return Err(invalid("Publishing body exceeds the 10 MB limit."));
    }
    let method = match raw_method.trim().to_ascii_uppercase().as_str() {
        "POST" => Method::POST,
        "PUT" => Method::PUT,
        _ => return Err(invalid("Publishing sends must use POST or PUT.")),
    };
    let normalized = net_guard::validate_http_url(raw_url, "Publishing URL")
        .map_err(|message| invalid(message))?;
    let url = reqwest::Url::parse(&normalized)
        .map_err(|error| invalid(format!("Publishing URL is invalid: {error}")))?;
    if url.username() != "" || url.password().is_some() {
        return Err(invalid("Publishing URL must not contain credentials."));
    }
    if url.host_str().is_none() {
        return Err(invalid("Publishing URL must contain a host."));
    }
    let allowed = match url.scheme() {
        "https" => true,
        "http" => is_loopback(&url),
        _ => false,
    };
    if !allowed {
        return Err(blocked(
            "Publishing endpoints must use HTTPS, or HTTP on a loopback host.",
        ));
    }
    Ok((url, method))
}

async fn send_request(
    raw_url: &str,
    raw_method: &str,
    headers: Vec<(String, String)>,
    body: String,
    local_only: bool,
) -> Result<u16, IpcError> {
    let (url, method) = validate_target(raw_url, raw_method, &body, local_only)?;
    let mut request = crate::ai::http::client().request(method, url).body(body);
    for (name, value) in headers {
        if !net_guard::is_safe_header_name(&name) || !net_guard::is_safe_header_value(&value) {
            return Err(invalid("Publishing header is invalid."));
        }
        request = request.header(name, value);
    }
    let response = request
        .send()
        .await
        .map_err(|error| IpcError::retriable("publish.network", error.to_string()))?;
    Ok(response.status().as_u16())
}

/// Send one publishing payload from Rust. The webview never fetches arbitrary
/// publishing endpoints directly; redirects are not followed, so a 3xx status
/// is returned to the caller instead of being chased.
#[tauri::command]
pub(crate) async fn publish_send(
    url: String,
    method: String,
    headers: Vec<(String, String)>,
    body: String,
    workspace_root: Option<String>,
    app: tauri::AppHandle,
) -> Result<u16, IpcError> {
    let stored = crate::ai::policy::app_policy(&app);
    let local_only =
        crate::ai::policy::workspace_policy(&stored, workspace_root.as_deref()).local_only;
    send_request(&url, &method, headers, body, local_only).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::{
        atomic::{AtomicUsize, Ordering},
        Arc,
    };
    use tiny_http::{Header, Response, Server};

    fn start_server() -> (String, Arc<AtomicUsize>) {
        let server = Server::http("127.0.0.1:0").expect("test server");
        let address = format!("http://{}", server.server_addr());
        let received = Arc::new(AtomicUsize::new(0));
        let counter = received.clone();
        std::thread::spawn(move || {
            for incoming in server.incoming_requests() {
                counter.fetch_add(1, Ordering::SeqCst);
                let response = if incoming.url().starts_with("/redirect") {
                    let location =
                        Header::from_bytes(&b"Location"[..], &b"/target"[..]).expect("header");
                    Response::new(
                        tiny_http::StatusCode(302),
                        vec![location],
                        &b""[..],
                        None,
                        None,
                    )
                } else {
                    Response::new(tiny_http::StatusCode(200), vec![], &b"ok"[..], None, None)
                };
                let _ = incoming.respond(response);
            }
        });
        (address, received)
    }

    #[tokio::test]
    async fn http_remote_is_refused() {
        let error = send_request(
            "http://example.com/hook",
            "POST",
            vec![],
            "{}".to_string(),
            false,
        )
        .await
        .expect_err("http remote must be refused");
        assert_eq!(error.code, "publish.blocked");
    }

    #[tokio::test]
    async fn redirects_are_not_followed() {
        let (address, received) = start_server();
        let status = send_request(
            &format!("{address}/redirect"),
            "POST",
            vec![("Content-Type".to_string(), "application/json".to_string())],
            "{}".to_string(),
            false,
        )
        .await
        .expect("loopback redirect response");
        assert_eq!(status, 302);
        assert_eq!(received.load(Ordering::SeqCst), 1);
    }

    #[tokio::test]
    async fn loopback_put_succeeds_and_local_only_refuses() {
        let (address, received) = start_server();
        let refused = send_request(
            &format!("{address}/hook"),
            "PUT",
            vec![],
            "{}".to_string(),
            true,
        )
        .await
        .expect_err("local only must refuse");
        assert_eq!(refused.code, "publish.blocked");
        assert_eq!(received.load(Ordering::SeqCst), 0);

        let bad_header = send_request(
            &format!("{address}/hook"),
            "PUT",
            vec![("Bad Header".to_string(), "x".to_string())],
            "{}".to_string(),
            false,
        )
        .await
        .expect_err("invalid header must be refused");
        assert_eq!(bad_header.code, "publish.request");
        assert_eq!(received.load(Ordering::SeqCst), 0);

        let status = send_request(
            &format!("{address}/hook"),
            "PUT",
            vec![],
            "{}".to_string(),
            false,
        )
        .await
        .expect("loopback put");
        assert_eq!(status, 200);
        assert_eq!(received.load(Ordering::SeqCst), 1);
    }

    #[test]
    fn target_validation_rejects_bad_method_and_oversize() {
        assert_eq!(
            validate_target("https://example.com/hook", "GET", "{}", false)
                .expect_err("get")
                .code,
            "publish.request"
        );
        let oversize = "x".repeat(MAX_BODY_BYTES + 1);
        assert_eq!(
            validate_target("https://example.com/hook", "POST", &oversize, false)
                .expect_err("oversize")
                .code,
            "publish.request"
        );
        assert!(validate_target("https://example.com/hook", "POST", "{}", false).is_ok());
        assert!(validate_target("http://127.0.0.1:1234/hook", "POST", "{}", false).is_ok());
    }
}
