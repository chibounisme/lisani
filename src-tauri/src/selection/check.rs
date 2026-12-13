use regex::Regex;
use std::sync::LazyLock;

pub(super) fn application(pid: i32, bundle: &str) -> bool {
    if pid <= 0 || pid as u32 == std::process::id() || bundle.trim().is_empty() {
        return false;
    }
    let bundle = bundle.to_ascii_lowercase();
    ![
        "app.lisani.desktop",
        "terminal",
        "iterm",
        "wezterm",
        "alacritty",
        "ghostty",
        "kovidgoyal.kitty",
        "warp.",
        "dev.warp",
        "hyperterm",
        "co.zeit.hyper",
        "tabby",
        "termius",
        "password",
        "keychain",
        "securityagent",
        "com.apple.loginwindow",
        "agilebits",
        "bitwarden",
        "dashlane",
        "lastpass",
        "keepass",
        "strongbox",
        "enpass",
        "keepersecurity",
        "keeperdesktop",
        "proton.pass",
        "protonpass",
        "nordpass",
    ]
    .iter()
    .any(|blocked| bundle.contains(blocked))
}

#[derive(Debug, PartialEq)]
pub(super) enum FieldKind {
    Text,
    Area,
    Search,
    Combo,
}

pub(super) fn field_kind(role: &str, subrole: Option<&str>) -> Option<FieldKind> {
    match (role, subrole) {
        ("AXTextField", None) => Some(FieldKind::Text),
        ("AXTextArea", None) => Some(FieldKind::Area),
        ("AXTextField", Some("AXSearchField")) => Some(FieldKind::Search),
        ("AXComboBox", None) => Some(FieldKind::Combo),
        _ => None,
    }
}

pub(super) fn rex_pane(bundle: &str, role: &str, subrole: Option<&str>, window: &str) -> bool {
    bundle == "com.superlogical.rex"
        && role == "AXTextArea"
        && subrole.is_none()
        && window == "AXStandardWindow"
}

pub(super) fn cursor(location: isize, length: isize, expected: isize) -> Option<isize> {
    // NSNotFound is NSIntegerMax on macOS.
    (location >= 0
        && location != isize::MAX
        && length == expected
        && length >= 0
        && location.checked_add(length).is_some())
    .then_some(location)
}

pub(super) fn safe(text: &str) -> bool {
    // AppKit expands the selection into adjacent text if a draft joins the preceding character.
    static FRAGMENT: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(
            r"\A[\p{gcb=Extend}\p{gcb=SpacingMark}\p{gcb=ZWJ}]|[\p{gcb=ZWJ}\p{gcb=Prepend}]\z",
        )
        .unwrap()
    });
    !text.trim().is_empty()
        && !FRAGMENT.is_match(text)
        && !text
            .chars()
            .any(|c| c.is_control() || matches!(c, '\u{2028}' | '\u{2029}'))
}

pub(super) fn insert<T: PartialEq>(
    original: &T,
    capture: impl FnOnce() -> Option<T>,
    text: &str,
    active: impl FnOnce() -> bool,
    write: impl FnOnce(T, &str) -> bool,
) -> bool {
    if !safe(text) {
        return false;
    }
    let Some(current) = capture() else {
        return false;
    };
    *original == current && active() && write(current, text)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn known_terminals_password_managers_and_lisani_are_excluded() {
        let pid = if std::process::id() == 51 { 52 } else { 51 };
        assert!(application(pid, "com.apple.TextEdit"));
        assert!(!application(
            std::process::id() as i32,
            "com.apple.TextEdit"
        ));
        for bundle in [
            "",
            "app.lisani.desktop",
            "com.apple.Terminal",
            "com.googlecode.iterm2",
            "com.mitchellh.ghostty",
            "dev.warp.Warp-Stable",
            "com.apple.Passwords",
            "com.apple.keychainaccess",
            "com.agilebits.onepassword7",
            "com.bitwarden.desktop",
        ] {
            assert!(!application(pid, bundle));
        }
    }

    #[test]
    fn rex_accepts_a_terminal_without_an_editable_selection_but_excludes_dialogs() {
        let pane = |window, role, subrole| rex_pane("com.superlogical.rex", role, subrole, window);
        assert!(pane("AXStandardWindow", "AXTextArea", None));
        assert!(!pane("AXSystemDialog", "AXTextArea", None));
        assert!(!pane("AXStandardWindow", "AXTextField", None));
        assert!(!pane(
            "AXStandardWindow",
            "AXTextArea",
            Some("AXSecureTextField")
        ));
        assert!(!rex_pane(
            "com.apple.Terminal",
            "AXTextArea",
            None,
            "AXStandardWindow"
        ));
    }

    #[test]
    fn secure_and_unknown_fields_and_nonempty_selections_are_excluded() {
        for role in ["AXTextField", "AXTextArea", "AXComboBox"] {
            assert_eq!(field_kind(role, Some("AXSecureTextField")), None);
            assert_eq!(field_kind(role, Some("AXUnknown")), None);
        }
        for role in ["AXUnknown", "AXStaticText", "AXPopUpButton"] {
            assert_eq!(field_kind(role, None), None);
        }
        assert_eq!(cursor(7, 0, 0), Some(7));
        assert_eq!(cursor(7, 1, 0), None);
        assert_eq!(cursor(-1, 0, 0), None);
        assert_eq!(cursor(isize::MAX, 0, 0), None);
        assert_eq!(cursor(isize::MAX - 1, 2, 2), None);
        assert_eq!(cursor(7, 1, 1), Some(7));
        assert_eq!(cursor(7, -1, -1), None);
    }

    #[test]
    fn focus_loss_or_any_change_of_app_field_or_cursor_prevents_the_write() {
        let original = (1, "draft", 8);
        for now in [
            None,
            Some((2, "draft", 8)),
            Some((1, "subject", 8)),
            Some((1, "draft", 9)),
        ] {
            assert!(!insert(
                &original,
                || now,
                "Thursday",
                || true,
                |_, _| panic!()
            ));
        }
        for text in [
            "  ",
            "text\0",
            "text\n",
            "edit\r",
            "go\u{2028}",
            "tab\t",
            "line\u{2029}",
        ] {
            assert!(!insert(
                &original,
                || panic!(),
                text,
                || true,
                |_, _| panic!()
            ));
        }
        assert!(insert(
            &original,
            || Some(original),
            "Thursday",
            || true,
            |_, words| words == "Thursday"
        ));
        assert!(!insert(
            &original,
            || Some(original),
            "Thursday",
            || true,
            |_, _| false
        ));
    }

    #[test]
    fn cancelled_while_rechecking_a_field_never_writes() {
        let active = std::cell::Cell::new(true);
        assert!(!insert(
            &"draft",
            || {
                active.set(false);
                Some("draft")
            },
            "Thursday",
            || active.get(),
            |_, _| panic!("cancelled write")
        ));
    }

    #[test]
    fn a_target_can_be_moved_to_the_worker_that_finishes_dictation() {
        fn sendable<T: Send>() {}
        sendable::<crate::selection::Target>();
    }
}
