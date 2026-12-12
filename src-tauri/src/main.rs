mod audio;
mod capture;
mod delivery;
mod history;
mod model;
mod speech;
mod studio;
mod wav;

use tauri::Manager;

fn main() {
    tauri::Builder::default()
        .manage(studio::SharedStudio::default())
        .manage(speech::Recognizer::default())
        .manage(model::Downloads::default())
        .invoke_handler(tauri::generate_handler![
            studio::microphones,
            studio::start_recording,
            studio::meter,
            studio::finish_recording,
            studio::play_clip,
            studio::position,
            studio::stop_playback,
            studio::discard_clip,
            studio::clear_session,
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
        ])
        .on_window_event(|window, event| {
            if matches!(event, tauri::WindowEvent::Destroyed)
                && let Ok(mut studio) = window.state::<studio::SharedStudio>().lock()
            {
                studio.clear();
            }
        })
        .run(tauri::generate_context!())
        .expect("Lisani could not open its main window");
}
