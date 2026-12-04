# Tasks — Serverless Team Mode

## Task Checklist

### Phase 1: Core Team Engine (`core/team.py`)

- [x] **T1.1** Implement `score_team_round(question, module_key, submissions)` returning per-player results, `mvp_players`, `mean_individual_brier`, and `crowd` dict.
- [x] **T1.2** Implement Linear Opinion Pool consensus for multiple-choice questions: build `probs[0..M-1]`, normalise, pick argmax, clamp to `[0.50, 0.99]`.
- [x] **T1.3** Implement Galton Median consensus for `EstimationQuestion`: `statistics.median` over parsed guesses, mean confidence clamped to `[0.50, 0.99]`.
- [x] **T1.4** Add `crowd.advantage` (mean individual Brier − crowd Brier) and `crowd.beat_average` boolean to every `score_team_round` response.
- [x] **T1.5** Implement `generate_room_code()` drawing from the fixed CHALLENGE_WORDS vocabulary.
- [x] **T1.6** Implement `normalize_code(code)` — uppercase, strip non-alphanumeric/hyphen, truncate to 24 chars, default to `"TEAM-101"`.
- [x] **T1.7** Implement `build_challenge_deck(code, module_key, rounds)` using `random.Random(f"boy-deck-v1:{module_key}:{norm_code}")` and `rng.sample()` over a stable ordered candidate list; include `round_number` in each deck entry.
- [x] **T1.8** Implement `encode_result_token(entry)` — compact JSON payload with short keys, HMAC-SHA256 (first 10 bytes), URL-safe base64, `.`-separated.
- [x] **T1.9** Implement `decode_result_token(token)` — verify signature with `hmac.compare_digest`, return `None` on any failure, reconstruct `archetype` from decoded stats.
- [x] **T1.10** Implement `save_room_entry(code, module_key, rounds, entry)` — load `/tmp` store, upsert by player name (case-insensitive), sort by mean_brier, prune entries older than 48 hours, write back.
- [x] **T1.11** Implement `get_room_state(code)` — return `{code, entries}` from `/tmp` store, or empty entries if not found.
- [x] **T1.12** Implement `TeamMatch` class with `record_round()` and `leaderboard()` for CLI and test use.
- [x] **T1.13** Export all new symbols from `core/__init__.py`.

### Phase 2: HTTP Endpoints (`api/index.py`)

- [x] **T2.1** Implement `POST /api/team/score-round` — validate `qid`, reject `ForecastQuestion`, validate each submission's confidence, delegate to `score_team_round`.
- [x] **T2.2** Implement `GET|POST /api/team/challenge` — parse code/module/rounds from query or JSON body, normalise, build deck, fetch room state, return combined response.
- [x] **T2.3** Implement `POST /api/team/challenge/submit` — score all answers, build `CalibrationTracker`, mint token via `encode_result_token`, save room entry, return `{entry, share_token, scored_rounds, entries}`.
- [x] **T2.4** Implement `POST /api/team/challenge/import` — decode and verify token, save room entry, return `{entry, entries}`.
- [x] **T2.5** Add `instant_modules` list to `GET /api/modules` response so the client knows which modules support challenge decks.

### Phase 3: Web UI (`public/app.js`, `public/index.html`)

- [x] **T3.1** Build Same-Screen mode UI: player list input → per-player hidden answer + bet → simultaneous reveal of all scores + crowd result.
- [x] **T3.2** Build Invite Link flow: host creates challenge → display shareable URL with `?challenge=CODE&module=…&rounds=…` → teammates open link → play same deck → paste share token → host imports tokens → leaderboard updates.
- [x] **T3.3** Display Wisdom of the Crowd result with method label ("Probability Pool" or "Median Estimate (Galton Pool)"), crowd answer, crowd confidence, Brier score, and advantage over mean individual score.
- [x] **T3.4** Display per-round leaderboard sorted by mean Brier after the final round; show archetype badge for each player.

### Phase 4: Tests

- [x] **T4.1** Test `score_team_round` for multiple-choice: verify crowd picks the majority-favoured correct option when 2/3 players are right.
- [x] **T4.2** Test Galton Median estimation consensus: verify median of a low/mid/high guess set hits the target when individual outliers miss.
- [x] **T4.3** Test `build_challenge_deck` determinism: same code uppercased and lowercased must produce identical `qid` sequences.
- [x] **T4.4** Test `encode_result_token` / `decode_result_token` round-trip: player name, mean Brier, accuracy all survive encode/decode unchanged.
- [x] **T4.5** Test token tamper resistance: altering the last two characters of a valid token must return `None` from `decode_result_token`.
- [x] **T4.6** Test `TeamMatch` class: two-player match, one correct and one wrong, verify leaderboard order and correct player's Brier is lower.
- [x] **T4.7** Test all four team HTTP endpoints via `app.test_client()`: score-round, challenge creation, submit, import.
