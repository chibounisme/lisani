#[cfg(not(debug_assertions))]
compile_error!("Desktop smoke tests are restricted to debug builds.");

mod dictation;
#[cfg(target_os = "macos")]
pub(crate) mod material;

use crate::{
    audio::{Clip, FRAME, RATE},
    model, studio, wav,
};
use std::{
    fs,
    sync::mpsc,
    thread,
    time::{Duration, Instant},
};
use tauri::{
    Builder, Context, Emitter, Manager, WebviewWindow, Wry, utils::config::AppDirectoriesOverride,
};

type Desktop = (Builder<Wry>, Context<Wry>);

pub(crate) fn sample() -> Result<Clip, &'static str> {
    match std::env::var_os("LISANI_TEST_WAV") {
        Some(file) => {
            let mut clip =
                wav::from_wav(&fs::read(file).map_err(|_| "Could not load speech fixture.")?)?;
            // Synthetic capture feeds the whole file at once. The meter sees only the last frame.
            let (frames, _) = clip.samples.as_chunks::<FRAME>();
            let last = frames
                .iter()
                .rposition(|frame| frame.iter().any(|x| x.abs() > 0.01))
                .ok_or("The speech fixture was silent.")?;
            clip.samples.truncate((last + 1) * FRAME);
            Ok(clip)
        }
        None => Clip::from_input(vec![0.; RATE], RATE, false),
    }
}

pub fn prepare(builder: Builder<Wry>, mut context: Context<Wry>) -> Desktop {
    let dir = tempfile::tempdir().expect("create isolated data directory");
    context.config_mut().app.app_directories_override =
        Some(AppDirectoriesOverride::Root(dir.path().into()));
    context.config_mut().app.windows[0].incognito = true;
    let (loaded, page) = mpsc::channel();
    let builder = builder
        .plugin(
            tauri::plugin::Builder::<Wry, ()>::new("smoke")
                .on_page_load(move |view, payload| {
                    if view.label() == "main"
                        && matches!(payload.event(), tauri::webview::PageLoadEvent::Finished)
                    {
                        let _ = loaded.send(());
                    }
                })
                .build(),
        )
        .setup(move |app| {
            #[cfg(target_os = "macos")]
            crate::selection::smoke::verify();
            let with_model = std::env::var_os("LISANI_TEST_WAV").is_some();
            let destination = model::path(app.handle())?;
            assert!(destination.starts_with(dir.path()));
            crate::local_voice::stage_trial(app.handle(), dir.path())?;
            if with_model {
                fs::create_dir_all(destination.parent().unwrap())?;
                fs::copy(model::fixture_path(), destination)?;
            }
            let clip = sample()?;
            let duration = clip.duration_ms();
            let window = app
                .get_webview_window("main")
                .ok_or("missing practice window")?;
            let (ready, secondary) = mpsc::channel();
            let untrusted = tauri::WebviewWindowBuilder::new(
                app,
                "untrusted",
                tauri::WebviewUrl::App("index.html".into()),
            )
            .visible(false)
            .incognito(true)
            .on_page_load(move |_, load| {
                if matches!(load.event(), tauri::webview::PageLoadEvent::Finished) {
                    let _ = ready.send(());
                }
            })
            .build()?;
            thread::spawn(move || {
                let result = page
                    .recv_timeout(Duration::from_secs(12))
                    .map_err(|_| "the main page never finished loading".to_string())
                    .and_then(|()| {
                        secondary
                            .recv_timeout(Duration::from_secs(10))
                            .map_err(|_| "second webview did not load")?;
                        check_access(&untrusted).map_err(|e| format!("Untrusted webview · {e}"))?;
                        untrusted.destroy().map_err(|e| e.to_string())?;
                        #[cfg(target_os = "macos")]
                        material::verify(&window)?;
                        crate::indicator::verify(&window)
                            .map_err(|e| format!("Dictation indicator · {e}"))?;
                        crate::breath::smoke::verify(&window)
                            .map_err(|e| format!("Quick breath · {e}"))?;
                        let shared = window.state::<studio::SharedStudio>();
                        studio::begin_session(shared.clone())?;
                        studio::lock(&shared)?.insert(clip)?;
                        run(&window, duration, with_model)?;
                        crate::breath::smoke::start_pacing(&window)
                            .map_err(|e| format!("Quick breath to pacing · {e}"))?;
                        window.reload().map_err(|e| e.to_string())?;
                        page.recv_timeout(Duration::from_secs(10))
                            .map_err(|_| "main webview failed to reload")?;
                        if !studio::lock(&shared)?.idle() {
                            return Err("practice survived a reload".into());
                        }
                        Ok(())
                    });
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

pub(crate) fn evaluate(window: &WebviewWindow, code: &str) -> Result<String, String> {
    let (tx, rx) = mpsc::channel();
    window
        .eval_with_callback(code.to_owned(), move |value| {
            let _ = tx.send(value);
        })
        .map_err(|e| e.to_string())?;
    let text = rx
        .recv_timeout(Duration::from_secs(3))
        .map_err(|e| format!("{} evaluation · {e}", window.label()))?;
    Ok(serde_json::from_str(&text).unwrap_or(text))
}

pub(crate) fn wait_for(view: &WebviewWindow, check: &str, error: &str) -> Result<(), String> {
    let deadline = Instant::now() + Duration::from_secs(6);
    let mut last_error = None;
    while Instant::now() < deadline {
        match evaluate(view, check) {
            Ok(value) if value == "true" => return Ok(()),
            Ok(_) => last_error = None,
            Err(message) => last_error = Some(message),
        }
        thread::sleep(Duration::from_millis(50));
    }
    Err(match last_error {
        Some(message) => format!("{error} Could not read {} ({message}).", view.label()),
        None => error.to_owned(),
    })
}

pub(crate) fn check_access(view: &WebviewWindow) -> Result<(), String> {
    view.eval(
        r#"window.outcome = "";
        Promise.all([
            "start_recording", "openai_status", "provider_status",
            "set_openai_key", "forget_openai_key", "check_openai_model",
            "request_coaching", "request_transcript",
            "set_provider_key", "forget_provider_key", "open_provider_page",
            "local_voice_status", "download_local_voice", "cancel_local_voice", "remove_local_voice",
            "begin_conversation", "conversation_reply", "end_conversation"
        ].map(async command => {
            const args = command === "start_recording" ? {deviceId:"unavailable"} : {};
            try {
                await window.__TAURI_INTERNALS__.invoke(command, args);
            } catch (error) {
                if (String(error).includes("not allowed")) return null;
            }
            return command;
        })).then(results => window.outcome = results.find(Boolean) || "denied")"#,
    )
    .map_err(|e| e.to_string())?;
    for _ in 0..60 {
        thread::sleep(Duration::from_millis(50));
        let outcome = evaluate(view, "window.outcome || ''")?;
        if outcome == "denied" {
            return Ok(());
        }
        if !outcome.is_empty() {
            return Err(format!("expected permission denial for {outcome}"));
        }
    }
    Err("no response from secondary webview".to_string())
}

fn run(window: &WebviewWindow, duration: usize, with_model: bool) -> Result<(), String> {
    let mut stage = String::new();
    let dwell = if with_model && std::env::var_os("LISANI_TEST_IDLE").is_some() {
        Duration::from_secs(330)
    } else {
        Duration::ZERO
    };
    let voice = std::env::var_os("LISANI_VOICE_TRIAL_DIR").is_some();
    let deadline = Instant::now() + Duration::from_secs(if voice { 420 } else { 60 }) + dwell;
    while Instant::now() < deadline {
        thread::sleep(Duration::from_millis(100));
        let status = evaluate(
            window,
            "window.lisaniCheck || (document.querySelector('.hero,.setup') ? 'ready' : 'loading')",
        )?;
        if status == stage {
            continue;
        }
        stage = status;
        match stage.as_str() {
            "ready" => {
                window
                    .eval(format!(
                        "window.sampleDuration = {duration}; window.testModel = {with_model}; window.testVoice = {voice};\n{}\n{}\n{}",
                        include_str!("../../tests/native-reading.mjs"),
                        include_str!("../../tests/native-voice.mjs"),
                        include_str!("../../tests/native-smoke.mjs")
                    ))
                    .map_err(|e| e.to_string())?;
            }
            "menu" => window
                .app_handle()
                .emit_to("main", "menu-command", "settings")
                .map_err(|e| e.to_string())?,
            "start dictation" => dictation::start(window, with_model, dwell)?,
            "retry dictation" => dictation::start(window, true, Duration::ZERO)?,
            "cancel dictation" => dictation::finish(window, true)?,
            "interrupt dictation" => dictation::interrupt(window)?,
            "stop dictation" => dictation::finish(window, false)?,
            "close" => window.close().map_err(|e| e.to_string())?,
            "done" => return Ok(()),
            other if other.starts_with("failed") => return Err(stage),
            _ => println!("Checking {stage}"),
        }
    }
    Err(format!("timed out during {stage}"))
}
