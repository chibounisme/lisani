use super::{Display, LABEL, frame, hide, show};
use crate::smoke::{check_access, wait_for};
use std::{thread, time::Duration};
use tauri::{Manager, WebviewWindow};

fn wait_for_first_request(view: &WebviewWindow) -> Result<(), String> {
    let state = view.state::<Display>();
    for _ in 0..160 {
        {
            let session = state.0.lock().map_err(|_| "Indicator state unavailable.")?;
            if session.frame.is_none() {
                return Err("The indicator closed before requesting its first frame.".into());
            }
            if session.shown {
                return Ok(());
            }
        }
        thread::sleep(Duration::from_millis(50));
    }
    Err("The indicator did not request a first frame within eight seconds.".into())
}

#[cfg(target_os = "macos")]
fn verify_appearance(view: &WebviewWindow) -> Result<(), String> {
    crate::smoke::material::verify(view)?;
    let app = view.app_handle();
    app.set_theme(Some(tauri::Theme::Dark));
    wait_for(
        view,
        "document.documentElement.dataset.theme === 'dark'",
        "The indicator ignored Lisani’s dark appearance.",
    )?;
    app.set_theme(Some(tauri::Theme::Light));
    wait_for(
        view,
        "document.documentElement.dataset.theme === 'light'",
        "The indicator ignored Lisani’s light appearance.",
    )
}

fn verify_display(main: &WebviewWindow) -> Result<(), String> {
    let app = main.app_handle();
    let view = app
        .get_webview_window(LABEL)
        .ok_or("Missing dictation indicator")?;
    frame(
        app,
        "recording",
        &[0.25; 48],
        "Meet at the bookshop.",
        false,
        super::Insertion::Live,
    );
    wait_for_first_request(&view)?;
    wait_for(
        &view,
        r#"document.querySelector('.indicator-readout p')?.textContent === 'Meet at the bookshop.'
          && document.querySelector('small')?.textContent === 'Live'
          && document.querySelector('.indicator-readout meter')?.value === 0.25
          && (matchMedia('(prefers-reduced-motion: reduce)').matches
            ? document.querySelector('.indicator-readout meter').offsetWidth > 1
            : document.querySelector('.indicator-levels')?.getBoundingClientRect().width > 1)"#,
        "The indicator did not render the current caption and microphone signal together.",
    )?;
    frame(
        app,
        "recording",
        &[0.75; 48],
        "Meet at the bookshop.",
        true,
        super::Insertion::Live,
    );
    wait_for(
        &view,
        "document.querySelector('.indicator-readout meter')?.value === 0.75 && document.querySelector('small')?.textContent === 'Input too loud'",
        "The signal did not respond while the caption stayed still.",
    )?;
    #[cfg(target_os = "macos")]
    {
        let result = verify_appearance(&view);
        app.set_theme(None);
        result?;
    }
    #[cfg(target_os = "macos")]
    {
        let scale = view.scale_factor().map_err(|e| e.to_string())?;
        let point = view
            .outer_position()
            .map_err(|e| e.to_string())?
            .to_logical::<f64>(scale);
        if (point.x - 233.).abs() > 2. || (point.y - 340.).abs() > 2. {
            return Err(format!(
                "Indicator missed the simulated input window at {point:?}."
            ));
        }
    }
    if view
        .is_focused()
        .map_err(|e| format!("Could not check indicator focus ({e})."))?
    {
        return Err("The indicator took focus.".into());
    }
    check_access(&view)
        .map_err(|e| format!("Indicator microphone permission check failed ({e})."))?;
    main.eval(
        r#"window.__TAURI_INTERNALS__.invoke("indicator_state")
        .then(() => window.deniedDisplay = false,
              e => window.deniedDisplay = String(e).includes("not allowed"))"#,
    )
    .map_err(|e| format!("Could not request indicator state from the main view ({e})."))?;
    wait_for(
        main,
        "window.deniedDisplay === true",
        "The main view was not refused display access.",
    )?;
    frame(app, "finishing", &[], "", false, super::Insertion::Off);
    wait_for(
        &view,
        r#"document.querySelector('.dictation-indicator h1')?.textContent === 'Finishing'
          && !document.body.textContent.includes('bookshop')
          && !document.querySelector('.indicator-readout meter')
          && document.querySelector('.dictation-indicator .quiet')?.disabled === false"#,
        "Finishing must clear the caption and keep Cancel available.",
    )
}

pub fn has_caption(app: &tauri::AppHandle) -> bool {
    app.state::<Display>().0.lock().is_ok_and(|session| {
        session.shown
            && session.frame.as_ref().is_some_and(|frame| {
                !frame.levels.is_empty() && frame.words.to_ascii_lowercase().contains("thursday")
            })
    })
}

pub fn check_cleared(app: &tauri::AppHandle, cancelled: bool) -> Result<(), String> {
    let display = app.state::<Display>();
    let session = display
        .0
        .lock()
        .map_err(|_| "Indicator state unavailable.")?;
    match &session.frame {
        None => Ok(()),
        Some(frame)
            if !cancelled
                && frame.phase == super::Phase::Finishing
                && frame.levels.is_empty()
                && frame.words.is_empty() =>
        {
            Ok(())
        }
        _ => Err("The indicator kept a draft after the native microphone stopped.".into()),
    }
}

pub fn verify_caption(app: &tauri::AppHandle) -> Result<(), String> {
    let view = app
        .get_webview_window(LABEL)
        .ok_or("Missing dictation indicator")?;
    wait_for(
        &view,
        r#"/Thursday/i.test(document.querySelector('.indicator-readout p')?.textContent)
          && document.querySelector('.indicator-readout meter')?.value > 0
          && document.querySelector('.dictation-indicator h1')?.textContent === 'Recording'"#,
        "The indicator did not display the live transcript and signal.",
    )?;
    if !view.is_visible().map_err(|e| e.to_string())? {
        return Err("The dictation indicator was hidden.".into());
    }
    Ok(())
}

pub fn verify(window: &WebviewWindow) -> Result<(), String> {
    let app = window.app_handle();
    // An off-center foreground window catches a fallback to the main display.
    let anchor = super::Anchor {
        window: super::placement::Rect::new(120., 100., 580., 340.),
        ..Default::default()
    };
    show(app, Default::default(), anchor)
        .map_err(|e| format!("Could not open the dictation indicator ({e})."))?;
    let result = verify_display(window);
    hide(app);
    result?;
    for _ in 0..80 {
        if app.get_webview_window(LABEL).is_none() {
            return Ok(());
        }
        thread::sleep(Duration::from_millis(50));
    }
    Err("The dictation indicator stayed open.".into())
}
