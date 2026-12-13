use super::*;
use std::cell::{Cell, RefCell};

mod progressive;

struct Field {
    here: Cell<bool>,
    supports: bool,
    selected: Cell<Span>,
    content: RefCell<String>,
    writes: RefCell<Vec<String>>,
    lose_focus_on_select: bool,
}

impl Default for Field {
    fn default() -> Self {
        Self {
            here: Cell::new(true),
            supports: true,
            selected: Cell::new(Span {
                location: 7,
                length: 0,
            }),
            content: RefCell::default(),
            writes: RefCell::default(),
            lose_focus_on_select: false,
        }
    }
}

impl Editor for Field {
    fn origin(&self) -> isize {
        7
    }
    fn supports_revision(&self) -> bool {
        self.supports
    }

    fn matches(&self, span: Span) -> bool {
        self.here.get() && span == self.selected.get()
    }

    fn contains(&self, span: Span, expected: &str) -> bool {
        assert!(self.here.get());
        assert_eq!(span.location, self.origin());
        assert_eq!(span.length as usize, expected.encode_utf16().count());
        self.content.borrow().as_str() == expected
    }

    fn select(&self, span: Span) -> bool {
        self.selected.set(span);
        if self.lose_focus_on_select {
            self.here.set(false);
        }
        true
    }

    fn insert(&self, text: &str) -> bool {
        assert!(self.here.get());
        let mut content = self.content.borrow_mut();
        let span = self.selected.get();
        if span.length > 0 {
            let start = (span.location - self.origin()) as usize;
            let units: Vec<_> = content.encode_utf16().collect();
            assert_eq!(start + span.length as usize, units.len());
            *content = String::from_utf16(&units[..start]).unwrap();
        }
        content.push_str(text);
        self.writes.borrow_mut().push(text.to_owned());
        self.selected.set(Span {
            location: self.origin() + content.encode_utf16().count() as isize,
            length: 0,
        });
        true
    }
}

#[test]
fn revisions_count_utf16_units_and_only_append_an_exact_suffix() {
    let mut draft = Draft::default();
    let field = Field::default();
    draft.preview(&field, "Hi 👋", || true);
    assert_eq!(field.selected.get().location, 12);
    draft.preview(&field, "Hi 👋 friend", || true);
    draft.preview(&field, "Hi 👋 friend", || true);
    draft.preview(&field, "Hi 👋 everyone", || true);
    assert!(draft.finish(&field, "Hi 👋 everyone!", || true).inserted);
    assert_eq!(
        *field.writes.borrow(),
        ["Hi 👋", " friend", "everyone", "!"]
    );
    assert_eq!(field.content.borrow().as_str(), "Hi 👋 everyone!");
}

#[test]
fn incomplete_characters_never_attach_to_the_text_outside_a_draft() {
    let field = Field::default();
    let mut draft = Draft::default();
    for fragment in [
        "\u{301} today",
        "🏽 now",
        "\u{200d}💻",
        "👩\u{200d}",
        "\u{fe0f}",
    ] {
        draft.preview(&field, fragment, || true);
        assert!(!draft.finish(&field, fragment, || true).inserted);
    }
    assert!(field.writes.borrow().is_empty());
    draft.preview(&field, "Cafe", || true);
    draft.preview(&field, "Cafe\u{301} 👩", || true);
    assert!(draft.finish(&field, "Cafe\u{301} 👩🏽‍💻", || true).inserted);
    assert_eq!(field.content.borrow().as_str(), "Cafe\u{301} 👩🏽‍💻");
}

#[test]
fn replacing_an_unsettled_word_leaves_completed_words_in_place() {
    let field = Field::default();
    let mut draft = Draft::default();
    draft.preview(&field, "Café 👋 on Friday", || true);
    draft.preview(&field, "Café 👋 on Thursday at noon", || true);
    draft.preview(&field, "Café 👋 on Thursday", || true);
    assert!(
        draft
            .finish(&field, "Café 👋 on Thursday.", || true)
            .inserted
    );
    assert_eq!(
        *field.writes.borrow(),
        ["Café 👋 on Friday", "Thursday at noon", "Thursday", "."]
    );
    assert_eq!(field.content.borrow().as_str(), "Café 👋 on Thursday.");
}

#[test]
fn search_fields_advertise_final_insertion_before_the_first_preview() {
    let field = Field::default();
    let mut draft = Draft::new(&check::FieldKind::Search);
    assert_eq!(draft.mode(), Insertion::Final);
    draft.preview(&field, "Draft", || true);
    assert!(field.writes.borrow().is_empty());
    assert!(draft.finish(&field, "Final", || true).inserted);
    assert_eq!(*field.writes.borrow(), ["Final"]);
    assert_eq!(Draft::new(&check::FieldKind::Text).mode(), Insertion::Live);
}

#[test]
fn unsupported_fields_get_only_a_final_insert_and_empty_finals_never_delete() {
    let field = Field {
        supports: false,
        ..Field::default()
    };
    let mut draft = Draft::default();
    draft.preview(&field, "Early", || true);
    assert!(field.writes.borrow().is_empty());
    assert!(draft.finish(&field, "Done.", || true).inserted);
    let field = Field::default();
    let mut draft = Draft::default();
    draft.preview(&field, "Keep", || true);
    let result = draft.finish(&field, "", || true);
    assert!(result.partial && !result.inserted);
    assert_eq!(field.content.borrow().as_str(), "Keep");
}

#[test]
fn a_final_only_field_still_requires_the_original_caret_and_an_active_take() {
    for moved in [true, false] {
        let field = Field {
            supports: false,
            ..Field::default()
        };
        let mut draft = Draft::default();
        draft.preview(&field, "Draft", || true);
        assert!(draft.final_only);
        let result = if moved {
            field.selected.set(Span {
                location: 8,
                length: 0,
            });
            draft.finish(&field, "Final", || true)
        } else {
            let active = Cell::new(true);
            draft.finish(&field, "Final", || active.replace(false))
        };
        assert!(!result.inserted && !result.partial);
        assert!(field.writes.borrow().is_empty());
    }
}

#[test]
fn changed_focus_caret_or_text_stops_correction_final_and_cancel() {
    for change in 0..3 {
        let field = Field::default();
        let mut draft = Draft::default();
        draft.preview(&field, "Mine", || true);
        match change {
            0 => field.here.set(false),
            1 => field.selected.set(Span {
                location: 12,
                length: 0,
            }),
            _ => *field.content.borrow_mut() = "User".into(),
        }
        draft.preview(&field, "Ours", || true);
        field.here.set(true);
        field.selected.set(Span {
            location: 11,
            length: 0,
        });
        assert!(draft.finish(&field, "Fine", || true).partial);
        draft.cancel(&field, || true);
        assert_eq!(*field.writes.borrow(), ["Mine"]);
    }
}

#[test]
fn cancel_erases_just_a_confirmed_draft_and_never_after_a_focus_change() {
    for lose_focus_on_select in [false, true] {
        let field = Field {
            lose_focus_on_select,
            ..Field::default()
        };
        let mut draft = Draft::default();
        draft.preview(&field, "Draft", || true);
        draft.cancel(&field, || true);
        let expected = if lose_focus_on_select { "Draft" } else { "" };
        assert_eq!(field.content.borrow().as_str(), expected);
    }
}

#[test]
fn rejected_captions_and_stopped_sessions_cannot_select_or_write() {
    let field = Field::default();
    let mut draft = Draft::default();
    draft.preview(&field, "line\n", || true);
    draft.preview(&field, "late", || false);
    draft.preview(&field, &"x".repeat(MAX_UNITS + 1), || true);
    assert!(field.writes.borrow().is_empty());
    assert!(Span::owned(isize::MAX, "👋").is_none());
    let mut draft = Draft::default();
    draft.preview(&field, "Earlier", || true);
    draft.cancel(&field, || field.selected.get().length == 0);
    assert_eq!(field.content.borrow().as_str(), "Earlier");
    assert_eq!(field.selected.get().length, 0);
}
