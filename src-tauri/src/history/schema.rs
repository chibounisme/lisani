use super::{History, STORAGE};
use rusqlite::Connection;
use std::{fs::DirBuilder, path::Path};

impl History {
    pub(super) fn open(directory: &Path) -> Result<Self, &'static str> {
        let mut folder = DirBuilder::new();
        #[cfg(unix)]
        std::os::unix::fs::DirBuilderExt::mode(&mut folder, 0o700);
        folder
            .recursive(true)
            .create(directory)
            .map_err(|_| STORAGE)?;
        let db = Connection::open(directory.join("history.sqlite3")).map_err(|_| STORAGE)?;
        db.execute_batch(
            "PRAGMA secure_delete=ON; PRAGMA foreign_keys=ON; PRAGMA trusted_schema=OFF;",
        )
        .map_err(|_| STORAGE)?;
        let version = || {
            db.query_row("PRAGMA user_version", [], |row| row.get::<_, i32>(0))
                .map_err(|_| STORAGE)
        };
        if version()? == 3 {
            return Ok(Self(db));
        }
        // Two commands may open the same store during an upgrade. Recheck under the writer lock.
        db.execute_batch("BEGIN IMMEDIATE").map_err(|_| STORAGE)?;
        match version()? {
            0..=2 => db
                .execute_batch(
                    "CREATE TABLE IF NOT EXISTS sessions(
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    created_ms INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec')*1000 AS INTEGER)),
                    summary TEXT NOT NULL,
                    wav BLOB, transcript TEXT, reflection TEXT, mark_ms INTEGER,
                    interrupted INTEGER NOT NULL
                ) STRICT;
                CREATE TABLE IF NOT EXISTS session_reviews(
                    session_id INTEGER PRIMARY KEY REFERENCES sessions(id) ON DELETE CASCADE,
                    content TEXT NOT NULL
                ) STRICT;
                CREATE TABLE IF NOT EXISTS session_phrases(
                    session_id INTEGER PRIMARY KEY REFERENCES sessions(id) ON DELETE CASCADE,
                    spans TEXT NOT NULL
                ) STRICT;
                ALTER TABLE sessions ADD COLUMN owner_id INTEGER REFERENCES sessions(id) ON DELETE CASCADE;
                ALTER TABLE sessions ADD COLUMN answer_number INTEGER;
                CREATE UNIQUE INDEX saved_answer ON sessions(owner_id,answer_number);
                CREATE TABLE IF NOT EXISTS session_moments(
                    session_id INTEGER PRIMARY KEY REFERENCES sessions(id) ON DELETE CASCADE,
                    moments TEXT NOT NULL
                ) STRICT;
                CREATE TABLE IF NOT EXISTS session_frames(
                    session_id INTEGER REFERENCES sessions(id) ON DELETE CASCADE,
                    at_ms INTEGER NOT NULL, jpeg BLOB NOT NULL,
                    PRIMARY KEY(session_id,at_ms)
                ) STRICT;
                PRAGMA user_version=3;",
                )
                .map_err(|_| STORAGE)?,
            3 => {}
            _ => return Err("This history needs a newer version of Lisani."),
        }
        db.execute_batch("COMMIT").map_err(|_| STORAGE)?;
        Ok(Self(db))
    }
}
