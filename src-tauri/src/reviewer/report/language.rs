use crate::openai::contains_credential;
use regex::Regex;
use std::sync::LazyLock;

pub(super) fn clean(text: &str, max: usize) -> bool {
    text.chars().count() <= max
        && !contains_credential(text)
        && !text.chars().any(|c| {
            c.is_control()
                || matches!(c, '\u{200b}'..='\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}')
        })
}

// Free text is reserved for the exchange. Physical observations use a closed vocabulary.
fn unsupported(text: &str) -> bool {
    static CLAIMS: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(
            r"(?ix)
            \b(?:
                stutt\w*|stamm\w*|tics?|twitch\w*|spasms?|blocks?|diagnos\w*|patholog\w*|
                therap\w*|disorders?|syndromes?|symptoms?|clinical\w*|cures?|tourette\w*|
                anxi\w*|nerv\w*|afraid|fear\w*|scared|panic\w*|stress\w*|tentative|shy|
                confid\w*|insecure|embarrass\w*|tense|tension|emotion\w*|struggl\w*|
                relax\w*|frighten\w*|shak\w*|trembl\w*|overwhelm\w*|worried|ashamed|
                (?:dis|dys)?fluen\w*|pronunc\w*|accent\w*|hesitat\w*|paus\w*|fillers?|
                repetitions?|breath\w*|inhal\w*|exhal\w*|voice|facial|face|lips?|jaw|eyes?|
                mouth|blink\w*|eyebrows?|body|tongue|throat|vocal\w*|sounded|hoarse|slurr\w*|
                camera|video|audio|pitch|volume|tone|gaze|gestures?|posture|grimac\w*|
                bégai\w*|bégay\w*|visage|lèvres?|mâchoire|respiration
            )\b
            |تات[ائ]|تلعثم|لثغ|تشنج|تشخيص|اضطراب|متلازم|علاج|مرض|متوتر|توتر|قلق|خوف|خائف|
             عصبي|مرتبك|ارتباك|تردد|خجول|خجل|واثق|ثقتك|الثقة|ثقة|طلاقة|توقفك|لهج|نطق|حروف|مخارج|
             تنفس|انفاس|شهيق|زفير|صوت|نبر|حرك|وجهك|الوجه|عين[يا]ك|شفت|شفاه|الفك|فكك|رمش|
             ملامح|كاميرا|فيديو|حنجر|لسانك|جسمك|جسدك|رهاب|لجلج|تلعتم",
        )
        .unwrap()
    });
    CLAIMS.is_match(&normalize(text))
}

pub(super) fn normalize(text: &str) -> String {
    text.chars()
        .filter(|c| !matches!(c, '\u{0640}' | '\u{064b}'..='\u{065f}' | '\u{0670}'))
        .map(|c| match c {
            'أ' | 'إ' | 'آ' => 'ا',
            other => other,
        })
        .collect()
}

pub(super) fn mentions_listener(text: &str) -> bool {
    static LISTENER: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(
        r"(?i)\b(partner|listener|they|he|she|understood|agreed|accepted|declined|interviewer|receptionist|barista)\b|المستمع|المحاور|الشريك|الطرف الاخر|وافق على|رد عليك"
    ).unwrap()
    });
    LISTENER.is_match(&normalize(text))
}

pub(super) fn localized(text: &str, language: &str) -> bool {
    static ARABIC: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"[\p{Arabic}&&\p{L}]").unwrap());
    if !clean(text, 360) || text.contains(['"', '“', '”', '«', '»']) || unsupported(text) {
        return false;
    }
    let arabic = ARABIC.find_iter(text).count();
    let latin = text.chars().filter(char::is_ascii_alphabetic).count();
    match language {
        "ar" => arabic >= 3 && arabic > latin,
        "en" => latin >= 3 && latin > arabic,
        _ => false,
    }
}
