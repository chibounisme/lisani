mod prompt;
#[cfg(test)]
mod tests;
mod wording;

use super::{Partner, Reply, Scene};
pub(super) use prompt::{format, prompt};
use serde::{Deserialize, Serialize};
use serde_json::Value;

pub(super) const COVERAGE: &str = "The partner couldn’t confirm the complete conversation.";
pub(super) const TOO_LONG: &str = "The conversation is too long for a complete review.";
const INVALID: &str = "Your partner didn’t return a usable assessment.";

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase", try_from = "String")]
pub(crate) enum Rating {
    Yes,
    Partly,
    No,
    Insufficient,
}

impl TryFrom<String> for Rating {
    type Error = &'static str;

    fn try_from(value: String) -> Result<Self, Self::Error> {
        match value.as_str() {
            "yes" => Ok(Self::Yes),
            "partly" => Ok(Self::Partly),
            "no" => Ok(Self::No),
            "insufficient" => Ok(Self::Insufficient),
            _ => Err(INVALID),
        }
    }
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Judgment {
    rating: Rating,
    reason: String,
    evidence: Vec<u32>,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Assessment {
    answers: u32,
    clarity: Judgment,
    relevance: Judgment,
    goal: Judgment,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Review {
    language: String,
    assessment: Assessment,
    action: String,
}

impl Judgment {
    fn validate(&self, language: &str, answers: u32) -> Result<(), &'static str> {
        if self.evidence.len() > 3
            || self.evidence.is_empty() && self.rating != Rating::Insufficient
            || self.evidence.iter().any(|id| !(1..=answers).contains(id))
            || self.evidence.windows(2).any(|pair| pair[0] >= pair[1])
        {
            return Err(INVALID);
        }
        wording::reason(&self.reason, language)
    }
}

pub(super) fn check(mut reply: Reply, partner: &Partner) -> Result<Reply, &'static str> {
    let text = &reply.text;
    if text.len() > 8192 || partner.answers == 0 {
        return Err(INVALID);
    }
    let review: Review = serde_json::from_str(text).map_err(|_| INVALID)?;
    // Serde also accepts positional arrays for structs. Require named fields on both routes.
    if serde_json::to_value(&review).map_err(|_| INVALID)?
        != serde_json::from_str::<Value>(text).map_err(|_| INVALID)?
    {
        return Err(INVALID);
    }
    let language = &partner.setup.language;
    let mut assessment = review.assessment;
    if assessment.answers != partner.answers {
        return Err(COVERAGE);
    }
    if review.language != *language {
        return Err(INVALID);
    }
    for item in [&assessment.clarity, &assessment.relevance, &assessment.goal] {
        item.validate(language, partner.answers)?;
    }
    let task = match partner.scene.as_ref().ok_or(INVALID)? {
        Scene::Prepared { goal, .. } => goal,
        Scene::Personal { situation } => situation,
    };
    if task
        .trim()
        .trim_end_matches('.')
        .eq_ignore_ascii_case("Practise this conversation")
    {
        assessment.goal = Judgment {
            rating: Rating::Insufficient,
            reason: wording::missing_goal(language).into(),
            evidence: Vec::new(),
        };
    }
    wording::action(&review.action, language)?;
    reply.text = review.action;
    reply.assessment = Some(assessment);
    Ok(reply)
}
