# Technical Script: How Kiro Was Used in *Bet on Yourself*

> This script walks through the Kiro-specific artifacts in this repository —
> what each one does, how it affected the code, and what problems it solved.
> Follow along with the `.kiro/` directory open alongside.

---

## 0. The Starting Point

The project began as a pure CLI trainer — Python only, no web, no multiplayer.
The goal: lift it into a deployable web app with both solo and team play, without
breaking the core scoring engine or introducing a database dependency.

Kiro was used for three distinct jobs throughout:

1. **Steering** — always-on guardrails written once, enforced automatically in every session
2. **Specs** — structured planning documents that turned vague requirements into concrete tasks
3. **Hooks** — automated checks that ran on every file save without any CI setup

Each job maps to a subfolder in `.kiro/`.

---

## 1. Steering — The Always-On Rules

> Location: `.kiro/steering/`

Four steering files are active in every session. They are not documentation —
they are constraints that Kiro reads before touching any file.

---

### `product.md` — What the game *is*

This file defines the core mechanic precisely enough that Kiro cannot accidentally
break it. Key constraints it enforces:

**Confidence range is `[0.50, 0.99]`, not `[0, 1]`.**
```
- 0.50 represents genuine uncertainty (coin-flip).
- 0.99 is the maximum allowed confidence — not 1.0,
  to prevent arithmetic anomalies.
- Never allow players to bet *against* their own answer.
```

Without this, a session might accept a 100% bet, produce a division-by-zero in
the Brier formula, or allow confidence values that logically mean "I think I'm
wrong" — none of which the game can score meaningfully.

**Calibration bins are explicitly defined with their boundary conditions.**
```
[0.50, 0.60)  → "50%-59%"
[0.60, 0.70)  → "60%-69%"
...
[0.90, 1.001) → "90%-99%"   ← upper bound 1.001, not 1.0
```
The final bin's upper bound is `1.001` specifically to capture `0.99` without
floating-point edge cases. This detail lives in steering so it never needs to be
re-explained or re-discovered.

**Copy rules prevent accidental UX changes.**
```
- Use "bet" not "confidence level"
- Correct reveal: "Right" not "Correct ✓"
- Brier score: always 3 decimal places
```
Small things, but they kept the UI consistent across dozens of edits.

---

### `tech.md` — What the runtime *can't do*

Vercel's Python runtime is stateless — each request may land on a fresh Lambda
with no shared memory. This steering file encodes that constraint directly:

```
- No persistent database. Use /tmp for warm-instance caching only.
- No session cookies or server-side session stores.
  Client carries all round history in browser localStorage.
- includeFiles: "core/**" in vercel.json bundles the shared engine.
  Never import from outside core/ and api/ in api/index.py.
```

It also includes the **exact verification commands** to run before committing:

```bash
.venv/bin/python -m unittest discover -s tests -v   # full test suite
node --check public/app.js                          # JS syntax
cat vercel.json | python -c "import sys, json; json.load(sys.stdin); print('valid')"
```

Having these in steering meant every session ended with the same checks, not
whatever the developer happened to remember.

---

### `structure.md` — Where code is *not allowed* to go

The core independence rule is stated once and enforced automatically:

```
core/ must never import from flask, api/, cli.py,
or any HTTP framework.
```

Verify with:
```bash
grep -r "from flask\|import flask\|from api\|import api" core/
# must return no matches
```

This boundary is what made it possible to use the same scoring engine in three
contexts — the web API, the CLI, and the unit tests — without any of them
bleeding into each other.

The file also defines **qid stability**: question IDs like `trivia-004` are
permanent identifiers referenced by localStorage history, challenge deck seeds,
and HMAC tokens. Once assigned, they cannot be renumbered. Steering is the right
place for this rule because forgetting it even once corrupts player history across
all existing sessions.

---

### `ui-craft.md` — File-matched: only activates for `public/**`

This steering file is scoped with `fileMatch: public/**` — it only loads when
editing frontend files. It defines:

- The full colour palette as named tokens (`Paper #FAF9F6`, `Ink #1A1A18`,
  `Accent #2D6A4F`, etc.) with explicit use cases for each
- Icon rules: inline SVG only, `stroke-width: 1.5px`, `fill: none`, no emoji,
  no icon fonts
- Layout rules: single-column, max `640px`, no drop shadows heavier than
  `0 1px 3px rgba(0,0,0,0.08)`

The practical effect: Kiro never introduced a new hex value mid-session and never
reached for an external icon library. The constraint was invisible during editing
but prevented a large class of drift.

---

## 2. Specs — Structured Planning Before Coding

> Location: `.kiro/specs/`

Two specs were written before the major feature work began. Each contains three
documents: `requirements.md`, `design.md`, `tasks.md`.

---

### Spec 1: `calibration-web-and-vercel`

This spec covers the upgrade from CLI to web app.

**`requirements.md` uses EARS format** (Event-Action-Response-System):

```
FR-1: Confidence Range Enforcement
WHEN a player submits a confidence value,
THE SYSTEM SHALL reject any value outside [0.50, 0.99]
with an HTTP 400 and a plain-English error message.

FR-5: Ground Truth Safety
WHEN the /api/question endpoint returns a question payload,
THE SYSTEM SHALL NOT include answer_index, truth, or known_outcome
in the response.
```

Writing FR-5 as a formal requirement made it testable. It directly produced this
assertion in `tests/test_all.py`:

```python
def test_public_hides_answer(self):
    for q in all_questions():
        pub = q.public()
        self.assertNotIn('answer_index', pub)
        self.assertNotIn('truth', pub)
        self.assertNotIn('known_outcome', pub)
```

**The Vercel routing problem** (FR-8) was the hardest deployment issue. When
Flask runs behind Vercel's Python handler, `PATH_INFO` can arrive as `/api/index`
rather than the original path like `/api/question`. The requirement captured the
three fallback strategies needed:

```
1. ?__path= query parameter from vercel.json rewrite rule
2. HTTP_X_VERCEL_ORIGINAL_PATH or REQUEST_URI headers
3. Prefix-stripping: /question → /api/question
```

This became `VercelPathMiddleware` in `api/index.py` with a regression test for
each variant.

---

### Spec 2: `serverless-team-mode`

This spec covers multiplayer without a database.

**`design.md` specifies the exact algorithms**, not just the intent.

**Crowd consensus for multiple choice:**
```python
spill = (1.0 - conf) / (M - 1)
probs[chosen_idx] += conf
for j != chosen_idx: probs[j] += spill
probs = [p / N for p in probs]        # normalise across N players
crowd_answer = argmax(probs)
crowd_conf = clamp(probs[crowd_answer], 0.50, 0.99)
```

Each player contributes their full probability distribution (not just their chosen
answer), so a player who picks choice A at 60% also moves a small weight toward
the other options. This is a Linear Opinion Pool, not a simple vote.

**Estimation uses Galton median:**
```python
median_guess = statistics.median([parse_numeric_guess(s["answer"]) for s in submissions])
```
The median rather than the mean because Fermi estimation answers are typically
log-distributed — one outlier guess at "10 billion" should not drag the consensus
to a wrong answer.

**The deterministic deck seeding:**
```python
rng = random.Random(f"boy-deck-v1:{module_key}:{normalize_code(code)}")
chosen = rng.sample(all_candidates, k=rounds)
```
Every serverless instance derives the same deck from the same seed. No shared
state needed. `normalize_code()` uppercases and strips punctuation so
`"orbit-777"` and `"ORBIT-777"` produce identical decks.

**HMAC-signed result tokens:**
```
<base64url(json_bytes)>.<base64url(hmac_sha256[:10])>
```
The token is the full scorecard (mean Brier, accuracy, per-round scores). The
signature lets any device verify it was produced by this app, not forged.
`hmac.compare_digest()` is used for constant-time comparison.

The spec also documents the security limits explicitly:
```
Token replay is idempotent by design — save_room_entry replaces by player name.
Tokens do not expire. The 48-hour /tmp pruning is storage hygiene, not security.
```
Documenting what a thing *doesn't* protect against is as useful as documenting
what it does.

---

## 3. Hooks — Automated Checks on Every Save

> Location: `.kiro/hooks/`

Three hooks run automatically without any CI pipeline.

---

### `run-tests-on-python-save.json`

```json
{
  "event": "PostFileSave",
  "fileMatch": ["core/**/*.py", "api/**/*.py", "tests/**/*.py"],
  "command": ".venv/bin/python -m unittest discover -s tests -q 2>&1 | tail -5"
}
```

Triggers on every save to `core/`, `api/`, or `tests/`. Runs the full 14-test
suite and shows the last 5 lines of output — enough to see pass/fail without
scrolling. Regressions surfaced immediately rather than at commit time.

---

### `validate-frontend-and-vercel.json`

```json
{
  "event": "PostFileSave",
  "fileMatch": ["public/app.js", "vercel.json"],
  "command": "node --check public/app.js && python -c \"import sys, json; json.load(open('vercel.json')); print('vercel.json valid')\""
}
```

`app.js` is a ~2,200-line single file. Syntax errors in JS produce no terminal
output unless you explicitly check — this hook catches them on every save.

---

### `audit-question-bank.kiro.hook` — Agent prompt hook

This one is different. Instead of running a command, it sends a prompt to a Kiro
agent whenever a question bank file in `core/modules/*.py` is saved:

```json
{
  "event": "PostFileSave",
  "fileMatch": ["core/modules/*.py"],
  "prompt": "A question bank file was just saved. Perform the following audit..."
}
```

The agent checks four things:

1. **Choice-index balance**: counts how many questions in each bank use
   `answer_index` 0, 1, 2, 3. Flags if any single index exceeds 40% of the
   bank — a sign the question set is biased toward one position.

2. **qid stability**: verifies IDs follow `{module_key}-{index:03d}` and have no
   gaps. A gap means a question was deleted mid-sequence, which breaks
   localStorage history for anyone who already played those IDs.

3. **`public()` safety**: confirms no question's `public()` method returns
   `answer_index`, `truth`, or `known_outcome`. Checks both base class and all
   overrides.

4. **`ForecastQuestion.check()` raises rather than returns**: this method should
   never silently return True/False since forecasts can only be resolved by an
   explicit future outcome, not scored in-flight.

This audit caught a real issue during development: the diagnosis bank had
`answer_index = 1` on roughly 55% of its questions, making the right answer
pattern-predictable. The agent flagged it, and the fix was to redistribute
correct answers across all four positions while keeping the same `qid`s.

---

## 4. What Each Kiro Artifact Produced in Code

| Artifact | Produced |
|---|---|
| `steering/product.md` | `BINS` in `engine.py`, confidence clamping in `api/index.py`, copy strings in `index.html` |
| `steering/tech.md` | `VercelPathMiddleware` in `api/index.py`, `includeFiles` in `vercel.json` |
| `steering/structure.md` | `core/__init__.py` export pattern, zero Flask imports in `core/` |
| `steering/ui-craft.md` | CSS token names, SVG icon stroke values, single-column layout max-width |
| `specs/calibration-web-and-vercel/requirements.md` | FR-5 → `test_public_hides_answer`, FR-8 → `VercelPathMiddleware` + 3 path tests |
| `specs/serverless-team-mode/design.md` | Linear Opinion Pool in `team.py`, Galton median, HMAC token format |
| `hooks/run-tests-on-python-save.json` | Immediate regression feedback across all 14 tests |
| `hooks/validate-frontend-and-vercel.json` | JS syntax errors caught per-save across a 2,200-line file |
| `hooks/audit-question-bank.kiro.hook` | Caught 55% answer-index skew in diagnosis bank; redistributed without renaming qids |

---

## 5. Things Kiro Was *Not* Used For

For completeness:

- **The ghost mascot and UI animations** — designed and iterated conversationally,
  not spec-driven. Steering kept the colour palette consistent, but the ghost
  character emerged through direct edits.
- **Question content** — the trivia, estimation, diagnosis, and forecasting banks
  were written by hand.
- **Deployment config** — `vercel.json` was written manually, then validated by
  the hook.

---

## Running It Yourself

```bash
# 1. Clone and install
git clone https://github.com/ellayan-ctrl/bet-on-yous
cd bet-on-yous
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt

# 2. Run the full test suite (all 14 tests should pass)
.venv/bin/python -m unittest discover -s tests -v

# 3. Start the local server
python app.py
# opens http://127.0.0.1:8000

# 4. Verify the .kiro directory is tracked (not gitignored)
git ls-files .kiro/
```

The `.kiro/` directory is committed alongside the source code. Every steering
rule, spec, and hook that shaped this codebase is readable in the repository
exactly as Kiro used it.

---

*MIT License — Ella Yan, Vishakha Panicker, Diana Sun — Kiroween 2024*
