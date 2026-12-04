# UI Craft Steering — Bet on Yourself

fileMatch: public/**

Apply these rules whenever editing any file under `public/`.

## Palette

| Token | Value | Use |
|-------|-------|-----|
| Paper | `#FAF9F6` | Page background |
| Ink | `#1A1A18` | Body text, primary labels |
| Muted | `#6B6B63` | Secondary text, axis labels |
| Accent | `#2D6A4F` | CTAs, correct state, links |
| Warning | `#B45309` | Overconfident badge, caution |
| Surface | `#F0EFE9` | Card backgrounds, input fills |
| Border | `#D8D6CE` | Dividers, input borders |

Never introduce new colour values without steering approval. Dark mode inverts paper/ink only — accent, warning, and surface shift proportionally; do not hardcode dark-mode hex values inline.

## Typography

- Body: system-ui stack, `16px` base, `1.6` line-height.
- Headings: same stack, weight `600`, no decorative serifs.
- Monospace (scores, Brier values): `ui-monospace, 'SF Mono', Menlo, monospace`.
- Never use external web fonts — zero network round-trips for text rendering.

## Icons

All icons are inline SVG with:
- `stroke-width: 1.5px` (never `2px` or filled paths)
- `stroke: currentColor`
- `fill: none`
- `viewBox="0 0 24 24"` (Heroicons outline grid)

Do not use emoji as icons in the UI. Do not use icon fonts.

## Layout Principles

- **Single-column focus.** The game flow is linear: question → answer → bet → reveal. Never introduce a sidebar or multi-column layout for the core game loop.
- Max content width: `640px`, centered with `auto` margins.
- Card padding: `1.5rem`. Gap between stacked cards: `1rem`.
- No drop shadows heavier than `0 1px 3px rgba(0,0,0,0.08)`.
- No background gradients on content cards — flat `Surface` fill only.

## Interaction States

- Buttons: `Surface` background, `Border` border, `Ink` text at rest. `Accent` border + tinted background on hover/focus. No `outline: none` without a visible focus ring replacement.
- Confidence slider/buttons: step size `5%`. Show live payoff preview (best-case vs. worst-case Brier delta) as the player adjusts confidence.
- Keyboard shortcuts documented inline: `1`–`4` for answer choices, `Enter` to confirm, number keys for quick confidence steps.

## Copy Rules (UI strings)

- Use "bet" for the confidence input label, not "confidence level" or "certainty".
- Correct reveal: "Right" not "Correct ✓". Wrong reveal: "Wrong" not "Incorrect ✗".
- Brier score display: always show 3 decimal places (`0.040`, not `0.04`).
- Calibration archetype badges: render the exact label strings from `engine.py` — do not paraphrase.
- Avoid exclamation marks in result copy. The score speaks for itself.

## Calibration Curve SVG

- Render as inline SVG, not `<canvas>`.
- Axes: stated confidence (x) vs. actual hit rate (y), both `[0, 1]`.
- Perfect calibration diagonal: `stroke: Border`, `stroke-dasharray: 4 4`.
- Player curve: `stroke: Accent`, `stroke-width: 2px`, dots at each bin midpoint.
- Empty bins: render as open circles, not omitted.
- Label each axis; include a confidence gap readout below the chart (`mean confidence − accuracy`).
