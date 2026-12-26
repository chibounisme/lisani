use super::{Language, Summary};
use crate::conversation::{Assessment, Scene};
use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Feedback {
    text: String,
    assessment: Assessment,
    #[serde(skip_serializing_if = "Option::is_none")]
    language: Option<Language>,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub(in crate::history) struct Review {
    scene: Scene,
    pub(in crate::history) answer_number: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    feedback: Option<Feedback>,
}

#[cfg(test)]
pub(super) fn optional<'de, D: serde::Deserializer<'de>>(
    input: D,
) -> Result<Option<Review>, D::Error> {
    Review::parse(Value::deserialize(input)?)
        .map(Some)
        .map_err(serde::de::Error::custom)
}

impl Review {
    fn parse(value: Value) -> serde_json::Result<Self> {
        let review = Self::deserialize(&value)?;
        // Require named fields throughout. Serde also accepts positional arrays for judgments.
        if serde_json::to_value(&review)? != value {
            return Err(serde::de::Error::custom(super::INVALID));
        }
        Ok(review)
    }

    pub(in crate::history) fn listener(self) -> String {
        self.scene.listener
    }

    pub(super) fn valid_for(&self, summary: &Summary) -> bool {
        let (Some(run), Some(language)) = (&summary.conversation, &summary.language) else {
            return false;
        };
        if summary.exercise != "conversation-personal"
            || !(1..=run.answers).contains(&self.answer_number)
            || summary.follow_up != (self.answer_number > 1)
            || self.scene.validate().is_err()
        {
            return false;
        }
        let Some(feedback) = &self.feedback else {
            return true;
        };
        // Older reviews were always written in the recorded practice language.
        let language = match feedback.language.as_ref().unwrap_or(language) {
            Language::English => "English",
            Language::Arabic => "Arabic",
            Language::French if feedback.language.is_none() => "French",
            Language::Spanish if feedback.language.is_none() => "Spanish",
            _ => return false,
        };
        feedback
            .assessment
            .validate(language, run.answers, &feedback.text)
            .is_ok_and(|ratings| Some(ratings) == run.ratings())
    }

    pub(in crate::history) fn load(json: &str, summary: &Summary) -> Option<Self> {
        let review = Self::parse(serde_json::from_str(json).ok()?).ok()?;
        review.valid_for(summary).then_some(review)
    }
}
