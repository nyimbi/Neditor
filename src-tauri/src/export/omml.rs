//! MathML to OMML (Office Math Markup Language) for DOCX.
//!
//! The MathML has already been sanitised before it reaches this module; the
//! converter only accepts the elements in the table and reports anything else.

use roxmltree::Node;

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum OmmlError {
    Unsupported(String),
}

/// Convert a whole `<math>` element. Display math is wrapped in
/// `<m:oMathPara>` by the caller.
pub(crate) fn mathml_to_omml(mathml: &str) -> Result<String, OmmlError> {
    let doc = roxmltree::Document::parse(mathml)
        .map_err(|_| OmmlError::Unsupported("mathml".to_string()))?;
    let root = doc.root_element();
    if root.tag_name().name() != "math" {
        return Err(OmmlError::Unsupported(root.tag_name().name().to_string()));
    }
    Ok(format!("<m:oMath>{}</m:oMath>", convert_children(root)?))
}

const NARY: &[char] = &['∑', '∏', '∐', '∫', '∬', '∭', '∮', '⋃', '⋂', '⋁', '⋀'];

const RELATIONS: &[char] = &['=', '<', '>', '≤', '≥', '≈', '≠'];

fn escape(text: &str) -> String {
    crate::escape_xml(text)
}

fn run(text: &str) -> String {
    format!(
        "<m:r><m:t xml:space=\"preserve\">{}</m:t></m:r>",
        escape(text)
    )
}

fn run_with_properties(text: &str, properties: &str) -> String {
    format!(
        "<m:r><m:rPr>{properties}</m:rPr><m:t xml:space=\"preserve\">{}</m:t></m:r>",
        escape(text)
    )
}

fn upright() -> &'static str {
    "<m:sty m:val=\"p\"/>"
}

fn text_of(node: Node) -> String {
    node.descendants()
        .filter(|child| child.is_text())
        .filter_map(|child| child.text())
        .collect::<String>()
}

fn element_children<'a, 'input>(node: Node<'a, 'input>) -> Vec<Node<'a, 'input>> {
    node.children().filter(|child| child.is_element()).collect()
}

fn attribute(node: Node, name: &str) -> Option<String> {
    node.attribute(name).map(str::to_string)
}

fn convert_children(node: Node) -> Result<String, OmmlError> {
    let children = element_children(node);
    let mut out = String::new();
    let mut index = 0;
    while index < children.len() {
        let (piece, consumed) = convert_at(&children, index)?;
        out.push_str(&piece);
        index += consumed;
    }
    Ok(out)
}

fn convert_at(children: &[Node], index: usize) -> Result<(String, usize), OmmlError> {
    let node = children[index];
    if let Some(nary) = nary(children, index)? {
        return Ok(nary);
    }
    Ok((convert(node)?, 1))
}

fn child<'a, 'input>(node: Node<'a, 'input>, index: usize) -> Option<Node<'a, 'input>> {
    element_children(node).into_iter().nth(index)
}

fn convert(node: Node) -> Result<String, OmmlError> {
    let name = node.tag_name().name();
    match name {
        "math" | "mstyle" | "mpadded" => Ok(convert_children(node)?),
        "semantics" => match element_children(node).first() {
            Some(first) => convert(*first),
            None => Ok(String::new()),
        },
        "mrow" => {
            let children = element_children(node);
            if let (Some(first), Some(last)) = (children.first(), children.last()) {
                if first.tag_name().name() == "mo"
                    && last.tag_name().name() == "mo"
                    && first.attribute("fence") == Some("true")
                    && last.attribute("fence") == Some("true")
                    && children.len() >= 2
                {
                    let begin = fence_char(text_of(*first));
                    let end = fence_char(text_of(*last));
                    let inner = children[1..children.len() - 1]
                        .iter()
                        .map(|child| convert(*child))
                        .collect::<Result<String, _>>()?;
                    return Ok(format!(
                        "<m:d><m:dPr><m:begChr m:val=\"{}\"/><m:endChr m:val=\"{}\"/></m:dPr><m:e>{inner}</m:e></m:d>",
                        escape(&begin),
                        escape(&end)
                    ));
                }
            }
            Ok(convert_children(node)?)
        }
        "mi" => {
            let text = text_of(node);
            let upright_needed =
                node.attribute("mathvariant") == Some("normal") || text.chars().count() > 1;
            if upright_needed {
                Ok(run_with_properties(&text, upright()))
            } else {
                Ok(run(&text))
            }
        }
        "mn" | "mo" => Ok(run_with_properties(&text_of(node), upright())),
        "mtext" => Ok(run_with_properties(&text_of(node), "<m:nor/>")),
        "mspace" => {
            let width = attribute(node, "width").unwrap_or_default();
            if width_is_positive(&width) {
                Ok(run(" "))
            } else {
                Ok(String::new())
            }
        }
        "mfrac" => {
            let num = child(node, 0).map(convert).transpose()?.unwrap_or_default();
            let den = child(node, 1).map(convert).transpose()?.unwrap_or_default();
            let properties = if node.attribute("linethickness") == Some("0px") {
                "<m:fPr><m:type m:val=\"noBar\"/></m:fPr>"
            } else {
                ""
            };
            Ok(format!(
                "<m:f>{properties}<m:num>{num}</m:num><m:den>{den}</m:den></m:f>"
            ))
        }
        "msup" => {
            let base = child(node, 0).map(convert).transpose()?.unwrap_or_default();
            let sup = child(node, 1).map(convert).transpose()?.unwrap_or_default();
            Ok(format!(
                "<m:sSup><m:e>{base}</m:e><m:sup>{sup}</m:sup></m:sSup>"
            ))
        }
        "msub" => {
            let base = child(node, 0).map(convert).transpose()?.unwrap_or_default();
            let sub = child(node, 1).map(convert).transpose()?.unwrap_or_default();
            Ok(format!(
                "<m:sSub><m:e>{base}</m:e><m:sub>{sub}</m:sub></m:sSub>"
            ))
        }
        "msubsup" => {
            let base = child(node, 0).map(convert).transpose()?.unwrap_or_default();
            let sub = child(node, 1).map(convert).transpose()?.unwrap_or_default();
            let sup = child(node, 2).map(convert).transpose()?.unwrap_or_default();
            Ok(format!(
                "<m:sSubSup><m:e>{base}</m:e><m:sub>{sub}</m:sub><m:sup>{sup}</m:sup></m:sSubSup>"
            ))
        }
        "msqrt" => Ok(format!(
            "<m:rad><m:radPr><m:degHide m:val=\"1\"/></m:radPr><m:deg/><m:e>{}</m:e></m:rad>",
            convert_children(node)?
        )),
        "mroot" => {
            let base = child(node, 0).map(convert).transpose()?.unwrap_or_default();
            let degree = child(node, 1).map(convert).transpose()?.unwrap_or_default();
            Ok(format!(
                "<m:rad><m:deg>{degree}</m:deg><m:e>{base}</m:e></m:rad>"
            ))
        }
        "mover" => {
            let base = child(node, 0).map(convert).transpose()?.unwrap_or_default();
            let over = child(node, 1);
            match over {
                Some(over)
                    if node.attribute("accent") == Some("true")
                        && over.tag_name().name() == "mo" =>
                {
                    let chr = accent_char(text_of(over));
                    Ok(format!(
                        "<m:acc><m:accPr><m:chr m:val=\"{}\"/></m:accPr><m:e>{base}</m:e></m:acc>",
                        escape(&chr.to_string())
                    ))
                }
                Some(over) if text_of(over).trim() == "‾" => Ok(format!(
                    "<m:bar><m:barPr><m:pos m:val=\"top\"/></m:barPr><m:e>{base}</m:e></m:bar>"
                )),
                Some(over) => Ok(format!(
                    "<m:limUpp><m:e>{base}</m:e><m:lim>{}</m:lim></m:limUpp>",
                    convert(over)?
                )),
                None => Ok(base),
            }
        }
        "munder" => {
            let base = child(node, 0).map(convert).transpose()?.unwrap_or_default();
            let under = child(node, 1);
            match under {
                Some(under) if text_of(under).trim() == "_" => Ok(format!(
                    "<m:bar><m:barPr><m:pos m:val=\"bot\"/></m:barPr><m:e>{base}</m:e></m:bar>"
                )),
                Some(under) => Ok(format!(
                    "<m:limLow><m:e>{base}</m:e><m:lim>{}</m:lim></m:limLow>",
                    convert(under)?
                )),
                None => Ok(base),
            }
        }
        "munderover" => {
            let low = convert_under_over(node, "munder")?;
            Ok(format!(
                "<m:limUpp><m:e>{low}</m:e><m:lim>{}</m:lim></m:limUpp>",
                child(node, 2).map(convert).transpose()?.unwrap_or_default()
            ))
        }
        "mtable" => Ok(format!("<m:m>{}</m:m>", convert_children(node)?)),
        "mtr" => Ok(format!("<m:mr>{}</m:mr>", convert_children(node)?)),
        "mtd" => Ok(format!("<m:e>{}</m:e>", convert_children(node)?)),
        "mphantom" => Ok(format!(
            "<m:phant><m:phantPr><m:show m:val=\"0\"/></m:phantPr><m:e>{}</m:e></m:phant>",
            convert_children(node)?
        )),
        other => Err(OmmlError::Unsupported(other.to_string())),
    }
}

fn convert_under_over(node: Node, _form: &str) -> Result<String, OmmlError> {
    let base = child(node, 0).map(convert).transpose()?.unwrap_or_default();
    let under = child(node, 1).map(convert).transpose()?.unwrap_or_default();
    Ok(format!(
        "<m:limLow><m:e>{base}</m:e><m:lim>{under}</m:lim></m:limLow>"
    ))
}

fn fence_char(text: String) -> String {
    let trimmed = text.trim().to_string();
    if trimmed == "." {
        String::new()
    } else {
        trimmed
    }
}

fn accent_char(text: String) -> char {
    match text.trim() {
        "→" => '\u{20d7}',
        "^" => '\u{302}',
        "~" => '\u{303}',
        "˙" => '\u{307}',
        other => other.chars().next().unwrap_or(' '),
    }
}

fn width_is_positive(width: &str) -> bool {
    let value = width
        .trim()
        .trim_end_matches(|c: char| c.is_ascii_alphabetic() || c == '%');
    value
        .parse::<f64>()
        .map(|number| number > 0.0)
        .unwrap_or(false)
}

/// N-ary operator: the base is an `mo` in the NARY set, and the body runs to
/// the next relation operator or the end of the row.
fn nary(children: &[Node], index: usize) -> Result<Option<(String, usize)>, OmmlError> {
    let node = children[index];
    let name = node.tag_name().name();
    if !matches!(
        name,
        "msub" | "msup" | "msubsup" | "munder" | "mover" | "munderover"
    ) {
        return Ok(None);
    }
    let Some(base) = child(node, 0) else {
        return Ok(None);
    };
    if base.tag_name().name() != "mo" {
        return Ok(None);
    }
    let chr_text = text_of(base);
    let Some(chr) = chr_text.trim().chars().next() else {
        return Ok(None);
    };
    if !NARY.contains(&chr) {
        return Ok(None);
    }
    let over_under = matches!(name, "munder" | "mover" | "munderover");
    let mut sub = String::new();
    let mut sup = String::new();
    match name {
        "msub" | "munder" => sub = child(node, 1).map(convert).transpose()?.unwrap_or_default(),
        "msup" | "mover" => sup = child(node, 1).map(convert).transpose()?.unwrap_or_default(),
        _ => {
            sub = child(node, 1).map(convert).transpose()?.unwrap_or_default();
            sup = child(node, 2).map(convert).transpose()?.unwrap_or_default();
        }
    }
    // The body: following siblings until a relation operator.
    let mut body = String::new();
    let mut consumed = 1usize;
    for sibling in &children[index + 1..] {
        if sibling.tag_name().name() == "mo" {
            let text = text_of(*sibling).trim().to_string();
            if text
                .chars()
                .next()
                .map(|c| RELATIONS.contains(&c))
                .unwrap_or(false)
            {
                break;
            }
        }
        body.push_str(&convert(*sibling)?);
        consumed += 1;
    }
    let mut properties = format!(
        "<m:chr m:val=\"{}\"/><m:limLoc m:val=\"{}\"/>",
        escape(&chr.to_string()),
        if over_under { "undOvr" } else { "subSup" }
    );
    if sub.is_empty() {
        properties.push_str("<m:subHide m:val=\"1\"/>");
    }
    if sup.is_empty() {
        properties.push_str("<m:supHide m:val=\"1\"/>");
    }
    Ok(Some((
        format!(
            "<m:nary><m:naryPr>{properties}</m:naryPr><m:sub>{sub}</m:sub><m:sup>{sup}</m:sup><m:e>{body}</m:e></m:nary>"
        ),
        consumed,
    )))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn convert_fragment(mathml: &str) -> Result<String, OmmlError> {
        let doc = roxmltree::Document::parse(mathml).expect("xml");
        convert(doc.root_element())
    }

    #[test]
    fn table_rows() {
        let cases: &[(&str, &str)] = &[
            ("<math><mi>x</mi></math>", "<m:r><m:t xml:space=\"preserve\">x</m:t></m:r>"),
            ("<semantics><mi>y</mi><annotation>note</annotation></semantics>", "<m:r><m:t xml:space=\"preserve\">y</m:t></m:r>"),
            ("<mrow><mi>a</mi><mi>b</mi></mrow>", "<m:r><m:t xml:space=\"preserve\">a</m:t></m:r><m:r><m:t xml:space=\"preserve\">b</m:t></m:r>"),
            ("<mi mathvariant=\"normal\">d</mi>", "<m:r><m:rPr><m:sty m:val=\"p\"/></m:rPr><m:t xml:space=\"preserve\">d</m:t></m:r>"),
            ("<mi>dx</mi>", "<m:r><m:rPr><m:sty m:val=\"p\"/></m:rPr><m:t xml:space=\"preserve\">dx</m:t></m:r>"),
            ("<mn>12</mn>", "<m:r><m:rPr><m:sty m:val=\"p\"/></m:rPr><m:t xml:space=\"preserve\">12</m:t></m:r>"),
            ("<mtext>hi</mtext>", "<m:r><m:rPr><m:nor/></m:rPr><m:t xml:space=\"preserve\">hi</m:t></m:r>"),
            ("<mspace width=\"1em\"/>", "<m:r><m:t xml:space=\"preserve\"> </m:t></m:r>"),
            ("<mspace width=\"0em\"/>", ""),
            ("<mfrac><mi>a</mi><mi>b</mi></mfrac>", "<m:f><m:num><m:r><m:t xml:space=\"preserve\">a</m:t></m:r></m:num><m:den><m:r><m:t xml:space=\"preserve\">b</m:t></m:r></m:den></m:f>"),
            ("<mfrac linethickness=\"0px\"><mi>a</mi><mi>b</mi></mfrac>", "<m:f><m:fPr><m:type m:val=\"noBar\"/></m:fPr><m:num><m:r><m:t xml:space=\"preserve\">a</m:t></m:r></m:num><m:den><m:r><m:t xml:space=\"preserve\">b</m:t></m:r></m:den></m:f>"),
            ("<msup><mi>x</mi><mn>2</mn></msup>", "<m:sSup><m:e><m:r><m:t xml:space=\"preserve\">x</m:t></m:r></m:e><m:sup><m:r><m:rPr><m:sty m:val=\"p\"/></m:rPr><m:t xml:space=\"preserve\">2</m:t></m:r></m:sup></m:sSup>"),
            ("<msub><mi>x</mi><mn>i</mn></msub>", "<m:sSub><m:e><m:r><m:t xml:space=\"preserve\">x</m:t></m:r></m:e><m:sub><m:r><m:rPr><m:sty m:val=\"p\"/></m:rPr><m:t xml:space=\"preserve\">i</m:t></m:r></m:sub></m:sSub>"),
            ("<msqrt><mi>x</mi></msqrt>", "<m:rad><m:radPr><m:degHide m:val=\"1\"/></m:radPr><m:deg/><m:e><m:r><m:t xml:space=\"preserve\">x</m:t></m:r></m:e></m:rad>"),
            ("<mroot><mi>x</mi><mn>3</mn></mroot>", "<m:rad><m:deg><m:r><m:rPr><m:sty m:val=\"p\"/></m:rPr><m:t xml:space=\"preserve\">3</m:t></m:r></m:deg><m:e><m:r><m:t xml:space=\"preserve\">x</m:t></m:r></m:e></m:rad>"),
            ("<mover accent=\"true\"><mi>x</mi><mo>→</mo></mover>", "<m:acc><m:accPr><m:chr m:val=\"⃗\"/></m:accPr><m:e><m:r><m:t xml:space=\"preserve\">x</m:t></m:r></m:e></m:acc>"),
            ("<mover><mi>x</mi><mo>‾</mo></mover>", "<m:bar><m:barPr><m:pos m:val=\"top\"/></m:barPr><m:e><m:r><m:t xml:space=\"preserve\">x</m:t></m:r></m:e></m:bar>"),
            ("<munder><mi>x</mi><mo>_</mo></munder>", "<m:bar><m:barPr><m:pos m:val=\"bot\"/></m:barPr><m:e><m:r><m:t xml:space=\"preserve\">x</m:t></m:r></m:e></m:bar>"),
            ("<mover><mi>x</mi><mi>y</mi></mover>", "<m:limUpp><m:e><m:r><m:t xml:space=\"preserve\">x</m:t></m:r></m:e><m:lim><m:r><m:t xml:space=\"preserve\">y</m:t></m:r></m:lim></m:limUpp>"),
            ("<munder><mi>x</mi><mi>y</mi></munder>", "<m:limLow><m:e><m:r><m:t xml:space=\"preserve\">x</m:t></m:r></m:e><m:lim><m:r><m:t xml:space=\"preserve\">y</m:t></m:r></m:lim></m:limLow>"),
            ("<mrow><mo fence=\"true\">(</mo><mi>x</mi><mo fence=\"true\">)</mo></mrow>", "<m:d><m:dPr><m:begChr m:val=\"(\"/><m:endChr m:val=\")\"/></m:dPr><m:e><m:r><m:t xml:space=\"preserve\">x</m:t></m:r></m:e></m:d>"),
            ("<mrow><mo fence=\"true\">.</mo><mi>x</mi><mo fence=\"true\">.</mo></mrow>", "<m:d><m:dPr><m:begChr m:val=\"\"/><m:endChr m:val=\"\"/></m:dPr><m:e><m:r><m:t xml:space=\"preserve\">x</m:t></m:r></m:e></m:d>"),
            ("<mtable><mtr><mtd><mi>a</mi></mtd></mtr></mtable>", "<m:m><m:mr><m:e><m:r><m:t xml:space=\"preserve\">a</m:t></m:r></m:e></m:mr></m:m>"),
            ("<mphantom><mi>x</mi></mphantom>", "<m:phant><m:phantPr><m:show m:val=\"0\"/></m:phantPr><m:e><m:r><m:t xml:space=\"preserve\">x</m:t></m:r></m:e></m:phant>"),
        ];
        for (mathml, expected) in cases {
            let wrapped = if mathml.starts_with("<math") {
                mathml.to_string()
            } else {
                format!("<math>{mathml}</math>")
            };
            let doc = roxmltree::Document::parse(&wrapped).expect("xml");
            let root = doc.root_element();
            let output = convert_children(root).expect(mathml);
            assert_eq!(output, *expected, "{mathml}");
        }
    }

    #[test]
    fn unsupported_elements_are_named() {
        assert_eq!(
            convert_fragment("<math><merror><mi>x</mi></merror></math>"),
            Err(OmmlError::Unsupported("merror".into()))
        );
        assert_eq!(
            convert_fragment("<math><mglyph/></math>"),
            Err(OmmlError::Unsupported("mglyph".into()))
        );
    }

    #[test]
    fn the_nary_body_ends_before_a_relation() {
        let mathml = "<math><mrow><msup><mo>∑</mo><mi>n</mi></msup><mi>i</mi><mo>=</mo><mi>x</mi></mrow></math>";
        let doc = roxmltree::Document::parse(mathml).expect("xml");
        let output = convert_children(doc.root_element()).expect("convert");
        let nary_body = output
            .split("<m:e>")
            .nth(1)
            .unwrap()
            .split("</m:e>")
            .next()
            .unwrap();
        assert!(nary_body.contains("preserve\">i<"));
        assert!(!nary_body.contains("preserve\">x<"), "{output}");
        assert!(output.contains("<m:chr m:val=\"∑\"/>"));
        assert!(output.contains("<m:limLoc m:val=\"subSup\"/>"));
    }
}
