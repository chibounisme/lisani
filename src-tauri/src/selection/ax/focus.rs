use super::{Element, NO_VALUE, UNSUPPORTED, access, check};
use core_foundation::string::CFString;
use objc2_app_kit::NSRunningApplication;

#[derive(PartialEq)]
pub(in crate::selection) struct TextField {
    pub(super) pid: i32,
    pub(super) field: Element,
    pub(in crate::selection) kind: check::FieldKind,
    pub(super) cursor: isize,
}

#[derive(PartialEq)]
pub(in crate::selection) enum Focus {
    Field(TextField),
    Rex {
        pid: i32,
        window: Element,
        field: Element,
    },
}

impl Element {
    fn string(&self, name: &'static str) -> Option<String> {
        Some(
            self.attribute(name)
                .ok()?
                .downcast_into::<CFString>()?
                .to_string(),
        )
    }
}

impl Focus {
    pub(in crate::selection) fn capture() -> Option<Self> {
        Self::with_selection(0)
    }

    pub(super) fn with_selection(length: isize) -> Option<Self> {
        if !access(false) {
            return None;
        }
        let system = Element::system()?;
        let application = system.element("AXFocusedApplication")?;
        let pid = application.pid()?;
        let bundle = objc2::rc::autoreleasepool(|_| {
            let app = NSRunningApplication::runningApplicationWithProcessIdentifier(pid)?;
            let id = app.bundleIdentifier()?.to_string();
            (app.isActive() && check::application(pid, &id)).then_some(id)
        })?;
        let field = application.element("AXFocusedUIElement")?;
        if field.pid()? != pid {
            return None;
        }
        let role = field.string("AXRole")?;
        let subrole = match field.attribute("AXSubrole") {
            Ok(value) => Some(value.downcast_into::<CFString>()?.to_string()),
            Err(UNSUPPORTED | NO_VALUE) => None,
            Err(_) => return None,
        };
        let focus = if bundle == "com.superlogical.rex" && role == "AXTextArea" {
            let window = application.element("AXFocusedWindow")?;
            let standard = check::rex_pane(
                &bundle,
                &role,
                subrole.as_deref(),
                &window.string("AXSubrole")?,
            );
            (standard && window.pid()? == pid && field.flag("AXFocused") != Some(false))
                .then_some(Self::Rex { pid, window, field })?
        } else {
            let kind = check::field_kind(&role, subrole.as_deref())?;
            let cursor = field.editable_cursor(length)?;
            Self::Field(TextField {
                pid,
                field,
                kind,
                cursor,
            })
        };
        // An app can retain its own focused control after another app comes forward.
        (system.element("AXFocusedApplication")? == application).then_some(focus)
    }
}

#[test]
fn text_fields_require_their_exact_appkit_roles() {
    use check::{FieldKind, field_kind};
    assert_eq!(field_kind("AXTextArea", None), Some(FieldKind::Area));
    assert_eq!(field_kind("AXTextField", None), Some(FieldKind::Text));
    assert_eq!(field_kind("AXComboBox", None), Some(FieldKind::Combo));
    let search = Some("AXSearchField");
    assert_eq!(field_kind("AXTextField", search), Some(FieldKind::Search));
    assert_eq!(field_kind("AXTextArea", search), None);
    assert_eq!(field_kind("AXComboBox", search), None);
    assert_eq!(field_kind("AXSearchField", None), None);
}
