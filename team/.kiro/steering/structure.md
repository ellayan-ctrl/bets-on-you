# Structure Steering — Bet on Yourself

Always include this file in every session.

## Module Boundaries

```
core/           Pure Python domain engine — no Flask, no sys.argv, no terminal I/O
  engine.py     Brier scoring, CalibrationTracker, Session, history I/O
  questions.py  Question base classes: Question, EstimationQuestion, BinaryQuestion, ForecastQuestion
  module.py     Module registry and pick_question logic
  pending.py    Forecast pending queue (file-based)
  team.py       Team Mode: score_team_round, build_challenge_deck, HMAC tokens, room store
  modules/      Question banks: trivia.py, estimation.py, diagnosis.py, forecasting.py

api/
  index.py      Flask app + VercelPathMiddleware — HTTP only, delegates to core/

cli.py          Terminal interface — imports from core/ only, no Flask
app.py          Local dev launcher (opens browser, runs api/index.py on port 8000)
tests/
  test_all.py   unittest suite — imports from both core/ and api/
```

## Core Independence Rule

`core/` **must never import** from `flask`, `api/`, `cli.py`, or any HTTP framework. If a function needs both domain logic and HTTP concerns, the domain logic lives in `core/` and the HTTP layer wraps it in `api/index.py`.

Verify with:
```bash
grep -r "from flask\|import flask\|from api\|import api" core/
# must return no matches
```

## Question ID (qid) Stability

`qid`s are assigned as `{module_key}-{index:03d}` in module order (e.g. `trivia-000`, `estimation-004`). They are **permanent identifiers**:

- Client `localStorage` history, challenge deck seeds, and HMAC tokens all reference `qid`s by string.
- Never renumber existing questions. Add new questions only at the end of a bank.
- When rebalancing answer positions (e.g. fixing choice-index skew in `diagnosis`), change `answer_index` values without changing `qid`s.

## Public Safety Rule

`question.public()` **must never expose**:
- `answer_index` for multiple-choice questions
- `truth` for estimation questions
- `known_outcome` for forecast questions

The client only receives `qid`, `prompt`, `choices` (without indicating which is correct), `type`, and module-specific display hints (`tolerance`, `clean_prompt`, `resolve_by`). Every new question type must override `public()` to satisfy this rule.

## Shared Exports

`core/__init__.py` re-exports everything that `api/index.py` and `cli.py` need. When adding a function to `core/`, export it from `__init__.py` so callers don't import from sub-modules directly.

## qid Assignment Convention

Each module's `__init__` (or `ordered_questions()`) assigns qids sequentially:
```python
for idx, q in enumerate(self.bank_list):
    q.qid = f"{self.key}-{idx:03d}"
```
`bank` is a dict keyed by `qid` for O(1) lookup; `ordered_questions()` returns a stable sorted list.
