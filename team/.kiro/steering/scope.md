# Scope Steering — Team App

Always include this file in every session.

## This folder: team play only

This is the multiplayer half of Bet on Yourself — same-screen huddle mode,
remote invite-link challenges, group consensus scoring, and HMAC result tokens.

**In scope:**
- `view-team` (huddle mode, challenge mode)
- `core/team.py` (score_team_round, build_challenge_deck, HMAC tokens, room store)
- `/api/team/*` routes
- Group consensus: Linear Opinion Pool (multiple choice) + Galton Median (estimation)
- Deterministic seeded challenge decks
- `/tmp` room leaderboard, HMAC-SHA256 signed result tokens

**Out of scope — do not modify here:**
- `view-stats` calibration curve (solo feature)
- `view-forecasts` forecast recording/resolution (solo feature)
- Ghost mascot confidence interactions (exists but is not the focus)

Changes to shared `core/` logic (engine, questions, modules) must also be
applied manually in `solo/core/`.
