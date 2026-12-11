//! Visual generation support: prepare an input image for a vision model and
//! store generated assets safely.

use std::io::Cursor;
use std::path::{Path, PathBuf};

use image::{imageops::FilterType, ImageDecoder, ImageFormat, Rgb, RgbImage};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

const MAX_SOURCE_BYTES: usize = 20 * 1024 * 1024;
const MAX_SIDE: u32 = 8192;
const TRACE_SIDE: u32 = 2048;

#[derive(Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct TraceImage {
    pub png: Vec<u8>,
    pub width: u32,
    pub height: u32,
}

/// Decode an image for tracing: EXIF orientation applied, alpha composited on
/// white, the long edge resized to 2048 and centred on a grey 2048 square.
/// `width` and `height` are the oriented source size.
#[tauri::command]
pub(crate) fn visual_prepare_trace_image(bytes: Vec<u8>) -> Result<TraceImage, String> {
    if bytes.len() > MAX_SOURCE_BYTES {
        return Err("Image exceeds the 20 MB limit.".to_string());
    }
    let reader = image::ImageReader::new(Cursor::new(&bytes))
        .with_guessed_format()
        .map_err(|error| error.to_string())?;
    let mut decoder = reader.into_decoder().map_err(|error| error.to_string())?;
    let orientation = decoder
        .orientation()
        .unwrap_or(image::metadata::Orientation::NoTransforms);
    let mut oriented =
        image::DynamicImage::from_decoder(decoder).map_err(|error| error.to_string())?;
    if oriented.width() > MAX_SIDE || oriented.height() > MAX_SIDE {
        return Err("Image exceeds 8192 px per side.".to_string());
    }
    oriented.apply_orientation(orientation);
    let width = oriented.width();
    let height = oriented.height();
    if width == 0 || height == 0 {
        return Err("Image has no pixels.".to_string());
    }

    // Composite alpha on white.
    let rgba = oriented.to_rgba8();
    let mut rgb = RgbImage::new(rgba.width(), rgba.height());
    for (x, y, pixel) in rgba.enumerate_pixels() {
        let alpha = f32::from(pixel[3]) / 255.0;
        let blend =
            |channel: u8| ((1.0 - alpha) * 255.0 + alpha * f32::from(channel)).round() as u8;
        rgb.put_pixel(
            x,
            y,
            Rgb([blend(pixel[0]), blend(pixel[1]), blend(pixel[2])]),
        );
    }

    let long = width.max(height);
    let scaled = if long > TRACE_SIDE {
        let scale = TRACE_SIDE as f32 / long as f32;
        image::imageops::resize(
            &rgb,
            ((width as f32 * scale) as u32).max(1),
            ((height as f32 * scale) as u32).max(1),
            FilterType::CatmullRom,
        )
    } else {
        rgb
    };

    let mut canvas = RgbImage::from_pixel(TRACE_SIDE, TRACE_SIDE, Rgb([127, 127, 127]));
    let x = ((TRACE_SIDE - scaled.width()) / 2) as i64;
    let y = ((TRACE_SIDE - scaled.height()) / 2) as i64;
    image::imageops::replace(&mut canvas, &scaled, x, y);

    let mut png = Vec::new();
    image::DynamicImage::ImageRgb8(canvas)
        .write_to(&mut Cursor::new(&mut png), ImageFormat::Png)
        .map_err(|error| error.to_string())?;
    Ok(TraceImage { png, width, height })
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SaveAssetRequest {
    pub document_path: String,
    /// "diagrams" or "ai".
    pub folder: String,
    pub slug: String,
    /// "svg", "png" or "json".
    pub extension: String,
    pub bytes: Vec<u8>,
}

/// Write `assets/<folder>/<slug>-<hash8>.<ext>` beside the document and
/// return the relative path.
#[tauri::command]
pub(crate) fn visual_save_asset(request: SaveAssetRequest) -> Result<String, String> {
    if !matches!(request.folder.as_str(), "diagrams" | "ai") {
        return Err("Asset folder must be diagrams or ai.".to_string());
    }
    if !matches!(request.extension.as_str(), "svg" | "png" | "json") {
        return Err("Asset extension must be svg, png or json.".to_string());
    }
    if request.extension == "svg" {
        validate_svg(&request.bytes)?;
    }
    let slug = sanitize_slug(&request.slug);
    let document = PathBuf::from(&request.document_path);
    let document_dir = document
        .parent()
        .ok_or_else(|| "The document has no directory.".to_string())?
        .canonicalize()
        .map_err(|error| format!("Cannot resolve the document directory: {error}"))?;
    let folder = document_dir.join("assets").join(&request.folder);
    std::fs::create_dir_all(&folder).map_err(|error| error.to_string())?;

    let hash = format!("{:x}", Sha256::digest(&request.bytes));
    let hash8: String = hash.chars().take(8).collect();
    let file_name = format!("{slug}-{hash8}.{}", request.extension);
    let target = folder.join(&file_name);
    if target.exists() {
        let existing = std::fs::read(&target).map_err(|error| error.to_string())?;
        if existing != request.bytes {
            return Err("A different asset already uses this name.".to_string());
        }
        return Ok(format!("assets/{}/{file_name}", request.folder));
    }
    let temp = folder.join(format!(".{file_name}.tmp"));
    std::fs::write(&temp, &request.bytes).map_err(|error| error.to_string())?;
    std::fs::rename(&temp, &target).map_err(|error| {
        let _ = std::fs::remove_file(&temp);
        error.to_string()
    })?;
    Ok(format!("assets/{}/{file_name}", request.folder))
}

fn sanitize_slug(slug: &str) -> String {
    let mut out = String::new();
    for ch in slug.to_ascii_lowercase().chars() {
        if ch.is_ascii_alphanumeric() {
            out.push(ch);
        } else if !out.ends_with('-') && !out.is_empty() {
            out.push('-');
        }
    }
    let trimmed = out.trim_matches('-').to_string();
    let limited: String = trimmed.chars().take(40).collect();
    let result = limited.trim_matches('-').to_string();
    if result.is_empty() {
        "asset".to_string()
    } else {
        result
    }
}

const MAX_SVG_ELEMENTS: usize = 20_000;

/// Accept only inert SVG: no scripts, foreign objects, event handlers or
/// external references.
fn validate_svg(bytes: &[u8]) -> Result<(), String> {
    let text = std::str::from_utf8(bytes).map_err(|_| "SVG must be UTF-8.".to_string())?;
    let document = roxmltree::Document::parse(text)
        .map_err(|error| format!("SVG is not valid XML: {error}"))?;
    let mut elements = 0usize;
    for node in document.descendants() {
        if !node.is_element() {
            continue;
        }
        elements += 1;
        if elements > MAX_SVG_ELEMENTS {
            return Err("SVG has too many elements.".to_string());
        }
        let name = node.tag_name().name();
        if name.eq_ignore_ascii_case("script") || name.eq_ignore_ascii_case("foreignObject") {
            return Err(format!("SVG contains a refused element: {name}."));
        }
        for attribute in node.attributes() {
            let attribute_name = attribute.name();
            if attribute_name.to_ascii_lowercase().starts_with("on") {
                return Err(format!("SVG contains an event handler: {attribute_name}."));
            }
            if attribute_name.eq_ignore_ascii_case("href")
                || attribute_name.eq_ignore_ascii_case("xlink:href")
            {
                if !attribute.value().trim_start().starts_with('#') {
                    return Err("SVG links must be local fragments.".to_string());
                }
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use base64::Engine;
    use image::{ImageBuffer, Rgba};
    use tempfile::TempDir;

    fn jpeg_2x1() -> Vec<u8> {
        let image: ImageBuffer<Rgb<u8>, Vec<u8>> = ImageBuffer::from_pixel(2, 1, Rgb([10, 20, 30]));
        let mut bytes = Vec::new();
        image::DynamicImage::ImageRgb8(image)
            .write_to(&mut Cursor::new(&mut bytes), ImageFormat::Jpeg)
            .unwrap();
        bytes
    }

    /// Insert a minimal EXIF APP1 segment with the given orientation.
    fn with_exif_orientation(jpeg: Vec<u8>, orientation: u8) -> Vec<u8> {
        let tiff = vec![
            0x49,
            0x49,
            0x2A,
            0x00,
            0x08,
            0x00,
            0x00,
            0x00, // little endian, IFD at 8
            0x01,
            0x00, // one entry
            0x12,
            0x01,
            0x03,
            0x00,
            0x01,
            0x00,
            0x00,
            0x00, // orientation, SHORT, 1
            orientation,
            0x00,
            0x00,
            0x00,
            0x00,
            0x00,
            0x00,
            0x00, // no next IFD
        ];
        let mut exif = b"Exif\0\0".to_vec();
        exif.extend(tiff);
        let mut out = Vec::new();
        out.extend(&jpeg[..2]);
        out.extend(&[0xFF, 0xE1]);
        out.extend(&((exif.len() + 2) as u16).to_be_bytes());
        out.extend(exif);
        out.extend(&jpeg[2..]);
        out
    }

    #[test]
    fn a_rotated_exif_jpeg_gives_swapped_dimensions() {
        let prepared = visual_prepare_trace_image(with_exif_orientation(jpeg_2x1(), 6)).unwrap();
        assert_eq!(prepared.width, 1);
        assert_eq!(prepared.height, 2);
        let decoded = image::load_from_memory(&prepared.png).unwrap();
        assert_eq!((decoded.width(), decoded.height()), (2048, 2048));
    }

    #[test]
    fn padding_pixels_are_grey() {
        let image: ImageBuffer<Rgba<u8>, Vec<u8>> =
            ImageBuffer::from_pixel(10, 10, Rgba([255, 0, 0, 255]));
        let mut bytes = Vec::new();
        image::DynamicImage::ImageRgba8(image)
            .write_to(&mut Cursor::new(&mut bytes), ImageFormat::Png)
            .unwrap();
        let prepared = visual_prepare_trace_image(bytes).unwrap();
        assert_eq!((prepared.width, prepared.height), (10, 10));
        let decoded = image::load_from_memory(&prepared.png).unwrap().to_rgb8();
        assert_eq!(decoded.get_pixel(0, 0), &Rgb([127, 127, 127]));
        assert_eq!(decoded.get_pixel(1024, 1024), &Rgb([255, 0, 0]));
    }

    #[test]
    fn transparent_pixels_composite_on_white() {
        let image: ImageBuffer<Rgba<u8>, Vec<u8>> =
            ImageBuffer::from_pixel(8, 8, Rgba([0, 0, 0, 0]));
        let mut bytes = Vec::new();
        image::DynamicImage::ImageRgba8(image)
            .write_to(&mut Cursor::new(&mut bytes), ImageFormat::Png)
            .unwrap();
        let prepared = visual_prepare_trace_image(bytes).unwrap();
        let decoded = image::load_from_memory(&prepared.png).unwrap().to_rgb8();
        assert_eq!(decoded.get_pixel(1024, 1024), &Rgb([255, 255, 255]));
    }

    #[test]
    fn oversize_input_is_rejected() {
        let error = visual_prepare_trace_image(vec![0; MAX_SOURCE_BYTES + 1]).unwrap_err();
        assert!(error.contains("20 MB"));
    }

    fn workspace() -> (TempDir, PathBuf) {
        let dir = TempDir::new().unwrap();
        let document = dir.path().join("doc.md");
        std::fs::write(&document, "# Doc").unwrap();
        (dir, document)
    }

    fn save(document: &Path, slug: &str, extension: &str, bytes: &[u8]) -> Result<String, String> {
        visual_save_asset(SaveAssetRequest {
            document_path: document.to_string_lossy().to_string(),
            folder: "diagrams".to_string(),
            slug: slug.to_string(),
            extension: extension.to_string(),
            bytes: bytes.to_vec(),
        })
    }

    #[test]
    fn assets_are_content_addressed_and_reused() {
        let (dir, document) = workspace();
        let first = save(&document, "My Chart", "json", b"{}").unwrap();
        assert_eq!(first.matches("my-chart-").count(), 1, "{first}");
        assert!(first.ends_with(".json"));
        let second = save(&document, "My Chart", "json", b"{}").unwrap();
        assert_eq!(first, second);
        assert!(dir.path().join(&first).exists());
    }

    #[test]
    fn traversal_in_the_slug_is_removed() {
        let (_dir, document) = workspace();
        let path = save(&document, "../../etc/passwd", "json", b"{}").unwrap();
        assert!(path.starts_with("assets/diagrams/etc-passwd-"), "{path}");
        assert!(!path.contains(".."));
    }

    #[test]
    fn dangerous_svg_constructs_are_refused() {
        let (_dir, document) = workspace();
        for svg in [
            r#"<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>"#,
            r#"<svg xmlns="http://www.w3.org/2000/svg"><foreignObject/></svg>"#,
            r#"<svg xmlns="http://www.w3.org/2000/svg"><rect onclick="x"/></svg>"#,
            r#"<svg xmlns="http://www.w3.org/2000/svg"><a href="https://example.com">x</a></svg>"#,
            r#"<svg xmlns="http://www.w3.org/2000/svg"><use href="https://example.com/x"/></svg>"#,
        ] {
            let error = save(&document, "svg", "svg", svg.as_bytes()).unwrap_err();
            assert!(!error.is_empty(), "{svg}");
        }
    }

    #[test]
    fn a_safe_svg_is_saved() {
        let (_dir, document) = workspace();
        let svg = r#"<svg xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="g"/></defs><rect fill="url(#g)"/></svg>"#;
        let path = save(&document, "safe", "svg", svg.as_bytes()).unwrap();
        assert!(path.ends_with(".svg"));
    }
}
