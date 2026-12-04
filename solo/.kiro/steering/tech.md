# Tech Steering — Bet on Yourself

Always include this file in every session.

## Stack

- **Backend**: Python 3.9, Flask (local dev + Vercel serverless via `@vercel/python`)
- **Frontend**: Vanilla JS, single HTML file (`public/index.html`), `public/styles.css`, `public/app.js`
- **Testing**: Python `unittest` only — no pytest, no JS test runner
- **Deployment**: Vercel — `vercel.json` rewrites all `/api/*` traffic to `api/index.py`

## Vercel Serverless Constraints

The runtime is stateless. Every request arrives in a cold or warm Lambda:

- **No persistent database.** Use `/tmp` for warm-instance caching (room leaderboards). Never assume state survives across requests.
- **No session cookies or server-side session stores.** Client carries all round history in browser `localStorage`.
- **`includeFiles: "core/**"`** in `vercel.json` bundles the shared engine. Never import from outside `core/` and `api/` in `api/index.py`.
- Vercel can rewrite `PATH_INFO` to `/api/index` or `/api/index.py` instead of the original endpoint path. The `VercelPathMiddleware` WSGI wrapper handles all rewrite variants:
  1. Explicit `?__path=$1` from `vercel.json` → extract from query string.
  2. Raw `REQUEST_URI` / `HTTP_X_VERCEL_ORIGINAL_PATH` fallback.
  3. Prefix-stripped paths (`/question` → `/api/question`).

## Vercel Rewrite Rule

```json
{ "source": "/api/(.*)", "destination": "/api/index?__path=$1" }
```

When adding new API endpoints, verify that `VercelPathMiddleware` will correctly route them before deploying. Add a regression test to `tests/test_all.py` covering the `__path` rewrite, the `REQUEST_URI` fallback, and the prefix-stripped variant.

## Verification Commands

```bash
# Full test suite (always run before committing)
.venv/bin/python -m unittest discover -s tests -v

# Syntax check frontend JS
node --check public/app.js

# Validate vercel.json schema
npx vercel --version
cat vercel.json | python -c "import sys, json; json.load(sys.stdin); print('valid')"

# Local web server
python app.py
```

## Dependencies

`requirements.txt` contains only `flask`. Do not add external dependencies without explicit confirmation. Specifically:
- No Redis, Postgres, or any network database.
- No `numpy`, `scipy`, or `pandas` — all statistics are hand-computed (`statistics` stdlib only).
- No authentication libraries — HMAC-SHA256 (`hmac` stdlib) is sufficient for result tokens.
