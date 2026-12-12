#[cfg(not(debug_assertions))]
compile_error!("Desktop smoke tests are restricted to debug builds.");

use crate::{model, studio, wav};
use std::{fs, sync::mpsc, thread, time::Duration};
use tauri::{
    Builder, Context, Emitter, Manager, WebviewWindow, Wry, utils::config::AppDirectoriesOverride,
};

type Desktop = (Builder<Wry>, Context<Wry>);

pub fn prepare(builder: Builder<Wry>, mut context: Context<Wry>) -> Desktop {
    let dir = tempfile::tempdir().expect("create isolated data directory");
    context.config_mut().app.app_directories_override =
        Some(AppDirectoriesOverride::Root(dir.path().into()));
    context.config_mut().app.windows[0].incognito = true;
    let (loaded, page) = mpsc::channel();
    let builder = builder
        .on_page_load(move |_, payload| {
            if matches!(payload.event(), tauri::webview::PageLoadEvent::Finished) {
                let _ = loaded.send(());
            }
        })
        .setup(move |app| {
            let destination = model::path(app.handle())?;
            assert!(destination.starts_with(dir.path()));
            fs::create_dir_all(destination.parent().unwrap())?;
            fs::copy(model::fixture_path(), destination)?;
            let wav = fs::read(std::env::var_os("LISANI_TEST_WAV").ok_or("missing test WAV")?)?;
            let clip = wav::from_wav(&wav)?;
            let duration = clip.duration_ms();
            studio::lock(&app.state::<studio::SharedStudio>())?.insert(clip)?;
            let window = app
                .get_webview_window("main")
                .ok_or("missing practice window")?;
            thread::spawn(move || {
                let result = page
                    .recv_timeout(Duration::from_secs(12))
                    .map_err(|_| "the main page never finished loading".to_string())
                    .and_then(|()| run(&window, duration));
                let code = match result {
                    Ok(()) => {
                        println!("Native desktop check passed");
                        0
                    }
                    Err(error) => {
                        eprintln!("Desktop check failed: {error}");
                        1
                    }
                };
                drop(dir);
                window.app_handle().exit(code);
            });
            Ok(())
        });
    (builder, context)
}

fn evaluate(window: &WebviewWindow, code: &str) -> Result<String, String> {
    let (tx, rx) = mpsc::channel();
    window
        .eval_with_callback(code.to_owned(), move |value| {
            let _ = tx.send(value);
        })
        .map_err(|e| e.to_string())?;
    let text = rx
        .recv_timeout(Duration::from_secs(3))
        .map_err(|e| e.to_string())?;
    Ok(serde_json::from_str(&text).unwrap_or(text))
}

fn run(window: &WebviewWindow, duration: usize) -> Result<(), String> {
    let mut stage = String::new();
    for _ in 0..420 {
        thread::sleep(Duration::from_millis(100));
        let status = evaluate(
            window,
            "window.lisaniCheck || (document.querySelector('.hero') ? 'ready' : 'loading')",
        )?;
        if status == stage {
            continue;
        }
        stage = status;
        match stage.as_str() {
            "ready" => {
                window
                    .eval(format!(
                        "window.sampleDuration = {duration};\n{}",
                        include_str!("../../tests/native-smoke.mjs")
                    ))
                    .map_err(|e| e.to_string())?;
            }
            "menu" => window
                .app_handle()
                .emit_to("main", "menu-command", "settings")
                .map_err(|e| e.to_string())?,
            "close" => window.close().map_err(|e| e.to_string())?,
            "done" => return Ok(()),
            other if other.starts_with("failed") => return Err(stage),
            _ => println!("Checking {stage}"),
        }
    }
    Err(format!("timed out during {stage}"))
}
