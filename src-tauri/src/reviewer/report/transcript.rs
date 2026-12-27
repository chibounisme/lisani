use super::{Finding, Request, clarification, language, localized};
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

pub(super) fn drops_negation(text: &str, quote: &str) -> bool {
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

pub(super) fn reply<'a>(req: &'a Request, turn: &Turn) -> Option<&'a Turn> {
    let index = req.turns.iter().position(|t| t.id == turn.id)?;
    req.turns.get(index + 1).filter(|r| {
        r.speaker == "partner"
            && r.start_ms >= turn.end_ms
            && !r.text.trim().is_empty()
            && !req.turns.iter().any(|t| {
                t.id != turn.id
                    && t.id != r.id
                    && (turn.start_ms..=r.start_ms).contains(&t.start_ms)
            })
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
    pub(super) fn supported_text(&mut self, req: &Request, turn: &Turn) -> bool {
        let proof = super::exchange::proof(req, turn, &self.evidence_id, &self.evidence_quote);
        if self.quote.is_empty()
            || drops_negation(&turn.text, &self.quote)
            || (!self.evidence_id.is_empty() || !self.evidence_quote.is_empty()) && proof.is_none()
        {
            return false;
        }
        if self.kind == "clarity" {
            if !proof.is_some_and(|r| {
                clarification::unresolved("clarity", &turn.text, &self.evidence_quote, &r.text)
            }) || !matches!(
                self.strategy.as_str(),
                "request" | "answer" | "detail" | "separate" | "check"
            ) {
                return false;
            }
            self.explanation.clone_from(&self.evidence_quote);
            return true;
        }
        if !localized(&self.explanation, &req.language)
            || proof.is_none() && clarification::mentions_listener(&self.explanation)
            || !figures_match(&self.explanation, std::iter::once(turn).chain(proof))
        {
            return false;
        }
        match self.kind.as_str() {
            "success" => !super::clarification::criticism(&self.explanation),
            "wording" => {
                self.evidence_id.is_empty()
                    && !self.suggestion.trim().is_empty()
                    && self.quote != self.suggestion
            }
            _ => false,
        }
    }
}
