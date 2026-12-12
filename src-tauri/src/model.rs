mod download;
#[cfg(test)]
mod tests;

use crate::speech::Recognizer;
use download::download;
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::{
    fs,
    io::{ErrorKind, Read},
    path::{Path, PathBuf},
    sync::Mutex,
};
use tauri::{Manager, State, ipc::Channel};
use tokio::task::AbortHandle;

const NAME: &str = "ggml-base.en.bin";
const SIZE: u64 = 147_964_211;
const HASH: &str = include_str!("../resources/whisper.sha256");
const STORAGE: &str = "Couldn’t access the English model. Check your disk space and permissions.";
const BUSY: &str = "The English model is busy. Try again when the current operation ends.";
const MISSING: &str = "Download English in Settings for live captions.";
const DAMAGED: &str = "The English model didn’t pass verification. Download it again in Settings.";

#[derive(Default)]
pub struct Downloads(Mutex<Option<AbortHandle>>);

#[derive(Serialize, PartialEq, Debug)]
#[serde(rename_all = "camelCase")]
pub enum Status {
    Missing,
    Damaged,
    Installed,
}

pub fn path(app: &tauri::AppHandle) -> Result<PathBuf, &'static str> {
    Ok(app
        .path()
        .app_local_data_dir()
        .map_err(|_| STORAGE)?
        .join("Models")
        .join(NAME))
}

#[cfg(any(test, feature = "smoke"))]
pub(super) fn fixture_path() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../.local/models")
        .join(NAME)
}

fn open(path: &Path) -> Result<fs::File, &'static str> {
    let file = fs::File::open(path).map_err(|e| {
        if e.kind() == ErrorKind::NotFound {
            MISSING
        } else {
            STORAGE
        }
    })?;
    if file.metadata().map_err(|_| STORAGE)?.len() != SIZE {
        return Err(DAMAGED);
    }
    Ok(file)
}

pub fn read(path: &Path) -> Result<Vec<u8>, &'static str> {
    let mut bytes = Vec::with_capacity(SIZE as usize);
    open(path)?
        .take(SIZE + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| STORAGE)?;
    if hex::encode(Sha256::digest(&bytes)) != HASH.trim() {
        return Err(DAMAGED);
    }
    Ok(bytes)
}

fn status(path: &Path) -> Result<Status, &'static str> {
    let mut file = match open(path) {
        Ok(file) => file,
        Err(MISSING) => return Ok(Status::Missing),
        Err(DAMAGED) => return Ok(Status::Damaged),
        Err(e) => return Err(e),
    };
    let mut hash = Sha256::new();
    let mut buffer = [0; 65536];
    loop {
        let n = file.read(&mut buffer).map_err(|_| STORAGE)?;
        if n == 0 {
            break;
        }
        hash.update(&buffer[..n]);
    }
    Ok(if hex::encode(hash.finalize()) == HASH.trim() {
        Status::Installed
    } else {
        Status::Damaged
    })
}

#[tauri::command]
pub async fn model_status(app: tauri::AppHandle) -> Result<Status, &'static str> {
    let target = path(&app)?;
    tauri::async_runtime::spawn_blocking(move || status(&target))
        .await
        .map_err(|_| STORAGE)?
}

#[tauri::command]
pub async fn download_model(
    app: tauri::AppHandle,
    state: State<'_, Downloads>,
    progress: Channel<u64>,
) -> Result<(), &'static str> {
    let target = path(&app)?;
    state
        .run(async move {
            download(&target, |bytes| {
                let _ = progress.send(bytes);
            })
            .await
        })
        .await
}

impl Downloads {
    async fn run(
        &self,
        transfer: impl Future<Output = Result<(), &'static str>> + Send + 'static,
    ) -> Result<(), &'static str> {
        let job = {
            let mut task = self.0.lock().map_err(|_| BUSY)?;
            if task.is_some() {
                return Err(BUSY);
            }
            let job = tauri::async_runtime::spawn(transfer);
            *task = Some(job.inner().abort_handle());
            job
        };
        let id = job.inner().id();
        let result = job.await;
        // A reload can start another download before the aborted task returns.
        let mut task = self.0.lock().map_err(|_| BUSY)?;
        if task.as_ref().is_some_and(|current| current.id() == id) {
            *task = None;
        }
        result.map_err(|_| "Download cancelled.")?
    }
}

#[tauri::command]
pub fn cancel_download(state: State<'_, Downloads>) -> Result<(), &'static str> {
    if let Some(job) = state.0.lock().map_err(|_| BUSY)?.take() {
        job.abort();
    }
    Ok(())
}

#[tauri::command]
pub fn remove_model(
    app: tauri::AppHandle,
    state: State<'_, Downloads>,
    engine: State<'_, Recognizer>,
) -> Result<(), &'static str> {
    let task = state.0.lock().map_err(|_| BUSY)?;
    if task.is_some() {
        return Err(BUSY);
    }
    engine.remove(&path(&app)?)
}
