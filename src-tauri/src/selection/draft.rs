use super::{Insertion, Outcome, check};

const MAX_UNITS: usize = 8192;

#[derive(Clone, Copy, Debug, PartialEq)]
pub(super) struct Span {
    pub location: isize,
    pub length: isize,
}

impl Span {
    fn owned(location: isize, text: &str) -> Option<Self> {
        let units = text.encode_utf16().count();
        let length = isize::try_from(units).ok()?;
        location.checked_add(length)?;
        (location >= 0 && units <= MAX_UNITS).then_some(Self { location, length })
    }

    fn caret(self) -> Self {
        Self {
            location: self.location + self.length,
            length: 0,
        }
    }
}

pub(super) trait Editor {
    fn origin(&self) -> isize;
    fn supports_revision(&self) -> bool;
    fn matches(&self, span: Span) -> bool;
    fn contains(&self, span: Span, expected: &str) -> bool;
    fn select(&self, span: Span) -> bool;
    fn insert(&self, text: &str) -> bool;
}

#[derive(Default)]
pub(super) struct Draft {
    written: String,
    final_only: bool,
    blocked: bool,
}

impl Draft {
    pub fn new(kind: &check::FieldKind) -> Self {
        // Search fields can send a query with each edit.
        Self {
            final_only: *kind == check::FieldKind::Search,
            ..Self::default()
        }
    }

    pub fn mode(&self) -> Insertion {
        if self.blocked {
            Insertion::Off
        } else if self.final_only {
            Insertion::Final
        } else {
            Insertion::Live
        }
    }

    pub fn preview(&mut self, field: &impl Editor, text: &str, active: impl Fn() -> bool) {
        if self.blocked
            || self.final_only
            || self.written == text
            || !check::safe(text)
            || !active()
        {
            return;
        }
        if self.written.is_empty() {
            if !field.matches(Span {
                location: field.origin(),
                length: 0,
            }) {
                self.blocked = true;
                return;
            }
            if !field.supports_revision() {
                self.final_only = true;
                return;
            }
        }
        if Span::owned(field.origin(), text).is_none() {
            self.final_only = true;
            return;
        }
        self.revise(field, text, &active);
    }

    pub fn finish(
        &mut self,
        field: &impl Editor,
        text: &str,
        active: impl Fn() -> bool,
    ) -> Outcome {
        let inserted = !self.blocked
            && check::safe(text)
            && active()
            && if self.written.is_empty() {
                let start = Span {
                    location: field.origin(),
                    length: 0,
                };
                field.matches(start) && active() && field.insert(text)
            } else {
                self.revise(field, text, &active)
            };
        Outcome {
            inserted,
            partial: !inserted && !self.written.is_empty(),
        }
    }

    pub fn cancel(&mut self, field: &impl Editor, active: impl Fn() -> bool) {
        if !self.blocked && !self.written.is_empty() && active() {
            self.revise(field, "", &active);
        }
    }

    fn confirmed(&self, field: &impl Editor, range: Span, selected: Span) -> bool {
        field.matches(selected)
            && (self.written.is_empty()
                || (field.contains(range, &self.written) && field.matches(selected)))
    }

    fn revise(&mut self, field: &impl Editor, text: &str, active: &impl Fn() -> bool) -> bool {
        let Some(next) = Span::owned(field.origin(), text) else {
            return false;
        };
        let Some(owned) = Span::owned(field.origin(), &self.written) else {
            return false;
        };
        if !self.confirmed(field, owned, owned.caret()) {
            self.blocked = true;
            return false;
        }
        if !active() {
            return false;
        }
        if text == self.written {
            return true;
        }
        let keep = if text.starts_with(&self.written) {
            self.written.len()
        } else {
            self.written
                .split_inclusive(' ')
                .zip(text.split_inclusive(' '))
                .take_while(|(old, new)| old == new)
                .map(|(word, _)| word.len())
                .sum()
        };
        let length = self.written[keep..].encode_utf16().count() as isize;
        let changed = Span {
            location: owned.caret().location - length,
            length,
        };
        if length > 0 {
            if !field.select(changed) || !self.confirmed(field, owned, changed) {
                self.blocked = true;
                return false;
            }
            if !active() {
                // A stop arrived after selection. Leave the confirmed draft at its prior caret.
                self.blocked = !field.select(owned.caret());
                return false;
            }
        }
        if !field.insert(&text[keep..]) {
            if length > 0 && self.confirmed(field, owned, changed) {
                field.select(owned.caret());
            }
            self.blocked = true;
            return false;
        }
        self.written = text.to_owned();
        self.blocked = !self.confirmed(field, next, next.caret());
        !self.blocked
    }
}

#[cfg(test)]
mod tests;
