use super::{DAMAGED, STORAGE, assets::Asset};
use reqwest::{Client, Response, redirect::Policy};
use sha2::{Digest, Sha256};
use std::{io, path::Path, time::Duration};
use tempfile::{NamedTempFile, TempPath};
use tokio::io::AsyncWriteExt;

const NETWORK: &str =
    "Couldn’t download local voice from Hugging Face or GitHub. Check your connection and retry.";

fn allowed(host: &str) -> bool {
    matches!(host, "huggingface.co" | "github.com")
        || host.ends_with(".huggingface.co")
        || host.ends_with(".hf.co")
        || host.ends_with(".githubusercontent.com")
}

pub(super) async fn install(
    dir: &Path,
    files: &[Asset],
    mut progress: impl FnMut(u64),
) -> Result<(), &'static str> {
    let client = Client::builder()
        .https_only(true)
        .redirect(Policy::custom(|attempt| {
            if attempt.previous().len() < 5 && attempt.url().host_str().is_some_and(allowed) {
                attempt.follow()
            } else {
                attempt.error(NETWORK)
            }
        }))
        .connect_timeout(Duration::from_secs(15))
        .read_timeout(Duration::from_secs(45))
        .build()
        .map_err(|_| NETWORK)?;

    let mut pending = Vec::new();
    let mut done = 0;
    for &asset in files {
        let folder = dir.to_owned();
        let current =
            tauri::async_runtime::spawn_blocking(move || asset.check(&folder, io::sink()))
                .await
                .map_err(|_| STORAGE)?;
        if current.is_err() {
            let response = client
                .get(asset.url())
                .send()
                .await
                .and_then(Response::error_for_status)
                .map_err(|_| NETWORK)?;
            let temp = receive(dir, asset, response, |n| progress(done + n)).await?;
            pending.push((temp, dir.join(asset.name)));
        }
        done += asset.bytes;
        progress(done);
    }
    // Cancelling any transfer drops every pending file, including completed parts.
    for (temp, path) in pending {
        temp.persist(path).map_err(|_| STORAGE)?;
    }
    Ok(())
}

async fn receive(
    dir: &Path,
    asset: Asset,
    mut response: Response,
    mut progress: impl FnMut(u64),
) -> Result<TempPath, &'static str> {
    if response
        .content_length()
        .is_some_and(|size| size != asset.bytes)
    {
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
        if received > asset.bytes {
            return Err(DAMAGED);
        }
        hash.update(&chunk);
        file.write_all(&chunk).await.map_err(|_| STORAGE)?;
        if received < asset.bytes && received - last >= 1024 * 1024 {
            progress(received);
            last = received;
        }
    }
    asset.verify(received, hash)?;
    file.flush().await.map_err(|_| STORAGE)?;
    file.get_ref().sync_all().await.map_err(|_| STORAGE)?;
    Ok(temp)
}

#[cfg(test)]
mod tests {
    use super::super::tests::FIXTURE;
    use super::*;

    #[test]
    fn redirects_stay_on_the_download_hosts() {
        assert!(allowed("us.aws.cdn.hf.co"));
        assert!(allowed("release-assets.githubusercontent.com"));
        for host in [
            "huggingface.co.example.com",
            "localhost",
            "127.0.0.1",
            "fakehf.co",
        ] {
            assert!(!allowed(host));
        }
    }

    #[test]
    fn verify_the_complete_body_before_replacing_an_installation() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join(FIXTURE.name);
        std::fs::write(&path, b"old").unwrap();
        tauri::async_runtime::block_on(async {
            for body in ["ab", "abc!", "bad"] {
                let response = tauri::http::Response::new(body).into();
                assert_eq!(
                    receive(dir.path(), FIXTURE, response, |_| {})
                        .await
                        .unwrap_err(),
                    DAMAGED
                );
                assert_eq!(std::fs::read(&path).unwrap(), b"old");
                assert_eq!(dir.path().read_dir().unwrap().count(), 1);
            }
            let response = tauri::http::Response::new("abc").into();
            let staged = receive(dir.path(), FIXTURE, response, |_| {})
                .await
                .unwrap();
            assert_eq!(std::fs::read(&path).unwrap(), b"old");
            staged.persist(&path).unwrap();
            assert_eq!(std::fs::read(&path).unwrap(), b"abc");
        });
    }
}
