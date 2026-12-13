use super::*;

fn caption(text: &str, stable: &str) -> Caption {
    Caption {
        text: text.into(),
        stable: stable.into(),
        ..Default::default()
    }
}

#[test]
fn only_settled_complete_words_move_once_and_the_final_is_a_suffix() {
    let mut output = Prefix::default();
    let mut actual = Vec::new();
    let mut send = |words: &str| {
        actual.push(words.to_owned());
        Some(true)
    };
    output.preview(&caption("A", "A"), &mut send);
    output.preview(&caption("A correction", "A corr"), &mut send);
    output.preview(&caption("A test", "A test"), &mut send);
    output.preview(&caption("A test", "A test"), &mut send);
    output.preview(&caption("A test again", "A test"), &mut send);
    let result = output.finish("A test again.", &mut send);
    assert!(result.inserted && !result.partial);
    assert_eq!(actual, ["A", " test", " again."]);
    assert!(output.finish("A test again.", |_| panic!()).inserted);
}

#[test]
fn a_tentative_sentence_boundary_can_move_before_the_next_word() {
    for middle in [" ", ". "] {
        let mut output = Prefix::default();
        let mut words = String::new();
        let mut send = |part: &str| {
            words.push_str(part);
            Some(true)
        };
        output.preview(
            &caption("Meet Thursday. Morning", "Meet Thursday."),
            &mut send,
        );
        assert_eq!(output.sent, "Meet Thursday");
        let final_text = format!("Meet Thursday{middle}morning.");
        assert!(output.finish(&final_text, &mut send).inserted);
        assert_eq!(words, final_text);
    }
}

#[test]
fn provisional_digits_and_sentence_breaks_can_still_change_before_paste() {
    for (provisional, expected, final_text) in [
        ("There are 2", "There are", "There are two seats."),
        ("Thursday. 2", "Thursday", "Thursday. Two customers called."),
        (
            "Setup screen. Move the second",
            "Setup screen",
            "Setup screen, move the second button.",
        ),
    ] {
        let mut output = Prefix::default();
        let mut prompt = String::new();
        let mut send = |words: &str| {
            prompt.push_str(words);
            Some(true)
        };
        output.preview(
            &caption(&format!("{provisional} item"), provisional),
            &mut send,
        );
        assert_eq!(output.sent, expected);
        assert!(output.finish(final_text, &mut send).inserted);
        assert_eq!(prompt, final_text);
    }
}

#[test]
fn a_number_alone_waits_for_context() {
    let mut output = Prefix::default();
    output.preview(&caption("2 seats", "2"), |_| panic!());
    assert!(
        output
            .finish("Two seats.", |part| Some(part == "Two seats."))
            .inserted
    );
}

#[test]
fn abbreviations_and_decimals_stay_intact() {
    assert_eq!(ready_phrase("A U.S. address"), "A U.S. address");
    assert_eq!(ready_phrase("For €1.25"), "For");
    assert_eq!(ready_phrase("A €1.25 fee"), "A €1.25 fee");
}

#[test]
fn later_context_releases_a_phrase_even_if_a_number_did_not_change() {
    let mut output = Prefix::default();
    let mut updates = Vec::new();
    let mut send = |words: &str| {
        updates.push(words.to_owned());
        Some(true)
    };
    for stable in ["Book 2", "Book 2 seats.", "Book 2 seats. I will pay at"] {
        output.preview(&caption(&format!("{stable} noon"), stable), &mut send);
    }
    assert_eq!(updates, ["Book", " 2 seats", ". I will pay at"]);
}

#[test]
fn changed_prefixes_space_and_punctuation_never_guess_or_repeat() {
    for correction in [
        "Move it",
        "Tomorrow now",
        "To.. now",
        "To\nnow",
        "To\u{2028}now",
        "To\tnow",
    ] {
        let mut output = Prefix::default();
        output.preview(&caption("To the", "To"), |chunk| Some(chunk == "To"));
        let result = output.finish(correction, |_| panic!());
        assert!(result.partial && !result.inserted);
    }
    let mut output = Prefix::default();
    output.preview(&caption("Now. Then", "Now."), |_| Some(true));
    assert!(output.finish("Now..", |_| panic!()).partial);
    let mut output = Prefix::default();
    output.preview(&caption("Now. Then", "Now."), |_| Some(true));
    assert!(output.finish("Now. .", |_| panic!()).partial);
    let mut output = Prefix::default();
    output.preview(&caption("Now please", "Now"), |_| Some(true));
    assert!(output.finish("Now.", |words| Some(words == ".")).inserted);
}

#[test]
fn a_temporary_decoder_change_can_recover_without_replaying_sent_words() {
    let mut output = Prefix::default();
    output.preview(&caption("Ask Sam", "Ask"), |_| Some(true));
    output.preview(&caption("Tell Sam", ""), |_| panic!());
    assert_eq!(output.mode(), Insertion::Live);
    output.preview(&caption("Ask Sam again", "Ask Sam"), |words| {
        Some(words == " Sam")
    });
    assert_eq!(output.mode(), Insertion::Live);
    assert!(
        output
            .finish("Ask Sam again.", |words| Some(words == " again."))
            .inserted
    );
}

#[test]
fn a_conflicting_draft_can_still_insert_on_stop() {
    let mut output = Prefix::default();
    output.preview(&caption("Ask Sam", "Ask"), |_| Some(true));
    output.preview(&caption("Tell Sam", ""), |_| panic!());
    assert_eq!(output.mode(), Insertion::Live);
    assert!(
        output
            .finish("Ask Sam.", |suffix| Some(suffix == " Sam."))
            .inserted
    );
}

#[test]
fn a_changed_target_stays_blocked_when_the_original_returns() {
    let mut output = Prefix::default();
    output.preview(&caption("Ask Sam", "Ask"), |_| Some(true));
    output.preview(&caption("Ask Sam today", "Ask Sam"), |_| Some(false));
    assert_eq!(output.mode(), Insertion::Off);
    output.preview(&caption("Ask Sam again", "Ask Sam"), |_| panic!());
    assert!(output.finish("Ask Sam", |_| panic!()).partial);
}

#[test]
fn an_ambiguous_first_paste_is_never_retried() {
    let mut output = Prefix::default();
    output.preview(&caption("One two", "One"), |_| Some(false));
    let result = output.finish("One two", |_| panic!());
    assert!(!result.inserted && !result.partial);
}

#[test]
fn stopping_during_verification_keeps_the_last_confirmed_prefix() {
    let mut output = Prefix::default();
    output.preview(&caption("One two", "One"), |_| Some(true));
    output.preview(&caption("One two three", "One two"), |_| None);
    assert!(
        output
            .finish("One two.", |words| Some(words == " two."))
            .inserted
    );
}
