const en = {
  goal: { yes: "Goal met", partly: "Partly met", no: "Goal not met" },
  clarity: { yes: "Clear", partly: "Partly clear", no: "Unclear" },
  relevance: { yes: "On topic", partly: "Partly on topic", no: "Off topic" },
};

const ar: typeof en = {
  goal: { yes: "تحقّق الهدف", partly: "تحقّق جزئيًا", no: "لم يتحقّق الهدف" },
  clarity: { yes: "واضح", partly: "واضح جزئيًا", no: "غير واضح" },
  relevance: { yes: "مرتبط بالموضوع", partly: "مرتبط جزئيًا بالموضوع", no: "خارج الموضوع" },
};

export const outcomes = { en, ar };
