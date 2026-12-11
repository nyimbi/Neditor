use crate::ipc_error::IpcError;

pub fn create(conn: &rusqlite::Connection) -> Result<(), IpcError> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS files (
             path TEXT PRIMARY KEY,
             mtime INTEGER NOT NULL,
             size INTEGER NOT NULL,
             hash TEXT NOT NULL
         );
         CREATE TABLE IF NOT EXISTS chunks (
             id INTEGER PRIMARY KEY,
             path TEXT NOT NULL REFERENCES files(path) ON DELETE CASCADE,
             heading_path TEXT NOT NULL,
             start_line INTEGER NOT NULL,
             end_line INTEGER NOT NULL,
             text TEXT NOT NULL,
             chunk_hash TEXT NOT NULL
         );
         CREATE INDEX IF NOT EXISTS chunks_path ON chunks(path);
         CREATE INDEX IF NOT EXISTS chunks_hash ON chunks(chunk_hash);
         CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts USING fts5(path UNINDEXED, title, content);
         CREATE TABLE IF NOT EXISTS vectors (
             chunk_hash TEXT NOT NULL,
             model_digest TEXT NOT NULL,
             template_version INTEGER NOT NULL,
             dim INTEGER NOT NULL,
             data BLOB NOT NULL,
             PRIMARY KEY (chunk_hash, model_digest, template_version, dim)
         );
         CREATE TABLE IF NOT EXISTS meta (
             key TEXT PRIMARY KEY,
             value TEXT NOT NULL
         );
         CREATE TABLE IF NOT EXISTS links (
             src TEXT NOT NULL,
             dst TEXT NOT NULL,
             anchor TEXT NOT NULL,
             line INTEGER NOT NULL
         );
         CREATE INDEX IF NOT EXISTS links_dst ON links(dst);
         CREATE TABLE IF NOT EXISTS link_files (
             path TEXT PRIMARY KEY,
             mtime INTEGER NOT NULL,
             size INTEGER NOT NULL
         );",
    )
    .map_err(|e| IpcError::new("index.open", e.to_string()))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ai::index::Index;
    use tempfile::TempDir;

    fn insert_file(idx: &Index, path: &str) {
        idx.conn
            .execute(
                "INSERT INTO files (path, mtime, size, hash) VALUES (?1, 1, 1, 'h')",
                [path],
            )
            .unwrap();
    }

    #[test]
    fn fresh_create() {
        let dir = TempDir::new().unwrap();
        let idx = Index::open(dir.path(), dir.path()).unwrap();
        let v: i32 = idx
            .conn
            .pragma_query_value(None, "user_version", |r| r.get(0))
            .unwrap();
        assert_eq!(v, crate::ai::index::SCHEMA_VERSION);
    }

    #[test]
    fn version_bump_rebuilds() {
        let dir = TempDir::new().unwrap();
        let idx = Index::open(dir.path(), dir.path()).unwrap();
        idx.conn
            .pragma_update(None, "user_version", 999i32)
            .unwrap();
        drop(idx);
        let idx2 = Index::open(dir.path(), dir.path()).unwrap();
        let v: i32 = idx2
            .conn
            .pragma_query_value(None, "user_version", |r| r.get(0))
            .unwrap();
        assert_eq!(v, crate::ai::index::SCHEMA_VERSION);
    }

    #[test]
    fn corrupt_file_rebuilds() {
        let dir = TempDir::new().unwrap();
        std::fs::write(dir.path().join("index.db"), b"not a db").unwrap();
        let idx = Index::open(dir.path(), dir.path()).unwrap();
        assert!(idx.conn.is_autocommit());
    }

    #[test]
    fn fts_insert_and_delete() {
        let dir = TempDir::new().unwrap();
        let idx = Index::open(dir.path(), dir.path()).unwrap();
        insert_file(&idx, "a.md");
        idx.conn
            .execute(
                "INSERT INTO chunks (path, heading_path, start_line, end_line, text, chunk_hash) VALUES ('a.md', '', 1, 1, 'hello world', 'h1')",
                [],
            )
            .unwrap();
        idx.conn
            .execute(
                "INSERT INTO chunks_fts (path, content) VALUES ('a.md', 'hello world')",
                [],
            )
            .unwrap();
        let n: i64 = idx
            .conn
            .query_row("SELECT count(*) FROM chunks_fts", [], |r| r.get(0))
            .unwrap();
        assert_eq!(n, 1);
        idx.delete_file("a.md").unwrap();
        let n: i64 = idx
            .conn
            .query_row("SELECT count(*) FROM chunks_fts", [], |r| r.get(0))
            .unwrap();
        assert_eq!(n, 0);
        let n: i64 = idx
            .conn
            .query_row("SELECT count(*) FROM files", [], |r| r.get(0))
            .unwrap();
        assert_eq!(n, 0);
    }

    #[test]
    fn deleting_file_leaves_no_rows() {
        let dir = TempDir::new().unwrap();
        let idx = Index::open(dir.path(), dir.path()).unwrap();
        insert_file(&idx, "b.md");
        idx.conn
            .execute(
                "INSERT INTO chunks_fts (path, content) VALUES ('b.md', 'x')",
                [],
            )
            .unwrap();
        idx.delete_file("b.md").unwrap();
        let n: i64 = idx
            .conn
            .query_row("SELECT count(*) FROM files WHERE path='b.md'", [], |r| {
                r.get(0)
            })
            .unwrap();
        assert_eq!(n, 0);
    }
}
