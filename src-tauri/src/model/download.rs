use super::{DAMAGED, HASH, NAME, SIZE, STORAGE};
use reqwest::Client;
use sha2::{Digest, Sha256};
use std::{path::Path, time::Duration};
use tempfile::{NamedTempFile, TempPath};
use tokio::io::AsyncWriteExt;

const REVISION: &str = "5359861c739e955e79d9a303bcbc70fb988958b1";
const NETWORK: &str =
    "Couldn’t download the model from Hugging Face. Check your connection and retry.";

pub(super) fn commit(
    temp: TempPath,
    path: &Path,
    size: u64,
    hash: &str,
) -> Result<(), &'static str> {
    if size != SIZE || hash != HASH.trim() {
        return Err(DAMAGED);
    }
    temp.persist(path).map_err(|_| STORAGE)
}

pub(super) async fn download(
    path: &Path,
    mut progress: impl FnMut(u64),
) -> Result<(), &'static str> {
    let dir = path.parent().ok_or(STORAGE)?;
    tokio::fs::create_dir_all(dir).await.map_err(|_| STORAGE)?;
    let mut response = Client::builder()
        .https_only(true)
        .connect_timeout(Duration::from_secs(15))
        .read_timeout(Duration::from_secs(45))
        .timeout(Duration::from_secs(900))
        .build()
        .map_err(|_| NETWORK)?
        .get(format!(
            "https://huggingface.co/ggerganov/whisper.cpp/resolve/{REVISION}/{NAME}"
        ))
        .send()
        .await
        .and_then(|r| r.error_for_status())
        .map_err(|_| NETWORK)?;
    if response.content_length().is_some_and(|size| size != SIZE) {
        return Err(DAMAGED);
    }
    let (file, temp) = NamedTempFile::new_in(dir)
        .map_err(|_| STORAGE)?
        .into_parts();
    let mut file = tokio::io::BufWriter::new(tokio::fs::File::from_std(file));
    let mut hash = Sha256::new();
    let mut received = 0;
    let mut last = 0;
    while let Some(chunk) = response.chunk().await.map_err(|_| NETWORK)? {
        received += chunk.len() as u64;
        if received > SIZE {
            return Err(DAMAGED);
        }
        hash.update(&chunk);
        file.write_all(&chunk).await.map_err(|_| STORAGE)?;
        if received - last >= 512 * 1024 || received == SIZE {
            progress(received);
            last = received;
        }
    }
    file.flush().await.map_err(|_| STORAGE)?;
    file.get_ref().sync_all().await.map_err(|_| STORAGE)?;
    drop(file);
    commit(temp, path, received, &hex::encode(hash.finalize()))
}
