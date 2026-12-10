use crate::ipc_error::IpcError;

/// Bytes held before a terminator arrives. Anything larger is a bad response.
const MAX_BUFFER: usize = 4 * 1024 * 1024;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Frame {
    pub event: Option<String>,
    pub data: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Framing {
    Sse,
    Ndjson,
}

#[derive(Debug)]
pub struct Decoder {
    framing: Framing,
    buffer: Vec<u8>,
}

fn bad_response(message: impl Into<String>) -> IpcError {
    IpcError::new("ai.badResponse", message)
}

fn decode_utf8(bytes: &[u8]) -> Result<String, IpcError> {
    String::from_utf8(bytes.to_vec()).map_err(|_| bad_response("Stream frame is not valid UTF-8."))
}

fn parse_sse(raw: &str) -> Option<Frame> {
    let mut event: Option<String> = None;
    let mut data: Vec<&str> = Vec::new();
    for line in raw.split('\n') {
        let line = line.strip_suffix('\r').unwrap_or(line);
        if line.is_empty() || line.starts_with(':') {
            continue;
        }
        let (field, value) = match line.split_once(':') {
            Some((field, value)) => (field, value.strip_prefix(' ').unwrap_or(value)),
            None => (line, ""),
        };
        match field {
            "event" => event = Some(value.to_string()),
            "data" => data.push(value),
            _ => {}
        }
    }
    if data.is_empty() && event.is_none() {
        return None;
    }
    Some(Frame {
        event,
        data: data.join("\n"),
    })
}

/// The byte length of the next complete frame and where its payload ends.
fn next_frame(buffer: &[u8], framing: Framing) -> Option<(usize, usize)> {
    match framing {
        Framing::Ndjson => buffer
            .iter()
            .position(|byte| *byte == b'\n')
            .map(|index| (index + 1, index)),
        Framing::Sse => {
            let mut terminator: Option<(usize, usize)> = None;
            for index in 0..buffer.len() {
                if buffer[index..].starts_with(b"\r\n\r\n") {
                    terminator = Some((index, 4));
                    break;
                }
                if buffer[index..].starts_with(b"\n\n") {
                    terminator = Some((index, 2));
                    break;
                }
            }
            terminator.map(|(index, length)| (index + length, index))
        }
    }
}

impl Decoder {
    pub fn new(framing: Framing) -> Self {
        Self {
            framing,
            buffer: Vec::new(),
        }
    }

    pub fn push(&mut self, bytes: &[u8]) -> Result<Vec<Frame>, IpcError> {
        self.buffer.extend_from_slice(bytes);
        if self.buffer.len() > MAX_BUFFER {
            return Err(bad_response("Stream frame exceeds the 4 MiB limit."));
        }
        self.drain(false)
    }

    pub fn end(&mut self) -> Result<Vec<Frame>, IpcError> {
        self.drain(true)
    }

    fn frame_from(&self, raw: &[u8]) -> Result<Option<Frame>, IpcError> {
        match self.framing {
            Framing::Ndjson => {
                if raw.is_empty() {
                    return Ok(None);
                }
                Ok(Some(Frame {
                    event: None,
                    data: decode_utf8(raw)?,
                }))
            }
            Framing::Sse => Ok(parse_sse(&decode_utf8(raw)?)),
        }
    }

    fn drain(&mut self, at_end: bool) -> Result<Vec<Frame>, IpcError> {
        let mut frames = Vec::new();
        loop {
            let Some((consumed, payload)) = next_frame(&self.buffer, self.framing) else {
                break;
            };
            let raw = self.buffer[..payload].to_vec();
            self.buffer.drain(..consumed);
            if let Some(frame) = self.frame_from(&raw)? {
                frames.push(frame);
            }
        }
        if at_end && !self.buffer.is_empty() {
            let raw = std::mem::take(&mut self.buffer);
            if let Some(frame) = self.frame_from(&raw)? {
                frames.push(frame);
            }
        }
        Ok(frames)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn feed_one_byte_at_a_time(framing: Framing, text: &str) -> Vec<Frame> {
        let mut decoder = Decoder::new(framing);
        let mut frames = Vec::new();
        for byte in text.as_bytes() {
            frames.extend(decoder.push(&[*byte]).expect("valid byte"));
        }
        frames.extend(decoder.end().expect("valid end"));
        frames
    }

    #[test]
    fn a_utf8_character_split_across_chunks_survives() {
        let frames = feed_one_byte_at_a_time(Framing::Sse, "data: 日本語 😀\n\n");
        assert_eq!(
            frames,
            vec![Frame {
                event: None,
                data: "日本語 😀".to_string()
            }]
        );
    }

    #[test]
    fn crlf_terminates_frames() {
        let mut decoder = Decoder::new(Framing::Sse);
        let frames = decoder
            .push(b"data: a\r\n\r\ndata: b\r\n\r\n")
            .expect("frames");
        assert_eq!(
            frames,
            vec![
                Frame {
                    event: None,
                    data: "a".to_string()
                },
                Frame {
                    event: None,
                    data: "b".to_string()
                },
            ]
        );
    }

    #[test]
    fn multi_line_data_joins_with_newlines() {
        let mut decoder = Decoder::new(Framing::Sse);
        let frames = decoder
            .push(b"event: delta\ndata: one\ndata:  two\n\n")
            .expect("frames");
        assert_eq!(
            frames,
            vec![Frame {
                event: Some("delta".to_string()),
                data: "one\n two".to_string()
            }]
        );
    }

    #[test]
    fn comments_are_ignored() {
        let mut decoder = Decoder::new(Framing::Sse);
        let frames = decoder.push(b": ping\n\ndata: x\n\n").expect("frames");
        assert_eq!(
            frames,
            vec![Frame {
                event: None,
                data: "x".to_string()
            }]
        );
    }

    #[test]
    fn ndjson_skips_empty_lines() {
        let mut decoder = Decoder::new(Framing::Ndjson);
        let mut frames = decoder.push(b"{\"a\":1}\n\n{\"b\":2}").expect("frames");
        assert_eq!(frames.len(), 1);
        frames.extend(decoder.end().expect("end"));
        assert_eq!(frames[1].data, "{\"b\":2}");
    }

    #[test]
    fn invalid_utf8_is_a_bad_response() {
        let mut decoder = Decoder::new(Framing::Ndjson);
        decoder.push(b"\xff\n").expect_err("invalid utf8");
    }

    #[test]
    fn an_oversize_buffer_is_a_bad_response() {
        let mut decoder = Decoder::new(Framing::Sse);
        let chunk = vec![b'a'; MAX_BUFFER];
        decoder.push(&chunk).expect("within the limit");
        let error = decoder.push(b"a").expect_err("over the limit");
        assert_eq!(error.code, "ai.badResponse");
    }
}
