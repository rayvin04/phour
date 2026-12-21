use crate::models::{DocxBlock, DocxDocument};
use quick_xml::events::Event;
use quick_xml::Reader;
use std::fs::File;
use std::io::Read;
use std::path::Path;
use zip::ZipArchive;

pub fn read_docx_file(path_str: &str) -> Result<DocxDocument, String> {
    let path = Path::new(path_str);
    if !path.exists() {
        return Err(format!("File not found: {}", path_str));
    }

    let file = File::open(path).map_err(|e| format!("Failed to open .docx file: {}", e))?;
    let mut archive =
        ZipArchive::new(file).map_err(|e| format!("Invalid .docx archive: {}", e))?;

    let mut xml_content = String::new();
    {
        let mut doc_xml = archive
            .by_name("word/document.xml")
            .map_err(|_| "Could not locate word/document.xml inside .docx".to_string())?;
        doc_xml
            .read_to_string(&mut xml_content)
            .map_err(|e| format!("Failed reading document.xml: {}", e))?;
    }

    let mut reader = Reader::from_str(&xml_content);
    reader.config_mut().trim_text(false);

    let mut blocks: Vec<DocxBlock> = Vec::new();
    let mut in_paragraph = false;
    let mut in_text = false;
    let mut current_text = String::new();
    let mut current_kind = "paragraph".to_string();

    loop {
        match reader.read_event() {
            Ok(Event::Start(ref e)) => {
                let name = e.name();
                let local = local_name(name.as_ref());
                match local {
                    b"p" => {
                        in_paragraph = true;
                        current_text.clear();
                        current_kind = "paragraph".to_string();
                    }
                    b"t" if in_paragraph => {
                        in_text = true;
                    }
                    b"numPr" if in_paragraph => {
                        if current_kind == "paragraph" {
                            current_kind = "list".to_string();
                        }
                    }
                    b"pStyle" if in_paragraph => {
                        for attr in e.attributes().flatten() {
                            if local_name(attr.key.as_ref()) == b"val" {
                                if let Ok(val) = attr.unescape_value() {
                                    current_kind = classify_style(&val);
                                }
                            }
                        }
                    }
                    _ => {}
                }
            }
            Ok(Event::Empty(ref e)) => {
                let name = e.name();
                let local = local_name(name.as_ref());
                match local {
                    b"br" | b"cr" if in_paragraph => current_text.push('\n'),
                    b"tab" if in_paragraph => current_text.push('\t'),
                    b"pStyle" if in_paragraph => {
                        for attr in e.attributes().flatten() {
                            if local_name(attr.key.as_ref()) == b"val" {
                                if let Ok(val) = attr.unescape_value() {
                                    current_kind = classify_style(&val);
                                }
                            }
                        }
                    }
                    _ => {}
                }
            }
            Ok(Event::Text(e)) => {
                if in_paragraph && in_text {
                    if let Ok(t) = e.unescape() {
                        current_text.push_str(&t);
                    }
                }
            }
            Ok(Event::End(ref e)) => {
                let name = e.name();
                let local = local_name(name.as_ref());
                match local {
                    b"t" => in_text = false,
                    b"p" => {
                        in_paragraph = false;
                        let trimmed = current_text.trim();
                        if !trimmed.is_empty() {
                            blocks.push(DocxBlock {
                                kind: current_kind.clone(),
                                text: trimmed.to_string(),
                            });
                        }
                    }
                    _ => {}
                }
            }
            Ok(Event::Eof) => break,
            Err(e) => return Err(format!("XML parse error in .docx: {}", e)),
            _ => {}
        }
    }

    let mut md_lines: Vec<String> = Vec::with_capacity(blocks.len());
    let mut word_count = 0usize;

    for block in &blocks {
        word_count += block.text.split_whitespace().count();
        let line = match block.kind.as_str() {
            "h1" => format!("# {}", block.text),
            "h2" => format!("## {}", block.text),
            "h3" => format!("### {}", block.text),
            "list" => format!("- {}", block.text),
            _ => block.text.clone(),
        };
        md_lines.push(line);
    }

    let file_name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("Document.docx")
        .to_string();

    Ok(DocxDocument {
        file_name,
        file_path: path_str.to_string(),
        blocks,
        markdown: md_lines.join("\n\n"),
        word_count,
    })
}

fn local_name(raw: &[u8]) -> &[u8] {
    match raw.iter().rposition(|&b| b == b':') {
        Some(pos) => &raw[pos + 1..],
        None => raw,
    }
}

fn classify_style(val: &str) -> String {
    let lower = val.to_ascii_lowercase();
    if lower.contains("title") || lower == "heading1" || lower == "1" {
        "h1".to_string()
    } else if lower == "heading2" || lower == "subtitle" || lower == "2" {
        "h2".to_string()
    } else if lower.starts_with("heading") || lower == "3" {
        "h3".to_string()
    } else if lower.contains("list") {
        "list".to_string()
    } else {
        "paragraph".to_string()
    }
}
