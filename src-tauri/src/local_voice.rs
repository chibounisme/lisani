mod assets;
mod download;
mod runtime;
mod server;
mod synthesis;
#[cfg(test)]
mod tests;

use assets::{Asset, bundle};
use serde::Serialize;
pub use server::Server;
use std::{
    fs,
    io::{self, ErrorKind},
    path::{Path, PathBuf},
    sync::{Arc, Mutex, Weak},
};
pub use synthesis::{check_speaker, speak};
use tauri::{AppHandle, Manager, State, ipc::Channel};
use tokio::sync::oneshot;

const STORAGE: &str = "Couldn’t access local voice. Check your disk space and permissions.";
const MISSING: &str = "Download local voice in Settings to use it.";
const UNSUPPORTED: &str = "Local voice isn’t available for this computer.";
const DAMAGED: &str = "Local voice didn’t pass verification. Download it again in Settings.";
const BUSY: &str = "Finish the current local conversation or download first.";

enum Operation {
    Download(oneshot::Sender<()>),
    Starting,
    Running(server::Process),
    Removing,
    Cancelled,
}

type Lease = Arc<Mutex<Operation>>;

// The owner dropping its operation ends it. A window reset can also stop it synchronously.
#[derive(Default)]
pub struct LocalVoice(Mutex<Weak<Mutex<Operation>>>);

impl LocalVoice {
    fn lease(&self, operation: Operation) -> Result<Lease, &'static str> {
        let mut active = self.0.lock().map_err(|_| BUSY)?;
        if active.upgrade().is_some() {
            return Err(BUSY);
        }
        let lease = Arc::new(Mutex::new(operation));
        *active = Arc::downgrade(&lease);
        Ok(lease)
    }

    async fn download(
        &self,
        confirmed: bool,
        transfer: impl Future<Output = Result<(), &'static str>>,
    ) -> Result<(), &'static str> {
        if !confirmed {
            return Err("Confirm the local voice download first.");
        }
        let (tx, rx) = oneshot::channel();
        let _lease = self.lease(Operation::Download(tx))?;
        tokio::select! {
            biased;
            _ = rx => Err("Download cancelled."),
            result = transfer => result,
        }
    }

    fn cancel(&self, reset: bool) -> Result<(), &'static str> {
        let active = self.0.lock().map_err(|_| BUSY)?.upgrade();
        if let Some(lease) = active {
            let mut op = lease.lock().map_err(|_| BUSY)?;
            if reset || matches!(*op, Operation::Download(_)) {
                let previous = std::mem::replace(&mut *op, Operation::Cancelled);
                if let Operation::Download(sender) = previous {
                    let _ = sender.send(());
                }
            }
        }
        Ok(())
    }
}

pub fn reset(app: &AppHandle) {
    let _ = app.state::<LocalVoice>().cancel(true);
}

#[derive(Serialize, PartialEq, Debug)]
#[serde(rename_all = "camelCase")]
enum Status {
    Missing,
    Installed,
    Damaged,
    Unsupported,
}

#[derive(Serialize)]
pub struct Info {
    status: Status,
    bytes: u64,
}

fn directory(models: &Path) -> Result<PathBuf, &'static str> {
    let dir = models.join("LFM3-Audio-2B");
    for path in [models, &dir] {
        match path.symlink_metadata() {
            Ok(metadata) if metadata.is_dir() => (),
            Err(e) if e.kind() == ErrorKind::NotFound => (),
            _ => return Err(STORAGE),
        }
    }
    Ok(dir)
}

fn path(app: &AppHandle) -> Result<PathBuf, &'static str> {
    let base = app.path().app_local_data_dir().map_err(|_| STORAGE)?;
    directory(&base.join("Models"))
}

fn status(dir: &Path, files: &[Asset]) -> Result<Status, &'static str> {
    let mut present = 0;
    for asset in files {
        match dir.join(asset.name).symlink_metadata() {
            Ok(_) => present += 1,
            Err(e) if e.kind() == ErrorKind::NotFound => (),
            Err(_) => return Err(STORAGE),
        }
    }
    if present == 0 {
        return Ok(Status::Missing);
    }
    if present < files.len() {
        return Ok(Status::Damaged);
    }
    for asset in files {
        match asset.check(dir, io::sink()) {
            Ok(()) => (),
            Err(MISSING | DAMAGED) => return Ok(Status::Damaged),
            Err(e) => return Err(e),
        }
    }
    Ok(Status::Installed)
}

#[tauri::command]
pub async fn local_voice_status(app: AppHandle) -> Result<Info, &'static str> {
    let Ok(files) = bundle() else {
        return Ok(Info {
            status: Status::Unsupported,
            bytes: 0,
        });
    };
    let dir = path(&app)?;
    let status = tauri::async_runtime::spawn_blocking(move || status(&dir, &files))
        .await
        .map_err(|_| STORAGE)??;
    Ok(Info {
        status,
        bytes: files.iter().map(|asset| asset.bytes).sum(),
    })
}

#[tauri::command]
pub async fn download_local_voice(
    app: AppHandle,
    state: State<'_, LocalVoice>,
    confirmed: bool,
    progress: Channel<u64>,
) -> Result<(), &'static str> {
    state
        .download(confirmed, async {
            let dir = path(&app)?;
            let files = bundle()?;
            let mut folders = tokio::fs::DirBuilder::new();
            folders.recursive(true);
            #[cfg(unix)]
            folders.mode(0o700);
            folders.create(&dir).await.map_err(|_| STORAGE)?;
            download::install(&dir, &files, |bytes| {
                let _ = progress.send(bytes);
            })
            .await
        })
        .await
}

#[tauri::command]
pub fn cancel_local_voice(state: State<'_, LocalVoice>) -> Result<(), &'static str> {
    state.cancel(false)
}

fn remove(dir: &Path, files: &[Asset]) -> Result<(), &'static str> {
    for file in files {
        match fs::remove_file(dir.join(file.name)) {
            Ok(()) => (),
            Err(e) if e.kind() == ErrorKind::NotFound => (),
            Err(_) => return Err(STORAGE),
        }
    }
    let _ = fs::remove_dir(dir);
    Ok(())
}

#[tauri::command]
pub fn remove_local_voice(
    app: AppHandle,
    state: State<'_, LocalVoice>,
) -> Result<(), &'static str> {
    let _lease = state.lease(Operation::Removing)?;
    remove(&path(&app)?, &bundle()?)
}

pub async fn start(app: &AppHandle) -> Result<Server, &'static str> {
    server::launch(&app.state::<LocalVoice>(), &path(app)?).await
}

#[cfg(feature = "smoke")]
pub fn stage_trial(app: &AppHandle, root: &Path) -> Result<(), &'static str> {
    let Some(source) = std::env::var_os("LISANI_VOICE_TRIAL_DIR") else {
        return Ok(());
    };
    let source = directory(Path::new(&source))?;
    let dest = path(app)?;
    assert!(dest.starts_with(root));
    fs::create_dir_all(&dest).map_err(|_| STORAGE)?;
    for file in bundle()? {
        let target = fs::File::create_new(dest.join(file.name)).map_err(|_| STORAGE)?;
        file.check(&source, target)?;
    }
    Ok(())
}

#[cfg(test)]
pub(crate) async fn trial_server() -> (tempfile::TempDir, Server) {
    let temp = tempfile::tempdir().unwrap();
    let base = std::env::var_os("LISANI_VOICE_TRIAL_DIR").map(PathBuf::from);
    let dir = directory(base.as_deref().unwrap_or(temp.path())).unwrap();
    fs::create_dir_all(&dir).unwrap();
    download::install(&dir, &bundle().unwrap(), |_| {})
        .await
        .unwrap();
    let server = server::launch(&LocalVoice::default(), &dir).await.unwrap();
    (temp, server)
}
