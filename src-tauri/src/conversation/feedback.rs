#[cfg(test)]
mod tests;
mod wording;

use super::{Session, SharedStudio, studio};
use serde::{Deserialize, Serialize};
use serde_json::Value;
pub(super) use wording::opening;

pub(super) const COVERAGE: &str = "The partner couldn’t confirm the complete conversation.";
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

fn check(data: Value, language: &str, answers: u32, text: &str) -> Result<(), &'static str> {
    if !(1..=100).contains(&answers) {
        return Err(COVERAGE);
    }
    let assessment = Assessment::deserialize(&data).map_err(|_| INVALID)?;
    // Serde also accepts positional arrays. Require named fields for every judgment.
    if serde_json::to_value(&assessment).map_err(|_| INVALID)? != data {
        return Err(INVALID);
    }
    assessment.validate(language, answers, text).map(|_| ())
}

#[tauri::command]
pub fn validate_review(
    state: tauri::State<'_, SharedStudio>,
    id: u32,
    text: String,
    assessment: Value,
) -> Result<(), &'static str> {
    let mut studio = studio::lock(&state)?;
    let session = Session::current(&mut studio, id)?;
    if session.recording.is_some()
        || session.preview
        || !matches!(session.phase, super::Phase::Active { .. })
    {
        return Err(COVERAGE);
    }
    check(assessment, &session.language, session.answers, &text)
}
