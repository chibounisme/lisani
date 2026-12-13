use super::{DAMAGED, STORAGE, assets::Asset};
#[cfg(unix)]
use std::os::unix::fs::PermissionsExt;
use std::{
    fs,
    io::{self, Read},
    path::Path,
};
use tempfile::TempDir;

pub(super) const SERVER: &str = if cfg!(windows) {
    "llama-server.exe"
} else {
    "llama-server"
};
const MAX_UNPACKED: u64 = 96 * 1024 * 1024;

pub(super) fn prepare(dir: &Path, runtime: Asset) -> Result<TempDir, &'static str> {
    // Unpack the same bytes we hashed. Never launch a previously unpacked binary.
    let mut archive = Vec::with_capacity(runtime.bytes as usize);
    runtime.check(dir, &mut archive)?;
    let mut options = tempfile::Builder::new();
    options.prefix("runtime-");
    #[cfg(unix)]
    options.permissions(fs::Permissions::from_mode(0o700));
    let folder = options.tempdir_in(dir).map_err(|_| STORAGE)?;
    unpack(&archive, folder.path())?;
    let server = folder.path().join(SERVER);
    if !server.is_file() {
        return Err(DAMAGED);
    }
    #[cfg(unix)]
    fs::set_permissions(server, fs::Permissions::from_mode(0o700)).map_err(|_| STORAGE)?;
    Ok(folder)
}

fn write_entry(
    dir: &Path,
    name: &str,
    size: u64,
    remaining: &mut u64,
    input: impl Read,
) -> Result<(), &'static str> {
    if name.is_empty()
        || name.starts_with('.')
        || !name
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b".-_".contains(&b))
    {
        return Err(DAMAGED);
    }
    *remaining = remaining.checked_sub(size).ok_or(DAMAGED)?;
    let mut file = fs::File::create_new(dir.join(name)).map_err(|_| STORAGE)?;
    if io::copy(&mut input.take(size + 1), &mut file).map_err(|_| STORAGE)? != size {
        return Err(DAMAGED);
    }
    Ok(())
}

#[cfg(unix)]
fn unpack(bytes: &[u8], dir: &Path) -> Result<(), &'static str> {
    use super::assets::BUILD;
    let root = format!("llama-{BUILD}/");
    let mut remaining = MAX_UNPACKED;
    let mut archive = tar::Archive::new(flate2::read::GzDecoder::new(bytes));
    for entry in archive.entries().map_err(|_| DAMAGED)? {
        let entry = entry.map_err(|_| DAMAGED)?;
        if !entry.header().entry_type().is_file() {
            continue;
        }
        let path = entry.path_bytes();
        let name = std::str::from_utf8(&path)
            .map_err(|_| DAMAGED)?
            .strip_prefix(&root)
            .ok_or(DAMAGED)?;
        if name != SERVER
            && !name.starts_with("libggml")
            && !name.starts_with("libllama.")
            && !name.starts_with("libllama-common.")
            && !name.starts_with("libllama-server-impl.")
            && !name.starts_with("libmtmd.")
        {
            continue;
        }
        // The pinned binaries import major-version names. Ignore archive symlinks.
        let name = name.replace(".1.1.1", ".1").replace(".1.2.0", ".1");
        write_entry(dir, &name, entry.size(), &mut remaining, entry)?;
    }
    Ok(())
}

#[cfg(windows)]
fn unpack(bytes: &[u8], dir: &Path) -> Result<(), &'static str> {
    let mut remaining = MAX_UNPACKED;
    let mut archive = zip::ZipArchive::new(io::Cursor::new(bytes)).map_err(|_| DAMAGED)?;
    for index in 0..archive.len() {
        let mut entry = archive.by_index(index).map_err(|_| DAMAGED)?;
        if !entry.is_file() {
            continue;
        }
        let name = std::str::from_utf8(entry.name_raw())
            .map_err(|_| DAMAGED)?
            .to_owned();
        if name == SERVER || name.ends_with(".dll") || name == "LICENSE-LLVM-OpenMP" {
            write_entry(dir, &name, entry.size(), &mut remaining, &mut entry)?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extraction_refuses_traversal_duplicate_files_and_oversized_entries() {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path();
        let mut remaining = 3;
        for bad in [
            "",
            ".hidden",
            "..",
            "../outside",
            "/absolute",
            "a\\b",
            "C:secret",
        ] {
            assert_eq!(
                write_entry(dir, bad, 1, &mut remaining, &b"x"[..]),
                Err(DAMAGED)
            );
        }
        assert_eq!(
            write_entry(dir, SERVER, 4, &mut remaining, &b"xxxx"[..]),
            Err(DAMAGED)
        );
        assert_eq!(dir.read_dir().unwrap().count(), 0);
        write_entry(dir, SERVER, 2, &mut remaining, &b"ok"[..]).unwrap();
        assert!(write_entry(dir, SERVER, 1, &mut remaining, &b"x"[..]).is_err());
        assert_eq!(fs::read(dir.join(SERVER)).unwrap(), b"ok");
    }

    #[cfg(unix)]
    #[test]
    fn only_the_server_and_regular_libraries_are_unpacked() {
        use super::super::assets::BUILD;
        let encoder = flate2::write::GzEncoder::new(Vec::new(), flate2::Compression::fast());
        let mut tar = tar::Builder::new(encoder);
        for filename in [
            SERVER,
            "libllama.1.1.1.dylib",
            "libggml.so.1.2.0",
            "llama-cli",
        ] {
            let mut header = tar::Header::new_gnu();
            header.set_size(3);
            tar.append_data(
                &mut header,
                format!("llama-{BUILD}/{filename}"),
                &b"abc"[..],
            )
            .unwrap();
        }
        let mut link = tar::Header::new_gnu();
        link.set_entry_type(tar::EntryType::Symlink);
        link.set_size(0);
        tar.append_link(
            &mut link,
            format!("llama-{BUILD}/libggml.dylib"),
            "../../outside",
        )
        .unwrap();
        let bytes = tar.into_inner().unwrap().finish().unwrap();
        let tmp = tempfile::tempdir().unwrap();
        unpack(&bytes, tmp.path()).unwrap();
        for filename in [SERVER, "libllama.1.dylib", "libggml.so.1"] {
            assert_eq!(fs::read(tmp.path().join(filename)).unwrap(), b"abc");
        }
        assert_eq!(tmp.path().read_dir().unwrap().count(), 3);
    }

    #[cfg(windows)]
    #[test]
    fn only_the_server_libraries_and_openmp_license_are_unpacked() {
        use std::io::Write;
        use zip::{CompressionMethod, ZipWriter, write::SimpleFileOptions};
        let mut archive = ZipWriter::new(io::Cursor::new(Vec::new()));
        let options = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
        let expected = [SERVER, "ggml.dll", "LICENSE-LLVM-OpenMP"];
        for filename in expected.into_iter().chain(["llama-cli.exe", "README.md"]) {
            archive.start_file(filename, options).unwrap();
            archive.write_all(b"abc").unwrap();
        }
        let bytes = archive.finish().unwrap().into_inner();
        let tmp = tempfile::tempdir().unwrap();
        unpack(&bytes, tmp.path()).unwrap();
        for filename in expected {
            assert_eq!(fs::read(tmp.path().join(filename)).unwrap(), b"abc");
        }
        assert_eq!(tmp.path().read_dir().unwrap().count(), expected.len());
    }
}
