use super::{Focus, Timing};
use serde::Deserialize;

#[derive(Clone, Copy, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Goal {
    #[default]
    Auto,
    Clarity,
    Wording,
    Pacing,
}

impl Goal {
    pub(super) fn choices(self, timing: Option<&Timing>) -> Result<Vec<Focus>, &'static str> {
        use Focus::*;
        let gap = timing.is_some_and(Timing::has_gap);
        let mut choices = match self {
            Goal::Auto => {
                let mut all = vec![Opening, Detail, Reference, NextStep, Split, Grammar];
                if gap {
                    all.push(Pacing);
                }
                all
            }
            Goal::Clarity => vec![Opening, Detail, NextStep, Reference, Split],
            Goal::Wording => vec![Grammar, Split, Reference],
            Goal::Pacing if gap => vec![Pacing],
            Goal::Pacing => {
                return Err(
                    "For pacing, include timing from a take with a measured gap or choose another focus.",
                );
            }
        };
        choices.push(Abstain);
        Ok(choices)
    }
}

impl Focus {
    pub(super) fn instructions(self) -> &'static str {
        match self {
            Focus::Opening => {
                "Use opening to bring a later point forward. Skip it if a decision already comes first."
            }
            Focus::Detail => "Use detail to make an idea concrete.",
            Focus::Reference => "Use reference to clarify who or what the speaker means.",
            Focus::NextStep => "Use nextStep to clarify a request.",
            Focus::Split => "Use split to separate ideas.",
            Focus::Grammar => "Use grammar for an unambiguous wording issue. Respect dialect.",
            Focus::Pacing => {
                "Use pacing only with gap for moment. The longest measured gap might be intentional. Explain a possible use of a pause in this task. Invite replay and try different phrasing. Never locate the gap relative to words or assume why it occurred."
            }
            Focus::Abstain => {
                "If no listed change is supported, return abstain with empty strings and a null moment."
            }
        }
    }
}
