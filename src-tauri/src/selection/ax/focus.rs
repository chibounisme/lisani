use super::{Element, NO_VALUE, UNSUPPORTED, access, check};
use core_foundation::string::CFString;
use objc2_app_kit::NSRunningApplication;

#[derive(PartialEq)]
pub(in crate::selection) struct TextField {
    pub(super) pid: i32,
    pub(super) field: Element,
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
        let field = system.element("AXFocusedUIElement")?;
        if field.pid()? != pid {
            return None;
        }
        let role = field.string("AXRole")?;
        let subrole = match field.attribute("AXSubrole") {
            Ok(value) => Some(value.downcast_into::<CFString>()?.to_string()),
            Err(UNSUPPORTED | NO_VALUE) => None,
            Err(_) => return None,
        };
        if bundle == "com.superlogical.rex" && role == "AXTextArea" {
            let window = application.element("AXFocusedWindow")?;
            let standard = check::rex_pane(
                &bundle,
                &role,
                subrole.as_deref(),
                &window.string("AXSubrole")?,
            );
            return (standard && window.pid()? == pid && field.flag("AXFocused") != Some(false))
                .then_some(Self::Rex { pid, window, field });
        }
        if !check::plain_field(&role, subrole.as_deref()) {
            return None;
        }
        let cursor = field.editable_cursor(length)?;
        Some(Self::Field(TextField { pid, field, cursor }))
    }
}
