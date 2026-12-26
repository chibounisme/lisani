use super::{History, STORAGE};
use rusqlite::{Connection, OpenFlags};
use std::{fs::DirBuilder, path::Path};

const ARCHIVE: &str = "
    CREATE TABLE IF NOT EXISTS archive_calls(
        id TEXT PRIMARY KEY,
        created_ms INTEGER NOT NULL,
        parent_id TEXT REFERENCES archive_calls(id) ON DELETE CASCADE,
        meta TEXT NOT NULL,
        summary TEXT NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS archive_parent ON archive_calls(parent_id);
    CREATE INDEX IF NOT EXISTS archive_date ON archive_calls(created_ms DESC);
    CREATE TABLE IF NOT EXISTS archive_chunks(
        call_id TEXT NOT NULL REFERENCES archive_calls(id) ON DELETE CASCADE,
        track TEXT NOT NULL,
        at_ms INTEGER NOT NULL,
        duration_ms INTEGER NOT NULL,
        data BLOB NOT NULL,
        PRIMARY KEY(call_id,track,at_ms)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS archive_time ON archive_chunks(call_id,at_ms,track,duration_ms,length(data));
    CREATE INDEX IF NOT EXISTS archive_end ON archive_chunks(call_id,at_ms + max(duration_ms,1))
        WHERE track IN ('you','partner','camera');
    CREATE TABLE IF NOT EXISTS archive_trimmed(
        call_id TEXT NOT NULL REFERENCES archive_calls(id) ON DELETE CASCADE,
        track TEXT NOT NULL,
        PRIMARY KEY(call_id,track)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS archive_deleted(id TEXT PRIMARY KEY) STRICT;
    CREATE TRIGGER IF NOT EXISTS archive_forget AFTER DELETE ON archive_calls
    BEGIN
        INSERT INTO archive_deleted(id) VALUES(old.id);
    END;
    PRAGMA user_version=4;";

#[cfg(unix)]
fn private(path: &Path, folder: bool) -> Result<(), &'static str> {
    use std::os::unix::fs::{MetadataExt, PermissionsExt};
    let entry = path.symlink_metadata().map_err(|_| STORAGE)?;
    if (folder && !entry.is_dir()) || (!folder && (!entry.is_file() || entry.nlink() != 1)) {
        return Err(STORAGE);
    }
    let mut permissions = entry.permissions();
    if permissions.mode() & 0o077 != 0 {
        permissions.set_mode(permissions.mode() & !0o077);
        std::fs::set_permissions(path, permissions).map_err(|_| STORAGE)?;
    }
    Ok(())
}

impl History {
    pub(super) fn open(directory: &Path) -> Result<Self, &'static str> {
        let mut folder = DirBuilder::new();
        #[cfg(unix)]
        std::os::unix::fs::DirBuilderExt::mode(&mut folder, 0o700);
        folder
            .recursive(true)
            .create(directory)
            .map_err(|_| STORAGE)?;
        #[cfg(unix)]
        private(directory, true)?;
        let file = directory
            .canonicalize()
            .map_err(|_| STORAGE)?
            .join("history.sqlite3");
        let db = Connection::open_with_flags(
            &file,
            OpenFlags::default() | OpenFlags::SQLITE_OPEN_NOFOLLOW,
        )
        .map_err(|_| STORAGE)?;
        #[cfg(unix)]
        private(&file, false)?;
        db.execute_batch(
            "PRAGMA secure_delete=ON; PRAGMA foreign_keys=ON; PRAGMA trusted_schema=OFF;",
        )
        .map_err(|_| STORAGE)?;
        let version = || {
            db.query_row("PRAGMA user_version", [], |row| row.get::<_, i32>(0))
                .map_err(|_| STORAGE)
        };
        if version()? == 4 {
            return Ok(Self(db));
        }
        // Two commands may open the same store during an upgrade. Recheck under the writer lock.
        db.execute_batch("BEGIN IMMEDIATE").map_err(|_| STORAGE)?;
        let previous = version()?;
        match previous {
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
                ) STRICT;",
                )
                .map_err(|_| STORAGE)?,
            3 | 4 => {}
            _ => return Err("This history needs a newer version of Lisani."),
        }
        if previous < 4 {
            db.execute_batch(ARCHIVE).map_err(|_| STORAGE)?;
        }
        db.execute_batch("COMMIT").map_err(|_| STORAGE)?;
        Ok(Self(db))
    }
}
