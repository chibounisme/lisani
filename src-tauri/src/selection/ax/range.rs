use super::{
    AXUIElementSetAttributeValue, AXValueCreate, CFRange, CFString, CFStringRef, CFType, CFTypeRef,
    Focus, RANGE, SELECTION, TCFType, TextField, ptr,
};
use crate::selection::{
    check::FieldKind,
    draft::{Editor, Span},
};

#[link(name = "ApplicationServices", kind = "framework")]
unsafe extern "C" {
    fn AXUIElementCopyParameterizedAttributeValue(
        element: CFTypeRef,
        name: CFStringRef,
        parameter: CFTypeRef,
        result: *mut CFTypeRef,
    ) -> i32;
}

fn value(span: Span) -> Option<CFType> {
    let range = CFRange {
        location: span.location,
        length: span.length,
    };
    // AXValueCreate copies the CFRange and returns a retained AXValue.
    let raw = unsafe { AXValueCreate(RANGE, ptr::from_ref(&range).cast()) };
    (!raw.is_null()).then(|| unsafe { CFType::wrap_under_create_rule(raw) })
}

impl Editor for TextField {
    fn origin(&self) -> isize {
        self.cursor
    }

    fn matches(&self, span: Span) -> bool {
        matches!(Focus::with_selection(span.length), Some(Focus::Field(now))
            if now.pid == self.pid && now.field == self.field
                && now.kind == self.kind && now.cursor == span.location)
    }

    fn supports_revision(&self) -> bool {
        let caret = Span {
            location: self.cursor,
            length: 0,
        };
        // Search fields can send a query with each edit.
        self.kind != FieldKind::Search && self.field.writable(SELECTION) && self.contains(caret, "")
    }

    fn contains(&self, span: Span, expected: &str) -> bool {
        let Some(range) = value(span) else {
            return false;
        };
        let key = CFString::from_static_string("AXStringForRange");
        let mut raw = ptr::null();
        // Query only the zero-width probe or Lisani's own bounded range. Never fetch AXValue.
        let status = unsafe {
            AXUIElementCopyParameterizedAttributeValue(
                self.field.0.as_CFTypeRef(),
                key.as_concrete_TypeRef(),
                range.as_CFTypeRef(),
                &mut raw,
            )
        };
        if status != 0 || raw.is_null() {
            return false;
        }
        // The Copy result is retained and its dynamic type must match before comparing.
        let value = unsafe { CFType::wrap_under_create_rule(raw) };
        value
            .downcast_into::<CFString>()
            .is_some_and(|text| text.char_len() == span.length && text == expected)
    }

    fn select(&self, span: Span) -> bool {
        let Some(range) = value(span) else {
            return false;
        };
        let key = CFString::from_static_string(SELECTION);
        // The field, attribute name and AXValue remain alive for this synchronous setter.
        unsafe {
            AXUIElementSetAttributeValue(
                self.field.0.as_CFTypeRef(),
                key.as_concrete_TypeRef(),
                range.as_CFTypeRef(),
            ) == 0
        }
    }

    fn insert(&self, text: &str) -> bool {
        self.field.insert(text)
    }
}

#[test]
fn unicode_ranges_round_trip_without_a_focused_app() {
    let text = "👋 أهلاً";
    let span = Span {
        location: 9,
        length: CFString::new(text).char_len(),
    };
    assert_eq!(span.length as usize, text.encode_utf16().count());
    let range = value(span).unwrap();
    assert_eq!(super::cursor(&range, span.length), Some(9));
    assert_eq!(super::cursor(&range, 0), None);
}
