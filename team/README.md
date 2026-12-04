# Bet on Yourself — Team

Multiplayer calibration game. Play same-screen or send an invite link —
then compare individual Brier scores against the group's pooled consensus.

```
ask → everyone bets → reveal → individual scores vs. wisdom of the crowd
```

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

- **Same Screen (Huddle)** — 2–8 players lock in blind bets turn-by-turn,
  reveal scores + group consensus together
- **Invite Link (Challenge)** — deterministic seeded deck so everyone on
  separate devices gets the exact same questions; HMAC-signed result tokens
  for verified score sharing
- **Wisdom of the Crowd** — Linear Opinion Pool (multiple choice) +
  Galton Median (estimation)

## Kiro Configuration

See [`.kiro/`](.kiro/) for steering, specs, and hooks.

```
.kiro/
├── steering/
│   ├── product.md      # Brier rules, pooling mechanics, copy tone
│   ├── tech.md         # Vercel stateless constraints
│   ├── structure.md    # core/ independence, qid stability
│   ├── ui-craft.md     # Ghost-themed palette + SVG icon rules (public/**)
│   └── scope.md        # Team-only boundary rules
├── specs/
│   └── serverless-team-mode/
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
