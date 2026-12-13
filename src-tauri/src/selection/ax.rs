use super::check;
use core_foundation::{
    array::CFArray,
    base::{Boolean, CFRange, CFType, CFTypeID, CFTypeRef, TCFType},
    boolean::CFBoolean,
    dictionary::{CFDictionary, CFDictionaryRef},
    string::{CFString, CFStringRef},
};
use objc2_app_kit::NSRunningApplication;
use std::{ffi::c_void, ptr};

const UNSUPPORTED: i32 = -25205;
const NO_VALUE: i32 = -25212;
const RANGE: u32 = 4;
const SELECTED_TEXT: &str = "AXSelectedText";

#[link(name = "ApplicationServices", kind = "framework")]
unsafe extern "C" {
    static kAXTrustedCheckOptionPrompt: CFStringRef;
    fn AXIsProcessTrustedWithOptions(options: CFDictionaryRef) -> Boolean;
    fn AXUIElementCreateSystemWide() -> CFTypeRef;
    fn AXUIElementGetTypeID() -> CFTypeID;
    fn AXUIElementGetPid(element: CFTypeRef, pid: *mut i32) -> i32;
    fn AXUIElementSetMessagingTimeout(element: CFTypeRef, seconds: f32) -> i32;
    fn AXUIElementCopyAttributeValue(
        element: CFTypeRef,
        name: CFStringRef,
        result: *mut CFTypeRef,
    ) -> i32;
    fn AXUIElementIsAttributeSettable(
        element: CFTypeRef,
        name: CFStringRef,
        result: *mut Boolean,
    ) -> i32;
    fn AXUIElementSetAttributeValue(element: CFTypeRef, name: CFStringRef, value: CFTypeRef)
    -> i32;
    fn AXValueGetTypeID() -> CFTypeID;
    fn AXValueGetValue(value: CFTypeRef, kind: u32, result: *mut c_void) -> Boolean;
    #[cfg(test)]
    fn AXValueCreate(kind: u32, input: *const c_void) -> CFTypeRef;
}

pub fn access(prompt: bool) -> bool {
    if !prompt {
        // A null options dictionary performs a status check without a prompt.
        return unsafe { AXIsProcessTrustedWithOptions(ptr::null()) != 0 };
    }
    // The framework owns the constant. The dictionary retains it for the synchronous call.
    let key = unsafe { CFString::wrap_under_get_rule(kAXTrustedCheckOptionPrompt) };
    let options = CFDictionary::from_CFType_pairs(&[(key, CFBoolean::true_value())]);
    unsafe { AXIsProcessTrustedWithOptions(options.as_concrete_TypeRef()) != 0 }
}

#[derive(PartialEq)]
pub(super) struct Element(CFType);

// Only an owned AXUIElementRef crosses threads. It is an immutable remote reference,
// never an AppKit view, and ownership moves to one worker without concurrent use.
unsafe impl Send for Element {}

impl Element {
    fn attribute(&self, name: &'static str) -> Result<CFType, i32> {
        let key = CFString::from_static_string(name);
        let mut raw = ptr::null();
        // The out parameter receives a retained CF object on a successful Copy call.
        let status = unsafe {
            AXUIElementCopyAttributeValue(
                self.0.as_CFTypeRef(),
                key.as_concrete_TypeRef(),
                &mut raw,
            )
        };
        if status != 0 || raw.is_null() {
            return Err(status);
        }
        Ok(unsafe { CFType::wrap_under_create_rule(raw) })
    }

    fn element(&self, name: &'static str) -> Option<Self> {
        let value = self.attribute(name).ok()?;
        // Check the dynamic type before using the result as a remote element.
        if value.type_of() != unsafe { AXUIElementGetTypeID() }
            || unsafe { AXUIElementSetMessagingTimeout(value.as_CFTypeRef(), 0.25) } != 0
        {
            return None;
        }
        Some(Self(value))
    }

    fn pid(&self) -> Option<i32> {
        let mut pid = 0;
        // AX writes a pid_t to this local i32 while the element is retained.
        let status = unsafe { AXUIElementGetPid(self.0.as_CFTypeRef(), &mut pid) };
        (status == 0 && pid > 0).then_some(pid)
    }

    fn system() -> Option<Self> {
        // Create returns a retained reference to the system accessibility object.
        let raw = unsafe { AXUIElementCreateSystemWide() };
        if raw.is_null() {
            return None;
        }
        Some(Self(unsafe { CFType::wrap_under_create_rule(raw) }))
    }

    pub(super) fn focused() -> Option<(i32, Self)> {
        let system = Self::system()?;
        let pid = system.element("AXFocusedApplication")?.pid()?;
        let allowed = objc2::rc::autoreleasepool(|_| {
            let app = NSRunningApplication::runningApplicationWithProcessIdentifier(pid)?;
            Some(app.isActive() && check::application(pid, &app.bundleIdentifier()?.to_string()))
        })?;
        if !allowed {
            return None;
        }
        let field = system.element("AXFocusedUIElement")?;
        (field.pid()? == pid).then_some((pid, field))
    }

    fn flag(&self, name: &'static str) -> Option<bool> {
        Some(
            self.attribute(name)
                .ok()?
                .downcast_into::<CFBoolean>()?
                .into(),
        )
    }

    fn writable(&self) -> bool {
        let key = CFString::from_static_string(SELECTED_TEXT);
        let mut writable = 0;
        // Ask about writability without fetching any selected text or the field value.
        let status = unsafe {
            AXUIElementIsAttributeSettable(
                self.0.as_CFTypeRef(),
                key.as_concrete_TypeRef(),
                &mut writable,
            )
        };
        status == 0 && writable != 0
    }

    pub(super) fn editable_cursor(&self) -> Option<isize> {
        let role = self
            .attribute("AXRole")
            .ok()?
            .downcast_into::<CFString>()?
            .to_string();
        let subrole = match self.attribute("AXSubrole") {
            Ok(value) => Some(value.downcast_into::<CFString>()?.to_string()),
            Err(UNSUPPORTED | NO_VALUE) => None,
            Err(_) => return None,
        };
        if !check::plain_field(&role, subrole.as_deref())
            || !self.flag("AXEnabled")?
            || !self.writable()
        {
            return None;
        }
        let cursor = cursor(&self.attribute("AXSelectedTextRange").ok()?)?;
        match self.attribute("AXSelectedTextRanges") {
            Ok(value) if only_cursor(&value, cursor)? => {}
            Err(UNSUPPORTED) => {}
            _ => return None,
        }
        self.flag("AXFocused")?.then_some(cursor)
    }

    pub(super) fn insert(&self, text: &str) -> bool {
        let key = CFString::from_static_string(SELECTED_TEXT);
        let text = CFString::new(text);
        // Both CF strings and the verified target stay alive until the single write returns.
        unsafe {
            AXUIElementSetAttributeValue(
                self.0.as_CFTypeRef(),
                key.as_concrete_TypeRef(),
                text.as_CFTypeRef(),
            ) == 0
        }
    }
}

#[path = "bounds.rs"]
mod bounds;
pub(crate) use bounds::focused_bounds;

fn cursor(value: &CFType) -> Option<isize> {
    let mut range = CFRange {
        location: -1,
        length: -1,
    };
    // AXValueGetValue checks the requested range type before writing to the CFRange.
    if value.type_of() != unsafe { AXValueGetTypeID() }
        || unsafe {
            AXValueGetValue(
                value.as_CFTypeRef(),
                RANGE,
                ptr::from_mut(&mut range).cast(),
            )
        } == 0
    {
        return None;
    }
    check::cursor(range.location, range.length)
}

fn only_cursor(value: &CFType, expected: isize) -> Option<bool> {
    let ranges = value.downcast::<CFArray>()?;
    if ranges.len() != 1 {
        return Some(false);
    }
    let raw = *ranges.get(0)?;
    if raw.is_null() {
        return None;
    }
    // AXSelectedTextRanges contains CF objects owned by the array. Retain before checking type.
    let range = unsafe { CFType::wrap_under_get_rule(raw) };
    Some(cursor(&range)? == expected)
}

#[test]
fn only_one_matching_empty_range_is_a_caret() {
    let range = |location, length| {
        let value = CFRange { location, length };
        // Construct an in-memory AXValue only, without querying the focused application.
        let raw = unsafe { AXValueCreate(RANGE, ptr::from_ref(&value).cast()) };
        assert!(!raw.is_null());
        unsafe { CFType::wrap_under_create_rule(raw) }
    };
    let ranges = |values: &[CFType]| CFArray::from_CFTypes(values).into_CFType();
    assert_eq!(only_cursor(&ranges(&[range(7, 0)]), 7), Some(true));
    assert_eq!(only_cursor(&ranges(&[range(7, 0)]), 8), Some(false));
    assert_eq!(only_cursor(&ranges(&[range(7, 1)]), 7), None);
    assert_eq!(
        only_cursor(&ranges(&[range(7, 0), range(8, 0)]), 7),
        Some(false)
    );
    assert_eq!(cursor(&CFBoolean::true_value().into_CFType()), None);
}
