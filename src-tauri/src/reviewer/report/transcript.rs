use super::{Finding, Request, language, localized};
use crate::reviewer::request::Turn;
use regex::Regex;
use std::sync::LazyLock;

fn cuts_amount(mut chars: impl Iterator<Item = char>) -> bool {
    static SIGN: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"[\p{Sc}%٪+−-]").unwrap());
    let Some(first) = chars.next() else {
        return false;
    };
    if ".,:،٫٬/".contains(first) && chars.next().is_some_and(char::is_numeric) {
        return true;
    }
    let nearest = if first.is_whitespace() {
        chars.find(|c| !c.is_whitespace())
    } else {
        Some(first)
    };
    nearest.is_some_and(|c| SIGN.is_match(c.encode_utf8(&mut [0; 4])))
}

pub(super) fn anchored(text: &str, quote: &str) -> bool {
    if text.trim().is_empty() {
        return quote.is_empty();
    }
    let Some((before, after)) = text.split_once(quote) else {
        return false;
    };
    if quote.is_empty() || quote.trim() != quote || text.rfind(quote) != Some(before.len()) {
        return false;
    }
    static TOKEN: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"[\p{L}\p{M}\p{N}'’‐‑-]").unwrap());
    if [before.chars().next_back(), after.chars().next()]
        .into_iter()
        .flatten()
        .any(|c| TOKEN.is_match(c.encode_utf8(&mut [0; 4])))
    {
        return false;
    }
    if quote.starts_with(char::is_numeric) && cuts_amount(before.chars().rev())
        || quote.ends_with(char::is_numeric) && cuts_amount(after.chars())
    {
        return false;
    }
    quote.chars().any(char::is_alphanumeric)
}

fn drops_negation(text: &str, quote: &str) -> bool {
    static NEGATIVE: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r"(?i)\b(not|no|never|cannot|without|\w+n['’]t|ne|pas|jamais|aucun\w*|n['’]\w+|sans|[وف]?(?:لن|ليس\w*|لست\w*|لم|لا|مش|موش|ما\w*ش|ما|بلا|ب?دون))\b").unwrap()
    });
    let Some((before, after)) = text.split_once(quote) else {
        return true;
    };
    let punctuation = ['.', '!', '?', ';', ',', '؟', '،', '؛', '\n'];
    NEGATIVE.is_match(&language::normalize(
        before.rsplit(punctuation).next().unwrap_or_default(),
    )) || NEGATIVE.is_match(&language::normalize(
        after.split(punctuation).next().unwrap_or_default(),
    ))
}

fn immediate_reply(req: &Request, turn: &Turn, evidence: &str) -> bool {
    let Some(reply) = req.turns.iter().find(|t| t.id == evidence) else {
        return false;
    };
    reply.speaker == "partner"
        && reply.start_ms >= turn.end_ms
        && !reply.text.trim().is_empty()
        && !req.turns.iter().any(|t| {
            t.id != turn.id
                && t.id != reply.id
                && (turn.start_ms..=reply.start_ms).contains(&t.start_ms)
        })
}

pub(super) fn figures_match<'a>(text: &str, turns: impl Iterator<Item = &'a Turn>) -> bool {
    static NUMBER: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r"(?:[\p{Sc}+−-]\s*)?\p{N}+(?:[.,:،٫٬/-]\p{N}+)*(?:\s*[\p{Sc}%٪])?").unwrap()
    });
    let mut figures: Vec<_> = NUMBER.find_iter(text).map(|m| m.as_str()).collect();
    if figures.is_empty() {
        return true;
    }
    for turn in turns {
        for number in NUMBER.find_iter(&turn.text) {
            figures.retain(|f| *f != number.as_str());
            if figures.is_empty() {
                return true;
            }
        }
    }
    false
}

impl Finding {
    pub(super) fn supported_text(&self, req: &Request, turn: &Turn) -> bool {
        if self.quote.is_empty()
            || drops_negation(&turn.text, &self.quote)
            || !localized(&self.explanation, &req.language)
            || self.evidence_id.is_empty() && language::mentions_listener(&self.explanation)
            || !self.evidence_id.is_empty() && !immediate_reply(req, turn, &self.evidence_id)
            || !figures_match(
                &self.explanation,
                req.turns
                    .iter()
                    .filter(|t| t.id == self.turn_id || t.id == self.evidence_id),
            )
        {
            return false;
        }
        match self.kind.as_str() {
            "success" => true,
            "clarity" => {
                !self.evidence_id.is_empty()
                    && matches!(
                        self.strategy.as_str(),
                        "request" | "answer" | "detail" | "separate" | "check"
                    )
            }
            "wording" => {
                self.evidence_id.is_empty()
                    && !self.suggestion.trim().is_empty()
                    && self.quote != self.suggestion
            }
            _ => false,
        }
    }
}
