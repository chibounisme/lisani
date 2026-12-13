use super::{Anchor, Rect, placement};
use crate::selection;
use core_foundation::{
    array::{CFArray, CFArrayRef},
    base::{CFType, CFTypeRef, TCFType},
    dictionary::{CFDictionary, CFDictionaryRef},
    number::CFNumber,
    string::CFString,
};
use objc2::MainThreadMarker;
use objc2_app_kit::{
    NSEvent, NSScreen, NSWindow, NSWindowCollectionBehavior as Behavior, NSWorkspace,
};
use objc2_foundation::{NSPoint, NSRect};

#[link(name = "CoreGraphics", kind = "framework")]
unsafe extern "C" {
    fn CGWindowListCopyWindowInfo(options: u32, relative_to: u32) -> CFArrayRef;
    fn CGRectMakeWithDictionaryRepresentation(dict: CFDictionaryRef, rect: *mut NSRect) -> bool;
}

fn value(dict: &CFDictionary, key: &'static str) -> Option<CFType> {
    let key = CFString::from_static_string(key);
    let raw: CFTypeRef = *dict.find(key.as_CFTypeRef())?;
    // Quartz window dictionaries contain CF objects. Retain before the dictionary is released.
    Some(unsafe { CFType::wrap_under_get_rule(raw) })
}

fn bounds(pid: i32, row: &CFDictionary) -> Option<Rect> {
    let number = |name| value(row, name)?.downcast_into::<CFNumber>()?.to_i32();
    if number("kCGWindowOwnerPID")? != pid || number("kCGWindowLayer")? != 0 {
        return None;
    }
    let bounds = value(row, "kCGWindowBounds")?.downcast_into::<CFDictionary>()?;
    let mut rect = NSRect::default();
    // CGRect is NSRect on macOS. Quartz validates the input dictionary before writing.
    if !unsafe { CGRectMakeWithDictionaryRepresentation(bounds.as_concrete_TypeRef(), &mut rect) } {
        return None;
    }
    Rect::new(
        rect.origin.x,
        rect.origin.y,
        rect.size.width,
        rect.size.height,
    )
}

fn visible_window(pid: i32) -> Option<Rect> {
    const ONSCREEN_WITHOUT_DESKTOP: u32 = 1 | 1 << 4;
    // The Copy call returns an owned array of window metadata in front-to-back order.
    let raw = unsafe { CGWindowListCopyWindowInfo(ONSCREEN_WITHOUT_DESKTOP, 0) };
    if raw.is_null() {
        return None;
    }
    let windows = unsafe { CFArray::<CFDictionary>::wrap_under_create_rule(raw) };
    windows.iter().find_map(|row| bounds(pid, &row))
}

pub(super) fn capture() -> Anchor {
    objc2::rc::autoreleasepool(|_| {
        let Some(app) = NSWorkspace::sharedWorkspace().frontmostApplication() else {
            return Anchor::default();
        };
        let pid = app.processIdentifier();
        selection::focused_bounds(pid).unwrap_or_else(|| Anchor {
            window: visible_window(pid),
            input: None,
        })
    })
}

pub(super) fn place(window: &NSWindow, anchor: Anchor, main: MainThreadMarker) {
    let screens = NSScreen::screens(main);
    let Some(primary) = screens.firstObject() else {
        return;
    };
    // AX and Quartz count down from the primary display. AppKit counts up, in points.
    let top = primary.frame().size.height;
    let mouse = NSEvent::mouseLocation();
    let mut areas: Vec<_> = screens
        .iter()
        .filter_map(|screen| {
            let work = screen.visibleFrame();
            Rect::new(
                work.origin.x,
                top - work.origin.y - work.size.height,
                work.size.width,
                work.size.height,
            )
        })
        .collect();
    if let Some(index) = areas.iter().position(|a| {
        (a.x..a.x + a.width).contains(&mouse.x) && (a.y..a.y + a.height).contains(&(top - mouse.y))
    }) {
        areas.swap(0, index);
    }
    let size = window.frame().size;
    if let Some((x, y)) = placement::position(anchor, &areas, size.width, size.height, 16.) {
        window.setFrameOrigin(NSPoint::new(x, top - y - size.height));
    }
    window.setCollectionBehavior(
        Behavior::CanJoinAllSpaces
            | Behavior::FullScreenAuxiliary
            | Behavior::Transient
            | Behavior::IgnoresCycle,
    );
    window.setOpaque(false);
    window.setBackgroundColor(Some(&objc2_app_kit::NSColor::clearColor()));
    window.setHasShadow(true);
    if let Some(content) = window.contentView() {
        content.setWantsLayer(true);
        if let Some(layer) = content.layer() {
            layer.setCornerRadius(18.);
            layer.setMasksToBounds(true);
        }
    }
}
