export function Language({
  english,
  change,
}: {
  english: boolean;
  change: (english: boolean) => void;
}) {
  return (
    <label className="setting">
      <span>
        Speaking language
        {!english && (
          <span className="sub" id="language-hint">
            Replay and timing work in any language. Prompts stay in English.
          </span>
        )}
      </span>
      <select
        aria-label="Speaking language"
        aria-describedby={english ? undefined : "language-hint"}
        value={english ? "en" : "any"}
        onChange={(event) => change(event.target.value === "en")}
      >
        <option value="en">English</option>
        <option value="any">Any language</option>
      </select>
    </label>
  );
}
