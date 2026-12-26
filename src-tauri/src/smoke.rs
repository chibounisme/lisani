#[cfg(not(debug_assertions))]
compile_error!("Desktop smoke tests are restricted to debug builds.");

mod breath;
#[cfg(target_os = "macos")]
pub(crate) mod material;

use crate::{
    audio::{Clip, FRAME, RATE},
    studio, wav,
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

// Synthetic input arrives in one burst. Leave room in the 500 ms live queue.
const LIVE_MS: usize = 480;
const LIVE_SAMPLES: usize = RATE * LIVE_MS / 1000;

pub(crate) fn sample(live: bool) -> Result<Clip, &'static str> {
    match std::env::var_os("LISANI_TEST_WAV") {
        Some(file) => {
            let mut clip =
                wav::from_wav(&fs::read(file).map_err(|_| "Could not load speech fixture.")?)?;
            if live {
                // A fixed prefix may be silent. Find a voiced excerpt using the real delivery check.
                for audio in clip.samples.as_chunks::<LIVE_SAMPLES>().0 {
                    let part = Clip::from_input(audio.to_vec(), RATE, false)?;
                    if crate::delivery::measure(&part)?.signal == crate::delivery::Signal::Usable {
                        return Ok(part);
                    }
                }
                return Err("No usable speech excerpt for the live fixture.");
            }
            // The meter sees only the last frame.
            let (frames, _) = clip.samples.as_chunks::<FRAME>();
            let last = frames
                .iter()
                .rposition(|frame| frame.iter().any(|x| x.abs() > 0.01))
                .ok_or("The speech fixture was silent.")?;
            clip.samples.truncate((last + 1) * FRAME);
            Ok(clip)
        }
        None => {
            let length = if live { LIVE_SAMPLES } else { RATE };
            Clip::from_input(vec![0.; length], RATE, false)
        }
    }
}

pub fn prepare(builder: Builder<Wry>, mut context: Context<Wry>) -> Desktop {
    let dir = tempfile::tempdir().expect("create isolated data directory");
    context.config_mut().app.app_directories_override =
        Some(AppDirectoriesOverride::Root(dir.path().into()));
    context.config_mut().app.windows[0].incognito = true;
    let (loaded, page) = mpsc::channel();
    let builder = builder
        .manage(crate::openai::Fixture::default())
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
            let with_speech = std::env::var_os("LISANI_TEST_WAV").is_some();
            let clip = sample(false)?;
            let duration = clip.duration_ms();
            let window = app
                .get_webview_window("main")
                .ok_or("missing practice window")?;
            let (ready, secondary) = mpsc::channel();
            let untrusted = tauri::WebviewWindowBuilder::new(
                app,
                "untrusted",
                tauri::WebviewUrl::App("index.html".into()),
            );
            #[cfg(target_os = "linux")]
            let untrusted = untrusted.data_directory(dir.path().join("untrusted"));
            let untrusted = untrusted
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
                        wait_for(
                            &untrusted,
                            "!!document.getElementById('root')",
                            "The untrusted webview did not load the app.",
                        )?;
                        check_access(&untrusted).map_err(|e| format!("Untrusted webview · {e}"))?;
                        untrusted.destroy().map_err(|e| e.to_string())?;
                        #[cfg(target_os = "macos")]
                        material::verify(&window)?;
                        crate::menu::verify_access(&window, false)?;
                        breath::request(&window, false)?;
                        let shared = window.state::<studio::SharedStudio>();
                        studio::begin_session(shared.clone())?;
                        studio::lock(&shared)?.insert(clip)?;
                        run(&window, duration, with_speech)?;
                        breath::request(&window, false)?;
                        if !studio::lock(&shared)?.capturing() {
                            return Err("reload test had no active microphone".into());
                        }
                        window.reload().map_err(|e| e.to_string())?;
                        page.recv_timeout(Duration::from_secs(10))
                            .map_err(|_| "main webview failed to reload")?;
                        if !studio::lock(&shared)?.idle() {
                            return Err("practice survived a reload".into());
                        }
                        wait_for(
                            &window,
                            "!!document.querySelector('.today .scenarios')",
                            "Setup did not persist.",
                        )?;
                        breath::verify(&window).map_err(|e| format!("Breathing · {e}"))?;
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
    view.eval(include_str!("../../tests/native-access.mjs"))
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

fn run(window: &WebviewWindow, duration: usize, with_speech: bool) -> Result<(), String> {
    let mut stage = String::new();
    let deadline = Instant::now() + Duration::from_secs(80);
    while Instant::now() < deadline {
        thread::sleep(Duration::from_millis(100));
        let status = evaluate(
            window,
            "window.lisaniCheck || (document.querySelector('main[data-page=onboarding]') ? 'ready' : 'loading')",
        )?;
        if status == stage {
            continue;
        }
        stage = status;
        match stage.as_str() {
            "ready" => {
                window
                    .eval(format!(
                        "window.sampleDuration = {duration}; window.liveDuration = {LIVE_MS}; window.testSpeech = {with_speech};\n{}\ninstallLiveFixture();\n{}\n{}\n{}\n{}",
                        include_str!("../../tests/native-live.mjs"),
                        include_str!("../../tests/native-onboarding.mjs"),
                        include_str!("../../tests/native-partner.mjs"),
                        include_str!("../../tests/native-usage.mjs"),
                        include_str!("../../tests/native-smoke.mjs")
                    ))
                    .map_err(|e| e.to_string())?;
            }
            "menu" => {
                crate::menu::verify_access(window, true)?;
                window
                    .app_handle()
                    .emit_to("main", "menu-command", "settings")
                    .map_err(|e| e.to_string())?;
            }
            "close" => window.close().map_err(|e| e.to_string())?,
            "done" => return Ok(()),
            other if other.starts_with("failed") => return Err(stage),
            _ => println!("Checking {stage}"),
        }
    }
    Err(format!("timed out during {stage}"))
}
