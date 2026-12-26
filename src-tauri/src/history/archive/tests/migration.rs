use super::*;
use rusqlite::Connection;
use std::path::Path;

fn legacy(dir: &Path) -> Connection {
    let db = History::open(dir).unwrap().0;
    db.execute_batch(
        r#"DROP TABLE archive_trimmed; DROP TABLE archive_chunks;
         DROP TABLE archive_calls; DROP TABLE archive_deleted;
         INSERT INTO sessions(summary, transcript, interrupted)
         VALUES('{"exercise":"release","followUp":false}', 'A saved answer', 0);
         PRAGMA user_version=3;"#,
    )
    .unwrap();
    db
}

#[test]
fn concurrent_upgrades_keep_legacy_history_and_always_enable_cascades() {
    let dir = tempfile::tempdir().unwrap();
    drop(legacy(dir.path()));
    std::thread::scope(|scope| {
        for _ in 0..2 {
            scope.spawn(|| {
                let db = History::open(dir.path()).unwrap();
                for (key, expected) in [
                    ("user_version", 4),
                    ("foreign_keys", 1),
                    ("secure_delete", 1),
                ] {
                    let actual: i32 =
                        db.0.pragma_query_value(None, key, |row| row.get(0))
                            .unwrap();
                    assert_eq!(actual, expected);
                }
                assert_eq!(
                    db.get(1).unwrap().transcript.as_deref(),
                    Some("A saved answer")
                );
            });
        }
    });
    let db = History::open(dir.path()).unwrap();
    create(&db, "new-call", None);
    assert_eq!(db.calls().unwrap().len(), 1);
    assert_eq!(db.list().unwrap().len(), 1);
}

#[test]
fn failed_upgrades_roll_back_and_future_versions_stay_untouched() {
    let dir = tempfile::tempdir().unwrap();
    let db = legacy(dir.path());
    db.execute("CREATE TABLE archive_chunks(unexpected TEXT)", [])
        .unwrap();
    assert!(History::open(dir.path()).is_err());
    let version = || {
        db.pragma_query_value(None, "user_version", |row| row.get::<_, i64>(0))
            .unwrap()
    };
    assert_eq!(version(), 3);
    assert!(db.prepare("SELECT 1 FROM archive_calls").is_err());
    db.execute_batch("DROP TABLE archive_chunks; PRAGMA user_version=5;")
        .unwrap();
    assert!(History::open(dir.path()).is_err());
    assert_eq!(version(), 5);
    let answer: String = db
        .query_row("SELECT transcript FROM sessions", [], |row| row.get(0))
        .unwrap();
    assert_eq!(answer, "A saved answer");
}

#[cfg(unix)]
#[test]
fn recordings_are_private_on_creation_and_after_a_permissive_legacy_install() {
    use std::{fs, os::unix::fs::PermissionsExt};
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path().join("Practice");
    let file = root.join("history.sqlite3");
    let mode = |path: &Path| fs::metadata(path).unwrap().permissions().mode() & 0o777;
    drop(History::open(&root).unwrap());
    assert_eq!(mode(&root), 0o700);
    assert_eq!(mode(&file), 0o600);
    fs::set_permissions(&root, fs::Permissions::from_mode(0o755)).unwrap();
    fs::set_permissions(&file, fs::Permissions::from_mode(0o644)).unwrap();
    drop(History::open(&root).unwrap());
    assert_eq!(mode(&root), 0o700);
    assert_eq!(mode(&file), 0o600);
}

#[cfg(unix)]
#[test]
fn an_unrelated_file_cannot_be_modified_through_a_symlink_in_the_history_folder() {
    use std::os::unix::fs::{PermissionsExt, symlink};
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path().join("Practice");
    std::fs::create_dir(&root).unwrap();
    let elsewhere = dir.path().join("other.sqlite3");
    std::fs::write(&elsewhere, b"").unwrap();
    std::fs::set_permissions(&elsewhere, std::fs::Permissions::from_mode(0o644)).unwrap();
    symlink(&elsewhere, root.join("history.sqlite3")).unwrap();
    assert!(History::open(&root).is_err());
    let metadata = std::fs::metadata(elsewhere).unwrap();
    assert_eq!(metadata.len(), 0);
    assert_eq!(metadata.permissions().mode() & 0o777, 0o644);
}
