use super::*;

fn compile_text(text: &str) -> CompileResponse {
    compile(CompileRequest {
        text: text.to_string(),
        file_path: None,
    })
}

#[test]
fn a_dollar_amount_is_not_math() {
    let response = compile_text("It costs $5 and $10.");
    assert!(
        response.semantic.math.is_empty(),
        "{:?}",
        response.semantic.math
    );
}

#[test]
fn inline_math_keeps_underscores() {
    let response = compile_text("Value $a_1$ here.");
    assert_eq!(response.semantic.math, vec!["a_1"]);
    assert!(response.html.contains("data-katex=\"a_1\""));
    assert!(response.html.contains("math-rendered"));
}

#[test]
fn math_inside_code_stays_literal() {
    let response = compile_text("Use `$a_1$` literally.\n\n```\n$x$\n```\n");
    assert!(
        response.semantic.math.is_empty(),
        "{:?}",
        response.semantic.math
    );
}

#[test]
fn bracket_delimiters_become_display_math() {
    let response = compile_text("\\[x + y\\]\n");
    assert!(response.semantic.math.iter().any(|math| math == "x + y"));
    assert!(response.html.contains("data-katex-display"));
}

#[test]
fn a_labelled_block_keeps_its_id() {
    let response = compile_text("$$\nx = 1\n$$ {#eq:test}\n");
    let equation = response
        .document_ast
        .blocks
        .iter()
        .find_map(|block| match block {
            DocumentBlock::Equation { id, .. } => Some(id.clone()),
            _ => None,
        })
        .flatten();
    assert_eq!(equation.as_deref(), Some("eq:test"));
    assert_eq!(response.semantic.math, vec!["x = 1"]);
}

#[test]
fn html_and_epub_exports_carry_mathml() {
    use crate::export::{math_hash, render_epub_bytes, render_full_html};
    let response = compile_text("Inline $x^2$ math.\n");
    let hash = math_hash("x^2", false);
    let options = json!({
        "renderedAssets": { hash: "<math><mi>x</mi><msup><mn>2</mn></msup></math>" },
        "includeManifest": true,
    });
    let html = render_full_html(&response, &options);
    assert!(html.contains("<math"), "HTML export should embed MathML");

    let epub = render_epub_bytes(&response, &response.export_manifest, &options).expect("epub");
    let content = zip_entry_text(&epub, "OEBPS/content.opf");
    assert!(content.contains("properties=\"mathml\""), "{content}");
    let document = zip_entry_text(&epub, "OEBPS/document.xhtml");
    assert!(document.contains("<math"), "EPUB should embed MathML");
}

#[test]
fn injected_mathml_is_rejected() {
    use crate::export::{apply_mathml, math_hash, RenderedAssets};
    let html = "<span class=\"math-rendered\" data-katex=\"x\">x</span>";
    let hash = math_hash("x", false);
    let options = json!({ "renderedAssets": { hash: "<math><script>alert(1)</script></math>" } });
    let (out, missing) = apply_mathml(html, &RenderedAssets::from_options(&options));
    assert_eq!(missing, 1);
    assert!(out.contains(">x</span>"));
    assert!(!out.contains("<script"));
}

#[test]
fn docx_embeds_omml_for_equations_and_inline_math() {
    use crate::export::{math_hash, render_docx_bytes};
    let response = compile_text("Inline $x^2$ math.\n\n$$\ny = 1\n$$ {#eq:one}\n");
    let inline = math_hash("x^2", false);
    let block = math_hash("y = 1", true);
    let options = json!({
        "renderedAssets": {
            inline: "<math><msup><mi>x</mi><mn>2</mn></msup></math>",
            block: "<math><mi>y</mi><mo>=</mo><mn>1</mn></math>",
        }
    });
    let docx = render_docx_bytes(&response, &options).expect("docx");
    let document = zip_entry_text(&docx, "word/document.xml");
    assert!(
        document.contains("xmlns:m="),
        "the math namespace is declared"
    );
    assert!(
        document.contains("<m:oMathPara>"),
        "a labelled equation is a math paragraph"
    );
    assert!(
        document.contains("<m:oMath>"),
        "inline math is an inline math element"
    );
}

#[test]
fn docx_falls_back_with_one_warning_for_unsupported_math() {
    use crate::export::{math_hash, render_docx_bytes};
    let response = compile_text("$$\ny = 1\n$$ {#eq:bad}\n");
    let hash = math_hash("y = 1", true);
    let options = json!({
        "renderedAssets": { hash: "<math><merror><mi>y</mi></merror></math>" }
    });
    let docx = render_docx_bytes(&response, &options).expect("docx");
    let document = zip_entry_text(&docx, "word/document.xml");
    assert!(document.contains("[math warning:"));
    assert!(document.contains("merror"));
    assert_eq!(document.matches("[math warning:").count(), 1);
    assert!(!document.contains("<m:oMathPara>"));
}
