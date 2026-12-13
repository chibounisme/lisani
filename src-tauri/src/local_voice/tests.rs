use super::*;
use std::{
    future::pending,
    pin::pin,
    task::{Context, Waker},
};
use tauri::async_runtime::block_on;

pub(super) const FIXTURE: Asset = Asset {
    name: "fixture.gguf",
    bytes: 3,
    sha256: "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
};

#[test]
fn only_supported_platforms_have_a_pinned_runtime() {
    for os in ["macos", "linux", "windows"] {
        for arch in ["x86_64", "aarch64"] {
            let runtime = assets::runtime(os, arch).unwrap();
            assert_eq!(hex::decode(runtime.sha256).unwrap().len(), 32);
            assert!(runtime.url().contains(&format!(
                "/{}/llama-{}-",
                assets::BUILD,
                assets::BUILD
            )));
            assert_eq!(runtime.name.ends_with(".zip"), os == "windows");
        }
    }
    assert!(matches!(assets::runtime("linux", "x86"), Err(UNSUPPORTED)));
}

#[test]
fn no_download_before_consent_and_only_one_operation_until_cancellation() {
    let state = LocalVoice::default();
    let dir = tempfile::tempdir().unwrap();
    block_on(async {
        assert!(
            state
                .download(false, async { panic!("downloaded without consent") })
                .await
                .is_err()
        );
        let mut task = pin!(state.download(true, async {
            let _file = tempfile::NamedTempFile::new_in(dir.path()).unwrap();
            pending().await
        }));
        let mut context = Context::from_waker(Waker::noop());
        assert!(task.as_mut().poll(&mut context).is_pending());
        assert_eq!(dir.path().read_dir().unwrap().count(), 1);
        assert_eq!(state.download(true, async { Ok(()) }).await, Err(BUSY));
        assert!(state.lease(Operation::Removing).is_err());
        state.cancel(false).unwrap();
        assert_eq!(task.await, Err("Download cancelled."));
        assert_eq!(dir.path().read_dir().unwrap().count(), 0);
        assert_eq!(state.download(true, async { Ok(()) }).await, Ok(()));
    });
}

#[test]
fn status_and_repair_check_content_and_preserve_unrelated_files() {
    let dir = tempfile::tempdir().unwrap();
    let folder = dir.path();
    let path = folder.join(FIXTURE.name);
    assert_eq!(status(folder, &[FIXTURE]), Ok(Status::Missing));
    for invalid in ["ab", "bad", "abcd"] {
        fs::write(&path, invalid).unwrap();
        assert_eq!(status(folder, &[FIXTURE]), Ok(Status::Damaged));
    }
    fs::write(&path, "abc").unwrap();
    assert_eq!(status(folder, &[FIXTURE]), Ok(Status::Installed));
    let absent = Asset {
        name: "absent",
        ..FIXTURE
    };
    for files in [[absent, FIXTURE], [FIXTURE, absent]] {
        assert_eq!(status(folder, &files), Ok(Status::Damaged));
    }
    let mut progress = Vec::new();
    block_on(download::install(folder, &[FIXTURE], |n| progress.push(n))).unwrap();
    assert_eq!(progress, [3]);
    let other = folder.join("other-model");
    fs::write(&other, "keep").unwrap();
    remove(folder, &[absent, FIXTURE]).unwrap();
    assert!(!path.exists());
    assert_eq!(status(folder, &[absent, FIXTURE]), Ok(Status::Missing));
    assert_eq!(fs::read(other).unwrap(), b"keep");
}

#[cfg(unix)]
#[test]
fn an_external_link_cannot_substitute_for_a_model_directory_or_verified_file() {
    use std::os::unix::fs::symlink;
    let dir = tempfile::tempdir().unwrap();
    let stranger = tempfile::tempdir().unwrap();
    symlink(stranger.path(), dir.path().join("LFM3-Audio-2B")).unwrap();
    assert_eq!(directory(dir.path()), Err(STORAGE));
    let external = stranger.path().join(FIXTURE.name);
    fs::write(&external, "abc").unwrap();
    symlink(&external, dir.path().join(FIXTURE.name)).unwrap();
    assert_eq!(status(dir.path(), &[FIXTURE]), Ok(Status::Damaged));
    remove(dir.path(), &[FIXTURE]).unwrap();
    assert_eq!(fs::read(external).unwrap(), b"abc");
}

#[test]
fn missing_and_invalid_models_never_launch_the_runtime() {
    let dir = tempfile::tempdir().unwrap();
    let state = LocalVoice::default();
    let Ok(files) = bundle() else { return };
    assert!(matches!(
        block_on(server::launch(&state, dir.path())),
        Err(MISSING)
    ));
    fs::write(dir.path().join(files[0].name), "bad").unwrap();
    assert!(matches!(
        block_on(server::launch(&state, dir.path())),
        Err(DAMAGED)
    ));
    assert!(state.lease(Operation::Removing).is_ok());
}
