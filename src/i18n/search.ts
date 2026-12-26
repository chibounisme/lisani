function normalizeSearch(text: string) {
  return text
    .normalize("NFD")
    .toLowerCase()
    .replace(/[\p{M}\u0640]/gu, "")
    .trim();
}

export function matches(query: string) {
  const terms = normalizeSearch(query).split(/\s+/).filter(Boolean);
  return (source: string) => {
    const text = normalizeSearch(source);
    return terms.every((term) => text.includes(term));
  };
}
