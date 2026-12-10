use std::{future::Future, pin::Pin};

use serde_json::Value;

use super::{health::Health, locality::RuntimeKind, registry::LocalModel, runtime::LocalRuntime};
use crate::ai::local::runtime::Runtime;
use crate::ai::types::Role;
use crate::ipc_error::IpcError;

pub const TEMPLATE_VERSION: u32 = 1;

#[derive(Debug, Clone, Copy)]
pub enum EmbedInput<'a> {
    Document { title: &'a str, text: &'a str },
    Query(&'a str),
    Claim(&'a str),
    Image(&'a [u8]),
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct VectorKey {
    pub chunk_hash: String,
    pub model_digest: String,
    pub template_version: u32,
    pub dim: u32,
}

fn normalize_title(title: &str) -> String {
    if title.trim().is_empty() {
        "none".to_string()
    } else {
        title.trim().to_string()
    }
}

fn normalize_model(model: &str) -> &'static str {
    let lower = model.to_ascii_lowercase();
    if lower.starts_with("embeddinggemma-2") {
        "embeddinggemma-2"
    } else if lower.starts_with("qwen3-embedding") {
        "qwen3-embedding"
    } else if lower.starts_with("bge-m3") {
        "bge-m3"
    } else {
        "unknown"
    }
}

/// Per-model template version. Bump when the prompt template or dimension
/// choice changes so stale vectors are rebuilt.
pub fn template_version(model: &str) -> u32 {
    match normalize_model(model) {
        "embeddinggemma-2" | "qwen3-embedding" | "bge-m3" => TEMPLATE_VERSION,
        _ => 0,
    }
}

/// Stored dimension count for a model. Rows that truncate send `dimensions`;
/// unknown models keep the full vector and emit a notice through the caller.
pub fn stored_dim(model: &str, full: u32) -> u32 {
    match normalize_model(model) {
        "embeddinggemma-2" | "qwen3-embedding" => 512.min(full),
        "bge-m3" | _ => full,
    }
}

/// Render one input into the JSON `input` value sent to the runtime. Uses
/// the per-model templates from the L06 table; unknown models get raw text.
pub fn render_input(model: &str, input: &EmbedInput) -> serde_json::Value {
    let model_kind = normalize_model(model);
    match input {
        EmbedInput::Document { title, text } => {
            let title = normalize_title(title);
            match model_kind {
                "embeddinggemma-2" => serde_json::json!(format!("title: {title} | text: {text}")),
                "qwen3-embedding" => serde_json::json!(text),
                "bge-m3" => serde_json::json!(text),
                _ => serde_json::json!(text),
            }
        }
        EmbedInput::Query(query) => match model_kind {
            "embeddinggemma-2" => {
                serde_json::json!(format!("task: search result | query: {query}"))
            }
            "qwen3-embedding" => serde_json::json!(format!(
                "Instruct: Given a writing task, retrieve passages that support it\nQuery:{query}"
            )),
            "bge-m3" => serde_json::json!(query),
            _ => serde_json::json!(query),
        },
        EmbedInput::Claim(claim) => match model_kind {
            "embeddinggemma-2" => {
                serde_json::json!(format!("task: fact checking | query: {claim}"))
            }
            "qwen3-embedding" => serde_json::json!(format!(
                "Instruct: Given a writing task, retrieve passages that support it\nQuery:{claim}"
            )),
            "bge-m3" => serde_json::json!(claim),
            _ => serde_json::json!(claim),
        },
        EmbedInput::Image(bytes) => serde_json::json!(format!(
            "data:image/png;base64,{}",
            base64::Engine::encode(&base64::engine::general_purpose::STANDARD, bytes)
        )),
    }
}

fn is_finite_vector(vector: &[f32]) -> bool {
    !vector.is_empty()
        && vector.iter().all(|value| value.is_finite())
        && vector.iter().any(|value| *value != 0.0)
}

fn l2_normalize(vector: &mut [f32]) {
    let norm = vector.iter().map(|value| value * value).sum::<f32>().sqrt();
    if norm > 0.0 && norm.is_finite() {
        for value in vector.iter_mut() {
            *value /= norm;
        }
    }
}

fn normalize_vector(vector: Vec<f32>) -> Result<Vec<f32>, IpcError> {
    if !is_finite_vector(&vector) {
        return Err(IpcError::new(
            "ai.badResponse",
            "Embedding vector was empty or contained a non-finite value.",
        ));
    }
    let mut vector = vector;
    l2_normalize(&mut vector);
    if !is_finite_vector(&vector) {
        return Err(IpcError::new(
            "ai.badResponse",
            "Embedding vector was empty or contained a non-finite value.",
        ));
    }
    Ok(vector)
}

async fn embed_batch(
    runtime: &dyn LocalRuntime,
    model: &str,
    inputs: &[EmbedInput<'_>],
    dims: Option<u32>,
    token: &tokio_util::sync::CancellationToken,
) -> Result<Vec<Vec<f32>>, IpcError> {
    if token.is_cancelled() {
        return Err(IpcError::new(
            "ai.cancelled",
            "The embedding run was cancelled.",
        ));
    }
    let rendered: Vec<serde_json::Value> = inputs
        .iter()
        .map(|input| render_input(model, input))
        .collect();
    let vectors = runtime.embed(model, &rendered, dims).await?;
    if vectors.len() != inputs.len() {
        return Err(IpcError::new(
            "ai.badResponse",
            "Embedding response count did not match the input count.",
        ));
    }
    vectors.into_iter().map(normalize_vector).collect()
}

/// Embed every input, batching 32 at a time. On a batch error the batch is
/// halved down to one input so the failing input index can be named, then the
/// error is re-raised. A zero or non-finite vector is an error.
pub async fn embed_all(
    runtime: &dyn LocalRuntime,
    model: &str,
    inputs: &[EmbedInput<'_>],
    token: &tokio_util::sync::CancellationToken,
) -> Result<Vec<Vec<f32>>, IpcError> {
    let dims = if stored_dim(model, 768) < 768 {
        Some(stored_dim(model, 768))
    } else {
        None
    };
    let mut results: Vec<Option<Vec<f32>>> = vec![None; inputs.len()];
    let mut pending: Vec<usize> = (0..inputs.len()).collect();
    while !pending.is_empty() {
        if token.is_cancelled() {
            return Err(IpcError::new(
                "ai.cancelled",
                "The embedding run was cancelled.",
            ));
        }
        let mut batch_size = 32usize.min(pending.len());
        let mut progress = false;
        while batch_size >= 1 {
            let mut index = 0usize;
            let mut all_ok = true;
            while index < pending.len() {
                let chunk_size = batch_size.min(pending.len() - index);
                let chunk_indices: Vec<usize> = pending[index..index + chunk_size].to_vec();
                let chunk_inputs: Vec<EmbedInput> = chunk_indices
                    .iter()
                    .map(|&position| inputs[position])
                    .collect();
                match embed_batch(runtime, model, &chunk_inputs, dims, token).await {
                    Ok(vectors) => {
                        for (offset, vector) in vectors.into_iter().enumerate() {
                            results[chunk_indices[offset]] = Some(vector);
                        }
                        index += chunk_size;
                        progress = true;
                    }
                    Err(error) if chunk_size > 1 => {
                        batch_size /= 2;
                        all_ok = false;
                        break;
                    }
                    Err(error) => {
                        return Err(IpcError::new(
                            "ai.badResponse",
                            format!(
                                "Embedding failed on input {}: {}",
                                chunk_indices.first().copied().unwrap_or(0),
                                error.message
                            ),
                        ));
                    }
                }
            }
            if all_ok {
                break;
            }
            if batch_size < 1 {
                batch_size = 1;
            }
        }
        // Remove completed indices.
        pending.retain(|position| results[*position].is_none());
        if !progress && !pending.is_empty() {
            return Err(IpcError::new(
                "ai.badResponse",
                format!("Embedding failed on input {}.", pending[0]),
            ));
        }
    }
    Ok(results
        .into_iter()
        .map(|value| value.expect("completed"))
        .collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn each_row_renders_its_template() {
        let document = EmbedInput::Document {
            title: "Intro",
            text: "Hello world",
        };
        assert_eq!(
            render_input("embeddinggemma-2:270m", &document),
            serde_json::json!("title: Intro | text: Hello world")
        );
        assert_eq!(
            render_input(
                "embeddinggemma-2:270m",
                &EmbedInput::Document {
                    title: "   ",
                    text: "Hello"
                }
            ),
            serde_json::json!("title: none | text: Hello")
        );
        assert_eq!(
            render_input("qwen3-embedding:0.6b", &document),
            serde_json::json!("Hello world")
        );
        assert_eq!(
            render_input("bge-m3", &document),
            serde_json::json!("Hello world")
        );

        let query = "find retrieval";
        assert_eq!(
            render_input("embeddinggemma-2:270m", &EmbedInput::Query(query)),
            serde_json::json!("task: search result | query: find retrieval")
        );
        assert_eq!(
            render_input("qwen3-embedding:0.6b", &EmbedInput::Query(query)),
            serde_json::json!("Instruct: Given a writing task, retrieve passages that support it\nQuery:find retrieval")
        );
        assert_eq!(
            render_input("bge-m3", &EmbedInput::Query(query)),
            serde_json::json!("find retrieval")
        );

        let claim = "ARR grew 18%";
        assert_eq!(
            render_input("embeddinggemma-2:270m", &EmbedInput::Claim(claim)),
            serde_json::json!("task: fact checking | query: ARR grew 18%")
        );

        // Unknown model: raw text, full dimensions.
        assert_eq!(stored_dim("mystery-model", 768), 768);
        assert_eq!(template_version("mystery-model"), 0);
        assert_eq!(
            render_input("mystery-model", &document),
            serde_json::json!("Hello world")
        );
    }

    #[test]
    fn claim_checking_uses_fact_checking_template() {
        assert_eq!(
            render_input("embeddinggemma-2:270m", &EmbedInput::Claim("claim text")),
            serde_json::json!("task: fact checking | query: claim text")
        );
    }

    #[test]
    fn stored_dimensions_truncate_only_truncating_rows() {
        assert_eq!(stored_dim("embeddinggemma-2:270m", 768), 512);
        assert_eq!(stored_dim("qwen3-embedding:0.6b", 1024), 512);
        assert_eq!(stored_dim("bge-m3", 1024), 1024);
    }

    #[test]
    fn normalisation_rejects_zero_and_non_finite_vectors() {
        assert!(normalize_vector(vec![0.0, 0.0]).is_err());
        assert!(normalize_vector(vec![f32::NAN, 1.0]).is_err());
        assert!(normalize_vector(vec![f32::INFINITY]).is_err());
        let normalized = normalize_vector(vec![3.0, 4.0]).expect("normalizes");
        assert!((normalized[0] - 0.6).abs() < 1e-6);
        assert!((normalized[1] - 0.8).abs() < 1e-6);
    }

    #[test]
    fn template_version_is_one_for_known_rows() {
        assert_eq!(template_version("embeddinggemma-2:270m"), 1);
        assert_eq!(template_version("qwen3-embedding:0.6b"), 1);
        assert_eq!(template_version("bge-m3"), 1);
    }

    #[tokio::test]
    async fn halving_finds_the_bad_input() {
        struct FakeRuntime {
            bad_index: usize,
        }
        #[async_trait::async_trait]
        impl LocalRuntime for FakeRuntime {
            fn info(&self) -> &Runtime {
                panic!("not used")
            }
            async fn models(&self) -> Result<Vec<LocalModel>, IpcError> {
                Ok(Vec::new())
            }
            async fn probe(&self, _model: &str, _role: Role) -> Health {
                Health {
                    ok: true,
                    error: None,
                    output: None,
                }
            }
            fn adapter(&self, _role: Role) -> Box<dyn crate::ai::providers::ProviderAdapter> {
                unimplemented!()
            }
            async fn embed(
                &self,
                _model: &str,
                inputs: &[serde_json::Value],
                _dimensions: Option<u32>,
            ) -> Result<Vec<Vec<f32>>, IpcError> {
                if inputs.len() > 1 {
                    return Err(IpcError::new("ai.badResponse", "batch too large"));
                }
                // The fake receives one rendered string per call. Map it back
                // to its input index by content so the bad input is identifiable.
                let rendered = inputs[0].as_str().unwrap_or_default();
                if rendered == "b" {
                    return Err(IpcError::new("ai.badResponse", "bad vector"));
                }
                Ok(vec![vec![1.0, 0.0]])
            }
            async fn rerank(
                &self,
                _model: &str,
                _query: &str,
                _documents: &[String],
            ) -> Result<Vec<f32>, IpcError> {
                unimplemented!()
            }
            async fn unload(&self, _model: &str) -> Result<(), IpcError> {
                Ok(())
            }
        }
        let runtime = FakeRuntime { bad_index: 1 };
        let inputs = vec![
            EmbedInput::Query("a"),
            EmbedInput::Query("b"),
            EmbedInput::Query("c"),
        ];
        let result = embed_all(
            &runtime,
            "bge-m3",
            &inputs,
            &tokio_util::sync::CancellationToken::new(),
        )
        .await;
        let error = result.expect_err("bad input must fail");
        assert_eq!(error.code, "ai.badResponse");
        assert!(
            error.message.contains("input 1"),
            "message: {}",
            error.message
        );
    }
}
