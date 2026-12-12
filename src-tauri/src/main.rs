#![cfg_attr(all(windows, not(debug_assertions)), windows_subsystem = "windows")]

mod audio;
mod capture;
mod delivery;
mod history;
mod menu;
mod model;
mod openai;
mod provider;
#[cfg(feature = "smoke")]
mod smoke;
mod speech;
mod studio;
mod updates;
mod wav;

use tauri::Manager;

fn reset_practice(app: &tauri::AppHandle) {
    if let Ok(mut studio) = app.state::<studio::SharedStudio>().lock() {
        studio.clear();
    }
    openai::clear(app);
}

fn main() {
    let builder = tauri::Builder::default()
        .menu(menu::build)
        .on_menu_event(menu::handle)
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(updates::Pending::default())
        .manage(studio::SharedStudio::default())
        .manage(speech::Recognizer::default())
        .manage(model::Downloads::default())
        .manage(openai::Credentials::default())
        .invoke_handler(tauri::generate_handler![
            studio::input::microphones,
            studio::input::start_recording,
            studio::input::meter,
            studio::input::finish_recording,
            studio::input::cancel_recording,
            studio::playback::play_clip,
            studio::playback::position,
            studio::playback::stop_playback,
            studio::discard_clip,
            studio::clear_session,
            studio::begin_session,
            delivery::delivery,
            speech::transcribe,
            history::save_session,
            history::history,
            history::session_details,
            history::delete_session,
            history::delete_history,
            model::model_status,
            model::download_model,
            model::cancel_download,
            model::remove_model,
            updates::update_info,
            updates::check_update,
            updates::install_update,
            studio::input::microphone_access,
            studio::input::live_transcript,
            openai::openai_status,
            openai::set_openai_key,
            openai::forget_openai_key,
            openai::check_openai_model,
            openai::request_coaching,
            provider::request_transcript,
        ])
        .on_page_load(|view, payload| {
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
    let context = tauri::generate_context!();
    #[cfg(feature = "smoke")]
    let (builder, context) = smoke::prepare(builder, context);
    builder
        .build(context)
        .expect("Lisani could not open its main window")
        .run(|app, event| {
            if matches!(event, tauri::RunEvent::Exit) {
                openai::clear(app);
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
