use core_foundation::url::CFURL;
use security_framework::os::macos::code_signing::{Flags, GuestAttributes, SecCode, SecStaticCode};
use serde_json::{Value, json};
use std::{
    io::Write,
    path::{Path, PathBuf},
    process::{Command, Stdio},
};

const HELPER: &str = "Contents/Helpers/Rex Server.rex/Contents/MacOS/rex";
const TEAM: &str = "anchor apple generic and certificate leaf[subject.OU] = \"AG92C3PT77\"";
const CODEX: &str = r#"anchor apple generic and certificate leaf[subject.OU] = "2DC432GLL2" and identifier "codex""#;

fn signed_process(pid: i32, requirement: &str) -> Option<SecCode> {
    let mut attrs = GuestAttributes::new();
    attrs.set_pid(pid);
    let process = SecCode::copy_guest_with_attribues(None, &attrs, Flags::NONE).ok()?;
    process
        .check_validity(Flags::NONE, &requirement.parse().ok()?)
        .ok()?;
    Some(process)
}

#[derive(Clone, PartialEq)]
pub(super) struct Client {
    executable: PathBuf,
    #[cfg(test)]
    pub server: Option<String>,
}

impl Client {
    pub(super) fn trusted(pid: i32) -> Option<Self> {
        let app = signed_process(
            pid,
            &format!(r#"{TEAM} and identifier "com.superlogical.rex""#),
        )?;
        let bundle = app.path(Flags::NONE).ok()?.to_path()?;
        Self::from_bundle(&bundle)
    }

    pub(super) fn from_bundle(bundle: &Path) -> Option<Self> {
        let executable = bundle.join(HELPER);
        let url = CFURL::from_path(&executable, false)?;
        let helper = SecStaticCode::from_path(&url, Flags::NONE).ok()?;
        let rule = format!(r#"{TEAM} and identifier "com.superlogical.rex.server""#)
            .parse()
            .ok()?;
        helper
            .check_validity(Flags::NO_NETWORK_ACCESS, &rule)
            .ok()?;
        Some(Self {
            executable,
            #[cfg(test)]
            server: None,
        })
    }

    pub(super) fn command(&self) -> Command {
        let mut cmd = Command::new(&self.executable);
        // Never inherit REX_SERVER, REX_BLOCK, a login token or a remote host from a shell.
        cmd.env_clear().env("PATH", "/usr/bin:/bin");
        for name in ["HOME", "USER", "TMPDIR"] {
            if let Some(value) = std::env::var_os(name) {
                cmd.env(name, value);
            }
        }
        #[cfg(test)]
        if let Some(endpoint) = &self.server {
            cmd.args(["--server", endpoint]);
        }
        cmd.args(["--autostart=false", "--timeout", "800ms"])
            .stdin(Stdio::null())
            .stderr(Stdio::null())
            .stdout(Stdio::piped());
        cmd
    }

    fn read(&self, args: &[&str]) -> Option<Value> {
        let output = self.command().args(args).output().ok()?;
        if !output.status.success() || output.stdout.len() > 2_000_000 {
            return None;
        }
        serde_json::from_slice(&output.stdout).ok()
    }

    pub(super) fn view(&self, session: &str) -> Option<Value> {
        self.read(&["api", "call", "-s", session, "session.view"])
    }

    pub(super) fn codex_pid(&self, session: &str, block: &str) -> Option<i32> {
        let process = self.read(&["block", "call", "-s", session, "-b", block, "process"])?;
        let foreground = &process["foreground"];
        let pid = i32::try_from(foreground["pid"].as_u64()?).ok()?;
        if pid == 0
            || !matches!(
                foreground["name"].as_str()?,
                "codex" | "codex-aarch64-apple-darwin" | "codex-x86_64-apple-darwin"
            )
        {
            return None;
        }
        signed_process(pid, CODEX)?;
        let modes = self.read(&["block", "call", "-s", session, "-b", block, "modes"])?;
        accepts_paste(&modes).then_some(pid)
    }

    pub(super) fn paste(
        &self,
        session: &str,
        block: &str,
        words: &str,
        active: impl FnOnce() -> bool,
    ) -> bool {
        let packet =
            json!({"block_id":block,"event":{"type":"paste","payload":{"text":words}}}).to_string();
        let Ok(mut child) = self
            .command()
            .args(["api", "call", "-s", session, "block.event", "-"])
            .stdin(Stdio::piped())
            .spawn()
        else {
            return false;
        };
        let written = child
            .stdin
            .take()
            .is_some_and(|mut input| active() && input.write_all(packet.as_bytes()).is_ok());
        child
            .wait_with_output()
            .is_ok_and(|result| result.status.success() && written)
    }
}

fn accepts_paste(terminal: &Value) -> bool {
    let Some(modes) = terminal["modes"].as_array() else {
        return false;
    };
    let enabled = |name: &str| {
        modes
            .iter()
            .find(|m| m["name"] == name)?
            .get("set")?
            .as_bool()
    };
    enabled("bracketed_paste") == Some(true)
        && enabled("cursor_visible") == Some(true)
        && enabled("disable_keyboard") == Some(false)
}

#[test]
fn a_signed_process_alone_does_not_identify_a_paste_target() {
    let prompt = json!({"modes":[
        {"name":"bracketed_paste","set":true},
        {"name":"cursor_visible","set":true},
        {"name":"disable_keyboard","set":false}
    ]});
    assert!(accepts_paste(&prompt));
    for i in 0..3 {
        let mut changed = prompt.clone();
        changed["modes"][i]["set"] = json!(i == 2);
        assert!(!accepts_paste(&changed));
        changed["modes"][i]["set"] = json!("true");
        assert!(!accepts_paste(&changed));
    }
    assert!(!accepts_paste(&json!({})));
}

#[cfg(test)]
#[test]
#[ignore = "requires the installed signed Rex application"]
fn installed_rex_helper_has_the_expected_signature() {
    let client = Client::from_bundle(Path::new("/Applications/Rex.app")).unwrap();
    assert!(client.executable.is_file());
}
