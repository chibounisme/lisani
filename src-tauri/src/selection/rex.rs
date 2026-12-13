mod cli;
mod session;
#[cfg(test)]
mod tests;

use cli::Client;
use serde_json::Value;
use std::{
    sync::mpsc::{Receiver, sync_channel},
    time::{Duration, Instant},
};

fn valid_id(id: &str) -> bool {
    id.len() == 36
        && id.bytes().enumerate().all(|(i, c)| {
            if matches!(i, 8 | 13 | 18 | 23) {
                c == b'-'
            } else {
                c.is_ascii_hexdigit()
            }
        })
}

fn focused<'a>(session: &str, view: &'a Value) -> Option<(&'a str, &'a str)> {
    if view.get("session_id")? != session {
        return None;
    }
    let tab = view["active_window_id"].as_str()?;
    let active = view["windows"]
        .as_array()?
        .iter()
        .find(|window| window["window_id"] == tab)?;
    let block = active["focused_block_id"].as_str()?;
    if !valid_id(block.strip_prefix("block:")?) {
        return None;
    }
    let terminal = active["layers"].as_array()?.iter().any(|layer| {
        layer["blocks"].as_array().is_some_and(|blocks| {
            blocks.iter().any(|item| {
                item["block_id"] == block && item["creator_name"] == "com.superlogical.terminal"
            })
        })
    });
    terminal.then_some((tab, block))
}

#[derive(PartialEq)]
pub(super) struct Pane {
    client: Client,
    session: String,
    tab: String,
    block: String,
    program: u64,
}

impl Pane {
    fn current(pid: i32) -> Option<Self> {
        let client = Client::trusted(pid)?;
        let session = session::local(pid)?;
        let selected = Self::selected(client, &session)?;
        (session::local(pid)? == session).then_some(selected)
    }

    fn selected(client: Client, session: &str) -> Option<Self> {
        let view = client.view(session)?;
        let (tab, block) = focused(session, &view)?;
        let process = client.process(session, block)?;
        let foreground = &process["foreground"];
        let program = foreground["pid"].as_u64()?;
        let name = foreground["name"].as_str()?;
        if program == 0
            || !matches!(
                name,
                "codex" | "codex-aarch64-apple-darwin" | "codex-x86_64-apple-darwin"
            )
        {
            return None;
        }
        Some(Self {
            client,
            session: session.to_owned(),
            tab: tab.to_owned(),
            block: block.to_owned(),
            program,
        })
    }

    pub(super) fn paste(self, words: &str) -> bool {
        self.client.paste(&self.session, &self.block, words)
    }
}

pub(super) struct Pending {
    pid: i32,
    initial: Receiver<Option<Pane>>,
    original: Option<Pane>,
}

impl Pending {
    pub(super) fn start(pid: i32) -> Option<Self> {
        let start = Instant::now();
        let (send, initial) = sync_channel(1);
        // Automation permission can wait on the user. Never block a shortcut or a stop.
        std::thread::Builder::new()
            .spawn(move || {
                let pane = Pane::current(pid);
                if start.elapsed() < Duration::from_secs(2) {
                    let _ = send.send(pane);
                }
            })
            .ok()?;
        Some(Self {
            pid,
            initial,
            original: None,
        })
    }

    pub(super) fn paste(
        &mut self,
        focus: &super::ax::Focus,
        text: &str,
        active: impl FnOnce() -> bool,
    ) -> Option<bool> {
        if self.original.is_none() {
            self.original = self.initial.recv_timeout(Duration::from_millis(200)).ok()?;
        }
        let Some(original) = &self.original else {
            return Some(false);
        };
        let mut stopped = false;
        let sent = super::check::insert(
            original,
            || {
                let pane = Pane::current(self.pid)?;
                (super::ax::Focus::capture().as_ref() == Some(focus)).then_some(pane)
            },
            text,
            || {
                stopped = !active();
                !stopped
            },
            Pane::paste,
        );
        (!stopped).then_some(sent)
    }
}
