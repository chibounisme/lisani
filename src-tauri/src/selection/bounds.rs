use super::{AXValueGetTypeID, AXValueGetValue, Element, access};
use crate::indicator::{Anchor, Rect};
use core_foundation::base::TCFType;
use objc2_foundation::{NSPoint, NSSize};
use std::ptr;

impl Element {
    fn bounds(&self) -> Option<Rect> {
        let position = self.attribute("AXPosition").ok()?;
        let size = self.attribute("AXSize").ok()?;
        let mut origin = NSPoint::default();
        let mut extent = NSSize::default();
        // AXValue checks the requested type before writing a CGPoint (1) or CGSize (2).
        let valid = unsafe {
            position.type_of() == AXValueGetTypeID()
                && size.type_of() == AXValueGetTypeID()
                && AXValueGetValue(
                    position.as_CFTypeRef(),
                    1,
                    ptr::from_mut(&mut origin).cast(),
                ) != 0
                && AXValueGetValue(size.as_CFTypeRef(), 2, ptr::from_mut(&mut extent).cast()) != 0
        };
        if !valid {
            return None;
        }
        Rect::new(origin.x, origin.y, extent.width, extent.height)
    }
}

pub(crate) fn focused_bounds(pid: i32) -> Option<Anchor> {
    if !access(false) {
        return None;
    }
    let system = Element::system()?;
    let app = system.element("AXFocusedApplication")?;
    if app.pid()? != pid {
        return None;
    }
    let window = app.element("AXFocusedWindow")?.bounds()?;
    let input = app
        .element("AXFocusedUIElement")
        .and_then(|element| element.bounds());
    Some(Anchor {
        window: Some(window),
        input,
        ..Default::default()
    })
}
