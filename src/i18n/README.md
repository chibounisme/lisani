# Translating Lisani

Edit the UTF-8 JSON files in `locales/en` and `locales/ar`. Each feature has the same keys in both folders. The app bundles these resources for offline use. Menus, tray items and key prompts use `native.json`. macOS permission text lives in `src-tauri/resources/{en,ar}.lproj/InfoPlist.strings`.

## Adding a message

1. Pick the feature file and add the same stable key in both languages. Translate the full sentence. Keep visible text, placeholders, tooltips and accessible labels together.
2. For a fixed label, read the property from the feature’s catalog. For a sentence with values, use [ICU MessageFormat](https://formatjs.github.io/docs/core-concepts/icu-syntax/) and call `message(language, template, values)` in its typed adapter. Pass numbers into plurals directly. Arabic uses zero, one, two, few, many and other. Use `formats` for local dates, playback times and prices.
3. Import JSON with `with { type: "json" }` so Vite and the test runner can both load it. Keep the user’s text, quotes, names and model output in their original language. Supply them as values and never use them as templates.
4. Run `npm run check:i18n` and `npm run typecheck`. Run `npm test` and `npm run e2e -- tests/i18n` for the adapters and both interface directions. The localization check also runs during lint.

Use logical CSS properties, `fieldDirection(value)` on editable text and `<bdi>` for mixed-language content. In plain text attributes, surround a name of unknown direction with `\u2068` and `\u2069`. Use `\u2066` and `\u2069` around known left-to-right values within Arabic. Keep the existing 0–9 numbering system.

Store an error code until render. Rust returns `error.<key>` for a message from `errors.json`. In TypeScript use `errorCode` for new failures and `errorValue` for caught errors. Render through `useI18n().explain`. Review state codes and model instructions are internal. The original scenario data, product names and physical keyboard shortcuts are shared across languages.

## Adding an interface language

Add a matching locale folder and register the new language, direction, number locale and adapters in `languages.ts`, `translate.ts` and the feature catalogs. Update the Rust language selection and label loader, platform permission resources, packaging and tests together. Unknown stored language settings default to English.
