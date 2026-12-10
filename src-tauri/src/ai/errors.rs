use crate::{ai::types::ApiKey, ipc_error::IpcError};

const TOO_LONG_MARKERS: [&str; 4] = [
    "context_length_exceeded",
    "prompt is too long",
    "maximum context length",
    "context window",
];

const MAX_MESSAGE_CHARS: usize = 500;

/// The provider's error string, preferring a JSON error message.
fn provider_message(body: &str) -> String {
    let parsed = serde_json::from_str::<serde_json::Value>(body).ok();
    let message = parsed
        .as_ref()
        .and_then(|value| {
            value
                .pointer("/error/message")
                .or_else(|| value.get("message"))
                .or_else(|| value.pointer("/error"))
                .and_then(|value| value.as_str())
        })
        .map(str::to_string)
        .unwrap_or_else(|| body.trim().to_string());
    message.chars().take(MAX_MESSAGE_CHARS).collect()
}

fn looks_too_long(body: &str) -> bool {
    let lower = body.to_lowercase();
    TOO_LONG_MARKERS.iter().any(|marker| lower.contains(marker))
}

/// Map a provider HTTP status to the shared error taxonomy.
pub(crate) fn classify(status: u16, body: &str) -> IpcError {
    let message = provider_message(body);
    let message = if message.is_empty() {
        format!("The provider returned {status}.")
    } else {
        message
    };
    match status {
        401 | 403 => IpcError::new("ai.auth", message),
        404 => IpcError::new("ai.model", message),
        400 | 413 if looks_too_long(body) => IpcError::new("ai.tooLong", message),
        400 => IpcError::new("ai.request", message),
        429 => IpcError::retriable("ai.rate", message),
        500..=599 | 529 => IpcError::retriable("ai.overloaded", message),
        _ => IpcError::new("ai.provider", message),
    }
}

/// `classify`, with any copy of the key in the message masked.
pub(crate) fn classify_with_key(status: u16, body: &str, key: Option<&ApiKey>) -> IpcError {
    let error = classify(status, body);
    match key {
        Some(key) if !key.expose().is_empty() => IpcError {
            code: error.code,
            message: error.message.replace(key.expose(), "***"),
            retriable: error.retriable,
        },
        _ => error,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn auth_errors_are_not_retriable() {
        for status in [401, 403] {
            let error = classify(status, "{\"error\":{\"message\":\"bad key\"}}");
            assert_eq!(error.code, "ai.auth");
            assert!(!error.retriable);
            assert_eq!(error.message, "bad key");
        }
    }

    #[test]
    fn a_missing_model_is_not_retriable() {
        let error = classify(404, "{\"message\":\"model not found\"}");
        assert_eq!(error.code, "ai.model");
        assert!(!error.retriable);
    }

    #[test]
    fn a_plain_400_is_a_request_error() {
        let error = classify(400, "malformed body");
        assert_eq!(error.code, "ai.request");
        assert!(!error.retriable);
    }

    #[test]
    fn a_context_overflow_is_too_long() {
        for body in [
            "context_length_exceeded",
            "Prompt is too long for this model",
            "maximum context length reached",
            "The CONTEXT WINDOW is full",
        ] {
            for status in [400, 413] {
                assert_eq!(classify(status, body).code, "ai.tooLong", "{status} {body}");
            }
        }
    }

    #[test]
    fn rate_limits_and_overload_are_retriable() {
        assert_eq!(classify(429, "slow down").code, "ai.rate");
        assert!(classify(429, "slow down").retriable);
        for status in [500, 502, 503, 529] {
            let error = classify(status, "upstream");
            assert_eq!(error.code, "ai.overloaded", "{status}");
            assert!(error.retriable);
        }
    }

    #[test]
    fn a_key_echoed_by_a_server_is_masked() {
        let key = ApiKey::new("sk-secret-value");
        let error = classify_with_key(
            401,
            "Incorrect API key provided: sk-secret-value",
            Some(&key),
        );
        assert_eq!(error.message, "Incorrect API key provided: ***");
    }

    #[test]
    fn the_message_is_cut_to_500_characters() {
        let long = "x".repeat(900);
        assert_eq!(classify(500, &long).message.chars().count(), 500);
    }
}
