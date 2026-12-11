//! `ned ai-generate`: one GenerateRequest JSON from stdin, each StreamEvent
//! as one JSON line. Uses the same adapters and egress checks as the app.

use tokio_util::sync::CancellationToken;

use crate::ai::gateway::{run, EgressPolicy};
use crate::ai::types::{ApiKey, GenerateRequest, StreamEvent};
use crate::cli::CliOutcome;
use crate::ipc_error::IpcError;

/// Run the request and collect its events. The key is only sent to the
/// provider; it never appears in an event.
pub(crate) async fn generate(
    request: GenerateRequest,
    key: Option<ApiKey>,
    allow_remote: bool,
) -> Result<Vec<StreamEvent>, IpcError> {
    let policy = EgressPolicy {
        remote_allowed: allow_remote,
        local_only: false,
        user_trusts_url: true,
        runtime_kind: None,
    };
    let mut events = Vec::new();
    run(
        request,
        key,
        |event| events.push(event),
        CancellationToken::new(),
        policy,
    )
    .await?;
    Ok(events)
}

fn error_outcome(error: IpcError) -> CliOutcome {
    CliOutcome {
        message: serde_json::to_string(&error)
            .unwrap_or_else(|_| format!("{{\"code\":\"{}\"}}", error.code)),
        exit_code: 1,
    }
}

/// `ned ai-generate [--allow-remote]`, reading the request from stdin.
pub(crate) fn run_ai_generate(
    args: &[String],
    stdin_text: Option<&str>,
) -> Result<CliOutcome, String> {
    let allow_remote = args.iter().any(|arg| arg == "--allow-remote");
    let input = stdin_text
        .ok_or_else(|| "ned ai-generate reads one GenerateRequest JSON from stdin.".to_string())?;
    let request: GenerateRequest = serde_json::from_str(input)
        .map_err(|error| format!("Invalid GenerateRequest JSON: {error}"))?;
    let key = std::env::var("NEDITOR_AI_KEY")
        .ok()
        .filter(|value| !value.is_empty())
        .map(ApiKey::new);
    let outcome = tauri::async_runtime::block_on(async move {
        match generate(request, key, allow_remote).await {
            Ok(events) => {
                for event in &events {
                    println!("{}", serde_json::to_string(event).unwrap_or_default());
                }
                CliOutcome {
                    message: String::new(),
                    exit_code: 0,
                }
            }
            Err(error) => error_outcome(error),
        }
    });
    Ok(outcome)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ai::types::{Effort, ProviderKind, UserBlock};
    use std::io::Write;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::sync::Arc;
    use std::thread;
    use std::time::Duration;
    use tiny_http::{Header, Response, Server};

    fn request(endpoint: String) -> GenerateRequest {
        GenerateRequest {
            run_id: "run-1".to_string(),
            provider: ProviderKind::OpenAiCompatible,
            endpoint: Some(endpoint),
            workspace_root: None,
            model: "local-model".to_string(),
            system: "You are a test.".to_string(),
            user: vec![UserBlock::Text {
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
            timeout_idle_secs: 5,
            role: None,
        }
    }

    fn start_server() -> (String, Arc<AtomicUsize>) {
        let server = Server::http("127.0.0.1:0").expect("test server");
        let address = format!("http://{}", server.server_addr());
        let received = Arc::new(AtomicUsize::new(0));
        let counter = received.clone();
        thread::spawn(move || {
            for mut incoming in server.incoming_requests() {
                counter.fetch_add(1, Ordering::SeqCst);
                let mut body = String::new();
                let _ = std::io::Read::read_to_string(incoming.as_reader(), &mut body);
                let header = Header::from_bytes(&b"Content-Type"[..], &b"text/event-stream"[..])
                    .expect("header");
                let body = "data: {\"choices\":[{\"delta\":{\"content\":\"Hi\"}}]}\n\ndata: {\"choices\":[{\"delta\":{},\"finish_reason\":\"stop\"}]}\n\ndata: [DONE]\n\n";
                let _ = incoming.respond(Response::from_string(body).with_header(header));
            }
        });
        (address, received)
    }

    #[tokio::test]
    async fn events_are_emitted() {
        let (address, received) = start_server();
        let events = generate(request(address), None, false)
            .await
            .expect("stream");
        assert_eq!(received.load(Ordering::SeqCst), 1);
        assert!(events.contains(&StreamEvent::Text {
            delta: "Hi".to_string()
        }));
        assert_eq!(
            events.last(),
            Some(&StreamEvent::Done {
                stop: crate::ai::types::StopKind::End
            })
        );
    }

    #[tokio::test]
    async fn a_remote_destination_is_blocked_without_the_flag() {
        let mut request = request("https://api.example.com".to_string());
        request.provider = ProviderKind::OpenAi;
        let error = generate(request, None, false)
            .await
            .expect_err("remote blocked");
        assert_eq!(error.code, "ai.remoteBlocked");
    }

    #[tokio::test]
    async fn the_key_never_appears_in_the_output() {
        let (address, _received) = start_server();
        let key = "sk-super-secret-value";
        let events = generate(request(address), Some(ApiKey::new(key)), false)
            .await
            .expect("stream");
        let serialized = events
            .iter()
            .map(|event| serde_json::to_string(event).unwrap_or_default())
            .collect::<String>();
        assert!(!serialized.contains(key), "{serialized}");
    }

    #[tokio::test]
    async fn invalid_stdin_is_rejected() {
        let error = run_ai_generate(&[], Some("not json")).expect_err("invalid");
        assert!(error.contains("Invalid GenerateRequest JSON"), "{error}");
        let missing = run_ai_generate(&[], None).expect_err("stdin required");
        assert!(missing.contains("stdin"), "{missing}");
    }
}
