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

const PUNCTUATION: [char; 6] = ['.', ',', '!', '?', ':', ';'];

fn suffix<'a>(sent: &str, next: &'a str) -> Option<&'a str> {
    let rest = next.strip_prefix(sent)?;
    if sent.is_empty() || rest.is_empty() {
        return Some(rest);
    }
    let tail = if sent.ends_with(char::is_alphanumeric) {
        rest.strip_prefix(PUNCTUATION).unwrap_or(rest)
    } else {
        rest
    };
    (tail.is_empty() || (tail.starts_with(' ') && !tail.trim_start().starts_with(PUNCTUATION)))
        .then_some(rest)
}

fn sentence_stem(words: &str) -> Option<&str> {
    let phrase = words.strip_suffix(PUNCTUATION)?;
    let word = phrase.rsplit(' ').next()?;
    (word.ends_with(char::is_alphanumeric) && !word.contains('.')).then_some(phrase)
}

fn ready_phrase(words: &str) -> &str {
    // A number can still change spelling, or a sentence break become a comma.
    let mut ready = words;
    let mut end = words;
    for offset in 0..4 {
        let (before, word) = end.rsplit_once(' ').unwrap_or(("", end));
        if offset == 0 && word.contains(char::is_numeric) {
            ready = before;
        } else if let Some(stem) = sentence_stem(end) {
            ready = stem;
        }
        if before.is_empty() {
            break;
        }
        end = before;
    }
    ready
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
        if let Some(words) = caption.settled().map(ready_phrase)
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
