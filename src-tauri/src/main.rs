#![cfg_attr(all(windows, not(debug_assertions)), windows_subsystem = "windows")]

mod audio;
mod breath;
mod capture;
mod conversation;
mod delivery;
mod history;
#[cfg(target_os = "macos")]
mod material;
mod menu;
mod model;
mod openai;
mod provider;
mod secondary;
#[cfg(feature = "smoke")]
mod smoke;
mod speech;
mod studio;
mod tray;
mod updates;
mod wav;

use tauri::Manager;

fn reset_practice(app: &tauri::AppHandle) {
    let _ = model::cancel_download(app.state());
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
        .manage(openai::ProviderKeys::default())
        .invoke_handler(tauri::generate_handler![
            breath::finish_breath,
            studio::input::microphones,
            studio::input::start_recording,
            studio::switch::switch_microphone,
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
            studio::input::request_microphone_access,
            studio::check::verify_microphone_input,
            studio::check::cancel_microphone_check,
            studio::input::open_microphone_settings,
            studio::input::live_transcript,
            openai::provider_status,
            openai::set_provider_key,
            openai::remove_provider_key,
            conversation::begin_conversation,
            conversation::conversation_reply,
            conversation::end_conversation,
            conversation::pages::open_provider_page,
            openai::check_openai_model,
            openai::request_coaching,
            provider::request_transcript,
        ])
        .on_page_load(|view, payload| {
            #[cfg(target_os = "macos")]
            if matches!(payload.event(), tauri::webview::PageLoadEvent::Finished) {
                let _ = view.eval(material::appearance());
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
                breath::dismiss(window.app_handle());
                reset_practice(window.app_handle());
            }
        });
    #[cfg(target_os = "macos")]
    let builder = builder
        .append_invoke_initialization_script(";window.__LISANI_MAC__ = true;")
        .on_web_content_process_terminate(|view| {
            if view.label() == breath::LABEL {
                breath::dismiss(view.app_handle());
            }
            if view.label() == "main" {
                reset_practice(view.app_handle());
                if view.reload().is_err() {
                    view.app_handle().exit(1);
                }
            }
        });
    #[cfg(windows)]
    let builder = builder.append_invoke_initialization_script(";window.__LISANI_WINDOWS__ = true;");
    #[cfg(target_os = "linux")]
    let builder = builder.manage(secondary::Profiles::default());
    let context = tauri::generate_context!();
    #[cfg(target_os = "macos")]
    let context = {
        let mut desktop = context;
        let main = &mut desktop.config_mut().app.windows[0];
        main.transparent = true;
        main.window_effects = Some(material::effects(false));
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
                #[cfg(target_os = "linux")]
                app.state::<secondary::Profiles>().clear();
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
