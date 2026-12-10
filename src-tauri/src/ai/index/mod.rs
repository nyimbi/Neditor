pub(crate) mod chunk;
pub(crate) mod ingest;
pub(crate) mod schema;

use std::path::Path;

use crate::ipc_error::IpcError;

pub(crate) const SCHEMA_VERSION: i32 = 2;

pub(crate) struct Index {
    pub(crate) conn: rusqlite::Connection,
}

impl Index {
    pub fn open(app_data: &Path, _root: &Path) -> Result<Self, IpcError> {
        std::fs::create_dir_all(app_data)
            .map_err(|e| IpcError::new("index.open", e.to_string()))?;
        let db = app_data.join("index.db");

        let mut rebuilt = false;
        let existing = match rusqlite::Connection::open(&db) {
            Ok(c) => Some(c),
            Err(_) => {
                delete_db_files(&db);
                rebuilt = true;
                None
            }
        };

        if let Some(conn) = &existing {
            let quick: String = conn
                .query_row("PRAGMA quick_check", [], |r| r.get(0))
                .unwrap_or_else(|_| "corrupt".to_string());
            let version: i32 = conn
                .pragma_query_value(None, "user_version", |r| r.get(0))
                .unwrap_or(0);
            if quick != "ok" || version != SCHEMA_VERSION {
                delete_db_files(&db);
                rebuilt = true;
            }
        }
        drop(existing);

        let conn = if rebuilt {
            let c = rusqlite::Connection::open(&db)
                .map_err(|e| IpcError::new("index.open", e.to_string()))?;
            c.execute_batch(
                "PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=2000;",
            )
            .map_err(|e| IpcError::new("index.open", e.to_string()))?;
            schema::create(&c)?;
            c.pragma_update(None, "user_version", SCHEMA_VERSION)
                .map_err(|e| IpcError::new("index.open", e.to_string()))?;
            c
        } else {
            let conn = rusqlite::Connection::open(&db)
                .map_err(|e| IpcError::new("index.open", e.to_string()))?;
            conn.execute_batch(
                "PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=2000;",
            )
            .map_err(|e| IpcError::new("index.open", e.to_string()))?;
            schema::create(&conn)?;
            conn
        };

        Ok(Self { conn })
    }

    pub fn delete_file(&self, path: &str) -> Result<(), IpcError> {
        let tx = self
            .conn
            .unchecked_transaction()
            .map_err(|e| IpcError::new("index.query", e.to_string()))?;
        self.conn
            .execute("DELETE FROM chunks_fts WHERE path = ?1", [path])
            .map_err(|e| IpcError::new("index.query", e.to_string()))?;
        self.conn
            .execute(
                "DELETE FROM vectors WHERE chunk_hash IN (SELECT chunk_hash FROM chunks WHERE path = ?1)",
                [path],
            )
            .map_err(|e| IpcError::new("index.query", e.to_string()))?;
        self.conn
            .execute("DELETE FROM chunks WHERE path = ?1", [path])
            .map_err(|e| IpcError::new("index.query", e.to_string()))?;
        self.conn
            .execute("DELETE FROM files WHERE path = ?1", [path])
            .map_err(|e| IpcError::new("index.query", e.to_string()))?;
        tx.commit()
            .map_err(|e| IpcError::new("index.query", e.to_string()))?;
        Ok(())
    }

    /// Delete vectors that no chunk references any more.
    pub fn prune_vectors(&self) -> Result<(), IpcError> {
        self.conn
            .execute(
                "DELETE FROM vectors WHERE chunk_hash NOT IN (SELECT chunk_hash FROM chunks)",
                [],
            )
            .map_err(|e| IpcError::new("index.query", e.to_string()))?;
        Ok(())
    }
}

fn delete_db_files(db: &Path) {
    let _ = std::fs::remove_file(db);
    let _ = std::fs::remove_file(format!("{}-wal", db.display()));
    let _ = std::fs::remove_file(format!("{}-shm", db.display()));
}
