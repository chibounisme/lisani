use super::download::commit;
use super::*;

#[test]
fn a_reloaded_window_can_replace_a_download_before_the_old_command_returns() {
    use std::{
        future::pending,
        pin::pin,
        task::{Context, Waker},
    };
    use tauri::test::{mock_builder, mock_context, noop_assets};

    let app = mock_builder()
        .manage(Downloads::default())
        .build(mock_context(noop_assets()))
        .unwrap();
    let state = app.state::<Downloads>();
    tauri::async_runtime::block_on(async {
        let mut context = Context::from_waker(Waker::noop());
        let mut old = pin!(state.run(pending()));
        assert!(old.as_mut().poll(&mut context).is_pending());
        assert_eq!(state.run(async { Ok(()) }).await, Err(BUSY));
        cancel_download(app.state()).unwrap();

        let mut replacement = pin!(state.run(pending()));
        assert!(replacement.as_mut().poll(&mut context).is_pending());
        assert_eq!(old.await, Err("Download cancelled."));
        assert_eq!(state.run(async { Ok(()) }).await, Err(BUSY));

        cancel_download(app.state()).unwrap();
        assert_eq!(replacement.await, Err("Download cancelled."));
        assert_eq!(state.run(async { Ok(()) }).await, Ok(()));
    });
}

#[test]
fn corrupt_or_incomplete_downloads_never_replace_an_installed_model() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join(NAME);
    assert_eq!(status(&path).unwrap(), Status::Missing);
    fs::write(&path, b"prior").unwrap();
    assert_eq!(status(&path).unwrap(), Status::Damaged);
    for (size, digest) in [(SIZE - 1, HASH.trim()), (SIZE, "wrong")] {
        let tmp = tempfile::NamedTempFile::new_in(dir.path()).unwrap();
        assert!(commit(tmp.into_temp_path(), &path, size, digest).is_err());
        assert_eq!(fs::read(&path).unwrap(), b"prior");
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
    }
}

#[test]
#[ignore = "downloads the pinned model for the speech test"]
fn download_english_fixture() {
    let path = fixture_path();
    let mut last = 0;
    tauri::async_runtime::block_on(download(&path, |bytes| {
        assert!(bytes > last && bytes <= SIZE);
        last = bytes;
    }))
    .unwrap();
    assert_eq!(last, SIZE);
    assert_eq!(status(&path).unwrap(), Status::Installed);
}

#[test]
fn failed_verification_leaves_manual_practice_available() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join(NAME);
    let engine = Recognizer::default();
    assert_eq!(read(&path).unwrap_err(), MISSING);
    fs::write(&path, b"damaged").unwrap();
    assert_eq!(read(&path).unwrap_err(), DAMAGED);
    engine.remove(&path).unwrap();
    engine.remove(&path).unwrap();
    assert_eq!(status(&path).unwrap(), Status::Missing);
}
