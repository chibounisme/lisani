mod cli;
mod session;
#[cfg(test)]
mod tests;

use cli::Client;
use serde_json::Value;
use session::Session;
use std::{
    cell::Cell,
    sync::mpsc::{Receiver, RecvTimeoutError, sync_channel},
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
    session: Session,
    tab: String,
    block: String,
    program: i32,
}

impl Pane {
    fn current(pid: i32) -> Option<Self> {
        let client = Client::trusted(pid)?;
        let selected = Self::selected(client, session::local(pid)?)?;
        (session::local(pid)? == selected.session).then_some(selected)
    }

    fn selected(client: Client, session: Session) -> Option<Self> {
        let view = client.view(&session.id)?;
        let (tab, block) = focused(&session.id, &view)?;
        let program = client.codex_pid(&session.id, block)?;
        Some(Self {
            client,
            session,
            tab: tab.to_owned(),
            block: block.to_owned(),
            program,
        })
    }

    fn paste(
        &self,
        capture: impl FnOnce() -> Option<Self>,
        words: &str,
        active: impl Fn() -> bool,
    ) -> Option<bool> {
        let stopped = Cell::new(false);
        let allowed = || {
            stopped.set(!active());
            !stopped.get()
        };
        let sent = super::check::insert(self, capture, words, allowed, |pane, text| {
            pane.client
                .paste(&pane.session.id, &pane.block, text, allowed)
        });
        (!stopped.get()).then_some(sent)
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

    fn resolve(&mut self) -> Result<&Pane, RecvTimeoutError> {
        if self.original.is_none() {
            self.original = self.initial.recv_timeout(Duration::from_millis(200))?;
        }
        self.original.as_ref().ok_or(RecvTimeoutError::Disconnected)
    }

    pub(super) fn paste(
        &mut self,
        focus: &super::ax::Focus,
        text: &str,
        active: impl Fn() -> bool,
    ) -> Option<bool> {
        let pid = self.pid;
        let original = match self.resolve() {
            Ok(pane) => pane,
            Err(RecvTimeoutError::Timeout) => return None,
            Err(RecvTimeoutError::Disconnected) => return Some(false),
        };
        original.paste(
            || {
                let pane = Pane::current(pid)?;
                (super::ax::Focus::capture().as_ref() == Some(focus)).then_some(pane)
            },
            text,
            active,
        )
    }
}
