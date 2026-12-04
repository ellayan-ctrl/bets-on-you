# Product Steering — Bet on Yourself

Always include this file in every session.

## Core Mechanic

**Bet on Yourself** is a calibration trainer. Players answer a question, then bet their confidence — a number from **50% to 99%** — that their answer is correct. The score is the **Brier score**: `(confidence - outcome)²`, where outcome is `1.0` if correct and `0.0` if wrong.

- Lower Brier score = better calibration.
- Saying `50%` on everything scores `0.250` regardless of accuracy. That is the **coin-flip baseline**.
- Betting above your actual knowledge inflates your score. Hedging below it also inflates your score.
- The only path to a lower score is accurate self-knowledge: bet high when you know it, hedge honestly when you don't.

## Confidence Range

Confidence is always clamped to `[0.50, 0.99]` (floats). Values outside this range are rejected with a clear error.

- `0.50` represents genuine uncertainty (coin-flip).
- `0.99` is the maximum allowed confidence — not `1.0`, to prevent arithmetic anomalies.
- Never allow players to bet *against* their own answer (values below `0.50` would imply the opposite answer is more likely).

## Calibration Bins

Confidence values are partitioned into five **contiguous half-open bins**:

```
[0.50, 0.60)  → "50%-59%"
[0.60, 0.70)  → "60%-69%"
[0.70, 0.80)  → "70%-79%"
[0.80, 0.90)  → "80%-89%"
[0.90, 1.001) → "90%-99%"
```

The final bin's upper bound is `1.001` (not `1.0`) to capture `0.99` without floating-point edge cases. No boundary value should fall through the gaps.

## Domain Modules

The app supports four question types behind a shared interface:

| Module | Mechanic | Answer Format |
|--------|----------|---------------|
| `trivia` | Multiple choice, 4 options | Integer 0–3 (zero-indexed) |
| `estimation` | Numeric range: is the true value inside the player's error bar? | Fermi shorthand (`100k`, `71%`, `2.3m`) or plain number |
| `diagnosis` | Multiple choice 4 options, clinical/causal framing | Integer 0–3 |
| `forecasting` | Deferred outcome: player records a Yes/No prediction + confidence, resolved later | Explicit `yes`/`no` polarity + float confidence |

A `mixed` mode draws uniformly from all instant modules (trivia, estimation, diagnosis). Forecasting questions are excluded from `mixed` and team modes because they cannot be scored immediately.

## Forecasting Polarity

Forecast questions **must** store an explicit `prediction` field (`yes` or `no`). "What probability do you assign?" is ambiguous — the system must know which outcome the player is predicting.

- When resolving: `correct = (happened == prediction_yes)`.
- Never infer polarity from the probability value alone.

## Copy Tone

- Plain, direct, slightly dry. No motivational puffery.
- Describe calibration with the existing archetype labels: *Sharp & calibrated*, *Well calibrated*, *Tends overconfident*, *Tends cautious*, *Near baseline*, *Warming up*.
- Use "bet" not "confidence level" in player-facing copy. Use "Brier score" not "score" when precision matters.
- Metric labels: "mean Brier", "accuracy", "confidence gap", "ECE".
