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
        <span className="sub" id="language-hint">
          {english
            ? "The English model provides live captions and transcripts for follow-up questions."
            : "Replay, speech timing and volume work in any language. Prompts stay in English."}
        </span>
      </span>
      <select
        aria-label="Speaking language"
        aria-describedby="language-hint"
        value={english ? "en" : "any"}
        onChange={(event) => change(event.target.value === "en")}
      >
        <option value="en">English</option>
        <option value="any">Any language</option>
      </select>
    </label>
  );
}
