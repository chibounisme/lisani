use crate::{shortcut::Insertion, speech::Caption};

#[cfg(target_os = "macos")]
mod ax;
#[cfg(any(target_os = "macos", test))]
mod check;
#[cfg(any(target_os = "macos", test))]
mod draft;
#[cfg(any(target_os = "macos", test))]
mod prefix;
#[cfg(all(feature = "smoke", target_os = "macos"))]
pub(crate) mod smoke;

#[derive(Default)]
pub struct Outcome {
    pub inserted: bool,
    pub partial: bool,
}

#[cfg(target_os = "macos")]
pub use ax::access;
#[cfg(target_os = "macos")]
pub(crate) use ax::focused_bounds;

#[cfg(target_os = "macos")]
mod rex;

#[cfg(target_os = "macos")]
pub struct Target(Destination);

#[cfg(target_os = "macos")]
enum Destination {
    Field(ax::TextField, draft::Draft),
    Rex(ax::Focus, rex::Pending, prefix::Prefix),
}

#[cfg(target_os = "macos")]
impl Target {
    pub fn capture() -> Option<Self> {
        let focus = ax::Focus::capture()?;
        let destination = match focus {
            ax::Focus::Rex { pid, .. } => {
                Destination::Rex(focus, rex::Pending::start(pid)?, prefix::Prefix::default())
            }
            ax::Focus::Field(field) => {
                let draft = draft::Draft::new(&field.kind);
                Destination::Field(field, draft)
            }
        };
        Some(Self(destination))
    }

    pub fn focused(&self) -> bool {
        match (&self.0, ax::Focus::capture()) {
            (Destination::Field(saved, _), Some(ax::Focus::Field(field))) => *saved == field,
            (Destination::Rex(saved, ..), Some(current)) => *saved == current,
            _ => false,
        }
    }

    pub fn mode(&self) -> Insertion {
        match &self.0 {
            Destination::Field(_, draft) => draft.mode(),
            Destination::Rex(_, _, prefix) => prefix.mode(),
        }
    }

    pub fn in_rex(&self) -> bool {
        matches!(self.0, Destination::Rex(..))
    }

    pub fn preview(&mut self, caption: &Caption, active: impl Fn() -> bool) {
        match &mut self.0 {
            Destination::Field(field, draft) => draft.preview(field, &caption.text, active),
            Destination::Rex(focus, pane, prefix) => {
                prefix.preview(caption, |words| pane.paste(focus, words, active))
            }
        }
    }

    pub fn finish(&mut self, text: &str, active: impl Fn() -> bool) -> Outcome {
        let text = if active() { text } else { "" };
        match &mut self.0 {
            Destination::Field(field, draft) => draft.finish(field, text, active),
            Destination::Rex(focus, pane, prefix) => {
                prefix.finish(text, |words| pane.paste(focus, words, active))
            }
        }
    }

    pub fn cancel(&mut self, active: impl Fn() -> bool) {
        if let Destination::Field(field, draft) = &mut self.0 {
            draft.cancel(field, active);
        }
    }
}

#[cfg(not(target_os = "macos"))]
pub use unsupported::{Target, access};

#[cfg(any(test, not(target_os = "macos")))]
mod unsupported {
    use super::{Caption, Insertion, Outcome};

    pub fn access(_prompt: bool) -> bool {
        false
    }

    pub struct Target;

    impl Target {
        pub fn capture() -> Option<Self> {
            None
        }

        pub fn mode(&self) -> Insertion {
            Insertion::Off
        }

        pub fn focused(&self) -> bool {
            false
        }

        pub fn in_rex(&self) -> bool {
            false
        }

        pub fn preview(&mut self, _caption: &Caption, _active: impl Fn() -> bool) {}

        pub fn finish(&mut self, _text: &str, _active: impl Fn() -> bool) -> Outcome {
            Outcome::default()
        }

        pub fn cancel(&mut self, _active: impl Fn() -> bool) {}
    }

    #[test]
    fn other_platforms_do_not_offer_insertion() {
        assert!(!access(false));
        assert!(!access(true));
        assert!(Target::capture().is_none());
        assert!(!Target.focused());
        assert!(!Target.in_rex());
        assert_eq!(Target.mode(), Insertion::Off);
        Target.preview(&Caption::default(), || panic!());
        assert!(!Target.finish("Thursday", || true).inserted);
        Target.cancel(|| panic!());
    }
}
