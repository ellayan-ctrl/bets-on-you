# Bet on Yourself — Solo

A personal calibration trainer: answer questions, **bet your confidence (10–99%)**, and track how well your stated odds match reality.

```text
ask → answer → bet (10-99%) → resolve → Brier score + Calibration Curve
```

The only way to lower your score is betting higher when you actually know and hedging honestly when you don't.

---

## Team
Built by Ella Yan, Vishakha Panicker & Diana Sun for Kiroween 2024.

## Quick Start

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python app.py
```

Opens **http://127.0.0.1:8000** in your browser.

---

## Features

- **Solo Play**: Practice across **All topics**, **Trivia**, **Estimation**, **Diagnosis**, or **Forecasting**
- **Confidence Range**: 10–99% with ghost mood indicator (spooked → sweating)
- **Interactive Calibration Curve**: Hover any data point to see your gap + personalized improvement advice
- **Forecasts**: Record Yes/No calls on future events, resolve in one click
- **Ghost Theme**: Animated ghost mascot, cursor trail, hover effects
- **Paper Light & Dark Themes**: Warm `#FAF9F6` paper with custom SVG icons

---

## How Kiro Was Used

See [`HOW_KIRO_WAS_USED.md`](HOW_KIRO_WAS_USED.md) and [`.kiro/`](.kiro) for specs, hooks, and steering files.

```text
.kiro/
├── specs/calibration-web-and-vercel/
├── hooks/
│   ├── run-tests-on-python-save.json
│   ├── validate-frontend-and-vercel.json
│   └── audit-question-bank.kiro.hook
└── steering/
    ├── product.md    # Brier rules & copy tone
    ├── tech.md       # Flask + Vercel serverless
    ├── structure.md  # core/ independence
    └── ui-craft.md   # Ghost-themed UI palette
```

Kiro steering kept `core/` free of HTTP/CLI dependencies, enforced the paper-and-ink aesthetic, and ran hooks on save (Python tests, JS validation, question bank audits).

---

## Deploying to Vercel

```bash
npx vercel          # preview
npx vercel --prod   # production
```

Or push to GitHub and import at [vercel.com/new](https://vercel.com/new).

---

## CLI Mode

```bash
python cli.py           # interactive menu
python cli.py trivia    # jump to topic
python cli.py stats     # calibration curve
python cli.py resolve   # resolve forecasts
```

---

## HTTP API Reference

```bash
curl "$URL/api/health"
curl "$URL/api/modules"
curl "$URL/api/question?module=trivia"

# Score a solo round
curl -X POST "$URL/api/score" -H 'content-type: application/json' \
  -d '{"qid": "trivia-000", "answer": 2, "confidence": 0.8}'

# Resolve a forecast
curl -X POST "$URL/api/resolve" -H 'content-type: application/json' \
  -d '{"probability": 0.7, "happened": false}'
```

---

## Running Tests

```bash
.venv/bin/python -m unittest discover -s tests -v
```

---

## License

MIT License — see [LICENSE](LICENSE)
