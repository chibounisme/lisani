#![cfg_attr(all(windows, not(debug_assertions)), windows_subsystem = "windows")]

mod analysis;
mod audio;
mod camera;
mod capture;
mod conversation;
mod delivery;
mod history;
mod language;
#[cfg(target_os = "macos")]
mod material;
mod menu;
mod onboarding;
mod openai;
mod reviewer;
#[cfg(feature = "smoke")]
mod smoke;
mod studio;
mod tray;
mod updates;
mod wav;

use tauri::Manager;

fn reset_practice(app: &tauri::AppHandle) {
    if let Ok(mut studio) = app.state::<studio::SharedStudio>().lock() {
        studio.clear();
    }
    menu::protect_changes(app.clone(), false);
    reviewer::reset(app);
    openai::clear(app);
}

fn main() {
    let builder = tauri::Builder::default()
        .menu(|app| menu::build(app, language::Language::En))
        .on_menu_event(menu::handle)
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(menu::Unsaved::default())
        .manage(reviewer::Reviews::default())
        .manage(updates::Pending::default())
        .manage(language::Current::default())
        .manage(studio::SharedStudio::default())
        .manage(openai::ProviderKeys::default())
        .invoke_handler(tauri::generate_handler![
            menu::protect_changes,
            language::set_app_language,
            onboarding::onboarding_complete,
            onboarding::finish_onboarding,
            studio::input::microphones,
            studio::input::start_recording,
            studio::input::meter,
            studio::input::cancel_recording,
            studio::playback::play_clip,
            studio::playback::position,
            studio::playback::stop_playback,
            studio::discard_clip,
            studio::clear_session,
            studio::begin_session,
            delivery::delivery,
            history::archive::archive_create,
            history::archive::archive_update,
            history::archive::archive_list,
            history::archive::archive_open,
            history::archive::archive_append,
            history::archive::archive_media,
            history::archive::archive_remove,
            history::archive::archive_trim,
            history::archive::archive_clear,
            camera::camera_frame,
            studio::takes::start_take,
            studio::takes::finish_take,
            studio::input::stop_live_input,
            reviewer::review_call,
            reviewer::cancel_review,
            analysis::measure_span,
            history::history,
            history::session_details,
            history::delete_session,
            history::usage::list_usage,
            history::usage::clear_usage,
            updates::update_info,
            updates::check_update,
            updates::install_update,
            studio::input::microphone_access,
            studio::input::request_microphone_access,
            studio::check::verify_microphone_input,
            studio::check::cancel_microphone_check,
            studio::input::open_microphone_settings,
            openai::provider_status,
            openai::save_onboarding_key,
            openai::set_provider_key,
            openai::remove_provider_key,
            conversation::begin_conversation,
            conversation::live_offer,
            camera::camera_access,
            camera::request_camera_permission,
            conversation::end_conversation,
            conversation::pages::open_provider_page,
        ])
        .on_page_load(|view, payload| {
            #[cfg(target_os = "macos")]
            if matches!(payload.event(), tauri::webview::PageLoadEvent::Finished) {
                let _ = view.eval(material::appearance());
                if view.label() == "main" {
                    material::align_sidebar(view);
                }
            }
            if view.label() == "main"
                && matches!(payload.event(), tauri::webview::PageLoadEvent::Started)
            {
                reset_practice(view.app_handle());
            }
        })
        .on_window_event(|window, event| {
            if window.label() != "main" {
                return;
            }
            if let tauri::WindowEvent::CloseRequested { api, .. } = event
                && menu::confirm_quit(window.app_handle())
            {
                api.prevent_close();
            }
            if matches!(event, tauri::WindowEvent::Destroyed) {
                reset_practice(window.app_handle());
            }
        });
    #[cfg(target_os = "macos")]
    let builder = builder
        .append_invoke_initialization_script(";window.__LISANI_MAC__ = true;")
        .on_web_content_process_terminate(|view| {
            if view.label() == "main" {
                reset_practice(view.app_handle());
                if view.reload().is_err() {
                    view.app_handle().exit(1);
                }
            }
        });
    #[cfg(any(target_os = "macos", feature = "smoke"))]
    let builder = builder.append_invoke_initialization_script(";window.__LISANI_CAMERA__ = true;");
    #[cfg(windows)]
    let builder = builder.append_invoke_initialization_script(";window.__LISANI_WINDOWS__ = true;");
    let context = tauri::generate_context!();
    #[cfg(target_os = "macos")]
    let context = {
        let mut desktop = context;
        let main = &mut desktop.config_mut().app.windows[0];
        main.transparent = true;
        main.window_effects = Some(material::effects());
        desktop
    };
    #[cfg(target_os = "macos")]
    let mut observer = None;
    #[cfg(feature = "smoke")]
    let (builder, context) = smoke::prepare(builder, context);
    builder
        .build(context)
        .expect("Lisani could not open its main window")
        .run(move |app, event| {
            if matches!(event, tauri::RunEvent::Ready) {
                #[cfg(target_os = "macos")]
                {
                    observer = Some(material::observe(app.clone()));
                }
                if tray::install(app).is_err() {
                    eprintln!("Menu bar controls unavailable. Use the main window instead.");
                }
            }
            #[cfg(target_os = "macos")]
            if matches!(event, tauri::RunEvent::Reopen { .. }) {
                tray::reveal(app);
            }
            if matches!(event, tauri::RunEvent::Exit) {
                #[cfg(target_os = "macos")]
                drop(observer.take());
                reset_practice(app);
            }
            if let tauri::RunEvent::ExitRequested {
                code: None, api, ..
            } = event
                && menu::confirm_quit(app)
            {
                api.prevent_exit();
            }
        });
}
