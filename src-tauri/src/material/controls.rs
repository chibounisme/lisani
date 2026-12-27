use objc2_app_kit::{NSView, NSWindowButton};
use objc2_foundation::NSRect;

fn center(view: NSRect, close: NSRect, zoom: NSRect) -> Option<(f64, f64)> {
    // AppKit window coordinates start at the bottom. Keep a full target clear
    // of Zoom even when the system narrows the space between the lights.
    let spacing = (zoom.mid().x - close.mid().x) / 2.0;
    let x = (zoom.mid().x + 1.5 * spacing).max(zoom.max().x + 20.0) - view.origin.x;
    let y = view.max().y - zoom.mid().y;
    if spacing > 0.0 && (16.0..=28.0).contains(&y) && (16.0..=view.size.width - 16.0).contains(&x) {
        Some((x, y))
    } else {
        None
    }
}

fn measure(view: &NSView) -> Option<(f64, f64)> {
    let window = view.window()?;
    let button = |kind| {
        let control = window.standardWindowButton(kind)?;
        control.window()?;
        Some(control.convertRect_toView(control.bounds(), None))
    };
    center(
        view.convertRect_toView(view.bounds(), None),
        button(NSWindowButton::CloseButton)?,
        button(NSWindowButton::ZoomButton)?,
    )
}

pub fn align_sidebar(view: &tauri::Webview) {
    let page = view.clone();
    let _ = view.with_webview(move |native| {
        // Tauri retains the WKWebView (an NSView) for this main-thread callback.
        let Some(surface) = (unsafe { native.inner().cast::<NSView>().as_ref() }) else {
            return;
        };
        if let Some((x, y)) = measure(surface) {
            let _ = page.eval(format!(
                "document.documentElement.style.setProperty('--sidebar-center-x','{x}px');\
                 document.documentElement.style.setProperty('--sidebar-center-y','{y}px')"
            ));
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use objc2_foundation::{NSPoint, NSSize};

    #[test]
    fn measures_from_the_webview_origin_in_logical_points() {
        let rect = |x, y, w, h| NSRect::new(NSPoint::new(x, y), NSSize::new(w, h));
        let view = rect(0., 0., 1136., 782.);
        let close = rect(19., 757., 14., 14.);
        let zoom = rect(59., 757., 14., 14.);
        assert_eq!(center(view, close, zoom), Some((96., 18.)));
        let inset = rect(5., 4., 950., 770.);
        assert_eq!(
            center(inset, rect(24., 746., 16., 16.), rect(68., 746., 16., 16.)),
            Some((104., 20.))
        );
        assert_eq!(center(view, close, NSRect::default()), None);
        assert_eq!(center(view, close, rect(59., 100., 14., 14.)), None);
    }
}
