use super::language::normalize;
use regex::Regex;
use serde::Deserialize;
use std::sync::LazyLock;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Phrases {
    which: Vec<String>,
    listener: Vec<String>,
    listener_arabic: Vec<String>,
    withdrawn: Vec<String>,
    interference: Vec<String>,
    repeat_only: Vec<String>,
    request: Vec<String>,
    choice: Vec<String>,
    or: Vec<String>,
    redirect: Vec<String>,
    unresolved: Vec<String>,
    criticism: Vec<String>,
}

static PHRASES: LazyLock<Phrases> = LazyLock::new(|| {
    serde_json::from_str(include_str!(
        "../../../../src/insights/review/clarifications.json"
    ))
    .expect("invalid clarification phrases")
});

static INTERFERENCE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(&format!(
        "(?:^| )(?:{})(?: |$)",
        PHRASES.interference.join("|")
    ))
    .unwrap()
});

static REPEAT_ONLY: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(&format!("^(?:{})$", PHRASES.repeat_only.join("|"))).unwrap());

fn words(s: &str) -> String {
    normalize(&s.to_lowercase().replace('’', "'"))
        .split(|c: char| !c.is_alphanumeric() && c != '\'')
        .filter(|word| !word.is_empty())
        .collect::<Vec<_>>()
        .join(" ")
}

fn includes(text: &str, phrases: &[String]) -> bool {
    let normalized = format!(" {text} ");
    phrases
        .iter()
        .any(|p| normalized.contains(&format!(" {p} ")))
}

pub(super) fn criticism(reason: &str) -> bool {
    includes(&words(reason), &PHRASES.criticism)
}

pub(super) fn mentions_listener(text: &str) -> bool {
    let normalized = words(&text.replace(['’', '\''], " "));
    includes(&normalized, &PHRASES.listener)
        || PHRASES
            .listener_arabic
            .iter()
            .any(|p| normalized.contains(p))
}

pub(super) fn unresolved(kind: &str, line: &str, quote: &str, reply: &str) -> bool {
    // Check the full reply even if the excerpt omits the cause or a retraction.
    let text = words(reply);
    if includes(&text, &PHRASES.withdrawn) || INTERFERENCE.is_match(&text) {
        return false;
    }
    match kind {
        "clarity" => !REPEAT_ONLY.is_match(&words(quote)) && requested(line, quote),
        "goal" => includes(&words(quote), &PHRASES.unresolved),
        "relevance" => includes(&words(quote), &PHRASES.redirect),
        _ => false,
    }
}

pub(super) fn confirms(line: &str, quote: &str, reply: &str) -> bool {
    let text = words(reply);
    !INTERFERENCE.is_match(&text)
        && !requested(line, quote)
        && (!requested(line, reply) || includes(&text, &PHRASES.withdrawn))
}

// Punctuation alone cannot distinguish a request for clarification from a confirmation.
fn requested(line: &str, reply: &str) -> bool {
    let text = words(reply);
    if includes(&text, &PHRASES.request)
        || (includes(&text, &PHRASES.choice) && includes(&text, &PHRASES.or))
        || text.starts_with("which ") && text.ends_with(" do you mean")
    {
        return true;
    }
    let Some((which, detail)) = text.split_once(' ') else {
        return false;
    };
    reply.ends_with(['?', '؟'])
        && PHRASES.which.iter().any(|word| word == which)
        && !detail.contains(' ')
        && words(line).split(' ').any(|word| word == detail)
}
