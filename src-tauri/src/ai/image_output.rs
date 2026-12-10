use std::io::Cursor;

use crate::ipc_error::IpcError;

const MAX_BYTES: usize = 20 * 1024 * 1024;
const MAX_SIDE: u32 = 4096;

/// Validate untrusted image bytes and re-encode them as PNG.
///
/// Accepts PNG, JPEG or WebP by magic bytes, at most 20 MB and 4096 px per
/// side. Dimensions are checked from the header before any full decode.
/// Re-encoding as PNG drops all metadata (EXIF, ICC, comments).
pub fn sanitize_image(bytes: &[u8]) -> Result<Vec<u8>, IpcError> {
    if bytes.is_empty() {
        return Err(IpcError::new("ai.badResponse", "image bytes are empty"));
    }
    if bytes.len() > MAX_BYTES {
        return Err(IpcError::new("ai.badResponse", "image exceeds 20 MB"));
    }

    let reader = image::ImageReader::new(Cursor::new(bytes))
        .with_guessed_format()
        .map_err(|e| IpcError::new("ai.badResponse", format!("could not read image: {e}")))?;

    let format = reader
        .format()
        .ok_or_else(|| IpcError::new("ai.badResponse", "unrecognised image format"))?;
    match format {
        image::ImageFormat::Png | image::ImageFormat::Jpeg | image::ImageFormat::WebP => {}
        _ => {
            return Err(IpcError::new(
                "ai.badResponse",
                "only PNG, JPEG and WebP images are accepted",
            ))
        }
    }

    // Dimensions from the header, before any full decode.
    let (width, height) = reader.into_dimensions().map_err(|e| {
        IpcError::new(
            "ai.badResponse",
            format!("could not read image dimensions: {e}"),
        )
    })?;
    if width == 0 || height == 0 || width > MAX_SIDE || height > MAX_SIDE {
        return Err(IpcError::new(
            "ai.badResponse",
            format!("image dimensions {width}x{height} exceed {MAX_SIDE} px per side"),
        ));
    }

    let decoded = image::load_from_memory(bytes)
        .map_err(|e| IpcError::new("ai.badResponse", format!("could not decode image: {e}")))?;

    let mut out = Vec::new();
    decoded
        .write_to(&mut Cursor::new(&mut out), image::ImageFormat::Png)
        .map_err(|e| IpcError::new("ai.badResponse", format!("could not encode PNG: {e}")))?;
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{ImageBuffer, ImageFormat, Rgb};
    use std::io::Cursor;

    fn make_png(w: u32, h: u32) -> Vec<u8> {
        let img: ImageBuffer<Rgb<u8>, Vec<u8>> = ImageBuffer::from_pixel(w, h, Rgb([255, 0, 0]));
        let mut buf = Vec::new();
        img.write_to(&mut Cursor::new(&mut buf), ImageFormat::Png)
            .unwrap();
        buf
    }

    fn make_jpeg(w: u32, h: u32) -> Vec<u8> {
        let img: ImageBuffer<Rgb<u8>, Vec<u8>> = ImageBuffer::from_pixel(w, h, Rgb([0, 255, 0]));
        let mut buf = Vec::new();
        img.write_to(&mut Cursor::new(&mut buf), ImageFormat::Jpeg)
            .unwrap();
        buf
    }

    #[test]
    fn accepts_png_and_reencodes() {
        let out = sanitize_image(&make_png(4, 4)).unwrap();
        assert_eq!(&out[..8], &[137, 80, 78, 71, 13, 10, 26, 10]);
    }

    #[test]
    fn accepts_jpeg() {
        let out = sanitize_image(&make_jpeg(4, 4)).unwrap();
        assert_eq!(&out[..8], &[137, 80, 78, 71, 13, 10, 26, 10]);
    }

    #[test]
    fn refuses_svg() {
        let svg = b"<svg xmlns='http://www.w3.org/2000/svg'></svg>";
        assert!(sanitize_image(svg).is_err());
    }

    #[test]
    fn refuses_gif() {
        // GIF89a header
        let gif = b"GIF89a\x01\x00\x01\x00\x00\xff\x00,\x00\x00\x00\x00\x01\x00\x01\x00\x00\x02\x02D\x01\x00;";
        assert!(sanitize_image(gif).is_err());
    }

    #[test]
    fn refuses_oversize_dimensions() {
        let out = make_png(4097, 1);
        let err = sanitize_image(&out).unwrap_err();
        assert_eq!(err.code, "ai.badResponse");
    }

    #[test]
    fn output_has_no_exif() {
        let out = sanitize_image(&make_jpeg(4, 4)).unwrap();
        assert!(!out.windows(4).any(|w| w == b"Exif"));
    }
}
