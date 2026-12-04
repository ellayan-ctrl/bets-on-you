# Bet on Yourself — Solo

Personal calibration trainer. Answer questions, bet your confidence (10–99%),
and track how well your stated odds match reality over time.

```
ask → answer → bet (10–99%) → resolve → Brier score + calibration curve
```

The only way to lower your score is betting higher when you actually know
and hedging honestly when you don't.

---

## Team
Built by Ella Yan, Vishakha Panicker & Diana Sun — Kiroween 2024.

## Quick Start

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python app.py
# opens http://127.0.0.1:8000
```

## Features

- **Solo play** across All topics, Trivia, Estimation, Diagnosis, Forecasting
- **Ghost mascot** with 5 mood states, click/drag/double-click interactions
- **Interactive calibration curve** — hover any bin to see your gap + advice
- **Forecasts** — record Yes/No predictions on future events, resolve later
- **Paper light & dark themes**, keyboard shortcuts (`1`–`4`, `Enter`)

## Kiro Configuration

See [`.kiro/`](.kiro/) for steering, specs, and hooks.

```
.kiro/
├── steering/
│   ├── product.md      # Brier rules, confidence range, copy tone
│   ├── tech.md         # Flask + Vercel stateless constraints
│   ├── structure.md    # core/ independence, qid stability
│   ├── ui-craft.md     # Ghost-themed palette + SVG icon rules (public/**)
│   └── scope.md        # Solo-only boundary rules
├── specs/
│   └── calibration-web-and-vercel/
│       ├── requirements.md
│       ├── design.md
│       └── tasks.md
└── hooks/
    ├── run-tests-on-python-save.json
    ├── validate-frontend-and-vercel.json
    └── audit-question-bank.kiro.hook
```

## Tests

```bash
.venv/bin/python -m unittest discover -s tests -v
```

## Deploy

```bash
npx vercel --prod
```

## License

MIT — see [LICENSE](LICENSE)
