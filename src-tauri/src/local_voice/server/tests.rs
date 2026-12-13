use super::*;

#[test]
fn the_child_receives_a_private_key_and_a_loopback_only_listener() {
    let tmp = tempfile::tempdir().unwrap();
    let cmd = command(tmp.path(), tmp.path(), "fictional");
    assert_eq!(Path::new(cmd.get_program()), tmp.path().join(SERVER));
    let args: Vec<_> = cmd.get_args().map(|s| s.to_str().unwrap()).collect();
    assert!(
        args.windows(4)
            .any(|w| w == ["--host", "127.0.0.1", "--port", "0"])
    );
    for required in ["--offline", "--no-ui", "--no-slots", "--model", "--mmproj"] {
        assert!(args.contains(&required));
    }
    assert!(args.windows(2).any(|pair| pair == ["--parallel", "2"]));
    assert!(!args.contains(&"fictional"));
    assert!(cmd.get_envs().any(|(name, value)| {
        name == "LLAMA_API_KEY" && value.is_some_and(|key| key == "fictional")
    }));
}

#[test]
#[cfg(target_os = "linux")]
fn library_search_stays_beside_the_server_for_paths_with_separators() {
    let folder = Path::new("/data/voice:models;local/runtime");
    let cmd = command(folder, folder, "fictional");
    assert!(cmd.get_envs().any(|(name, value)| {
        name == "LD_LIBRARY_PATH" && value.is_some_and(|path| path == "$ORIGIN")
    }));
}

#[test]
fn bind_notice_must_be_a_loopback_port() {
    assert_eq!(
        port("I srv: listening on http://127.0.0.1:47893\n"),
        Some(47893)
    );
    for address in [
        "0.0.0.0:47893",
        "localhost:1",
        "127.0.0.1:0",
        "127.0.0.1:65536",
        "127.0.0.1:80@fake",
    ] {
        assert_eq!(port(&format!("listening on http://{address}")), None);
    }
}

#[test]
fn resetting_before_verification_finishes_prevents_a_late_launch() {
    let state = LocalVoice::default();
    let lease = state.lease(Operation::Starting).unwrap();
    state.cancel(true).unwrap();
    assert!(matches!(*lease.lock().unwrap(), Operation::Cancelled));
    let folder = tempfile::tempdir().unwrap();
    let cmd = command(folder.path(), folder.path(), "fictional");
    assert!(spawn(&lease, cmd, folder).is_err());
}

#[test]
fn reset_or_drop_reaps_the_child_but_cancelling_a_download_does_not() {
    use std::io::Write;
    for reset in [false, true] {
        let state = LocalVoice::default();
        let (input, mut writer) = io::pipe().unwrap();
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().to_owned();
        let lease = state.lease(Operation::Starting).unwrap();
        #[cfg(unix)]
        let mut cmd = Command::new("/bin/cat");
        #[cfg(windows)]
        let mut cmd = Command::new("cmd.exe");
        #[cfg(windows)]
        cmd.args(["/D", "/Q"]);
        cmd.stdin(input)
            .stdout(Stdio::null())
            .stderr(Stdio::piped());
        let _pipe = spawn(&lease, cmd, folder).unwrap();
        let server = Server {
            port: 0,
            key: Zeroizing::new("fictional".into()),
            lease,
        };
        assert!(state.lease(Operation::Removing).is_err());
        state.cancel(false).unwrap();
        assert!(path.exists());
        writer.write_all(b"\r\n").unwrap();
        if reset {
            state.cancel(true).unwrap();
            assert!(!path.exists());
        }
        drop(server);
        assert!(writer.write_all(b"\r\n").is_err());
        assert!(!path.exists());
        assert!(state.lease(Operation::Removing).is_ok());
    }
}
