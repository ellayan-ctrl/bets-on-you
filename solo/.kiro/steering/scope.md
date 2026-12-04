# Scope Steering — Solo App

Always include this file in every session.

## This folder: solo play only

This is the solo half of Bet on Yourself — single-player calibration training,
the ghost mascot, the interactive calibration curve, and forecast recording.

**In scope:**
- `view-solo` (question → answer → bet → reveal)
- `view-stats` (calibration curve, topic breakdown, archetype badges)
- `view-forecasts` (pending forecasts, resolution)
- Ghost mascot, walkthrough tutorial, confidence ghost track
- `core/engine.py`, `core/questions.py`, `core/module.py`, `core/modules/`

**Out of scope — do not modify here:**
- `core/team.py` (team scoring, HMAC tokens, room store)
- Any route under `/api/team/*`
- `view-team` section in `public/index.html`
- Huddle mode, challenge/invite-link mode

Changes to shared `core/` logic (engine, questions, modules) must also be
applied manually in `team/core/`.
