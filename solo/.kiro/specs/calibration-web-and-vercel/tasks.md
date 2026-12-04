# Tasks — Calibration Web UI & Vercel Deployment

## Task Checklist

### Phase 1: Core Engine

- [x] **T1.1** Replace bin logic in `core/engine.py` with the five contiguous BINS constant; verify no confidence value falls outside a bin (including `0.5995`, `0.60`, `0.8999`, `0.99`).
- [x] **T1.2** Implement `parse_numeric_guess()` in `core/questions.py` supporting `k/m/b` suffixes, `%`, leading `~/$`, commas, and underscores.
- [x] **T1.3** Add `EstimationQuestion.accepted_bounds()` returning `(truth - tol*|truth|, truth + tol*|truth|)` and update `reference_answer()` to show the accepted range.
- [x] **T1.4** Implement `ForecastQuestion` with `resolve_by`, `known_outcome`, and a `check()` that raises `RuntimeError` (forecasts are resolved by the player, not the engine).
- [x] **T1.5** Add `CalibrationTracker.calibration_error` (ECE) and `CalibrationTracker.by_module()` to `core/engine.py`.
- [x] **T1.6** Export all public symbols from `core/__init__.py`.

### Phase 2: HTTP API

- [x] **T2.1** Implement `VercelPathMiddleware` in `api/index.py` with all three resolution strategies; write four regression tests covering `__path=`, `REQUEST_URI`, prefix-strip, and nested subpath.
- [x] **T2.2** Implement `GET /api/question` with `?module=` and `?exclude=` params; assert `answer_index` and `truth` are absent from the response in tests.
- [x] **T2.3** Implement `POST /api/score` for instant modules; validate confidence `[0.50, 0.99]`; return `correct`, `brier`, `explanation`, `reference_answer`, `formatted_answer`.
- [x] **T2.4** Implement `POST /api/resolve` with both legacy (probability + happened) and explicit-polarity (prediction + confidence) modes; test both paths in `test_all.py`.
- [x] **T2.5** Implement `POST /api/stats` accepting a client-side `rounds` array and returning `CalibrationTracker.summary()`.
- [x] **T2.6** Verify `vercel.json` schema: `functions.api/index.py.includeFiles = "core/**"` and rewrite rule pointing to `?__path=$1`.

### Phase 3: Web UI

- [x] **T3.1** Build `public/index.html` with paper background `#FAF9F6`, single-column layout, max-width `640px`, and inline SVG icons at `stroke-width: 1.5px`.
- [x] **T3.2** Implement linear state machine in `public/app.js`: `idle → loading → answering → betting → revealing → [next | stats]`.
- [x] **T3.3** Add keyboard shortcuts: `1`–`4` for answer choices, `Enter` to confirm, digit keys for quick confidence steps.
- [x] **T3.4** Add live payoff preview showing best-case and worst-case Brier delta as the confidence value changes.
- [x] **T3.5** Implement client-side `localStorage` persistence for `boy_rounds` and `boy_pending` arrays.
- [x] **T3.6** Render the calibration curve as inline SVG with perfect-calibration diagonal, player curve, open circles for empty bins, and a confidence gap readout.
- [x] **T3.7** Add dark mode toggle that swaps paper/ink CSS variables without hardcoding hex values in JS.
- [x] **T3.8** Build the Forecasting UI: record prediction (Yes/No) + confidence, store in `boy_pending`, resolve via `/api/resolve` once the player reports the outcome.

### Phase 4: Quality & Deployment

- [x] **T4.1** Write `CoreEngineTests` covering Brier math, Fermi parsing, bin gap regression, and history persistence.
- [x] **T4.2** Write `ApiTests` covering all endpoints, ground-truth safety, Vercel rewrite variants, and both forecast resolve modes.
- [x] **T4.3** Confirm `node --check public/app.js` exits 0.
- [x] **T4.4** Confirm `vercel.json` is valid JSON and matches the schema.
- [x] **T4.5** Deploy to Vercel via GitHub integration; smoke-test `/api/health`, `/api/question?module=mixed`, and `POST /api/score` on the production URL.
