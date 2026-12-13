use super::{Focus, Suggestion};
use regex::Regex;
use std::sync::LazyLock;

pub(super) fn credential(text: &str) -> bool {
    static CREDENTIAL: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"(?i)\b(?:sk-|bearer\s+)[a-z0-9_-]{8,}").unwrap());
    CREDENTIAL.is_match(text)
}

fn plain(line: &str) -> bool {
    static UNSAFE: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(concat!(
            r"(?i)[\p{Cc}\p{Cf}\u2028\u2029<>\x60\[\]]|://|",
            r"\b(?:[a-z0-9.-]+\.[a-z]{2,}\b|bearer\s|api\s*key|password)"
        ))
        .unwrap()
    });
    !UNSAFE.is_match(line) && !credential(line)
}

fn useful(line: &str, pacing: bool) -> bool {
    static UNSUPPORTED: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(concat!(
            r"(?i)\p{N}|\b(?:diagnos\w*|anxi\w*|nervous\w*|panic\w*|disorder\w*|",
            r"medical|therap\w*|symptoms?|confiden\w*|breath\w*|inhale|exhale|pitch|",
            r"volume|intonation|pronunciation|accent|you sound\w*|your (?:voice|delivery)|",
            r"rushed|spoke|sounded|monotone|quickly|slowly|too (?:fast|slow)|loud\w*|quiet\w*)\b"
        ))
        .unwrap()
    });
    static TIMING: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r"(?i)\b(?:gaps?|pauses?|pace|pacing|silence|speed)\b").unwrap()
    });
    line == line.trim()
        && (3..=30).contains(&line.split_whitespace().count())
        && line.chars().count() <= 220
        && plain(line)
        && !UNSUPPORTED.is_match(line)
        && (pacing || !TIMING.is_match(line))
}

fn conflicting_actions(text: &str) -> bool {
    static MODAL: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r"\b(?:(cannot|can['’]t|won['’]t|(?:could|should|would|must)n['’]t|(?:can|could|will|would|should|must)\s+not)|can|could|will|would|should|must)\s+([a-z]+)\b").unwrap()
    });
    let text = text.to_ascii_lowercase();
    let mut actions = std::collections::HashMap::new();
    MODAL.captures_iter(&text).any(|capture| {
        let Some(verb) = capture.get(2) else {
            return false;
        };
        let negative = capture.get(1).is_some();
        actions
            .insert(verb.as_str(), negative)
            .is_some_and(|previous| previous != negative)
    })
}

pub(super) fn matches(text: &str, suggestion: &Suggestion) -> bool {
    let pacing = matches!(suggestion.focus, Focus::Pacing);
    if !plain(&suggestion.quote)
        || !useful(&suggestion.insight, pacing)
        || !useful(&suggestion.retry, pacing)
        || suggestion.insight == suggestion.retry
    {
        return false;
    }
    static REPAIR: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r"(?i)\b(?:(?:sorry|actually|i mean|let me rephrase|i meant)\b|rather,)[, .…]*")
            .unwrap()
    });
    static SENTENCE: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"(?s).+?(?:[.!?…]+(?:\s+|$)|$)").unwrap());
    static LEAD: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(concat!(
            r"(?i)^(?:(?:I|we)\s+(?:recommend|suggest|propose|request|should|need)|",
            r"(?:my|our)\s+(?:decision|recommendation|proposal)|please|let['’]s)\b"
        ))
        .unwrap()
    });
    let quote = suggestion.quote.as_str();
    let words = quote.split_whitespace().count();
    if quote.chars().count() > 240 || !quote.chars().any(char::is_alphabetic) || words < 2 {
        return false;
    }
    let current = REPAIR.split(text).last().unwrap_or_default().trim();
    static REVERSAL: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(
            r"(?i)(?:^|[.!?…]\s*)(?:no\s*[,!.…]|correction\b|scratch that\b|on second thought\b)",
        )
        .unwrap()
    });
    let Some((index, sentence)) = SENTENCE
        .find_iter(current)
        .enumerate()
        .find(|(_, sentence)| {
            let original = sentence.as_str().trim();
            original == quote || original.strip_suffix('.') == Some(quote)
        })
    else {
        return false;
    };
    if REVERSAL.is_match(&current[sentence.end()..])
        || conflicting_actions(&format!(
            "{current}\n{}\n{}",
            suggestion.insight, suggestion.retry
        ))
    {
        return false;
    }
    match suggestion.focus {
        Focus::Opening => {
            index > 0 && words >= 3 && !quote.ends_with(['?', '…']) && !LEAD.is_match(current)
        }
        _ => true,
    }
}
