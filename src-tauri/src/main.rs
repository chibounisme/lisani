#![cfg_attr(all(windows, not(debug_assertions)), windows_subsystem = "windows")]

mod audio;
mod breath;
mod capture;
mod conversation;
mod delivery;
mod dictation;
mod history;
mod indicator;
mod local_voice;
#[cfg(target_os = "macos")]
mod material;
mod menu;
mod model;
mod openai;
mod provider;
mod secondary;
mod selection;
mod shortcut;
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
    local_voice::reset(app);
    if let Ok(mut studio) = app.state::<studio::SharedStudio>().lock() {
        studio.clear();
    }
    tray::review_available(app, false);
    dictation::clear(app);
    openai::clear(app);
}

fn main() {
    let builder = tauri::Builder::default()
        .menu(menu::build)
        .on_menu_event(menu::handle)
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(shortcut::Binding::default())
        .manage(dictation::Dictation::default())
        .manage(indicator::Display::default())
        .manage(updates::Pending::default())
        .manage(studio::SharedStudio::default())
        .manage(speech::Recognizer::default())
        .manage(model::Downloads::default())
        .manage(openai::Credentials::default())
        .manage(openai::ProviderKeys::default())
        .manage(local_voice::LocalVoice::default())
        .invoke_handler(tauri::generate_handler![
            breath::finish_breath,
            studio::input::microphones,
            studio::input::start_recording,
            studio::input::meter,
            studio::input::finish_recording,
            studio::input::cancel_recording,
            studio::playback::play_clip,
            studio::playback::position,
            studio::playback::stop_playback,
            studio::discard_clip,
            studio::dictation_review::keep_dictation_review,
            studio::dictation_review::open_dictation_review,
            studio::dictation_review::forget_dictation_review,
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
            openai::provider_status,
            openai::set_provider_key,
            openai::forget_provider_key,
            local_voice::local_voice_status,
            local_voice::download_local_voice,
            local_voice::cancel_local_voice,
            local_voice::remove_local_voice,
            conversation::begin_conversation,
            conversation::conversation_reply,
            conversation::end_conversation,
            conversation::pages::open_provider_page,
            openai::openai_status,
            openai::set_openai_key,
            openai::forget_openai_key,
            openai::check_openai_model,
            openai::request_coaching,
            shortcut::configure_shortcut,
            dictation::dictation_access,
            dictation::prepare_dictation,
            dictation::decline_dictation,
            dictation::dictation_frame,
            dictation::transcribe_dictation,
            dictation::dismiss_indicator,
            indicator::indicator_state,
            indicator::indicator_stop,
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
                && (menu::confirm_quit(window.app_handle())
                    || (!cfg!(target_os = "linux")
                        && shortcut::enabled(window.app_handle())
                        && window.app_handle().tray_by_id("lisani").is_some()
                        && window
                            .state::<studio::SharedStudio>()
                            .lock()
                            .is_ok_and(|studio| studio.idle())
                        && window.hide().is_ok()))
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
            if view.label() == indicator::LABEL {
                indicator::renderer_terminated(view.app_handle());
            }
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
                shortcut::install(app);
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
