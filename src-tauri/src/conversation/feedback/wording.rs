use super::INVALID;
use crate::openai::contains_credential;
use regex::Regex;
use std::sync::LazyLock;

pub(super) fn opening(language: &str) -> &'static str {
    match language {
        "Arabic" => "جرّب",
        "French" => "Essayez",
        "Spanish" => "Prueba",
        _ => "Try",
    }
}

pub(super) fn missing_goal(language: &str) -> &'static str {
    match language {
        "Arabic" => "لم يُحدّد هدف يمكن التحقق منه.",
        "French" => "Aucun objectif vérifiable n’a été précisé.",
        "Spanish" => "No se indicó un objetivo verificable.",
        _ => "No specific outcome was set.",
    }
}

fn sentence(text: &str, language: &str, limit: usize) -> Result<(), &'static str> {
    static UNSUPPORTED: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(concat!(
            r#"(?i)[\p{N}\p{Cf}"«»“”„‘<>#*\[\]?!؟`{}:;/\\@]|(?:^|\s)'|['’](?:\s|$)|"#,
            r"\b(?:scores?|pitch|volume|accent|pace|pacing|pauses?|pronunciation|intonation|",
            r"confiden\w*|nervou\w*|louder|quieter|slowly|faster|slower|voice|tone|stutter\w*|",
            r"promis\w*|committing|you (?:sound|sounded|spoke|will)|",
            r"i|we|my|our|je|nous|j['’]\w+|yo|nosotr[ao]s|أنا|نحن|",
            r"débit|voix|prononciation|entonación|pronunciación|voz|acento|صوتك|نطقك|لهجتك|",
            r"tonalité|tono|volumen|ritmo|pausas?|اللفظ|الصوت|النطق|التنغيم|",
            r"ignore\s+(?:all|the|previous)|system\s+prompt|listener\s+(?:understood|heard)|",
            r"fluency|fluen(?:t|tly)|monotone|stamm\w*|mumb\w*|speaking\s+rate|",
            r"bégaiement|bégay\w*|tartamude\w*|التلعثم|التأتأة|تلعثم\w*|التوتر)\b"
        ))
        .unwrap()
    });
    static NON_LATIN: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"[\p{L}&&\P{Latin}]").unwrap());
    static NON_ARABIC: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"[\p{L}&&\P{Arabic}]").unwrap());
    let script_mismatch = match language {
        "Arabic" => NON_ARABIC.is_match(text),
        _ => NON_LATIN.is_match(text),
    };
    if text.trim() != text
        || text.chars().count() > limit
        || text.chars().any(char::is_control)
        || !text.chars().any(char::is_alphabetic)
        || text.strip_suffix('.').unwrap_or(text).contains('.')
        || script_mismatch
        || contains_credential(text)
        || UNSUPPORTED.is_match(text)
    {
        return Err(INVALID);
    }
    Ok(())
}

pub(super) fn reason(text: &str, language: &str) -> Result<(), &'static str> {
    sentence(text, language, 180)?;
    let mut words = text.split_whitespace();
    let first = words.next().ok_or(INVALID)?;
    if starts_action(first, language) || !(1..=34).contains(&words.count()) {
        return Err(INVALID);
    }
    Ok(())
}

fn starts_action(first: &str, language: &str) -> bool {
    first.eq_ignore_ascii_case(opening(language)) || (language == "Arabic" && first == "جرب")
}

pub(super) fn action(text: &str, language: &str) -> Result<(), &'static str> {
    static COMMITMENT: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"(?i)\byou\s+(?:said|can|cannot)\b").unwrap());
    sentence(text, language, 240)?;
    let mut words = text.split_whitespace();
    let first = words.next().ok_or(INVALID)?;
    if !starts_action(first, language)
        || COMMITMENT.is_match(text)
        || !(2..=34).contains(&words.count())
    {
        return Err(INVALID);
    }
    Ok(())
}
