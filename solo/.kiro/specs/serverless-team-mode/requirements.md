# Requirements — Serverless Team Mode

## Background

Solo calibration training is useful, but the most revealing calibration feedback comes from comparing your confidence against peers on identical questions. This spec covers adding a full Team Mode to the stateless Vercel deployment — no database, no WebSockets, no server-side session.

Two collaboration patterns are supported:

- **Same-Screen**: 2–8 players in the same room pass the device (or screen-share). They enter answers and hidden bets in turn, then reveal all scores at once alongside a Wisdom of the Crowd consensus.
- **Invite Link**: The host generates a seeded challenge code. Everyone opens the same URL on their own device, plays the same question set, and shares a cryptographically signed result token that anyone can import to build a leaderboard.

---

## Functional Requirements

### FR-1 Same-Screen Blind Betting
**WHEN** players use Same-Screen mode,
**THE SYSTEM SHALL** collect each player's answer and confidence bet privately (concealed from other players), then reveal all results simultaneously after the last player confirms.

**THE SYSTEM SHALL** support 2–8 players or teams per round.

---

### FR-2 Wisdom of the Crowd — Multiple Choice
**WHEN** scoring a multiple-choice team round,
**THE SYSTEM SHALL** compute a crowd consensus answer using **Linear Opinion Pool**:
- Each player contributes probability `p` to their chosen option and `(1-p)/(M-1)` spread equally across the other `M-1` options.
- The option with the highest pooled probability is the crowd's answer.
- Crowd confidence is clamped to `[0.50, 0.99]`.

---

### FR-3 Wisdom of the Crowd — Estimation
**WHEN** scoring an estimation team round,
**THE SYSTEM SHALL** compute the crowd consensus estimate using the **Galton Median** (median of all player numeric estimates), with crowd confidence as the mean of all player confidences, clamped to `[0.50, 0.99]`.

---

### FR-4 Crowd vs. Individual Comparison
**THE SYSTEM SHALL** return both individual player results and the crowd result in `/api/team/score-round` responses, including:
- `crowd.advantage`: mean individual Brier minus crowd Brier (positive = crowd beat the average player).
- `crowd.beat_average`: boolean.
- `mvp_players`: list of player names with the lowest individual Brier score for the round.

---

### FR-5 Deterministic Challenge Deck
**WHEN** a host creates a challenge with a room code,
**THE SYSTEM SHALL** produce a deterministic, ordered question deck using `random.Random(f"boy-deck-v1:{module}:{code}")` seeded on the normalised code.

**THE SYSTEM SHALL** return the same deck for the same code on any serverless instance, in any order of invocation, so teammates playing on separate cold-start Lambdas receive identical questions.

---

### FR-6 Room Code Format
**THE SYSTEM SHALL** generate room codes in the format `{WORD}-{NNN}` where WORD is from a fixed vocabulary (e.g. `ORBIT`, `SIGMA`, `BAYES`) and NNN is a three-digit integer.

**THE SYSTEM SHALL** normalise submitted codes to uppercase alphanumeric with hyphens, truncated to 24 characters, before seeding the deck.

---

### FR-7 Signed Result Token
**WHEN** a player completes a challenge and submits their answers via `POST /api/team/challenge/submit`,
**THE SYSTEM SHALL** return an **HMAC-SHA256 signed result token** containing: room code, module, rounds, player name, mean Brier, accuracy, mean confidence, per-round Brier scores, and a Unix timestamp.

**THE SYSTEM SHALL** use a URL-safe base64 encoding so the token can be shared in a URL fragment or pasted in chat.

---

### FR-8 Token Verification
**WHEN** a player submits a token to `POST /api/team/challenge/import`,
**THE SYSTEM SHALL** verify the HMAC signature before accepting the result.

**THE SYSTEM SHALL** reject any token with a mismatched signature with HTTP 400 and a plain-English error.

---

### FR-9 Warm-Instance Leaderboard
**THE SYSTEM SHALL** cache a room leaderboard in `/tmp` keyed by room code, sorted by mean Brier ascending.

**THE SYSTEM SHALL** include the leaderboard (`entries`) in both `/api/team/challenge/submit` and `/api/team/challenge/import` responses so the client can display standings immediately.

**THE SYSTEM SHALL** prune room entries older than 48 hours from the `/tmp` store to prevent unbounded growth.

---

### FR-10 Module Restrictions
**THE SYSTEM SHALL** restrict challenge decks to `mixed` or the instant modules (`trivia`, `estimation`, `diagnosis`). `forecasting` questions **must not** appear in team challenges.

---

## Non-Functional Requirements

### NFR-1 Stateless Correctness
The same player submitting the same answers twice must receive the same score. The leaderboard must converge to the correct state even if imported tokens arrive out of order or across cold starts.

### NFR-2 Token Tamper Resistance
Altering any byte of a share token must cause signature verification to fail. Test this explicitly in `tests/test_all.py`.

### NFR-3 No External Services
Team Mode must work with zero external network calls during a round. The `/tmp` leaderboard cache is optional (graceful degradation if the filesystem is unavailable).
