//! Run the Typst sidecar on generated source and map its diagnostics back to
//! the Markdown source.

use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

use crate::diagnostics::{diag, DocumentDiagnostic};
use crate::export::TypstSource;

#[cfg(all(target_os = "macos", target_arch = "aarch64"))]
const TARGET_TRIPLE: &str = "aarch64-apple-darwin";
#[cfg(all(target_os = "macos", target_arch = "x86_64"))]
const TARGET_TRIPLE: &str = "x86_64-apple-darwin";
#[cfg(all(target_os = "windows", target_arch = "aarch64"))]
const TARGET_TRIPLE: &str = "aarch64-pc-windows-msvc";
#[cfg(all(target_os = "windows", target_arch = "x86_64"))]
const TARGET_TRIPLE: &str = "x86_64-pc-windows-msvc";
#[cfg(all(target_os = "linux", target_arch = "aarch64"))]
const TARGET_TRIPLE: &str = "aarch64-unknown-linux-gnu";
#[cfg(all(target_os = "linux", target_arch = "x86_64"))]
const TARGET_TRIPLE: &str = "x86_64-unknown-linux-gnu";

#[cfg(windows)]
const EXE: &str = ".exe";
#[cfg(not(windows))]
const EXE: &str = "";

#[derive(Debug)]
pub(crate) struct TypstRun {
    pub(crate) pdf: Vec<u8>,
    pub(crate) diagnostics: Vec<DocumentDiagnostic>,
}

/// The sidecar next to the app binary, or the prepared development binary.
pub(crate) fn typst_binary_path() -> Option<PathBuf> {
    let exe_dir = std::env::current_exe().ok()?.parent()?.to_path_buf();
    [
        exe_dir.join(format!("typst{EXE}")),
        exe_dir.join(format!("typst-{TARGET_TRIPLE}{EXE}")),
        Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("binaries")
            .join(format!("typst-{TARGET_TRIPLE}{EXE}")),
    ]
    .into_iter()
    .find(|path| path.is_file())
}

/// Map a Typst stderr line (`file:line:col: severity: message`) to a
/// diagnostic in source coordinates.
fn parse_diagnostic(line: &str, source: &TypstSource) -> Option<DocumentDiagnostic> {
    let mut parts = line.splitn(4, ':');
    let _file = parts.next()?;
    let line_number = parts.next()?.trim().parse::<usize>().ok()?;
    let _column = parts.next()?;
    let rest = parts.next()?.trim();
    let (severity, message) = rest.split_once(':')?;
    let severity = match severity.trim() {
        "error" => "error",
        "warning" => "warning",
        _ => return None,
    };
    let mapped = source
        .lines
        .iter()
        .find(|(typst_line, _, _)| *typst_line == line_number);
    let (source_file, source_line) = match mapped {
        Some((_, file, line)) => (Some(file.clone()), Some(*line)),
        None => (None, None),
    };
    Some(diag(
        severity,
        message.trim().to_string(),
        source_file,
        source_line,
        None,
    ))
}

/// Compile `source` in a fresh temp directory, killing the child after
/// `timeout`.
pub(crate) fn run_typst(
    source: &TypstSource,
    resources: &Path,
    timestamp: Option<i64>,
    timeout: Duration,
) -> Result<TypstRun, String> {
    let binary =
        typst_binary_path().ok_or_else(|| "The Typst sidecar is not installed.".to_string())?;
    let dir = tempfile::TempDir::new().map_err(|error| error.to_string())?;
    std::fs::write(dir.path().join("main.typ"), &source.text).map_err(|error| error.to_string())?;
    for (name, path) in &source.assets {
        let target = dir.path().join(name);
        if let Some(parent) = target.parent() {
            std::fs::create_dir_all(parent).map_err(|error| error.to_string())?;
        }
        std::fs::copy(path, &target).map_err(|error| error.to_string())?;
    }
    for (name, bytes) in &source.extra_files {
        let target = dir.path().join(name);
        if let Some(parent) = target.parent() {
            std::fs::create_dir_all(parent).map_err(|error| error.to_string())?;
        }
        std::fs::write(&target, bytes).map_err(|error| error.to_string())?;
    }

    let mut command = Command::new(binary);
    command
        .current_dir(dir.path())
        .arg("compile")
        .arg("--root")
        .arg(".")
        .arg("--package-path")
        .arg(resources.join("typst-packages"))
        .arg("--package-cache-path")
        .arg("./pkgcache")
        .arg("--pdf-standard")
        .arg("ua-1")
        .arg("--diagnostic-format")
        .arg("short");
    if let Some(timestamp) = timestamp {
        command
            .arg("--creation-timestamp")
            .arg(timestamp.to_string());
    }
    command
        .arg("main.typ")
        .arg("out.pdf")
        .stdout(Stdio::null())
        .stderr(Stdio::piped());
    let mut child = command.spawn().map_err(|error| error.to_string())?;

    let started = Instant::now();
    loop {
        match child.try_wait().map_err(|error| error.to_string())? {
            Some(_) => break,
            None if started.elapsed() > timeout => {
                let _ = child.kill();
                let _ = child.wait();
                return Err("Typst timed out.".to_string());
            }
            None => std::thread::sleep(Duration::from_millis(25)),
        }
    }
    let output = child
        .wait_with_output()
        .map_err(|error| error.to_string())?;
    let stderr = String::from_utf8_lossy(&output.stderr);
    let diagnostics: Vec<DocumentDiagnostic> = stderr
        .lines()
        .filter_map(|line| parse_diagnostic(line, source))
        .collect();
    if !output.status.success() {
        return Err(format!("Typst failed: {}", stderr.trim()));
    }
    let pdf = std::fs::read(dir.path().join("out.pdf")).map_err(|error| error.to_string())?;
    Ok(TypstRun { pdf, diagnostics })
}

/// Test-only access to the stderr mapper.
#[cfg(test)]
pub(crate) fn parse_diagnostic_for_test(
    line: &str,
    source: &TypstSource,
) -> Option<DocumentDiagnostic> {
    parse_diagnostic(line, source)
}
