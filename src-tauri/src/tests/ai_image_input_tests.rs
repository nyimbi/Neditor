use super::*;
use crate::ai::providers::{adapter_for, anthropic, gemini, ollama, openai, openai_compat};
use crate::ai::types::{Effort, GenerateRequest, ProviderKind, UserBlock};

fn request(provider: ProviderKind) -> GenerateRequest {
    GenerateRequest {
        run_id: "run-1".to_string(),
        provider,
        endpoint: None,
        workspace_root: None,
        model: "test-model".to_string(),
        system: "You are a test.".to_string(),
        user: vec![
            UserBlock::Text {
                text: "Describe this.".to_string(),
            },
            UserBlock::Image {
                media_type: "image/png".to_string(),
                data_base64: "AAAA".to_string(),
            },
        ],
        history: vec![],
        max_output_tokens: 64,
        context_tokens: None,
        effort: Effort::Low,
        temperature: None,
        raw: false,
        json_schema: None,
        tools: vec![],
        timeout_idle_secs: 30,
        role: None,
    }
}

fn base() -> reqwest::Url {
    reqwest::Url::parse("http://127.0.0.1:1").unwrap()
}

#[test]
fn anthropic_body_carries_a_base64_image_source() {
    let body = anthropic::request_body(&request(ProviderKind::Anthropic));
    let content = body["messages"][0]["content"].as_array().unwrap();
    assert!(content.iter().any(|block| block["type"] == "image"
        && block["source"]["type"] == "base64"
        && block["source"]["media_type"] == "image/png"
        && block["source"]["data"] == "AAAA"));
}

#[test]
fn openai_body_carries_an_input_image() {
    let body = openai::request_body(&request(ProviderKind::OpenAi));
    let content = body["input"][0]["content"].as_array().unwrap();
    assert!(content.iter().any(|block| block["type"] == "input_image"
        && block["image_url"] == "data:image/png;base64,AAAA"));
}

#[test]
fn openai_compatible_body_carries_an_image_url() {
    let body = openai_compat::request_body(&request(ProviderKind::OpenAiCompatible));
    let messages = body["messages"].as_array().unwrap();
    let content = messages.last().unwrap()["content"].as_array().unwrap();
    assert!(content.iter().any(|block| block["type"] == "image_url"
        && block["image_url"]["url"] == "data:image/png;base64,AAAA"));
}

#[test]
fn gemini_body_carries_inline_data() {
    let body = gemini::request_body(&request(ProviderKind::Gemini));
    let contents = body["contents"].as_array().unwrap();
    let parts = contents.last().unwrap()["parts"].as_array().unwrap();
    assert!(parts
        .iter()
        .any(|part| part["inlineData"]["mimeType"] == "image/png"
            && part["inlineData"]["data"] == "AAAA"));
}

#[test]
fn ollama_body_carries_images() {
    let body = ollama::request_body(&request(ProviderKind::Ollama));
    let messages = body["messages"].as_array().unwrap();
    assert_eq!(messages.last().unwrap()["images"][0], "AAAA");
}

#[test]
fn an_oversize_image_is_rejected() {
    use base64::Engine;
    let big = base64::engine::general_purpose::STANDARD.encode(vec![
        0u8;
        crate::ai::providers::MAX_IMAGE_BYTES
            + 1
    ]);
    let mut request = request(ProviderKind::OpenAi);
    request.user = vec![UserBlock::Image {
        media_type: "image/png".to_string(),
        data_base64: big,
    }];
    let adapter = adapter_for(ProviderKind::OpenAi).unwrap();
    let error = adapter
        .build(&reqwest::Client::new(), &base(), &request, None)
        .err()
        .expect("oversize rejected");
    assert_eq!(error.code, "ai.request");
}

#[test]
fn an_unsupported_media_type_is_rejected() {
    let mut request = request(ProviderKind::Gemini);
    request.user = vec![UserBlock::Image {
        media_type: "image/gif".to_string(),
        data_base64: "AAAA".to_string(),
    }];
    let adapter = adapter_for(ProviderKind::Gemini).unwrap();
    let error = adapter
        .build(&reqwest::Client::new(), &base(), &request, None)
        .err()
        .expect("gif rejected");
    assert_eq!(error.code, "ai.request");
}

#[test]
fn a_model_without_vision_is_refused_before_sending() {
    let mut adapter = adapter_for(ProviderKind::Anthropic).unwrap();
    adapter.note_model_vision(Some(false));
    let error = adapter
        .build(
            &reqwest::Client::new(),
            &base(),
            &request(ProviderKind::Anthropic),
            None,
        )
        .err()
        .expect("no vision");
    assert_eq!(error.code, "ai.request");
}
