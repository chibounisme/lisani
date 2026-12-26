#[cfg(test)]
mod tests;
mod wording;

use serde::{Deserialize, Serialize};

const COVERAGE: &str = "The partner couldn’t confirm the complete conversation.";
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

impl Assessment {
    pub(crate) fn validate(
        &self,
        language: &str,
        answers: u32,
        action: &str,
    ) -> Result<[Rating; 3], &'static str> {
        if self.answers != answers {
            return Err(COVERAGE);
        }
        let items = [&self.clarity, &self.relevance, &self.goal];
        for item in items {
            item.validate(language, answers)?;
        }
        wording::action(action, language)?;
        Ok(items.map(|item| item.rating))
    }
}
