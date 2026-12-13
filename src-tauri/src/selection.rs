#[cfg(target_os = "macos")]
mod ax;
#[cfg(any(target_os = "macos", test))]
mod check;

#[cfg(target_os = "macos")]
pub use ax::access;
#[cfg(target_os = "macos")]
pub(crate) use ax::focused_bounds;

#[cfg(target_os = "macos")]
#[derive(PartialEq)]
pub struct Target {
    pid: i32,
    field: ax::Element,
    cursor: isize,
}

#[cfg(target_os = "macos")]
impl Target {
    pub fn capture() -> Option<Self> {
        if !access(false) {
            return None;
        }
        let (pid, field) = ax::Element::focused()?;
        let cursor = field.editable_cursor()?;
        Some(Self { pid, field, cursor })
    }

    pub fn insert(self, text: &str, active: impl FnOnce() -> bool) -> bool {
        check::insert(self, Self::capture, text, active, |target, words| {
            target.field.insert(words)
        })
    }
}

#[cfg(not(target_os = "macos"))]
pub use unsupported::{Target, access};

#[cfg(any(test, not(target_os = "macos")))]
mod unsupported {
    pub fn access(_prompt: bool) -> bool {
        false
    }

    pub struct Target;

    impl Target {
        pub fn capture() -> Option<Self> {
            None
        }

        pub fn insert(self, _text: &str, _active: impl FnOnce() -> bool) -> bool {
            false
        }
    }

    #[test]
    fn other_platforms_do_not_offer_insertion() {
        assert!(!access(false));
        assert!(!access(true));
        assert!(Target::capture().is_none());
        assert!(!Target.insert("Thursday", || true));
    }
}
