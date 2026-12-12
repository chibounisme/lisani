use super::INACTIVE;
use sha2::{Digest, Sha256};
use std::{fs, path::Path, time::Duration};

// Pipe names are visible to other Windows accounts. Keep the capability in LocalAppData.
pub(super) fn endpoint(file: &Path) -> Result<(reqwest::ClientBuilder, String), &'static str> {
    let info = file.symlink_metadata().map_err(|_| INACTIVE)?;
    if !info.is_file() || info.len() != 96 {
        return Err(INACTIVE);
    }
    let token = fs::read_to_string(file).map_err(|_| INACTIVE)?;
    if token.len() != 96 || !token.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err(INACTIVE);
    }
    let (name, secret) = token.split_at(32);
    let pipe = format!(r"\\.\pipe\lisani-{name}");
    Ok((
        reqwest::Client::builder().windows_named_pipe(pipe),
        secret.to_owned(),
    ))
}

// A stale file after a crash must never send audio to another listener.
pub(super) async fn verify(client: &reqwest::Client, secret: &str) -> Result<(), &'static str> {
    let mut bytes = [0; 32];
    getrandom::fill(&mut bytes).map_err(|_| INACTIVE)?;
    let nonce = hex::encode(bytes);
    let response = client
        .head("http://localhost/session")
        .header("X-Lisani-Challenge", &nonce)
        .timeout(Duration::from_secs(3))
        .send()
        .await
        .map_err(|_| INACTIVE)?;
    let proof = hex::encode(Sha256::digest(format!("{nonce}{secret}").as_bytes()));
    if response.status() != 204
        || response
            .headers()
            .get("X-Lisani-Proof")
            .and_then(|h| h.to_str().ok())
            != Some(proof.as_str())
    {
        return Err(INACTIVE);
    }
    Ok(())
}
