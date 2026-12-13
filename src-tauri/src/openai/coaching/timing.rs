use crate::{delivery, studio};
use serde::{Deserialize, Serialize};

const CHANGED: &str =
    "The recording no longer matches this preview. Check your take and try again.";

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Timing {
    #[serde(skip_serializing)]
    take_id: u32,
    duration_ms: usize,
    speech_ms: usize,
    #[serde(skip_serializing_if = "Option::is_none")]
    gap: Option<delivery::Span>,
}

impl Timing {
    pub(super) fn has_gap(&self) -> bool {
        self.gap.is_some()
    }

    pub(in crate::openai) fn check(
        &self,
        state: &studio::SharedStudio,
    ) -> Result<(), &'static str> {
        if studio::lock(state)?.clip(self.take_id)?.duration_ms() != self.duration_ms {
            return Err(CHANGED);
        }
        Ok(())
    }

    pub(in crate::openai) async fn verify(
        &self,
        state: tauri::State<'_, studio::SharedStudio>,
    ) -> Result<(), &'static str> {
        let measured = delivery::delivery(state.clone(), self.take_id).await?;
        if measured.timing() != Some((self.speech_ms, self.gap.as_ref())) {
            return Err(CHANGED);
        }
        self.check(&state)
    }
}
