use super::{Display, Insertion, LABEL, Phase, frame, hide, show};
use crate::smoke::{check_access, wait_for};
use std::{
    thread,
    time::{Duration, Instant},
};
use tauri::{Manager, WebviewWindow};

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
        &[0.25; crate::capture::BANDS],
        false,
        Insertion::Live,
    );
    wait_for(
        &view,
        r#"document.querySelector('main')?.textContent === 'Recording. Live insertion'
          && document.querySelector('meter')?.value === 0.25
          && document.querySelector('.indicator-stop')?.disabled === false
          && (matchMedia('(prefers-reduced-motion: reduce)').matches
            ? document.querySelector('meter').offsetWidth > 1
            : document.querySelector('.signal-bars')?.getBoundingClientRect().width > 1)"#,
        "The indicator did not show the microphone signal and Stop control.",
    )?;
    frame(
        app,
        "recording",
        &[0.75; crate::capture::BANDS],
        true,
        Insertion::Off,
    );
    wait_for(
        &view,
        r#"document.querySelector('meter')?.value === 0.75
            && document.querySelector('[role=status]')?.textContent === 'Recording. No insertion. Input too loud'"#,
        "The indicator lost the clipping warning or insertion status.",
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
        let size = view
            .inner_size()
            .map_err(|e| e.to_string())?
            .to_logical::<f64>(scale);
        if size.width != 160. || size.height != 36. {
            return Err(format!("Unexpected dictation bar size {size:?}."));
        }
        if (point.x - 330.).abs() > 2. || (point.y - 388.).abs() > 2. {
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
    frame(app, "finishing", &[], false, Insertion::Off);
    wait_for(
        &view,
        r#"document.querySelector('[role=status]')?.textContent === 'Finishing'
          && !document.querySelector('meter')
          && document.querySelector('.indicator-cancel')?.disabled === false
          && document.querySelector('.indicator-stop')?.disabled === true"#,
        "Finishing must clear the signal and keep Cancel available.",
    )
}

pub fn has_signal(app: &tauri::AppHandle) -> bool {
    app.state::<Display>().0.lock().is_ok_and(|session| {
        session.shown
            && session.frame.as_ref().is_some_and(|frame| {
                frame.phase == Phase::Recording && frame.levels.iter().any(|&peak| peak > 0.)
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
                && frame.phase == Phase::Finishing
                && frame.levels.is_empty()
                && !frame.clipping
                && frame.writing == Insertion::Off =>
        {
            Ok(())
        }
        _ => Err("The indicator kept a signal after the native microphone stopped.".into()),
    }
}

pub fn verify_signal(app: &tauri::AppHandle) -> Result<(), String> {
    let view = app
        .get_webview_window(LABEL)
        .ok_or("Missing dictation indicator")?;
    wait_for(
        &view,
        r#"document.querySelector('meter')?.value > 0
          && document.querySelector('[role=status]')?.textContent.startsWith('Recording.')"#,
        "The indicator did not display the microphone signal.",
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
    tauri::async_runtime::block_on(show(
        app,
        Default::default(),
        anchor,
        &Default::default(),
        Instant::now() + Duration::from_secs(8),
    ))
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
