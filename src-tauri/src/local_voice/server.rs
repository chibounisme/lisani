#[cfg(test)]
mod tests;

use super::{
    Lease, LocalVoice, Operation, STORAGE,
    assets::{MODEL, PROJECTOR, bundle},
    runtime::{self, SERVER},
};
use reqwest::{Client, StatusCode, redirect::Policy};
use std::{
    io::{self, BufRead, BufReader, Read},
    path::Path,
    process::{Child, ChildStderr, Command, Stdio},
    time::Duration,
};
use tempfile::TempDir;
use tokio::sync::oneshot;
use zeroize::Zeroizing;

const FAILED: &str = "Local voice couldn’t start. Close other apps to free memory, then try again.";

pub struct Server {
    pub port: u16,
    pub key: Zeroizing<String>,
    lease: Lease,
}

impl Server {
    pub async fn speech(&self, text: &str) -> Option<Vec<u8>> {
        if text.trim().is_empty() || text.len() > 4096 || crate::openai::contains_credential(text) {
            return None;
        }
        {
            let mut state = self.lease.lock().ok()?;
            let Operation::Running(process) = &mut *state else {
                return None;
            };
            if process.child.try_wait().ok()?.is_some() {
                return None;
            }
        }
        let response = Client::builder()
            .no_proxy()
            .redirect(Policy::none())
            .timeout(Duration::from_secs(30))
            .build()
            .ok()?
            .post(format!("http://127.0.0.1:{}/v1/audio/speech", self.port))
            .bearer_auth(self.key.as_str())
            .json(&serde_json::json!({"input":text, "lang":"en", "response_format":"pcm"}))
            .send()
            .await
            .ok()?;
        let length = response.content_length()?;
        let mime = response.headers().get(reqwest::header::CONTENT_TYPE)?;
        if !response.status().is_success()
            || mime != "audio/pcm;rate=24000;encoding=signed-int;bits=16"
            || !(2..=60 * 48_000).contains(&length)
            || !length.is_multiple_of(2)
        {
            return None;
        }
        let pcm = response.bytes().await.ok()?;
        (pcm.len() as u64 == length).then(|| pcm.to_vec())
    }
}

pub(super) struct Process {
    child: Child,
    _folder: TempDir,
}

impl Drop for Process {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

fn command(folder: &Path, models: &Path, key: &str) -> Command {
    let mut cmd = Command::new(folder.join(SERVER));
    cmd.env_clear()
        .current_dir(folder)
        .env("HOME", folder)
        .env("LLAMA_API_KEY", key)
        .arg("--model")
        .arg(models.join(MODEL.name))
        .arg("--mmproj")
        .arg(models.join(PROJECTOR.name))
        .args([
            "--host",
            "127.0.0.1",
            "--port",
            "0",
            "--offline",
            "--no-ui",
            "--no-slots",
        ])
        // Keep a second slot for speech when a conversation turn produces only text.
        .args([
            "--temp",
            "0",
            "--parallel",
            "2",
            "--ctx-size",
            "16384",
            "--cache-ram",
            "0",
        ])
        .args(["--no-warmup", "--log-colors", "off"])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::piped());
    // The loader would split a literal folder name containing ':' or ';'.
    #[cfg(target_os = "linux")]
    cmd.env("LD_LIBRARY_PATH", "$ORIGIN");
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        if let Some(root) = std::env::var_os("SystemRoot") {
            cmd.env("SystemRoot", root);
        }
        cmd.env("USERPROFILE", folder)
            .env("LOCALAPPDATA", folder)
            .env("TEMP", folder)
            .env("TMP", folder)
            .creation_flags(0x08000000); // CREATE_NO_WINDOW
    }
    cmd
}

fn port(line: &str) -> Option<u16> {
    let (_, value) = line.split_once("listening on http://127.0.0.1:")?;
    value.trim().parse().ok().filter(|port| *port != 0)
}

fn spawn(lease: &Lease, mut cmd: Command, folder: TempDir) -> Result<ChildStderr, &'static str> {
    let mut operation = lease.lock().map_err(|_| FAILED)?;
    if !matches!(*operation, Operation::Starting) {
        return Err(FAILED);
    }
    let mut process = Process {
        child: cmd.spawn().map_err(|_| FAILED)?,
        _folder: folder,
    };
    let pipe = process.child.stderr.take().ok_or(FAILED)?;
    *operation = Operation::Running(process);
    Ok(pipe)
}

async fn ready(pipe: ChildStderr, lease: &Lease) -> Result<u16, &'static str> {
    let mut pipe = BufReader::new(pipe);
    let (tx, rx) = oneshot::channel();
    // Let the OS assign the port. Only read the private startup pipe until bind.
    tauri::async_runtime::spawn_blocking(move || {
        for line in pipe.by_ref().lines().map_while(Result::ok) {
            if let Some(number) = port(&line) {
                let _ = tx.send(number);
                let _ = io::copy(&mut pipe, &mut io::sink());
                break;
            }
        }
    });
    let port = rx.await.map_err(|_| FAILED)?;
    let client = Client::builder()
        .no_proxy()
        .redirect(Policy::none())
        .timeout(Duration::from_secs(5))
        .build()
        .map_err(|_| FAILED)?;
    let base = format!("http://127.0.0.1:{port}");
    for (path, expected) in [
        ("health", StatusCode::OK),
        ("v1/models", StatusCode::UNAUTHORIZED),
    ] {
        let response = client
            .get(format!("{base}/{path}"))
            .send()
            .await
            .map_err(|_| FAILED)?;
        if response.status() != expected {
            return Err(FAILED);
        }
    }
    let mut operation = lease.lock().map_err(|_| FAILED)?;
    let Operation::Running(process) = &mut *operation else {
        return Err(FAILED);
    };
    if process.child.try_wait().map_err(|_| FAILED)?.is_some() {
        return Err(FAILED);
    }
    Ok(port)
}

pub(super) async fn launch(state: &LocalVoice, models: &Path) -> Result<Server, &'static str> {
    let lease = state.lease(Operation::Starting)?;
    let dir = models.to_owned();
    let folder = tauri::async_runtime::spawn_blocking(move || {
        let files = bundle()?;
        let (archive, model_files) = files.split_last().ok_or(STORAGE)?;
        for file in model_files {
            file.check(&dir, io::sink())?;
        }
        runtime::prepare(&dir, *archive)
    })
    .await
    .map_err(|_| STORAGE)??;
    let mut random = Zeroizing::new([0; 32]);
    getrandom::fill(random.as_mut()).map_err(|_| FAILED)?;
    let key = Zeroizing::new(hex::encode(random.as_slice()));
    let pipe = spawn(&lease, command(folder.path(), models, &key), folder)?;
    let port = tokio::time::timeout(Duration::from_secs(90), ready(pipe, &lease))
        .await
        .map_err(|_| FAILED)??;
    Ok(Server { port, key, lease })
}
