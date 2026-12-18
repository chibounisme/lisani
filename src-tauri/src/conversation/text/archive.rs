use super::{OPENING, Value, json};
use crate::conversation::feedback::{COVERAGE, TOO_LONG};

const BYTE_LIMIT: usize = 65_536;
const ANSWER_LIMIT: usize = 256;

#[derive(Default)]
pub(super) struct Archive {
    turns: Vec<(String, String)>,
    bytes: usize,
    overflow: bool,
}

impl Archive {
    pub(super) fn push(&mut self, input: &str, reply: &str) {
        if self.overflow {
            return;
        }
        self.bytes += input.len() + reply.len();
        // The first pair contains the opening request and the partner's question.
        if self.turns.len() > ANSWER_LIMIT || self.bytes > BYTE_LIMIT {
            self.turns.clear();
            self.overflow = true;
            return;
        }
        self.turns.push((input.into(), reply.into()));
    }

    pub(super) fn dialogue(&self, answers: u32) -> Result<Value, &'static str> {
        if self.overflow {
            return Err(TOO_LONG);
        }
        let ((opening, first), turns) = self.turns.split_first().ok_or(COVERAGE)?;
        if opening != OPENING || turns.len() != answers as usize || answers == 0 {
            return Err(COVERAGE);
        }
        let mut dialogue = vec![json!({"role":"partner", "number":1, "text":first})];
        for (i, (answer, reply)) in turns.iter().enumerate() {
            dialogue.push(json!({"role":"speaker", "number":i+1, "text":answer}));
            dialogue.push(json!({"role":"partner", "number":i+2, "text":reply}));
        }
        Ok(Value::Array(dialogue))
    }
}
