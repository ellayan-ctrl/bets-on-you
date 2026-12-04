# Design — Serverless Team Mode

## Constraints

Vercel's Python runtime is stateless: each request may land on a fresh Lambda with no shared memory. The design must achieve multiplayer correctness with zero external infrastructure.

The two key techniques:
1. **Deterministic seeding** — all players derive the same question deck from the same code, locally, without coordination.
2. **HMAC-signed tokens** — players carry their own signed results and merge them into a shared leaderboard at import time.

---

## `POST /api/team/score-round` — Same-Screen Round

Accepts one `qid` and a `submissions` list (1–16 players). Entirely stateless — no room state required.

### Request
```json
{
  "qid": "trivia-000",
  "submissions": [
    { "player": "Alex", "answer": 2, "confidence": 0.85 },
    { "player": "Maya", "answer": 1, "confidence": 0.60 }
  ]
}
```

### Response
```json
{
  "qid": "trivia-000",
  "module": "trivia",
  "reference_answer": "Saturn",
  "explanation": "...",
  "players": [
    { "player": "Alex", "answer": 2, "formatted_answer": "Saturn",
      "confidence": 0.85, "correct": true, "brier": 0.0225, "skill_points": 22.75 }
  ],
  "mvp_players": ["Alex"],
  "mean_individual_brier": 0.2306,
  "crowd": {
    "method": "Probability Pool",
    "answer": 2, "formatted_answer": "Saturn",
    "confidence": 0.78, "correct": true, "brier": 0.0484,
    "advantage": 0.182, "beat_average": true,
    "distribution": [0.067, 0.787, 0.073, 0.073]
  }
}
```

### Crowd Consensus Algorithm — Multiple Choice

For `M` choices and `N` players, build a probability vector `probs[0..M-1]`:

```python
spill = (1.0 - conf) / (M - 1)
probs[chosen_idx] += conf
for j != chosen_idx: probs[j] += spill
probs = [p / N for p in probs]  # normalise
crowd_answer = argmax(probs) + 1  # 1-based
crowd_conf = clamp(probs[crowd_answer - 1], 0.50, 0.99)
```

### Crowd Consensus Algorithm — Estimation (Galton Median)

```python
median_guess = statistics.median([parse_numeric_guess(s["answer"]) for s in submissions])
crowd_conf = clamp(mean([s["confidence"] for s in submissions]), 0.50, 0.99)
crowd_correct = question.check(median_guess)
```

---

## `GET|POST /api/team/challenge` — Challenge Deck Creation

### Deck Seeding

```python
rng = random.Random(f"boy-deck-v1:{module_key}:{normalize_code(code)}")
chosen = rng.sample(all_candidates, k=rounds)
```

`normalize_code()` uppercases and strips non-alphanumeric/hyphen characters, ensuring `"orbit-777"` and `"ORBIT-777"` produce the same seed.

`all_candidates` is a stable ordered list of `(module_key, question)` tuples built from `mod.ordered_questions()` in sorted module order. Because `ordered_questions()` is deterministic, the same code always produces the same deck on any Lambda instance.

### Response
```json
{
  "code": "ORBIT-777",
  "module": "mixed",
  "rounds": 5,
  "deck": [
    { "qid": "trivia-004", "prompt": "...", "choices": [...], "module": "trivia",
      "domain_prompt": "How sure are you?", "round_number": 1 }
  ],
  "entries": []
}
```

---

## `POST /api/team/challenge/submit` — Score & Mint Token

Scores all answers client-side (the client POSTs the full answers list), builds a `CalibrationTracker`, mints a signed token, writes to the `/tmp` room store, and returns the leaderboard.

### Token Structure

Compact JSON payload (minimised keys to keep URL length short):

```json
{
  "c": "ORBIT-777",   // code
  "m": "mixed",        // module
  "r": 5,              // rounds
  "p": "Ella",         // player
  "b": 0.112,          // mean_brier
  "a": 0.8,            // accuracy
  "mc": 0.78,          // mean_confidence
  "rb": [0.04, 0.09, 0.25, 0.09, 0.09],  // per-round Brier
  "ts": 1700000000     // unix timestamp
}
```

Signing: HMAC-SHA256 with key `BOY_SECRET_KEY` env var (falls back to `"bet-on-yourself-calibration-v1"`). First 10 bytes of digest appended as URL-safe base64, separated by `.`.

```
<base64url(json_bytes)>.<base64url(hmac[:10])>
```

### `/tmp` Room Store

```python
ROOM_STORE_PATH = os.path.join(tempfile.gettempdir(), "bet_on_yourself_rooms.json")
```

Structure: `{ "ORBIT-777": { "code", "module", "rounds", "entries": [...], "updated_at" } }`.

`save_room_entry()` replaces an existing entry by player name (case-insensitive) before appending, so re-submitting is idempotent. Entries are sorted by `mean_brier` ascending after every write.

Pruning: on every write, entries with `updated_at < now - 48h` are removed.

---

## `POST /api/team/challenge/import` — Verify & Merge Token

```python
decoded = decode_result_token(token)
if not decoded:
    return bad("Invalid or corrupted result token")
room = save_room_entry(decoded["code"], decoded["module"], decoded["rounds"], decoded)
return jsonify({ "entry": decoded, "entries": room["entries"] })
```

`decode_result_token()` re-derives the expected HMAC over the raw payload bytes and uses `hmac.compare_digest()` for constant-time comparison. Any mismatch returns `None`.

---

## `TeamMatch` Class (CLI + Tests)

For the CLI and tests, `core/team.py` exposes a stateful `TeamMatch` object:

```python
match = TeamMatch(["Alpha", "Beta"])
outcome = match.record_round(question, "trivia", submissions)
leaderboard = match.leaderboard()  # sorted by mean_brier
```

This class is not used by the Flask API (which is stateless); it exists for the CLI trainer and unit testing.

---

## Security Notes

- `BOY_SECRET_KEY` should be set as a Vercel environment variable in production. The fallback string is acceptable for local dev and open-source use since the token is for score sharing, not authentication.
- Token replay (submitting the same signed token multiple times) is idempotent by design — `save_room_entry` replaces by player name.
- Tokens do not expire (no TTL check). The 48-hour `/tmp` pruning is a storage hygiene measure, not a security control.
