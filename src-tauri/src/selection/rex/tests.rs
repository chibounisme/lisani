use super::*;
use serde_json::json;

#[test]
fn a_disconnected_lookup_stops_live_paste() {
    let (sender, initial) = sync_channel(1);
    drop(sender);
    let mut pending = Pending {
        pid: 1,
        initial,
        original: None,
    };
    assert!(matches!(
        pending.resolve(),
        Err(RecvTimeoutError::Disconnected)
    ));
}

const BLOCK: &str = "block:12345678-1234-1234-1234-123456789abc";

#[test]
fn an_unrelated_tab_a_similar_name_or_a_nonterminal_never_receives_words() {
    let mut view = json!({
        "active_window_id":"first", "session_id":"original",
        "windows":[{"window_id":"old","focused_block_id":"other"},
            {"window_id":"first","focused_block_id":BLOCK, "layers":[{"blocks":[
                {"block_id":BLOCK,"creator_name":"com.superlogical.terminal"}
            ]}]}]
    });
    assert_eq!(focused("original", &view), Some(("first", BLOCK)));
    assert_eq!(focused("other", &view), None);
    view["windows"][1]["layers"][0]["blocks"][0]["creator_name"] = "browser".into();
    assert_eq!(focused("original", &view), None);
    view["active_window_id"] = "missing".into();
    assert_eq!(focused("original", &view), None);
    assert!(!valid_id("active"));
    assert!(!valid_id("-b next"));
}

#[test]
#[ignore = "requires a disposable Rex server with a signed Codex prompt"]
fn isolated_rex_paste() {
    use std::{os::unix::fs::FileTypeExt, path::Path};
    let path = std::env::var("LISANI_MOCK_REX").unwrap();
    assert!(path.starts_with("/private/tmp/lisani-test-") && path.ends_with("/rex.sock"));
    assert!(
        Path::new(&path)
            .symlink_metadata()
            .unwrap()
            .file_type()
            .is_socket()
    );
    let local = |name| {
        let id = std::env::var(name).unwrap();
        Session::parse(&format!("12345678-1234-1234-1234-123456789abc/{id}")).unwrap()
    };
    let session = local("LISANI_MOCK_SESSION");
    let other = local("LISANI_MOCK_OTHER");
    let mut client = Client::from_bundle(Path::new("/Applications/Rex.app")).unwrap();
    client.server = Some(format!("unix://{path}"));
    assert!(Pane::selected(client.clone(), other.clone()).is_none());
    let capture = || Pane::selected(client.clone(), session.clone());
    let target = capture().unwrap();
    let moved = Session::parse(&format!(
        "98765432-1234-1234-1234-123456789abc/{}",
        session.id
    ))
    .unwrap();
    assert_eq!(
        target.paste(
            || Pane::selected(client.clone(), moved),
            "Wrong host",
            || panic!()
        ),
        Some(false)
    );
    let active = Cell::new(true);
    assert_eq!(
        target.paste(capture, "Cancelled", || active.replace(false)),
        None
    );
    let paste = |words: &str| target.paste(capture, words, || true);
    let mut prefix = crate::selection::prefix::Prefix::default();
    for live in ["Move Thursday’s", "Move Thursday’s appointment"] {
        let caption = crate::speech::Caption {
            text: format!("{live} to Monday"),
            stable: live.into(),
            ..Default::default()
        };
        prefix.preview(&caption, paste);
        let deadline = Instant::now() + Duration::from_secs(4);
        loop {
            assert!(client.server.is_some());
            let screen = client
                .command()
                .args(["capture", "-b", &target.block, "--trim"])
                .output()
                .unwrap();
            let line = String::from_utf8_lossy(&screen.stdout);
            if line.contains(&format!("› {live}")) && !line.contains("Monday") {
                break;
            }
            assert!(
                Instant::now() < deadline,
                "Expected a partial draft before Stop"
            );
            std::thread::sleep(Duration::from_millis(75));
        }
        prefix.preview(&caption, |_| panic!("repeated preview sent twice"));
    }
    prefix.preview(
        &crate::speech::Caption {
            text: "Move Thursday’s appointment 2 Friday".into(),
            stable: "Move Thursday’s appointment 2".into(),
            ..Default::default()
        },
        paste,
    );
    assert!(
        prefix
            .finish("Move Thursday’s appointment to Friday.", paste)
            .inserted
    );
    assert!(
        prefix
            .finish("Move Thursday’s appointment to Friday.", |_| panic!())
            .inserted
    );
    assert!(
        prefix
            .finish("Move Thursday’s appointment to Friday..", |_| panic!())
            .partial
    );
    assert_eq!(
        target.paste(|| Pane::selected(client, other), "Never sent", || true),
        Some(false)
    );
}
