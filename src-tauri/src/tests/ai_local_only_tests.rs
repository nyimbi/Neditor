use crate::ai::{
    gateway::{run, EgressPolicy},
    local::locality::Locality,
    policy::{require_network, set_local_only, set_remote_allowed, workspace_policy, AiPolicy},
    types::{Effort, GenerateRequest, ProviderKind, StreamEvent},
};
use std::sync::{
    atomic::{AtomicUsize, Ordering},
    Arc,
};
use tiny_http::{Header, Response, Server};
use tokio_util::sync::CancellationToken;

const SSE_BODY: &[u8] = b"data: {\"choices\":[{\"delta\":{\"content\":\"Hi\"}}]}\n\ndata: {\"choices\":[{\"delta\":{},\"finish_reason\":\"stop\"}]}\n\ndata: [DONE]\n\n";

fn start_server() -> (String, Arc<AtomicUsize>) {
    let server = Server::http("127.0.0.1:0").expect("test server");
    let address = format!("http://{}", server.server_addr());
    let received = Arc::new(AtomicUsize::new(0));
    let counter = received.clone();
    std::thread::spawn(move || {
        for incoming in server.incoming_requests() {
            counter.fetch_add(1, Ordering::SeqCst);
            let header = Header::from_bytes(&b"Content-Type"[..], &b"text/event-stream"[..])
                .expect("header");
            let response = Response::new(
                tiny_http::StatusCode(200),
                vec![header],
                &SSE_BODY[..],
                None,
                None,
            );
            let _ = incoming.respond(response);
        }
    });
    (address, received)
}

fn local_request(endpoint: String, provider: ProviderKind) -> GenerateRequest {
    GenerateRequest {
        run_id: "local-only-test".to_string(),
        provider,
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
        timeout_idle_secs: 5,
        role: None,
    }
}

#[test]
fn require_network_refuses_remote_when_local_only() {
    let mut policy = AiPolicy::default();
    set_remote_allowed(&mut policy, None, true);
    set_local_only(&mut policy, None, true);
    let workspace = workspace_policy(&policy, None);
    assert!(workspace.remote_allowed);
    assert!(workspace.local_only);
    assert_eq!(
        require_network(
            &workspace,
            &Locality::Remote {
                host: "cloud.example.com".to_string()
            }
        )
        .expect_err("remote refused")
        .code,
        "ai.localOnly"
    );
    assert!(require_network(&workspace, &Locality::Local).is_ok());

    let mut open = AiPolicy::default();
    set_local_only(&mut open, None, false);
    let workspace = workspace_policy(&open, None);
    assert!(require_network(
        &workspace,
        &Locality::Remote {
            host: "cloud.example.com".to_string()
        }
    )
    .is_ok());
}

#[tokio::test]
async fn remote_provider_fails_with_zero_connections_when_local_only() {
    let (address, received) = start_server();
    let error = run(
        local_request(address, ProviderKind::Anthropic),
        None,
        |_| {},
        CancellationToken::new(),
        EgressPolicy {
            remote_allowed: true,
            local_only: true,
            runtime_kind: None,
            user_trusts_url: true,
        },
    )
    .await
    .expect_err("remote provider refused");
    assert_eq!(error.code, "ai.localOnly");
    assert_eq!(received.load(Ordering::SeqCst), 0);
}

#[tokio::test]
async fn loopback_cloud_model_fails_with_zero_connections_when_local_only() {
    let (address, received) = start_server();
    let error = run(
        local_request(address, ProviderKind::OpenAiCompatible),
        None,
        |_| {},
        CancellationToken::new(),
        EgressPolicy {
            remote_allowed: true,
            local_only: true,
            runtime_kind: None,
            user_trusts_url: false,
        },
    )
    .await
    .expect_err("untrusted loopback endpoint refused");
    assert_eq!(error.code, "ai.localOnly");
    assert_eq!(received.load(Ordering::SeqCst), 0);
}

#[tokio::test]
async fn publishing_fails_with_zero_connections_when_local_only() {
    let (address, received) = start_server();
    let error = crate::publish_send::send_request(
        &format!("{address}/hook"),
        "POST",
        vec![],
        "{}".to_string(),
        true,
    )
    .await
    .expect_err("publishing refused");
    assert_eq!(error.code, "ai.localOnly");
    assert_eq!(received.load(Ordering::SeqCst), 0);
}

#[tokio::test]
async fn local_fake_succeeds_when_local_only() {
    let (address, received) = start_server();
    let mut events = Vec::new();
    run(
        local_request(address, ProviderKind::OpenAiCompatible),
        None,
        |event| events.push(event),
        CancellationToken::new(),
        EgressPolicy {
            remote_allowed: false,
            local_only: true,
            runtime_kind: None,
            user_trusts_url: true,
        },
    )
    .await
    .expect("trusted local fake");
    assert_eq!(received.load(Ordering::SeqCst), 1);
    assert!(events.contains(&StreamEvent::Text {
        delta: "Hi".to_string()
    }));
    assert!(matches!(
        events.last(),
        Some(StreamEvent::Done {
            stop: crate::ai::types::StopKind::End
        })
    ));
}
