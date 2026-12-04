# How Kiro Was Used in *Bet on Yourself*

## Overview

**Bet on Yourself** started from a simple premise: most quiz apps reward lucky guesses equally with deep knowledge, whereas calibration training measures whether your confidence (`50–99%`) matches your actual accuracy via the **Brier score**.

Kiro was used to plan, architect, debug, and refine the project from a local CLI script into a deployable Vercel web application with both Solo and Team modes — while keeping a single pure-Python domain engine. All Kiro configuration artifacts are committed at the root under [`/.kiro/`](.kiro/).

---

## `/.kiro` Directory Breakdown

| Path | Role |
|---|---|
| `.kiro/steering/product.md` | Always-included product invariants: Brier math in `[0.50, 0.99]`, forecast polarity, and plain-spoken copy |
| `.kiro/steering/tech.md` | Always-included stack & Vercel stateless serverless rules + verification commands |
| `.kiro/steering/structure.md` | Always-included boundary keeping `core/` independent of Flask/CLI and keeping `qid`s stable |
| `.kiro/steering/ui-craft.md` | File-matched steering (`public/**`) enforcing the `#FAF9F6` light paper palette and `1.5px` SVG icons |
| `.kiro/specs/calibration-web-and-vercel/` | `requirements.md`, `design.md`, and `tasks.md` for engine upgrades, light UI, and Vercel WSGI routing |
| `.kiro/specs/serverless-team-mode/` | `requirements.md`, `design.md`, and `tasks.md` for Same-Screen turns, Wisdom-of-the-Crowd math, and HMAC share tokens |
| `.kiro/hooks/run-tests-on-python-save.json` | `PostFileSave` hook running `.venv/bin/python -m unittest discover -s tests -q` on Python edits |
| `.kiro/hooks/validate-frontend-and-vercel.json` | `PostFileSave` hook checking `public/app.js` syntax and `vercel.json` validity |
| `.kiro/hooks/audit-question-bank.kiro.hook` | Agent prompt hook auditing choice-index balance (`0..3`), `qid` stability, and `public()` safety when question banks change |

---

## 1. Spec-First Breakdown

Before writing frontend or multiplayer code, Kiro helped break the system into clear contracts:

- **Core Scoring & Calibration (`core/engine.py`, `core/questions.py`)**
  - Enforce bets in `[0.50, 0.99]` so `50%` represents a `0.250` coin-flip baseline (preventing players from betting against their own answer).
  - Partition confidence into contiguous half-open bins (`[0.50, 0.60)`, `[0.60, 0.70)`, `[0.70, 0.80)`, `[0.80, 0.90)`, `[0.90, 1.00]`) so no boundary float is dropped from the calibration curve.
  - Support distinct domain mechanics behind one interface: multiple-choice (`Trivia`, `Diagnosis`), numeric error-bar ranges (`Estimation` with shorthand like `100k` or `71%`), and deferred real-world outcomes (`Forecasting` with explicit Yes/No polarity).

- **Shared Engine Boundary (`core/` vs `cli.py` & `api/index.py`)**
  - Keep `core/` free of Flask or terminal I/O so every rule change automatically applies to both the CLI trainer and the HTTP serverless API.

---

## 2. Solving Serverless Multiplayer Without an External Database

A central design challenge was supporting **Team Mode** on Vercel's stateless Python serverless runtime without requiring Redis or Postgres setup:

1. **Same-Screen Mode (`/api/team/score-round`)**
   - Supports 2–8 local or screen-sharing players locking in blind bets turn-by-turn, then scoring everyone in a single stateless request.
   - Computes **Wisdom of the Crowd** consensus:
     - *Multiple choice*: averages each player's implied probability distribution across choices ($p$ on the chosen option, $\frac{1-p}{M-1}$ across the rest).
     - *Fermi estimation*: takes the Galton median across numeric estimates.

2. **Remote Invite Links (`/api/team/challenge`)**
   - Uses a deterministic seeded generator (`random.Random("boy-deck-v1:<module>:<code>")`) over stably ordered question IDs so every teammate opening `?challenge=CODE` gets the exact same sequence of questions on any serverless instance.
   - Pairs warm-instance `/tmp` leaderboard caching with **HMAC-SHA256 signed result tokens** (`share_token`) so players can verify and merge scores via URL even across cold starts.

---

## 3. Debugging & Polish With Kiro

Kiro was especially effective for catching subtle math, UX, and deployment bugs during iteration:

- **Vercel WSGI Routing Fix**: When deploying Flask behind `vercel.json` rewrites, `@vercel/python` can pass `/api/index` in `PATH_INFO` rather than the original endpoint path. Kiro traced the 404 back to WSGI path handling, updated `vercel.json` to pass `?__path=$1`, and added `VercelPathMiddleware` in `api/index.py` with regression tests covering all rewrite variants.
- **Choice-Distribution Audit**: Caught an imbalance in the `diagnosis` question bank where Option 1 was disproportionately the right answer, rebalancing choice positions across all indices while keeping existing test IDs stable.
- **Hand-Crafted Light UI**: Iterated away from heavy dark gradients and noisy dashboard cards toward a calm `#FAF9F6` paper-and-ink layout, custom `1.5px` stroke SVG icons, single-column focus, and plain-spoken copywriting.

---

## 4. Verification

All core scoring rules, shorthand parsers, calibration curves, team consensus calculations, cryptographic share tokens, and Vercel rewrite paths are covered by automated unit tests in `tests/test_all.py`:

```bash
.venv/bin/python -m unittest discover -s tests -v
```
