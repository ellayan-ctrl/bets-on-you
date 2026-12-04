# Bet on Yourself

A calibration trainer and multiplayer game: answer questions, then **bet on your confidence (50–99%)**.
You're scored on the match between your confidence and reality (**Brier score**), not just on being right.

```text
ask -> answer -> bet (50-99%) -> resolve -> Brier score + Calibration Curve
```

Saying `50%` on everything scores `0.250` no matter what — so the only way to lower your score is betting higher when you actually know and hedging honestly when you don't.

---
## Team
Built by Vishakha Panicker, Diana Sun and Ella Yan for Kiroween 2026.
All commits were pushed from one GitHub account because we worked from a shared Kiro setup.

## Quick Start (Web UI)

```bash
source .venv/bin/activate
pip install -r requirements.txt
python app.py
```

This starts the local server at **http://127.0.0.1:8000** and opens it in your browser (clicking **Run** in PyCharm also launches the web UI via `script.py`).

### Features
- **Solo Play**: Practice across **All topics**, **Trivia**, **Estimation**, **Diagnosis**, or **Forecasting** with keyboard shortcuts (`1`–`4`, `Enter`), quick confidence steps, and live payoff previews.
- **Team Mode**:
  1. **Same Screen**: 2–8 players or teams lock in hidden bets turn-by-turn, then reveal individual Brier scores alongside the group's pooled **Wisdom of the Crowd** consensus.
  2. **Invite Link**: Generate a deterministic seeded room URL (`?challenge=ORBIT-482&module=mixed&rounds=5`) so friends on separate devices get the exact same question set and compare verified score links.
- **Calibration Curve**: SVG chart plotting stated confidence bins against actual hit rate, confidence gap readout, and topic-by-topic breakdown (*Sharp & calibrated*, *Well calibrated*, *Tends overconfident*, *Tends cautious*).
- **Forecasts**: Record Yes/No calls on future real-world events and resolve them in one click once outcomes are known.
- **Paper Light & Dark Themes**: Warm light paper theme by default with custom SVG line icons and a dark mode toggle.

---

## How Kiro Was Used

*(See [HOW_KIRO_WAS_USED.md](HOW_KIRO_WAS_USED.md) and the [`/.kiro`](.kiro) directory at the project root for full specs, hooks, and steering files.)*

```text
.kiro/
├── specs/
│   ├── calibration-web-and-vercel/   # requirements.md, design.md, tasks.md
│   └── serverless-team-mode/         # requirements.md, design.md, tasks.md
├── hooks/
│   ├── run-tests-on-python-save.json
│   ├── validate-frontend-and-vercel.json
│   └── audit-question-bank.kiro.hook
└── steering/
    ├── product.md                    # Brier rules, domain mechanics & copy tone
    ├── tech.md                       # Flask + Vercel stateless constraints
    ├── structure.md                  # Shared core/ boundary & qid stability
    └── ui-craft.md                   # File-matched UI rules for public/**
```

Kiro was used throughout development to move from a terminal-only prototype to a full web + serverless multiplayer application while keeping one shared Python engine:

1. **Steering (`/.kiro/steering/`)**
   - Defined always-on architectural guardrails (`product.md`, `tech.md`, `structure.md`) keeping `core/` free of HTTP/CLI dependencies and preventing ground-truth leaks in `public()` payloads, plus a `fileMatch` steering rule (`ui-craft.md` on `public/**`) enforcing the light `#FAF9F6` paper-and-ink aesthetic and `1.5px` stroke SVG icons.

2. **Specs (`/.kiro/specs/`)**
   - **`calibration-web-and-vercel`**: EARS requirements, architecture design, and task checklist covering contiguous calibration bins, Fermi shorthand parsing (`100k`, `71%`), explicit Yes/No forecast polarity, the light-first web UI, and `VercelPathMiddleware` WSGI routing.
   - **`serverless-team-mode`**: Requirements, mathematical pooling design (Linear Opinion Pool + Galton Median), and tasks for Same-Screen blind turns, deterministic seeded Invite Links (`random.Random`), and HMAC-SHA256 signed result tokens.

3. **Agent Hooks (`/.kiro/hooks/`)**
   - Automated `PostFileSave` hooks run the Python `unittest` suite whenever `core/`, `api/`, or `tests/` change (`run-tests-on-python-save.json`), validate `public/app.js` syntax and `vercel.json` (`validate-frontend-and-vercel.json`), and audit question choice-index balance & `qid` stability when editing `core/modules/*.py` (`audit-question-bank.kiro.hook`).

---

## Deploying to Vercel

The project is configured for zero-database Vercel deployment (`public/` static assets + `@vercel/python` Flask API in `api/index.py` + `vercel.json` rewrites):

### Option A: GitHub Integration
1. Push this repository to GitHub, GitLab, or Bitbucket.
2. Import the repository at [vercel.com/new](https://vercel.com/new).
3. Click **Deploy** with default settings.

### Option B: Vercel CLI
```bash
npx vercel          # preview deployment
npx vercel --prod   # production deployment
```

---

## CLI Mode (Terminal)

```bash
source .venv/bin/activate
python cli.py            # interactive menu
python cli.py trivia     # jump straight into a solo topic
python cli.py team       # multiplayer pass-the-keyboard Team Mode
python cli.py stats      # calibration curve + mean Brier
python cli.py resolve    # report outcomes of pending forecasts
```

CLI history is saved locally in `~/.bet_on_yourself/history.json`.

---

## HTTP API Reference

```bash
curl "$URL/api/health"
curl "$URL/api/modules"
curl "$URL/api/question?module=trivia"

# Score a solo round
curl -X POST "$URL/api/score" -H 'content-type: application/json' \
  -d '{"qid": "trivia-000", "answer": 2, "confidence": 0.8}'

# Score a team round + group consensus
curl -X POST "$URL/api/team/score-round" -H 'content-type: application/json' \
  -d '{"qid": "trivia-000", "submissions": [{"player": "Alex", "answer": 2, "confidence": 0.85}, {"player": "Maya", "answer": 1, "confidence": 0.60}]}'

# Resolve a forecast outcome
curl -X POST "$URL/api/resolve" -H 'content-type: application/json' \
  -d '{"probability": 0.7, "happened": false}'
```

---

## Running Tests

```bash
.venv/bin/python -m unittest discover -s tests -v
```
