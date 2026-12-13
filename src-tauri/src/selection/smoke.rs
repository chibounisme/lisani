use super::draft::{Draft, Editor, Span};
use objc2::{MainThreadMarker, MainThreadOnly};
use objc2_app_kit::{NSAccessibility, NSTextView};
use objc2_foundation::{NSRange, NSRect, NSString};

struct Field<'a> {
    view: &'a NSTextView,
    caret: isize,
}

fn range(span: Span) -> NSRange {
    NSRange::new(span.location as usize, span.length as usize)
}

impl Editor for Field<'_> {
    fn origin(&self) -> isize {
        self.caret
    }

    fn supports_revision(&self) -> bool {
        self.contains(
            Span {
                location: self.caret,
                length: 0,
            },
            "",
        )
    }

    fn matches(&self, span: Span) -> bool {
        self.view.accessibilitySelectedTextRange() == range(span)
            && self
                .view
                .accessibilitySelectedTextRanges()
                .is_some_and(|ranges| ranges.len() == 1)
    }

    fn contains(&self, span: Span, expected: &str) -> bool {
        self.view
            .accessibilityStringForRange(range(span))
            .is_some_and(|text| text.to_string() == expected)
    }

    fn select(&self, span: Span) -> bool {
        self.view.setAccessibilitySelectedTextRange(range(span));
        self.matches(span)
    }

    fn insert(&self, text: &str) -> bool {
        self.view
            .setAccessibilitySelectedText(Some(&NSString::from_str(text)));
        true
    }
}

pub(crate) fn verify() {
    let main = MainThreadMarker::new().expect("AppKit smoke check runs on the main thread");
    let view = NSTextView::initWithFrame(NSTextView::alloc(main), NSRect::ZERO);
    view.setRichText(false);
    view.setEditable(true);
    view.setString(&NSString::from_str("👋  suite"));
    view.setSelectedRange(NSRange::new(3, 0));
    let field = Field {
        view: &view,
        caret: 3,
    };

    let mut draft = Draft::default();
    draft.preview(&field, "Café 👩", || true);
    draft.preview(&field, "Café 👩‍💻 on Friday", || true);
    draft.preview(&field, "Café 👩‍💻 on Thursday", || true);
    assert_eq!(view.string().to_string(), "👋 Café 👩‍💻 on Thursday suite");
    draft.cancel(&field, || true);
    assert_eq!(view.string().to_string(), "👋  suite");
    assert_eq!(view.selectedRange(), NSRange::new(3, 0));

    let mut draft = Draft::default();
    draft.preview(&field, "Mine", || true);
    view.setSelectedRange(NSRange::new(3, 4));
    view.setAccessibilitySelectedText(Some(&NSString::from_str("User")));
    assert!(draft.finish(&field, "Other", || true).partial);
    draft.cancel(&field, || true);
    assert_eq!(view.string().to_string(), "👋 User suite");

    view.setString(&NSString::from_str("cafe here"));
    view.setSelectedRange(NSRange::new(4, 0));
    let field = Field {
        view: &view,
        caret: 4,
    };
    let mut draft = Draft::default();
    draft.preview(&field, "\u{301} today", || true);
    draft.cancel(&field, || true);
    assert_eq!(view.string().to_string(), "cafe here");
    assert_eq!(view.selectedRange(), NSRange::new(4, 0));
}
