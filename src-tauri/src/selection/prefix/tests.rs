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
    assert!(!output.live());
    output.preview(&caption("Ask Sam again", "Ask Sam"), |words| {
        Some(words == " Sam")
    });
    assert!(output.live());
    assert!(
        output
            .finish("Ask Sam again.", |words| Some(words == " again."))
            .inserted
    );
}

#[test]
fn a_changed_target_stays_blocked_when_the_original_returns() {
    let mut output = Prefix::default();
    output.preview(&caption("Ask Sam", "Ask"), |_| Some(true));
    output.preview(&caption("Ask Sam today", "Ask Sam"), |_| Some(false));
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
