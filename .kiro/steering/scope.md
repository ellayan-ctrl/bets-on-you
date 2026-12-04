# Scope Steering — Solo App

Always include this file in every session.

## This app: Solo only

This repository is the **solo / single-player** half of Bet on Yourself.
It includes: solo play, calibration stats, forecasts, the ghost mascot, and the walkthrough tutorial.

**Out of scope here** — do not add or modify:
- `core/team.py` (team scoring, HMAC tokens, room store)
- Any route under `/api/team/*`
- Huddle mode, same-screen mode, challenge/invite-link mode
- `view-team` section in `public/index.html`

If a feature spans both apps (e.g. a shared question bank fix), make the change in `core/` and note that the same change needs to be applied in the team app.

## Counterpart

The team-mode app lives alongside this one. Changes to shared `core/` logic (engine, questions, modules) must be kept in sync manually between the two.
