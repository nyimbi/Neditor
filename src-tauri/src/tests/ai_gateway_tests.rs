use super::*;
use crate::ai::{
    gateway::{begin_run, enforce_egress, run, EgressPolicy},
    types::{Effort, GenerateRequest, ProviderKind, StreamEvent},
};
use std::{
    io::{self, Read},
    sync::{
        atomic::{AtomicUsize, Ordering},
        Arc, Mutex,
    },
    thread,
    time::Duration,
};
use tiny_http::{Header, Response, Server};
use tokio_util::sync::CancellationToken;

fn request(endpoint: String, timeout_idle_secs: u32) -> GenerateRequest {
    GenerateRequest {
        run_id: "run-1".to_string(),
        provider: ProviderKind::OpenAiCompatible,
        endpoint: Some(endpoint),
        workspace_root: None,
        model: "local-model".to_string(),
        system: "You are a test.".to_string(),
        user: vec![crate::ai::types::UserBlock::Text {
            text: "Hello".to_string(),
        }],
        history: vec![],
        max_output_tokens: 64,
        context_tokens: None,
        effort: Effort::Low,
        temperature: None,
        raw: false,
        json_schema: None,
        tools: vec![],
        timeout_idle_secs,
        role: None,
    }
}

#[derive(Clone)]
struct SlowBody {
    first: Option<&'static [u8]>,
    stall: Duration,
}

impl Read for SlowBody {
    fn read(&mut self, buffer: &mut [u8]) -> io::Result<usize> {
        if let Some(first) = self.first.take() {
            buffer[..first.len()].copy_from_slice(first);
            return Ok(first.len());
        }
        thread::sleep(self.stall);
        Ok(0)
    }
}

fn start_server(first: Option<&'static [u8]>, stall: Duration) -> (String, Arc<AtomicUsize>) {
    let server = Server::http("127.0.0.1:0").expect("test server");
    let address = format!("http://{}", server.server_addr());
    let received = Arc::new(AtomicUsize::new(0));
    let counter = received.clone();
    thread::spawn(move || {
        for incoming in server.incoming_requests() {
            counter.fetch_add(1, Ordering::SeqCst);
            let header = Header::from_bytes(&b"Content-Type"[..], &b"text/event-stream"[..])
                .expect("header");
            let response = Response::new(
                tiny_http::StatusCode(200),
                vec![header],
                SlowBody { first, stall },
                None,
                None,
            );
            let _ = incoming.respond(response);
        }
    });
    (address, received)
}

const ONE_TEXT_FRAME: &str = "data: {\"choices\":[{\"delta\":{\"content\":\"Hi\"}}]}\n\n";

#[tokio::test]
async fn a_full_stream_reaches_the_sink() {
    const BODY: &[u8] = b"data: {\"choices\":[{\"delta\":{\"content\":\"Hello\"}}]}\n\ndata: {\"choices\":[{\"delta\":{},\"finish_reason\":\"stop\"}]}\n\ndata: [DONE]\n\n";
    let (address, received) = start_server(Some(BODY), Duration::from_millis(10));
    let mut events = Vec::new();
    run(
        request(address, 5),
        None,
        |event| events.push(event),
        CancellationToken::new(),
        EgressPolicy {
            remote_allowed: true,
            local_only: false,
            runtime_kind: None,
            user_trusts_url: true,
        },
    )
    .await
    .expect("stream");
    assert_eq!(received.load(Ordering::SeqCst), 1);
    assert!(events.contains(&StreamEvent::Text {
        delta: "Hello".to_string()
    }));
    assert_eq!(
        events.last(),
        Some(&StreamEvent::Done {
            stop: crate::ai::types::StopKind::End
        })
    );
}

/// A raw HTTP server: writes the response headers and one chunked frame, then
/// stalls, so the client really sees a live stream that stops.
fn start_stalling_server(first: &'static str, stall: Duration) -> (String, Arc<AtomicUsize>) {
    use std::io::{BufRead, BufReader, Write};

    let listener = std::net::TcpListener::bind("127.0.0.1:0").expect("bind");
    let address = format!("http://{}", listener.local_addr().expect("addr"));
    let received = Arc::new(AtomicUsize::new(0));
    let counter = received.clone();
    thread::spawn(move || {
        for connection in listener.incoming() {
            let Ok(mut stream) = connection else { continue };
            counter.fetch_add(1, Ordering::SeqCst);
            thread::spawn(move || {
                let mut reader = BufReader::new(stream.try_clone().expect("clone"));
                let mut line = String::new();
                loop {
                    line.clear();
                    if reader.read_line(&mut line).unwrap_or(0) == 0
                        || line == "\r\n"
                        || line == "\n"
                    {
                        break;
                    }
                }
                let _ = stream.write_all(b"HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nTransfer-Encoding: chunked\r\n\r\n");
                if !first.is_empty() {
                    let _ =
                        stream.write_all(format!("{:x}\r\n{first}\r\n", first.len()).as_bytes());
                }
                let _ = stream.flush();
                thread::sleep(stall);
            });
        }
    });
    (address, received)
}

#[tokio::test]
async fn cancelling_mid_stream_stops_the_run() {
    let (address, _received) = start_stalling_server(ONE_TEXT_FRAME, Duration::from_secs(30));
    let token = CancellationToken::new();
    let seen = Arc::new(Mutex::new(Vec::new()));
    let sink_seen = seen.clone();
    let task_token = token.clone();
    let task = tokio::spawn(async move {
        run(
            request(address, 60),
            None,
            move |event| sink_seen.lock().expect("sink").push(event),
            task_token,
            EgressPolicy {
                remote_allowed: true,
                local_only: false,
                runtime_kind: None,
                user_trusts_url: true,
            },
        )
        .await
    });
    tokio::time::sleep(Duration::from_millis(300)).await;
    token.cancel();
    let error = task.await.expect("joined").expect_err("cancelled");
    assert_eq!(error.code, "ai.cancelled");
    assert!(seen.lock().expect("sink").contains(&StreamEvent::Text {
        delta: "Hi".to_string()
    }));
}

#[tokio::test]
async fn an_idle_stream_times_out() {
    let (address, _received) = start_stalling_server("", Duration::from_secs(30));
    let error = run(
        request(address, 1),
        None,
        |_| {},
        CancellationToken::new(),
        EgressPolicy {
            remote_allowed: true,
            local_only: false,
            runtime_kind: None,
            user_trusts_url: true,
        },
    )
    .await
    .expect_err("idle timeout");
    assert_eq!(error.code, "ai.timeout");
    assert!(error.retriable);
}

#[test]
fn no_run_entry_remains_after_the_handle_drops() {
    let runs = Mutex::new(std::collections::HashMap::new());
    let handle = begin_run(&runs, "run-1").expect("first run");
    let duplicate = begin_run(&runs, "run-1");
    assert_eq!(duplicate.err().expect("duplicate").code, "ai.request");
    drop(handle);
    assert!(runs.lock().expect("runs").is_empty());
}

#[tokio::test]
async fn a_remote_host_is_blocked_before_any_connection() {
    let error = run(
        request("https://api.example.com".to_string(), 5),
        None,
        |_| {},
        CancellationToken::new(),
        EgressPolicy::default(),
    )
    .await
    .expect_err("remote blocked");
    assert_eq!(error.code, "ai.remoteBlocked");
    let base = reqwest::Url::parse("https://api.example.com").expect("url");
    assert!(enforce_egress(
        ProviderKind::OpenAiCompatible,
        &base,
        "model",
        EgressPolicy::default()
    )
    .await
    .is_err());
}

const SUCCESS_BODY: &str = "data: {\"choices\":[{\"delta\":{\"content\":\"Hello\"}}]}\n\ndata: {\"choices\":[{\"delta\":{},\"finish_reason\":\"stop\"}]}\n\ndata: [DONE]\n\n";

fn start_sequence_server(responses: Vec<(u16, &'static str)>) -> (String, Arc<AtomicUsize>) {
    use std::io::{BufRead, BufReader, Write};

    let listener = std::net::TcpListener::bind("127.0.0.1:0").expect("bind");
    let address = format!("http://{}", listener.local_addr().expect("addr"));
    let received = Arc::new(AtomicUsize::new(0));
    let counter = received.clone();
    thread::spawn(move || {
        for connection in listener.incoming() {
            let Ok(mut stream) = connection else { continue };
            let index = counter.fetch_add(1, Ordering::SeqCst);
            let mut reader = BufReader::new(stream.try_clone().expect("clone"));
            let mut line = String::new();
            loop {
                line.clear();
                if reader.read_line(&mut line).unwrap_or(0) == 0 || line == "\r\n" || line == "\n" {
                    break;
                }
            }
            let (status, body) = responses.get(index).copied().unwrap_or((500, ""));
            let reason = if status == 200 { "OK" } else { "Error" };
            let _ = write!(stream, "HTTP/1.1 {status} {reason}\r\nContent-Type: text/event-stream\r\nTransfer-Encoding: chunked\r\nRetry-After: 0\r\n\r\n");
            if !body.is_empty() {
                let _ = stream.write_all(format!("{:x}\r\n{body}\r\n", body.len()).as_bytes());
            }
            let _ = stream.write_all(b"0\r\n\r\n");
            let _ = stream.flush();
        }
    });
    (address, received)
}

#[tokio::test]
async fn a_retriable_status_is_retried_then_succeeds() {
    let (address, received) = start_sequence_server(vec![(529, "busy"), (200, SUCCESS_BODY)]);
    let mut events = Vec::new();
    run(
        request(address, 5),
        None,
        |event| events.push(event),
        CancellationToken::new(),
        EgressPolicy {
            remote_allowed: true,
            local_only: false,
            runtime_kind: None,
            user_trusts_url: true,
        },
    )
    .await
    .expect("retried");
    assert_eq!(received.load(Ordering::SeqCst), 2);
    assert!(events.contains(&StreamEvent::Text {
        delta: "Hello".to_string()
    }));
}

#[tokio::test]
async fn three_failures_give_up() {
    let (address, received) = start_sequence_server(vec![
        (529, "busy"),
        (529, "busy"),
        (529, "busy"),
        (200, SUCCESS_BODY),
    ]);
    let error = run(
        request(address, 5),
        None,
        |_| {},
        CancellationToken::new(),
        EgressPolicy {
            remote_allowed: true,
            local_only: false,
            runtime_kind: None,
            user_trusts_url: true,
        },
    )
    .await
    .expect_err("gives up");
    assert_eq!(error.code, "ai.overloaded");
    assert_eq!(received.load(Ordering::SeqCst), 3);
}

#[tokio::test]
async fn no_retry_after_the_first_text() {
    let (address, received) = start_stalling_server(ONE_TEXT_FRAME, Duration::from_secs(30));
    let error = run(
        request(address, 1),
        None,
        |_| {},
        CancellationToken::new(),
        EgressPolicy {
            remote_allowed: true,
            local_only: false,
            runtime_kind: None,
            user_trusts_url: true,
        },
    )
    .await
    .expect_err("idle timeout");
    assert_eq!(error.code, "ai.timeout");
    assert_eq!(received.load(Ordering::SeqCst), 1);
}

#[tokio::test]
async fn cancelling_during_the_backoff_stops_the_run() {
    let (address, received) = start_sequence_server(vec![(529, "busy"), (200, SUCCESS_BODY)]);
    let token = CancellationToken::new();
    let task_token = token.clone();
    let task = tokio::spawn(async move {
        run(
            request(address, 5),
            None,
            |_| {},
            task_token,
            EgressPolicy {
                remote_allowed: true,
                local_only: false,
                runtime_kind: None,
                user_trusts_url: true,
            },
        )
        .await
    });
    tokio::time::sleep(Duration::from_millis(300)).await;
    token.cancel();
    let error = task.await.expect("joined").expect_err("cancelled");
    assert_eq!(error.code, "ai.cancelled");
    assert_eq!(received.load(Ordering::SeqCst), 1);
}

#[tokio::test]
async fn a_blocked_run_makes_no_connection() {
    let (address, received) = start_sequence_server(vec![(200, SUCCESS_BODY)]);
    let error = run(
        request(address, 5),
        None,
        |_| {},
        CancellationToken::new(),
        EgressPolicy::default(),
    )
    .await
    .expect_err("blocked");
    assert_eq!(error.code, "ai.remoteBlocked");
    assert_eq!(received.load(Ordering::SeqCst), 0);
}
