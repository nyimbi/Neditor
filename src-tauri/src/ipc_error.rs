#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IpcError {
    pub code: &'static str,
    pub message: String,
    pub retriable: bool,
}

impl IpcError {
    pub fn new(code: &'static str, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
            retriable: false,
        }
    }

    pub fn retriable(code: &'static str, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
            retriable: true,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::IpcError;

    #[test]
    fn serialises_to_the_shared_fixture() {
        let error = IpcError::new("save.conflict", "File changed on disk.");
        let value = serde_json::to_value(&error).unwrap();
        let fixture: serde_json::Value =
            serde_json::from_str(include_str!("../../tests/fixtures/ipc/error.json")).unwrap();
        assert_eq!(value, fixture);
    }

    #[test]
    fn retriable_sets_the_flag() {
        assert!(IpcError::retriable("save.failed", "Disk full.").retriable);
        assert!(!IpcError::new("save.conflict", "File changed on disk.").retriable);
    }
}
