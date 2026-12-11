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
