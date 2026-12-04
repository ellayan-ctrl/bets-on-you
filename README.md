# Bet on Yourself

Calibration trainer and multiplayer game built for Kiroween 2024.
Answer questions, bet your confidence (10–99%), and measure how well
your stated odds match reality via the Brier score.
 


## Team
Built by Vishakha Panicker, Diana Sun and Ella Yan for Kiroween 2026.
All commits were pushed from one GitHub account because we worked from a shared Kiro setup.

---

## Structure

This repo contains two independent apps, each deployable separately:

```
bet-on-you/
├── solo/     ← single-player: calibration curve, forecasts, ghost mascot
└── team/     ← multiplayer: huddle mode, invite links, group consensus
```

Each folder is a self-contained Flask + Vercel app with its own `.kiro/`
directory holding that app's steering, specs, and hooks.

| | Solo | Team |
|---|---|---|
| **Focus** | Personal calibration | Head-to-head + group consensus |
| **Kiro spec** | `calibration-web-and-vercel` | `serverless-team-mode` |
| **Unique feature** | Interactive calibration curve, forecasts | HMAC tokens, deterministic decks |
| **Shared core** | `core/engine.py`, `core/questions.py`, `core/modules/` | same |
 
---

## Quick Start

```bash
# Solo app
cd solo
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python app.py

# Team app
cd team
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python app.py
```
  
---

## How Kiro Was Used

See [`solo/KIRO_TECHNICAL_SCRIPT.md`](solo/KIRO_TECHNICAL_SCRIPT.md) for a full
technical walkthrough of how steering, specs, and hooks shaped the codebase.

---

## License

MIT — see [`solo/LICENSE`](solo/LICENSE)
