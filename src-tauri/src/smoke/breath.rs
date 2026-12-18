use super::wait_for;
use crate::{language::Language, studio, tray};
use std::{sync::mpsc, thread, time::Duration};
use tauri::{Emitter, Listener, Manager, WebviewWindow, menu::MenuEvent};

// Run the installed handler with the tray item's ID, even on hosts without a tray.
pub(super) fn request(main: &WebviewWindow, allowed: bool) -> Result<(), String> {
    let app = main.app_handle();
    let tray = tray::menu(app, Language::current(app)).map_err(|e| e.to_string())?;
    let item = tray
        .get("tray-breath")
        .ok_or("Missing Quick Breath tray item")?;
    let button = item.as_menuitem().ok_or("Invalid Quick Breath tray item")?;
    if button.is_enabled().map_err(|e| e.to_string())?
        != crate::onboarding::onboarding_complete(app.clone())
    {
        return Err("Quick Breath availability did not follow setup.".into());
    }
    // Check native refusal independently of the main page's navigation guards.
    let (sent, received) = mpsc::channel();
    let listener = main.listen("menu-command", move |event| {
        if event.payload() == r#""breath""# {
            let _ = sent.send(());
        }
    });
    tray::handle(
        app,
        MenuEvent {
            id: button.id().clone(),
        },
    );
    main.unlisten(listener);
    if received.try_recv().is_ok() != allowed {
        return Err(format!(
            "Expected Quick Breath navigation allowed={allowed}."
        ));
    }
    Ok(())
}

fn switch_language(main: &WebviewWindow, language: Language) -> Result<(), String> {
    main.app_handle()
        .emit_to("main", "menu-command", "settings")
        .map_err(|e| e.to_string())?;
    wait_for(
        main,
        "!!document.querySelector('select[name=appLanguage]')",
        "Missing app language setting.",
    )?;
    let code = language.text("en", "ar");
    main.eval(format!(
        r#"(() => {{
            const control = document.querySelector('select[name=appLanguage]');
            control.value = '{code}';
            control.dispatchEvent(new Event("change", {{ bubbles: true }}));
        }})()"#
    ))
    .map_err(|e| e.to_string())?;
    wait_for(
        main,
        &format!("document.documentElement.lang === '{code}'"),
        "Settings did not switch the interface language.",
    )?;
    for _ in 0..80 {
        if Language::current(main.app_handle()) == language {
            break;
        }
        thread::sleep(Duration::from_millis(50));
    }
    #[cfg(target_os = "macos")]
    let menu = main.app_handle().menu();
    #[cfg(not(target_os = "macos"))]
    let menu = main.menu();
    let item = menu.and_then(|menu| menu.items().ok()).and_then(|items| {
        items
            .iter()
            .find_map(|item| item.as_submenu()?.get("today"))
    });
    if item
        .and_then(|item| item.as_menuitem()?.text().ok())
        .as_deref()
        != Some(language.text("Today", "اليوم"))
    {
        return Err("Today menu item did not switch language.".into());
    }
    Ok(())
}

pub(super) fn verify(main: &WebviewWindow) -> Result<(), String> {
    let app = main.app_handle();
    switch_language(main, Language::Ar)?;
    main.eval(
        r#"window.__TAURI_INTERNALS__.invoke("set_app_language", {language:"fr"})
            .catch(() => window.invalidRejected = true)"#,
    )
    .map_err(|e| e.to_string())?;
    wait_for(
        main,
        "window.invalidRejected",
        "Accepted an unknown language.",
    )?;
    app.emit_to("main", "menu-command", "today")
        .map_err(|e| e.to_string())?;
    wait_for(
        main,
        "!!document.querySelector('.breath-launcher')",
        "Missing Quick breath on Today.",
    )?;
    main.hide().map_err(|e| e.to_string())?;
    request(main, true)?;
    // WebKit also reports a visible window as hidden when another window covers it.
    wait_for(
        main,
        "document.activeElement?.matches('main.breath h1')",
        "The tray did not reveal the guide in the main window with its heading focused.",
    )?;
    if !main.is_visible().map_err(|e| e.to_string())? || app.webview_windows().len() != 1 {
        return Err("Quick breath needs only the main window.".into());
    }
    wait_for(
        main,
        "document.documentElement.matches('[lang=ar][dir=rtl]') && document.querySelector('.breath-start')?.textContent.trim() === 'ابدأ'",
        "The guide opened in the wrong language.",
    )?;
    main.eval("document.querySelector('.breath-start').click()")
        .map_err(|e| e.to_string())?;
    wait_for(
        main,
        r#"!!document.querySelector('button[aria-label="إيقاف مؤقت"]')"#,
        "Could not start the Arabic guide.",
    )?;
    main.eval(r#"document.querySelector('button[aria-label="إيقاف مؤقت"]').click()"#)
        .map_err(|e| e.to_string())?;
    wait_for(
        main,
        "!!document.querySelector('button[aria-label=استئناف]')",
        "Could not pause the Arabic guide.",
    )?;
    request(main, true)?;
    main.eval("window.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape'}))")
        .map_err(|e| e.to_string())?;
    wait_for(
        main,
        "document.activeElement?.matches('.breath-launcher') && !!document.querySelector('.today textarea')",
        "Escape did not restore the Quick breath button on Today.",
    )?;
    if app.webview_windows().len() != 1
        || !studio::lock(&app.state::<studio::SharedStudio>())?.idle()
    {
        return Err("Quick breath opened another window or started practice.".into());
    }
    switch_language(main, Language::En)
}
