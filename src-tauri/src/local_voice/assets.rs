use super::{DAMAGED, MISSING, STORAGE, UNSUPPORTED};
use sha2::{Digest, Sha256};
use std::{
    fs,
    io::{ErrorKind, Read},
    path::Path,
};

const REVISION: &str = "16545e15b5d3a32fb419bc7a35a5874eff7ff830";
pub(super) const BUILD: &str = "b12977";

#[derive(Clone, Copy)]
pub(super) struct Asset {
    pub name: &'static str,
    pub bytes: u64,
    pub sha256: &'static str,
}

pub(super) const MODEL: Asset = Asset {
    name: "LFM3-Audio-2B-Q4_K_M.gguf",
    bytes: 1_099_626_016,
    sha256: "9a773289bd321ed879cd3a76545f6aca506e403851a45fb315420aee45625be2",
};
pub(super) const PROJECTOR: Asset = Asset {
    name: "mmproj-LFM3-Audio-2B-Q8_0.gguf",
    bytes: 303_811_840,
    sha256: "2b6648b1fd48af16aa0877b0592b144d15070783673e038a379fdbc51d40e365",
};

const MODEL_LICENSE: Asset = Asset {
    name: "LICENSE-LFM",
    bytes: 10_574,
    sha256: "4d28ca14dedc0b3d0fcc2b3339f0e79931faa33874f3d24f522183a8fc70068c",
};
const RUNTIME_LICENSE: Asset = Asset {
    name: "LICENSE-llama.cpp",
    bytes: 1_078,
    sha256: "94f29bbed6a22c35b992c5c6ebf0e7c92f13b836b90f36f461c9cf2f0f1d010d",
};

// v1.1.1's nightly-tag.txt points to build b12977. Digests come from its GitHub release.
pub(super) fn runtime(os: &str, arch: &str) -> Result<Asset, &'static str> {
    let (name, bytes, sha256) = match (os, arch) {
        ("macos", "aarch64") => (
            "llama-b12977-bin-macos-arm64.tar.gz",
            17_066_377,
            "3eca6041c3a4e1a42c56136c34b88c55f5dc52028b8947f3e688548de1d7b1c9",
        ),
        ("macos", "x86_64") => (
            "llama-b12977-bin-macos-x64.tar.gz",
            12_780_508,
            "3c8fd1a9910907f13bb47481499222bad2ad47d23772347cb1c16663ace83a0f",
        ),
        ("linux", "x86_64") => (
            "llama-b12977-bin-ubuntu-x64.tar.gz",
            23_770_604,
            "59087e9af2e630a53bc41949c297b69a34d8c2b5aa6b60e1aa1fe11804d0a76b",
        ),
        ("linux", "aarch64") => (
            "llama-b12977-bin-ubuntu-arm64.tar.gz",
            19_314_037,
            "529eec8ca95e3efda5bfe0adc5d9b14ea034dfeb43d6916028f75e74aa071b8d",
        ),
        ("windows", "x86_64") => (
            "llama-b12977-bin-win-cpu-x64.zip",
            25_598_865,
            "1c61e1b217253870cd32b1f8b066c8d9873776b30a3f26720f33468361dd78f8",
        ),
        ("windows", "aarch64") => (
            "llama-b12977-bin-win-cpu-arm64.zip",
            13_533_655,
            "623c2062368a14660c16d837c6b9c71e36981f21ed0bb80e226ac631552f0782",
        ),
        _ => return Err(UNSUPPORTED),
    };
    Ok(Asset {
        name,
        bytes,
        sha256,
    })
}

pub(super) fn bundle() -> Result<[Asset; 5], &'static str> {
    use std::env::consts::{ARCH, OS};
    Ok([
        MODEL_LICENSE,
        RUNTIME_LICENSE,
        MODEL,
        PROJECTOR,
        runtime(OS, ARCH)?,
    ])
}

impl Asset {
    pub fn url(&self) -> String {
        let hf = format!("https://huggingface.co/LiquidAI/LFM3-Audio-2B-GGUF/resolve/{REVISION}");
        match self.name {
            "LICENSE-LFM" => format!("{hf}/LICENSE"),
            "LICENSE-llama.cpp" => {
                format!("https://raw.githubusercontent.com/ggml-org/llama.cpp/{BUILD}/LICENSE")
            }
            name if name.ends_with(".gguf") => format!("{hf}/{name}"),
            name => {
                format!("https://github.com/ggml-org/llama.cpp/releases/download/{BUILD}/{name}")
            }
        }
    }

    pub fn verify(&self, bytes: u64, hash: Sha256) -> Result<(), &'static str> {
        if bytes != self.bytes || hex::encode(hash.finalize()) != self.sha256 {
            return Err(DAMAGED);
        }
        Ok(())
    }

    pub fn check(&self, dir: &Path, mut output: impl std::io::Write) -> Result<(), &'static str> {
        let path = dir.join(self.name);
        let metadata = path.symlink_metadata().map_err(|e| match e.kind() {
            ErrorKind::NotFound => MISSING,
            _ => STORAGE,
        })?;
        if !metadata.is_file() || metadata.len() != self.bytes {
            return Err(DAMAGED);
        }
        let mut file = fs::File::open(path)
            .map_err(|_| STORAGE)?
            .take(self.bytes + 1);
        let mut hash = Sha256::new();
        let mut buffer = [0; 65_536];
        let mut bytes = 0;
        loop {
            let n = file.read(&mut buffer).map_err(|_| STORAGE)?;
            if n == 0 {
                return self.verify(bytes, hash);
            }
            hash.update(&buffer[..n]);
            output.write_all(&buffer[..n]).map_err(|_| STORAGE)?;
            bytes += n as u64;
        }
    }
}
