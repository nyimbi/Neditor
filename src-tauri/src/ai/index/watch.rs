use std::path::{Path, PathBuf};
use std::sync::mpsc::{Receiver, RecvTimeoutError};
use std::time::{Duration, Instant};

use tokio_util::sync::CancellationToken;

use crate::ai::index::ingest::update_paths;
use crate::ai::index::Index;
use crate::ipc_error::IpcError;

const DEBOUNCE: Duration = Duration::from_millis(1000);
pub(crate) const POLL_INTERVAL: Duration = Duration::from_secs(60);

/// A recursive watcher over a workspace root.
///
/// With the `native-watch` feature the OS delivers events; without it (or if
/// the watcher cannot start) the caller polls `reconcile` every
/// `POLL_INTERVAL` and the reason is reported through `poll_reason`.
pub(crate) struct WorkspaceWatcher {
    #[cfg(feature = "native-watch")]
    _watcher: Option<notify::RecommendedWatcher>,
    events: Option<Receiver<Vec<PathBuf>>>,
    poll_reason: Option<String>,
}

impl WorkspaceWatcher {
    /// Why event watching is unavailable, if it is. The caller then polls.
    pub(crate) fn poll_reason(&self) -> Option<&str> {
        self.poll_reason.as_deref()
    }

    /// Wait for the next debounced batch of workspace changes and apply it.
    ///
    /// Returns `false` when cancelled or when `deadline` passes with no
    /// events. Events are coalesced for one second of silence after the last
    /// one. In polling mode this does nothing; the caller reconciles instead.
    pub(crate) fn apply_next(
        &self,
        index: &Index,
        root: &Path,
        cancel: &CancellationToken,
        deadline: Duration,
    ) -> Result<bool, IpcError> {
        let Some(events) = &self.events else {
            return Ok(false);
        };
        let started = Instant::now();
        let mut paths: Vec<PathBuf> = match events.recv_timeout(deadline) {
            Ok(paths) => paths,
            Err(RecvTimeoutError::Timeout) | Err(RecvTimeoutError::Disconnected) => {
                return Ok(false)
            }
        };
        loop {
            if cancel.is_cancelled() {
                return Ok(false);
            }
            if started.elapsed() > deadline {
                break;
            }
            match events.recv_timeout(DEBOUNCE) {
                Ok(more) => {
                    paths.extend(more);
                    if started.elapsed() > deadline {
                        break;
                    }
                }
                Err(_) => break,
            }
        }
        paths.sort();
        paths.dedup();
        paths.retain(|p| p.starts_with(root));
        if paths.is_empty() {
            return Ok(false);
        }
        update_paths(index, root, &paths)?;
        Ok(true)
    }
}

/// Start watching `root` recursively. Never fails: when the native watcher is
/// unavailable the result polls instead and carries the reason.
pub(crate) fn start(root: &Path) -> WorkspaceWatcher {
    #[cfg(feature = "native-watch")]
    {
        match start_native(root) {
            Ok((watcher, events)) => {
                return WorkspaceWatcher {
                    _watcher: Some(watcher),
                    events: Some(events),
                    poll_reason: None,
                }
            }
            Err(reason) => {
                return WorkspaceWatcher {
                    _watcher: None,
                    events: None,
                    poll_reason: Some(reason),
                }
            }
        }
    }
    #[cfg(not(feature = "native-watch"))]
    {
        let _ = root;
        WorkspaceWatcher {
            events: None,
            poll_reason: Some("Native file watching is not available in this build.".into()),
        }
    }
}

#[cfg(feature = "native-watch")]
fn start_native(
    root: &Path,
) -> Result<(notify::RecommendedWatcher, Receiver<Vec<PathBuf>>), String> {
    use notify::{Config, Event, RecommendedWatcher, RecursiveMode, Watcher};

    let (tx, rx) = std::sync::mpsc::channel::<Vec<PathBuf>>();
    let root_owned = root.to_path_buf();
    // The OS may report paths through a resolved prefix (for example
    // /private/var for /var on macOS), so rebase them onto the caller's root.
    let canonical_root = std::fs::canonicalize(root).unwrap_or_else(|_| root.to_path_buf());
    let mut watcher = RecommendedWatcher::new(
        move |result: notify::Result<Event>| {
            let Ok(event) = result else { return };
            if !crate::filesystem_watch::notify_event_should_emit(&event.kind) {
                return;
            }
            let paths: Vec<PathBuf> = event
                .paths
                .into_iter()
                .filter_map(|p| {
                    if let Ok(rel) = p.strip_prefix(&root_owned) {
                        Some(root_owned.join(rel))
                    } else if let Ok(rel) = p.strip_prefix(&canonical_root) {
                        Some(root_owned.join(rel))
                    } else {
                        None
                    }
                })
                .collect();
            if !paths.is_empty() {
                let _ = tx.send(paths);
            }
        },
        Config::default(),
    )
    .map_err(|e| format!("Native file watcher unavailable: {e}"))?;
    watcher.watch(root, RecursiveMode::Recursive).map_err(|e| {
        format!(
            "Native file watcher unavailable for {}: {e}",
            root.display()
        )
    })?;
    Ok((watcher, rx))
}

#[cfg(all(test, feature = "native-watch", unix))]
mod tests {
    use super::*;
    use crate::ai::index::ingest::reconcile;
    use tempfile::TempDir;

    fn setup() -> (TempDir, Index, WorkspaceWatcher) {
        let dir = TempDir::new().unwrap();
        let index = Index::open(dir.path(), dir.path()).unwrap();
        let watcher = start(dir.path());
        assert!(
            watcher.poll_reason().is_none(),
            "{:?}",
            watcher.poll_reason()
        );
        (dir, index, watcher)
    }

    fn drain(index: &Index, root: &Path, watcher: &WorkspaceWatcher) {
        let cancel = CancellationToken::new();
        watcher
            .apply_next(index, root, &cancel, Duration::from_secs(5))
            .expect("apply events");
    }

    fn file_count(index: &Index) -> i64 {
        index
            .conn
            .query_row("SELECT count(*) FROM files", [], |r| r.get(0))
            .unwrap()
    }

    fn chunk_text(index: &Index) -> String {
        index
            .conn
            .query_row("SELECT group_concat(text) FROM chunks", [], |r| r.get(0))
            .unwrap()
    }

    #[test]
    fn create_edit_rename_delete_are_reflected() {
        let (dir, index, watcher) = setup();
        let root = dir.path();

        std::fs::write(root.join("a.md"), "alpha").unwrap();
        drain(&index, root, &watcher);
        assert!(chunk_text(&index).contains("alpha"));

        std::fs::write(root.join("a.md"), "beta beta").unwrap();
        drain(&index, root, &watcher);
        assert!(chunk_text(&index).contains("beta"));

        std::fs::rename(root.join("a.md"), root.join("b.md")).unwrap();
        drain(&index, root, &watcher);
        reconcile(&index, root, &CancellationToken::new(), &mut |_, _| {}).unwrap();
        let paths: String = index
            .conn
            .query_row("SELECT group_concat(path) FROM files", [], |r| r.get(0))
            .unwrap();
        assert!(paths.contains("b.md"));
        assert!(!paths.contains("a.md"));

        std::fs::remove_file(root.join("b.md")).unwrap();
        drain(&index, root, &watcher);
        assert_eq!(file_count(&index), 0);
    }
}
