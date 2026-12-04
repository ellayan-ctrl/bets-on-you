# Design — Calibration Web UI & Vercel Deployment

## Architecture Overview

```
Browser (public/)
    │  GET /            → public/index.html
    │  GET /app.js      → public/app.js
    │  POST /api/score  → api/index.py (Flask)
    │  POST /api/stats  ↗
    ▼
Vercel Edge
    │  vercel.json rewrite: /api/(.*) → /api/index?__path=$1
    ▼
api/index.py  (Flask + VercelPathMiddleware)
    │  imports core/* only
    ▼
core/  (pure Python, no HTTP)
    engine.py · questions.py · module.py · modules/* · pending.py · team.py
```

Round history is **client-side only** — stored in `localStorage` as a JSON array of `{qid, module, confidence, correct, brier}` objects. The `/api/stats` endpoint accepts this array and returns aggregated calibration data; it never writes to disk.

---

## Core Engine Upgrades

### Calibration Bins (`core/engine.py`)

Replace any gap-prone bin logic with a single BINS constant using contiguous half-open intervals:

```python
BINS = [
    (0.50, 0.60, "50%-59%"),
    (0.60, 0.70, "60%-69%"),
    (0.70, 0.80, "70%-79%"),
    (0.80, 0.90, "80%-89%"),
    (0.90, 1.001, "90%-99%"),  # 1.001 captures 0.99 without float gaps
]
```

`curve()` iterates BINS and uses `lo <= r["confidence"] < hi` — never `<=` on `hi` except the last bin.

### Fermi Shorthand Parser (`core/questions.py`)

`parse_numeric_guess(raw)` handles:
- Suffix multipliers: `k` → 1e3, `m` → 1e6, `b` → 1e9
- `%` suffix → strip and treat as plain number
- Leading `~`, `$`, `≈` → strip
- Commas and underscores as separators
- Returns `None` for unparseable input (never raises)

### Forecast Polarity (`api/index.py → POST /api/resolve`)

Two independent code paths in the same endpoint:

```
if "prediction" in payload:
    # Explicit polarity: prediction (yes/no) + confidence [0.50, 0.99]
    correct = (happened == pred_yes)
    score = brier(confidence, correct)
else:
    # Legacy: probability [0.01, 0.99] + happened
    score = brier(probability, happened)
```

The two paths use different confidence range validation (`0.50–0.99` vs `0.01–0.99`).

---

## Vercel WSGI Routing (`api/index.py`)

### Problem

Vercel's `@vercel/python` runtime rewrites all `/api/*` requests to `api/index.py` before Flask sees them. Depending on the runtime version, `PATH_INFO` can arrive as `/api/index`, `/api/index.py`, or the original path. Without correction, every endpoint returns 404.

### Solution: `VercelPathMiddleware`

A lightweight WSGI middleware wrapping `app.wsgi_app`. It mutates `environ["PATH_INFO"]` before Flask's router runs. Three resolution strategies, tried in order:

1. **`?__path=` query parameter** (primary — triggered by `vercel.json` rewrite rule `destination: "/api/index?__path=$1"`):
   - Condition: `PATH_INFO` is one of the known stub paths AND `__path=` is in `QUERY_STRING`.
   - Action: extract the `__path` value, prepend `/api/` if not already present, remove `__path` from `QUERY_STRING`.

2. **Raw URI headers** (fallback for runtimes that set `PATH_INFO` to `/api/index.py` but preserve the original path elsewhere):
   - Check `HTTP_X_VERCEL_ORIGINAL_PATH`, then `REQUEST_URI`, then `RAW_URI`.
   - Use if the value starts with `/api/` and is not one of the stub paths.

3. **Prefix-stripping** (dev convenience and older Vercel behaviour):
   - If `PATH_INFO` is e.g. `/question`, check if the first segment is a known API subpath.
   - Rewrite to `/api/question`.

### `vercel.json`

```json
{
  "functions": { "api/index.py": { "includeFiles": "core/**" } },
  "rewrites": [{ "source": "/api/(.*)", "destination": "/api/index?__path=$1" }]
}
```

`includeFiles` bundles `core/` into the Lambda. Without it, `import core` fails at cold start.

---

## Web UI Architecture (`public/`)

### State Machine

The SPA runs a simple linear state machine in `app.js`:

```
idle → loading → answering → betting → revealing → [next round | stats]
```

State is a plain JS object. Each transition calls `render()` which diffs nothing — it replaces `innerHTML` of the main container. This avoids a framework dependency while keeping logic readable.

### localStorage Schema

```js
{
  "boy_rounds": [
    { "qid": "trivia-000", "module": "trivia", "confidence": 0.8,
      "correct": true, "brier": 0.04, "ts": 1700000000 }
  ],
  "boy_pending": [
    { "qid": "forecasting-002", "prompt": "...", "prediction": "yes",
      "confidence": 0.75, "resolve_by": "2025-01-01", "ts": 1700000000 }
  ]
}
```

### Calibration Curve Rendering

The curve SVG is generated client-side by `renderCurve(stats)` using the `curve` array returned by `/api/stats`. Coordinates are mapped linearly: `x = stated * svgWidth`, `y = (1 - actual) * svgHeight`. Empty bins (where `actual === null`) render as open circles at the bin midpoint on the diagonal.

### Team Mode UI Flow

**Same-Screen**: players pass the device. The UI collects each player's answer and hidden bet in turn, displays a "lock in" confirmation per player, then reveals all scores simultaneously after the last player.

**Invite Link**: the host creates a challenge via `POST /api/team/challenge`. The returned `code` is embedded in a URL (`?challenge=CODE&module=mixed&rounds=5`). Anyone opening the link gets the same deterministic deck and can submit via `POST /api/team/challenge/submit`, receiving a `share_token` to paste into the host's room for verification via `POST /api/team/challenge/import`.

---

## `/api/stats` Endpoint Design

Accepts a client-side rounds array, instantiates a `CalibrationTracker`, and returns `tracker.summary()`. Caps at 1,000 rounds and silently skips malformed entries (missing confidence, out-of-range values). Returns a stable JSON shape regardless of round count so the client can render a curve even with zero rounds.
