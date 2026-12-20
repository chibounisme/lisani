# Lisani design system

Start with [Today](src/shell/Today.tsx). A speaker sees the Lisani mark, one question, a writing surface and a clear action. Keep that order when the content changes. A list can take the place of the composer and a short title can take the place of the question.

## Before changing the UI

Compare the affected screen with Today at the same window size and text setting. Follow the shared implementation for exact values. Keep intentional differences, such as the fixed recording controls, with the task they support.

| To change | Start here | Check the result |
| --- | --- | --- |
| Type, color, spacing or rounding | [Theme](src/styles/theme.css) and [base styles](src/styles/base.css) | Check both themes at normal and enlarged font sizes on Today and on the affected page. |
| Page structure | [Shell](src/shell/App.tsx), [layout](src/styles/layout.css) and [Today styles](src/styles/home.css) | The mark, title and panel share one center. The sidebar stays still when a scrollbar appears. |
| A recurring control | [Shared components](src/ui), [buttons](src/styles/controls.css) and [fields](src/styles/forms.css) | Compare focus, hover, selected, disabled and error states wherever the control appears. |
| Navigation | [Page changes](src/ui/changeView.ts) and [motion](src/styles/transition.css) | Check the forward and return paths by mouse and keyboard. |

Keep feature-specific layout in its own stylesheet. If two screens need the same control, share the component in `src/ui`. Change a shared value at its source so larger text, dark mode and accessibility preferences continue to work together.

## Build a page

After setup, the [shell](src/shell/App.tsx) supplies navigation, the scroll region and the centered `.page` column. Use [PageHeader](src/ui/PageHeader.tsx) once. Put the content in one `.surface` and group related choices with dividers. Put secondary destinations in a `.shortcuts-row` below it.

Keep page and section headings free of buttons. Group actions below the content they affect, with **Cancel** beside the primary action. Show at most one **Cancel** button per screen. Opening the key removal prompt stops any voice test and hides the conversation actions until the prompt closes.

Omit instructions that repeat a label or the available actions. Show empty states without unavailable filters.

During setup, put fields directly on the background. Use plain text buttons in the theme’s ink color. Ask only for a name on the profile step. On the [OpenAI step](src/onboarding/KeySetup.tsx), show the masked field or saved key status, what goes to OpenAI and the **Get an API key** link. **Continue** goes straight to the microphone after the key is saved or restored. Keep setup free of paid actions.

Show window errors in [Notices](src/ui/Notices.tsx) so the page heading stays in place.

```tsx
<PageHeader title={pages.progress} />
<div className="surface row-list">
  <RunOverview entries={entries} onSelect={openEntry} />
</div>
```

See [Progress](src/progress/Progress.tsx) for keyboard focus and scroll restoration.

| Screen | What stays consistent | What changes with the task |
| --- | --- | --- |
| Today and offline | Centered mark, display heading and primary action | Show one growing text box above **Review scene**. Keep the draft when the speaker leaves the page. The offline page offers Quick breath. |
| First launch | Keep **English** and **العربية** at the top of [Welcome](src/onboarding/Welcome.tsx) and later steps, on the right in English and left in Arabic. Underline the selected language. | Keep the mark and question in the same grid with space between them. Leave room for wrapped headings. **Back** and Esc on the key and microphone screens move one step toward the profile. Offer **Finish setup** once the input is ready. |
| Scene review | Use the same writing field as Today | Ask for one conversation partner. Keep editing local until **Start conversation**. Show **Set up AI partner** only when OpenAI needs setup. |
| Progress | Keep totals above the newest saved runs, with consistent dividers and chevrons | Show which details were saved. Distinguish missing values from zero, preserve position on return and offer a new rehearsal in the empty state. |
| Usage | Keep the filters and totals in one surface. | Use a segmented date range and tabular numbers. Offer a filter for multiple models and compare models only when multiple models are visible. |
| Settings | One surface under the page title | Keep section choices above the fields. Align labels with controls. Place **About Lisani** in the footer below every section,. |
| Rehearsal and Review | Use `<PageHeader step … />` to focus and announce a new step. Keep the composer or review in the same column. | Keep the question and meter together. Use a solid background in the selected theme. Center one row below the input selector. Keep the icon order fixed from left to right in both languages (settings, camera where supported, microphone, phone). Disable unavailable actions in place. Use one red phone for **Hang up**, including during a reply and after a failure. Show transcript and replayable checkpoints in Review. |
| Quick breath | Open the same full-page guide from Today or the tray | Center the four-second countdown and keep the corner close button available. Have the wave ready when the first inhale starts. Show the clock, Pause and Stop immediately. Match the bottom controls to the call controls. |

Start each call with the camera off. In **Natural conversation**, use the microphone to mute or unmute. GPT-Live handles pauses, so omit a silence countdown and a send button. In manual modes, replace the microphone with the **Send reply** paper plane in the same 44px target while recording.

## Layout and type

[Theme tokens](src/styles/theme.css) define the values. [Layout](src/styles/layout.css) defines how the pieces fit. Use Tailwind spacing in multiples of 4px. Keep the rhythm independent of the root text size.

- Use 4px for closely related details, 8px between controls, 12px between a row icon and its label, 16–20px inside a surface and 24px between a heading and its surface.
- Use `min-h-control` for regular buttons, `min-h-action` for prominent actions and `min-h-row` for list rows. Let labels wrap and rows grow. Use logical padding and margins so the leading edge follows the window direction.
- The column is at most 624px wide with 32px side gutters. Let [WindowDrag](src/ui/WindowDrag.tsx) reserve space for the system window controls. Keep actions in the page. Below 691px in height, tighten rows and heading gaps. Let long content scroll vertically.
- Use `rounded-small` for quiet controls, `rounded-control` for fields, `rounded-panel` for grouped choices and `rounded-surface` for the composer and page panels. Use the shared shadow once per surface.

Use the system font with a 14px root. In layout tests, increase the root to 17px to check wrapping. The display and prompt sizes combine viewport width with rem units.

| Tailwind role | Use |
| --- | --- |
| `text-display` | Main page title and breathing cue |
| `text-prompt` | Spoken prompt and compact heading |
| `text-page` | Base heading size outside a display header |
| `text-section` | Section and dialog heading |
| `text-reading` | Speaker text, captions and transcripts |
| `text-body` | Primary row label, regular copy and prominent action |
| `text-control` | Standard control, tab or select |
| `text-caption` | Hint, date, timer and secondary row detail |

Use `font-medium` for labels. Keep long text at body weight. Use tabular numbers for running time and measurements. Follow [language and direction](docs/engineering.md#language-and-direction) for mixed scripts, mirrored navigation and left-to-right playback.

Keep natural spacing between joined Arabic letters and allow room for marks above and below the baseline. Isolate saved partner names with bidirectional controls or `<bdi>` and let long names wrap.

## Color and motion

Use semantic names from the [light and dark palettes](src/styles/theme.css). Tailwind utilities and CSS read the same variables. For example, `text-ink` uses `var(--color-ink)`.

| Role | Light | Dark | Use |
| --- | --- | --- | --- |
| `ink` | Navy | Ivory | Titles, answers and important values |
| `muted` and `faint` | Slate | Pale blue | Supporting text and placeholders |
| `accent` | Blue | Gold | Interactive text, focus, selected controls |
| `strong` and `on-action` | Navy and ivory | Gold and navy | Primary fill and its foreground |
| `surface`, `glass-fill`, `subtle` | White and soft blue | Deep blue | Opaque overlays, translucent panels and inset content |
| `line` and `edge` | Blue-gray | Pale blue | Separators and stronger input boundaries |
| `hover` and `tint` | Cool blue | Lighter navy | Hover and selection |
| `danger` | Crimson | Pink | Errors, clipping and destructive actions |

[Appearance](src/ui/useAppearance.ts) resolves System, Light and Dark to `data-theme`. Preserve the [contrast and transparency rules](src/styles/material.css). Pair a state color with text, an icon or a visible selection indicator.

On [Welcome](src/styles/onboarding.css), reveal the logo from the gold star, then bring in the title, subtitle and **Get started**. With reduced motion, show the complete screen immediately.

The [background waves](src/shell/Waves.tsx) move on Welcome, the microphone step and Today. Keep them still and quieter behind lists. With reduced motion, keep them still everywhere. Hide them when increased contrast or forced colors are active.

In [Quick breath](src/breath/BreathWave.tsx), trace a ring around the countdown from the top down both sides. In the last 320ms of the countdown, [unfurl the ring](src/breath/unfold.ts) into the crest of the wave. Show the first count at full opacity as the wave starts to rise. With reduced motion, switch from a still ring to a still wave.

## Move between pages

Use [changeView](src/ui/changeView.ts) for one navigation, including its return path. It commits the React update inside the browser’s [View Transitions API](https://developer.mozilla.org/en-US/docs/Web/API/Document/startViewTransition). Pass a second function to restore focus or scroll after the new content mounts.

```tsx
changeView(() => show(null), restoreOpener);
```

- The [transition styles](src/styles/transition.css) name the logo, waves, page and session. Render only one visible element per name. Keep the sidebar outside the snapshots so it remains visible and interactive while the logo moves to its new position.
- Fade the outgoing page over 100ms. Bring the next page in over 200ms with 8px of travel. Navigation stays available during the animation. A second choice can interrupt the first.
- Keep clock ticks, audio capture and streaming updates independent of animation timing. When motion is reduced or the API is unavailable, change the view immediately and restore focus the same way.

For tabs within a page, update the selection directly. The [shared tab indicator](src/styles/layout.css) follows the pressed button, even when labels wrap. Slide the pill in [Settings](src/styles/settings.css) and the underline in Review. Keep the heading and tab labels still. Reserve space for the usual Settings fields and let expanded controls grow the panel. With reduced motion or without CSS anchor positioning, show the selection immediately.

## Choose a component

- [ListRow](src/ui/ListRow.tsx) is one button with a title, optional detail, icon and status indicators. Keep nested actions outside the button.
- [NewRehearsal](src/ui/NewRehearsal.tsx) opens the same Today draft from empty Progress. Use [the button styles](src/styles/controls.css) on native buttons. Use `primary prominent` for the main task, `primary` for a local confirmation, `secondary` for an alternative, `quiet` or `link` for a lighter action and `primary danger` for a destructive confirmation.
- [SegmentedControl](src/ui/SegmentedControl.tsx) shows a short set of choices. Use a labeled native select for longer lists and a switch for an independent preference. Use [field styles](src/styles/forms.css) with real labels. Keep the choice visible in forced colors.
- [SetupPanel](src/conversation/SetupPanel.tsx) expands choices in the current screen. Keep confirmations beside the action. Reserve [Dialog](src/ui/Dialog.tsx) for hanging up or quitting during a practice. Focus **Cancel** when confirming **Hang up**. Escape should cancel the innermost task and leave focus on the opener.
- Use [Lucide](https://lucide.dev/guide/packages/lucide-react) for interface icons. Use [IconButton](src/ui/IconButton.tsx) for familiar actions. Its label names the control and supplies the default tooltip. Keep text for choices whose consequences a symbol cannot convey. Mirror directional navigation icons and keep the [Lisani mark](src/ui/AppLogo.tsx) upright.

## Tailwind and browser support

React renders the app in one Tauri window. [Vite](vite.config.ts) builds Tailwind 4 through the [official plugin](https://tailwindcss.com/docs/installation/using-vite). [The CSS entry point](src/styles.css) imports the theme, [desktop base rules](src/styles/base.css), components and utilities in that order. The app supplies its own reset to preserve native form, dialog and focus behavior. See [Tailwind’s separate imports](https://tailwindcss.com/docs/preflight#disabling-preflight).

Use complete class names in React so Tailwind can find them. Put reusable component rules in `src/styles` and import them through `src/styles.css` with `layer(components)`. Change shared values in `@theme` and put dark overrides beside the light palette. Keep one-off layout utilities in the component that uses them.

The [Browserslist queries](package.json) select the latest released Safari, Chrome and Edge in the locked browser data. Run `npx --no-install browserslist` to print the resolved versions. [Vite](https://vite.dev/config/build-options.html#build-csstarget) uses these targets for JavaScript and CSS. Keep the [system webview](https://v2.tauri.app/reference/webview-versions/) current and refresh the browser data when updating the toolchain. Playwright uses its own WebKit and Chromium builds.

## Verify a change

After [local setup](CONTRIBUTING.md#start-the-app), run the shared checks from the repository root. Give each concurrent [Playwright run](docs/testing.md#run-playwright-in-parallel) its own output directory.

```sh
npm run lint
npm run build
npm run e2e -- --output=.local/playwright/design-review \
  tests/design.spec.ts tests/material.spec.ts tests/transitions.spec.ts \
  tests/direction.spec.ts tests/accessibility.spec.ts \
  tests/language.spec.ts tests/languageLayout.spec.ts \
  tests/arabicConversation.spec.ts tests/arabicReview.spec.ts
```

Check first launch, Today, scene review, Quick breath, Progress, Usage and Settings at 1136 × 782 and 760 × 580. Try both themes, larger text, mixed scripts, reduced motion and increased contrast. Tab to a control, activate it and cancel. The next action should stay visible and focus should return to a useful control.

The [appearance test](tests/material.spec.ts) walks the sidebar and compares each page with Today’s composer in both themes. It checks the centered heading, panel position, width, fill, radius and shadow. When adding a page, cover its [heading and rows](tests/design.spec.ts), [navigation](tests/transitions.spec.ts) and an empty or unavailable state. For a shared change, update this guide and the relevant test together. Use fictional scenes and simulated audio for screenshots.
