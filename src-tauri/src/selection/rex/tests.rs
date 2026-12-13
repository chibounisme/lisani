use super::*;
use serde_json::json;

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
#[ignore = "requires a dedicated local Rex socket and a synthetic foreground program"]
fn isolated_rex_paste() {
    use std::{os::unix::fs::FileTypeExt, path::Path};
    let path = std::env::var("LISANI_MOCK_REX").unwrap();
    let session = std::env::var("LISANI_MOCK_SESSION").unwrap();
    assert!(path.starts_with("/private/tmp/lisani-test-") && path.ends_with("/rex.sock"));
    assert!(
        Path::new(&path)
            .symlink_metadata()
            .unwrap()
            .file_type()
            .is_socket()
    );
    assert!(valid_id(session.strip_prefix("session:").unwrap()));
    let mut client = Client::from_bundle(Path::new("/Applications/Rex.app")).unwrap();
    client.server = Some(format!("unix://{path}"));
    let other = std::env::var("LISANI_MOCK_OTHER").unwrap();
    assert!(Pane::selected(client.clone(), &other).is_none());
    let target = Pane::selected(client.clone(), &session).unwrap();
    assert!(crate::selection::check::insert(
        target,
        || Pane::selected(client, &session),
        "Move Thursday’s appointment to Friday.",
        || true,
        |pane, words| pane.paste(words)
    ));
}
