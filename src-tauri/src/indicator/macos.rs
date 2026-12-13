use super::{Anchor, Display, Rect, placement};
use crate::selection;
use core_foundation::{
    array::{CFArray, CFArrayRef},
    base::{CFType, CFTypeRef, TCFType},
    boolean::CFBoolean,
    dictionary::{CFDictionary, CFDictionaryRef},
    number::CFNumber,
    string::CFString,
};
use objc2::MainThreadMarker;
use objc2_app_kit::{
    NSEvent, NSScreen, NSWindow, NSWindowCollectionBehavior as Behavior, NSWorkspace,
};
use objc2_foundation::{NSPoint, NSPointInRect, NSRect};
use std::time::{Duration, Instant};

#[derive(Clone, Copy, Debug, PartialEq)]
pub(super) struct WindowId {
    pub(super) pid: i32,
    pub(super) number: u32,
}

#[derive(Clone, Copy, PartialEq)]
pub(crate) struct Tracked {
    window: WindowId,
    next: Instant,
}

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

fn bounds(pid: i32, row: &CFDictionary) -> Option<(WindowId, Rect)> {
    let number = |name| value(row, name)?.downcast_into::<CFNumber>()?.to_i32();
    if number("kCGWindowOwnerPID")? != pid || number("kCGWindowLayer")? != 0 {
        return None;
    }
    let window = WindowId {
        pid,
        number: number("kCGWindowNumber")?.cast_unsigned(),
    };
    if window.number == 0
        || !bool::from(value(row, "kCGWindowIsOnscreen")?.downcast_into::<CFBoolean>()?)
    {
        return None;
    }
    let bounds = value(row, "kCGWindowBounds")?.downcast_into::<CFDictionary>()?;
    let mut rect = NSRect::default();
    // CGRect is NSRect on macOS. Quartz validates the input dictionary before writing.
    if !unsafe { CGRectMakeWithDictionaryRepresentation(bounds.as_concrete_TypeRef(), &mut rect) } {
        return None;
    }
    let rect = Rect::new(
        rect.origin.x,
        rect.origin.y,
        rect.size.width,
        rect.size.height,
    )?;
    Some((window, rect))
}

fn windows(options: u32, number: u32) -> Option<CFArray<CFDictionary>> {
    // The Copy call returns an owned array of Quartz window dictionaries.
    let raw = unsafe { CGWindowListCopyWindowInfo(options, number) };
    if raw.is_null() {
        return None;
    }
    Some(unsafe { CFArray::<CFDictionary>::wrap_under_create_rule(raw) })
}

pub(super) fn current(id: WindowId) -> Option<(WindowId, Rect)> {
    const INCLUDING_WINDOW: u32 = 1 << 3;
    let rows = windows(INCLUDING_WINDOW, id.number)?;
    let row = rows.get(0)?;
    bounds(id.pid, &row)
}

pub(super) fn attach(
    mut anchor: Anchor,
    windows: impl IntoIterator<Item = (WindowId, Rect)>,
) -> Anchor {
    let mut matches = windows
        .into_iter()
        .filter(|(_, rect)| anchor.window.is_none_or(|w| w == *rect));
    let Some((window, rect)) = matches.next() else {
        return anchor;
    };
    // Without AX, Quartz lists the app's front window first. An ambiguous AX match stays fixed.
    if anchor.window.is_some() && matches.next().is_some() {
        return anchor;
    }
    anchor.window = Some(rect);
    anchor.tracked = Some(Tracked {
        window,
        next: Instant::now(),
    });
    anchor
}

pub(super) fn capture() -> Anchor {
    objc2::rc::autoreleasepool(|_| {
        let Some(app) = NSWorkspace::sharedWorkspace().frontmostApplication() else {
            return Anchor::default();
        };
        let pid = app.processIdentifier();
        let anchor = selection::focused_bounds(pid).unwrap_or_default();
        const ONSCREEN_WITHOUT_DESKTOP: u32 = 1 | 1 << 4;
        let Some(rows) = windows(ONSCREEN_WITHOUT_DESKTOP, 0) else {
            return anchor;
        };
        attach(anchor, rows.iter().filter_map(|row| bounds(pid, &row)))
    })
}

impl Display {
    pub(super) fn track(
        &self,
        id: u64,
        anchor: Anchor,
        now: Instant,
        lookup: impl FnOnce(WindowId) -> Option<(WindowId, Rect)>,
    ) -> Option<Anchor> {
        let tracked = anchor.tracked?;
        if now < tracked.next {
            return None;
        }
        let result = lookup(tracked.window);
        let mut session = self.0.lock().ok()?;
        if session.id != id || session.frame.is_none() || session.anchor.tracked != Some(tracked) {
            return None;
        }
        session.anchor.tracked.as_mut()?.next = now + Duration::from_millis(200);
        let (window, rect) = result?;
        let previous = anchor.window?;
        if tracked.window != window || rect == previous {
            return None;
        }
        // Keep the original field's relative position without querying a newly focused field.
        session.anchor.input = anchor.input.and_then(|input| {
            let sx = rect.width / previous.width;
            let sy = rect.height / previous.height;
            Rect::new(
                rect.x + (input.x - previous.x) * sx,
                rect.y + (input.y - previous.y) * sy,
                input.width * sx,
                input.height * sy,
            )
        });
        session.anchor.window = Some(rect);
        Some(session.anchor)
    }
}

pub(super) fn place(window: &NSWindow, anchor: Anchor, main: MainThreadMarker) -> Option<()> {
    let screens = NSScreen::screens(main);
    let primary = screens.firstObject()?;
    // AX and Quartz count down from the primary display. AppKit counts up, in points.
    let top = primary.frame().size.height;
    let mouse = NSEvent::mouseLocation();
    let mut areas = Vec::new();
    for screen in screens.iter() {
        let work = screen.visibleFrame();
        let Some(area) = Rect::new(
            work.origin.x,
            top - work.origin.y - work.size.height,
            work.size.width,
            work.size.height,
        ) else {
            continue;
        };
        // The pointer may be in the menu bar, outside this screen's work area.
        if NSPointInRect(mouse, screen.frame()) {
            areas.insert(0, area);
        } else {
            areas.push(area);
        }
    }
    let size = window.frame().size;
    let (x, y) = placement::position(anchor, &areas, size.width, size.height, 16.)?;
    window.setFrameOrigin(NSPoint::new(x, top - y - size.height));
    Some(())
}

pub(super) fn configure(window: &NSWindow) {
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
            layer.setCornerRadius(super::window::HEIGHT / 2.);
            layer.setMasksToBounds(true);
        }
    }
}

#[test]
fn quartz_reads_geometry_only_for_an_onscreen_window_of_the_original_app() {
    let rect = CFDictionary::from_CFType_pairs(&[
        (CFString::new("X"), CFNumber::from(-400)),
        (CFString::new("Y"), CFNumber::from(120)),
        (CFString::new("Width"), CFNumber::from(800)),
        (CFString::new("Height"), CFNumber::from(620)),
    ]);
    let row = |visible: bool| {
        let number =
            |key: &str, value: i32| (CFString::new(key), CFNumber::from(value).as_CFType());
        CFDictionary::from_CFType_pairs(&[
            number("kCGWindowOwnerPID", 31),
            number("kCGWindowLayer", 0),
            number("kCGWindowNumber", 9),
            (CFString::new("kCGWindowBounds"), rect.as_CFType()),
            (
                CFString::new("kCGWindowIsOnscreen"),
                CFBoolean::from(visible).as_CFType(),
            ),
        ])
        .into_untyped()
    };
    let (id, bounds_rect) = bounds(31, &row(true)).unwrap();
    assert_eq!(id, WindowId { pid: 31, number: 9 });
    assert_eq!(bounds_rect, Rect::new(-400., 120., 800., 620.).unwrap());
    assert!(bounds(31, &row(false)).is_none());
    assert!(bounds(32, &row(true)).is_none());
}
