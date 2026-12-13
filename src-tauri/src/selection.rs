#[cfg(target_os = "macos")]
mod ax;
#[cfg(any(target_os = "macos", test))]
mod check;

#[cfg(target_os = "macos")]
pub use ax::access;
#[cfg(target_os = "macos")]
pub(crate) use ax::focused_bounds;

#[cfg(target_os = "macos")]
mod rex;

#[cfg(target_os = "macos")]
pub struct Target {
    focus: ax::Focus,
    pane: Option<rex::Pending>,
}

#[cfg(target_os = "macos")]
impl Target {
    pub fn capture() -> Option<Self> {
        let focus = ax::Focus::capture()?;
        let pane = match focus {
            ax::Focus::Rex { pid, .. } => Some(rex::Pending::start(pid)?),
            ax::Focus::Field { .. } => None,
        };
        Some(Self { focus, pane })
    }

    pub fn in_rex(&self) -> bool {
        self.pane.is_some()
    }

    pub fn insert(self, text: &str, active: impl FnOnce() -> bool) -> bool {
        let pane = match self.pane {
            Some(pending) => {
                let Some(pane) = pending.verify() else {
                    return false;
                };
                Some(pane)
            }
            None => None,
        };
        check::insert(
            self.focus,
            ax::Focus::capture,
            text,
            active,
            |target, words| match (target, pane) {
                (ax::Focus::Field { field, .. }, None) => field.insert(words),
                (ax::Focus::Rex { .. }, Some(pane)) => pane.paste(words),
                _ => false,
            },
        )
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

        pub fn in_rex(&self) -> bool {
            false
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
        assert!(!Target.in_rex());
        assert!(!Target.insert("Thursday", || true));
    }
}
