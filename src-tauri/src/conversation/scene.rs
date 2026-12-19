use crate::openai::contains_credential;
use regex::Regex;
use serde::{Deserialize, Serialize};
use std::{collections::BTreeMap, sync::LazyLock};

const DESCRIPTION: &str = "Use a short description of the conversation.";
const LISTENER: &str = "Choose one person or role to speak with.";

#[derive(Deserialize, Serialize)]
#[serde(try_from = "BTreeMap<String, String>")]
pub struct Scene {
    pub(super) situation: String,
    pub(crate) listener: String,
}

// Require a named pair at the command boundary. A derived struct also accepts positional arrays.
impl TryFrom<BTreeMap<String, String>> for Scene {
    type Error = &'static str;

    fn try_from(mut fields: BTreeMap<String, String>) -> Result<Self, Self::Error> {
        let situation = fields.remove("situation").ok_or(DESCRIPTION)?;
        let listener = fields.remove("listener").ok_or(LISTENER)?;
        if !fields.is_empty() {
            return Err(DESCRIPTION);
        }
        Ok(Self {
            situation: situation.trim().into(),
            listener: listener.trim().into(),
        })
    }
}

// Reject clear lists and groups in the chosen role, never in the situation's background.
fn one_listener(text: &str) -> bool {
    static RULES: LazyLock<[Regex; 3]> = LazyLock::new(|| {
        let patterns: BTreeMap<String, Vec<String>> =
            serde_json::from_str(include_str!("../../../src/conversation/listener.json")).unwrap();
        ["group", "list", "role"].map(|key| Regex::new(&patterns[key].join("|")).unwrap())
    });
    static LETTER: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\p{L}").unwrap());
    if text.chars().count() > 120 || text.chars().any(char::is_control) || !LETTER.is_match(text) {
        return false;
    }
    let normalized = text
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase();
    let [group, list, role] = &*RULES;
    !group.is_match(&normalized) && (!list.is_match(&normalized) || role.is_match(&normalized))
}

impl Scene {
    pub(crate) fn validate(&self) -> Result<(), &'static str> {
        if contains_credential(&self.situation) || contains_credential(&self.listener) {
            return Err("Remove API keys from the scene before starting.");
        }
        if self.situation.is_empty()
            || self.situation.chars().count() > 600
            || self
                .situation
                .chars()
                .any(|c| c.is_control() && !matches!(c, '\n' | '\r' | '\t'))
        {
            return Err(DESCRIPTION);
        }
        if !one_listener(&self.listener) {
            return Err(LISTENER);
        }
        Ok(())
    }

    pub(super) fn description(&self) -> Result<String, &'static str> {
        self.validate()?;
        serde_json::to_string(self).map_err(|_| DESCRIPTION)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{Value, json};

    fn describe(fields: Value) -> Result<String, &'static str> {
        serde_json::from_value::<Scene>(fields)
            .unwrap()
            .description()
    }

    #[test]
    fn only_two_named_fields_can_define_a_scene() {
        for fields in [
            json!({"situation":"A deadline"}),
            json!({"listener":"A manager"}),
            json!({"situation":"A deadline","listener":"A manager","goal":"Ask for more time"}),
            json!({"situation":"A deadline","listener":"A manager","extra":true}),
            json!({"situation":"A deadline","listener":["A manager","A colleague"]}),
            json!(["A deadline", "A manager"]),
        ] {
            assert!(serde_json::from_value::<Scene>(fields).is_err());
        }
    }

    #[test]
    fn role_is_singular_even_when_others_appear_in_the_background() {
        let situation = "Our team changed the deadline.\nCan we ask for more time?";
        for listener in [
            "my team lead",
            "one person from my team",
            "my head of staff",
            "sales and marketing manager",
            "Mira",
            "head of sales and marketing",
            "مدير الفريق",
            "قائد الفريق",
            "السيد وائل",
            "زميلي وليد",
            "mon collègue",
            "mi hermana",
            "my R&D lead",
            "نور Mira",
        ] {
            let fields =
                json!({"situation":format!(" {situation} "), "listener":format!(" {listener} ")});
            let sent = describe(fields).unwrap();
            assert_eq!(
                serde_json::from_str::<Value>(&sent).unwrap(),
                json!({"situation":situation,"listener":listener})
            );
        }
    }

    #[test]
    fn reject_groups_self_and_malformed_roles() {
        for listener in [
            "",
            " ",
            "123",
            "...",
            "myself",
            "أنا",
            "My Team",
            "a panel",
            "the interviewers",
            "my manager and HR manager",
            "Alice and Jo",
            "Jo, Mira",
            "Jo / Mira",
            "Mira & Jo",
            "مريم وأحمد",
            "مديري وزميلي",
            "زميلي ومديري",
            "أحمد، هند",
            "فريقي",
            "فريق العمل",
            "mes amis",
            "Luc et Jean",
            "mi equipo",
            "José y Marta",
            "A\nB",
            "A\0B",
            &"a".repeat(121),
        ] {
            assert_eq!(
                describe(json!({"situation":"Meeting","listener":listener})),
                Err(LISTENER),
                "{listener}"
            );
        }
    }

    #[test]
    fn check_both_fields_before_building_instructions() {
        for situation in [" ", "a\0b", &"a".repeat(601)] {
            assert_eq!(
                describe(json!({"situation":situation, "listener":"A manager"})),
                Err(DESCRIPTION)
            );
        }
        for fields in [
            json!({"situation":"Use sk-fictional-key", "listener":"A manager"}),
            json!({"situation":"Meeting", "listener":"sk-fictional-key"}),
        ] {
            assert_eq!(
                describe(fields),
                Err("Remove API keys from the scene before starting.")
            );
        }
        assert!(describe(json!({"situation":"a".repeat(600), "listener":"ع".repeat(120)})).is_ok());
    }
}
