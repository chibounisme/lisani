use super::{Outcome, check};
use crate::speech::Caption;

#[derive(Default, PartialEq)]
enum State {
    #[default]
    Live,
    Waiting,
    Blocked,
}

#[derive(Default)]
pub(super) struct Prefix {
    sent: String,
    state: State,
}

fn suffix<'a>(sent: &str, next: &'a str) -> Option<&'a str> {
    let rest = next.strip_prefix(sent)?;
    if sent.is_empty() || rest.is_empty() {
        return Some(rest);
    }
    let mut chars = rest.chars();
    let first = chars.next()?;
    if first == ' ' {
        return (!rest
            .trim_start()
            .starts_with(['.', ',', '!', '?', ':', ';']))
        .then_some(rest);
    }
    // A final period can close a word, but never extend a token or double its punctuation.
    (sent.ends_with(char::is_alphanumeric)
        && matches!(first, '.' | ',' | '!' | '?' | ':' | ';')
        && chars.next().is_none_or(|c| c == ' '))
    .then_some(rest)
}

impl Prefix {
    pub fn live(&self) -> bool {
        self.state == State::Live
    }

    pub fn preview(&mut self, caption: &Caption, send: impl FnOnce(&str) -> Option<bool>) {
        if self.state == State::Blocked || !check::safe(&caption.text) {
            return;
        }
        if suffix(&self.sent, &caption.text).is_none() {
            // A tentative transcript can change back. Only resume on an exact prefix.
            self.state = State::Waiting;
            return;
        }
        self.state = State::Live;
        let stable = &caption.stable;
        // A decoder pause can mark the unfinished last token stable. Require a following word.
        let candidate = match caption.text.strip_prefix(stable) {
            Some("") => stable.rsplit_once(' ').map(|(words, _)| words),
            Some(rest) if rest.starts_with(' ') => Some(stable.as_str()),
            _ => None,
        };
        if let Some(words) = candidate
            && words.len() > self.sent.len()
            && words.chars().any(char::is_alphanumeric)
        {
            self.append(words, send);
        }
    }

    fn append(&mut self, text: &str, send: impl FnOnce(&str) -> Option<bool>) -> bool {
        let Some(words) = suffix(&self.sent, text) else {
            self.state = State::Blocked;
            return false;
        };
        if words.is_empty() {
            return !self.sent.is_empty();
        }
        if !check::safe(words) {
            self.state = State::Blocked;
            return false;
        }
        match send(words) {
            Some(true) => {
                self.sent.push_str(words);
                true
            }
            Some(false) => {
                // A mismatch or a failed paste must never retry the entire text.
                self.state = State::Blocked;
                false
            }
            // Stopping during verification leaves the final pass free to finish the suffix.
            None => false,
        }
    }

    pub fn finish(&mut self, text: &str, send: impl FnOnce(&str) -> Option<bool>) -> Outcome {
        let inserted = self.state != State::Blocked && check::safe(text) && self.append(text, send);
        Outcome {
            inserted,
            partial: !inserted && !self.sent.is_empty(),
        }
    }
}

#[cfg(test)]
mod tests;
