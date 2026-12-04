# Requirements — Calibration Web UI & Vercel Deployment

## Background

The original *Bet on Yourself* was a terminal-only CLI trainer. This spec covers the work to lift it into a deployable web application: upgrading the core engine, building the light-paper web UI, and wiring it to Vercel's stateless Python serverless runtime.

---

## Functional Requirements

### FR-1 Confidence Range Enforcement
**WHEN** a player submits a confidence value,
**THE SYSTEM SHALL** reject any value outside `[0.50, 0.99]` with an HTTP 400 and a plain-English error message.

Rationale: values below 0.50 would let players bet against their own answer; values of exactly 1.0 cause arithmetic edge cases in Brier scoring.

---

### FR-2 Contiguous Calibration Bins
**THE SYSTEM SHALL** partition confidence values into exactly five contiguous half-open bins with no gaps:

| Bin | Range |
|-----|-------|
| 50%-59% | [0.50, 0.60) |
| 60%-69% | [0.60, 0.70) |
| 70%-79% | [0.70, 0.80) |
| 80%-89% | [0.80, 0.90) |
| 90%-99% | [0.90, 1.001) |

**WHEN** the calibration curve is computed,
**THE SYSTEM SHALL** place every recorded confidence value into exactly one bin (including boundary values like `0.5995` and `0.60`).

---

### FR-3 Fermi Shorthand Parsing
**WHEN** a player submits an estimation answer,
**THE SYSTEM SHALL** accept numeric shorthand: `k` (×1,000), `m` (×1,000,000), `b` (×1,000,000,000), `%` (plain number), commas as separators, and leading `~`/`$`/`≈` symbols.

Examples: `100k` → 100,000 · `71%` → 71 · `2.3m` → 2,300,000 · `10,935` → 10,935.

---

### FR-4 Forecast Polarity
**WHEN** a forecast round is submitted via `POST /api/resolve`,
**THE SYSTEM SHALL** support two modes:
1. **Legacy mode** (`probability` float + `happened` bool): `correct = happened if probability >= 0.5 else not happened`.
2. **Explicit polarity mode** (`prediction: "yes"|"no"` + `confidence` float): `correct = (happened == prediction_yes)`.

**THE SYSTEM SHALL NOT** infer which outcome the player predicted from the probability value alone in explicit-polarity mode.

---

### FR-5 Ground Truth Safety
**WHEN** the `/api/question` endpoint returns a question payload,
**THE SYSTEM SHALL NOT** include `answer_index`, `truth`, or `known_outcome` in the response.

---

### FR-6 Module Coverage
**THE SYSTEM SHALL** expose four modules via `GET /api/modules`: `trivia`, `estimation`, `diagnosis`, `forecasting`.

**THE SYSTEM SHALL** support a `mixed` mode in `GET /api/question?module=mixed` that draws uniformly from `trivia`, `estimation`, and `diagnosis` (excluding `forecasting`, which cannot be scored immediately).

---

### FR-7 Light-Paper Web UI
**THE SYSTEM SHALL** serve a single-page web application from `public/` with:
- Paper background `#FAF9F6`, ink text `#1A1A18`.
- Keyboard shortcuts: `1`–`4` for answer choices, `Enter` to confirm, digit keys for quick confidence steps.
- Live payoff preview showing best-case and worst-case Brier delta as the player adjusts confidence.
- An SVG calibration curve plotting stated confidence vs. actual hit rate across all five bins.
- A dark mode toggle that inverts the paper/ink palette.

---

### FR-8 Vercel WSGI Path Routing
**WHEN** the Flask app is deployed on Vercel and receives a request with `PATH_INFO` set to `/api/index` or `/api/index.py` (due to the `vercel.json` rewrite),
**THE SYSTEM SHALL** correctly resolve the original endpoint path using `VercelPathMiddleware` via at least three strategies:
1. `?__path=` query parameter from the `vercel.json` rewrite rule.
2. `HTTP_X_VERCEL_ORIGINAL_PATH` or `REQUEST_URI` environment headers.
3. Prefix-stripping for paths like `/question` → `/api/question`.

---

### FR-9 Stats Aggregation Endpoint
**WHEN** a client posts a `rounds` array to `POST /api/stats`,
**THE SYSTEM SHALL** return a full `CalibrationTracker.summary()` including mean Brier, accuracy, mean confidence, overconfidence, ECE, archetype label, calibration curve, and per-module breakdown.

---

## Non-Functional Requirements

### NFR-1 Zero External Dependencies
The deployed application must run with only `flask` in `requirements.txt`. No numpy, pandas, Redis, or Postgres.

### NFR-2 No Ground Truth in Transit
API responses to the browser must never expose correct answers before the player submits their answer. Automated tests must assert this for every question type.

### NFR-3 Test Coverage
Every scoring formula, parser, bin boundary, and Vercel path rewrite variant must have a corresponding assertion in `tests/test_all.py`.
