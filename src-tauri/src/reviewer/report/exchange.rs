use super::{Request, Verdict, clarification, clean, localized, transcript};
use crate::reviewer::request::Turn;

fn cited(turn: &Turn, quote: &str) -> bool {
    !quote.is_empty()
        && clean(quote, 240)
        && transcript::anchored(&turn.text, quote)
        && !transcript::drops_negation(&turn.text, quote)
}

pub(super) fn proof<'a>(req: &'a Request, turn: &Turn, id: &str, quote: &str) -> Option<&'a Turn> {
    if id.is_empty() || quote.is_empty() {
        return None;
    }
    transcript::reply(req, turn).filter(|r| r.id == id && cited(r, quote))
}

impl Verdict {
    fn supported(&self, req: &Request, kind: &str) -> bool {
        let Some(turn) = req
            .turns
            .iter()
            .find(|t| t.id == self.turn_id && t.speaker == "you")
        else {
            return false;
        };
        if !cited(turn, &self.quote) {
            return false;
        }
        let reply = proof(req, turn, &self.evidence_id, &self.evidence_quote);
        if self.rating == "yes" {
            if kind == "clarity"
                && !reply.is_some_and(|r| {
                    clarification::confirms(&turn.text, &self.evidence_quote, &r.text)
                })
            {
                return false;
            }
            let needs_reply = !self.evidence_id.is_empty()
                || !self.evidence_quote.is_empty()
                || clarification::mentions_listener(&self.reason);
            return (!needs_reply || reply.is_some())
                && localized(&self.reason, &req.language)
                && !clarification::criticism(&self.reason)
                && transcript::figures_match(&self.reason, std::iter::once(turn).chain(reply));
        }
        // A later answer can resolve the question. Keep the original moment for replay
        // without carrying a local difficulty forward as a whole-call judgement.
        matches!(self.rating.as_str(), "no" | "partly")
            && reply.is_some_and(|r| {
                req.turns.last().is_some_and(|t| t.id == r.id)
                    && clarification::unresolved(kind, &turn.text, &self.evidence_quote, &r.text)
            })
    }

    pub(super) fn check(&mut self, req: &Request, complete: bool, kind: &str) {
        if !complete || !self.supported(req, kind) {
            self.rating = "insufficient".into();
            self.turn_id.clear();
            self.quote.clear();
            self.evidence_id.clear();
            self.evidence_quote.clear();
            self.reason.clear();
        } else if self.rating != "yes" {
            self.reason.clone_from(&self.evidence_quote);
        }
    }
}
