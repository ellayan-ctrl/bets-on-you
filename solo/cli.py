#!/usr/bin/env python3
"""Bet on Yourself — CLI trainer (Solo + Team Mode).

Loop: ask -> answer -> bet (50-99%) -> resolve -> Brier score.
History persists in ~/.bet_on_yourself/history.json.

Usage:
    python cli.py                  # interactive mode & module picker
    python cli.py trivia           # jump straight to a solo module
    python cli.py team             # multiplayer pass-the-keyboard Team Mode
    python cli.py stats            # calibration curve + archetype + score
    python cli.py resolve          # resolve pending forecasts
"""

import sys

from core import (
    INSTANT_MODULE_KEYS,
    MODULES,
    Session,
    TeamMatch,
    brier,
    load_history,
    module_summaries,
    pick_question,
    save_history,
)
from core.pending import HISTORY_FILE, load_pending, save_pending
from core.questions import ForecastQuestion


def ask_confidence(prompt: str) -> float:
    """Read a confidence bet in [50, 99]."""
    while True:
        raw = input(f"  {prompt} [50-99]: ").strip().replace("%", "")
        try:
            pct = float(raw)
        except ValueError:
            print("  Enter a number between 50 and 99.")
            continue
        if 50 <= pct <= 99:
            return pct / 100.0
        print("  Between 50 and 99. Below 50 you'd be betting against yourself.")


def ask_int(prompt: str, lo: int, hi: int) -> int:
    while True:
        raw = input(prompt).strip()
        try:
            n = int(raw)
        except ValueError:
            print(f"  Enter a number {lo}-{hi}.")
            continue
        if lo <= n <= hi:
            return n
        print(f"  Between {lo} and {hi}.")


def ask_yes_no(prompt: str) -> bool:
    while True:
        raw = input(prompt).strip().lower()
        if raw in ("y", "yes", "1", "true"):
            return True
        if raw in ("n", "no", "0", "false"):
            return False
        print("  Enter 'y' (Yes, will happen) or 'n' (No, won't happen).")


def play_round(session: Session, q) -> None:
    print(f"\n{'=' * 60}\n{q.prompt}")

    if isinstance(q, ForecastQuestion):
        print(f"  Resolves by: {q.resolve_by}")
        pred_yes = ask_yes_no("  Your call — will this happen? (y/n): ")
        confidence = ask_confidence(q.domain_prompt)
        pending = load_pending()
        pending.append({
            "qid": q.qid,
            "prompt": q.prompt,
            "resolve_by": q.resolve_by,
            "prediction": pred_yes,
            "forecast": confidence,
            "module": session.module.key,
        })
        save_pending(pending)
        call_label = "YES" if pred_yes else "NO"
        print(f"\n  Forecast recorded: {call_label} at {confidence:.0%} confidence.")
        print(f"  Resolve it later with `python cli.py resolve` (due {q.resolve_by}).")
        return

    if q.choices:
        for i, choice in enumerate(q.choices, 1):
            print(f"  {i}. {choice}")
        answer = ask_int("  Your answer (number): ", 1, len(q.choices))
    else:
        while True:
            answer = input("  Your numeric estimate (e.g. 206 or 100k): ").strip()
            if answer:
                break

    confidence = ask_confidence(q.domain_prompt)
    result = session.resolve(q, answer, confidence)
    verdict = "CORRECT" if result["correct"] else "WRONG"
    print(f"\n  >>> {verdict}. Bet {confidence:.0%} -> Brier {result['brier']:.3f}")
    print(f"  Answer: {result['reference_answer']}")
    if result["explanation"]:
        print(f"  {result['explanation']}")
    t = session.tracker
    print(f"  Session: {len(t.rounds)} rounds, mean Brier "
          f"{t.mean_brier:.3f} (0.250 = coin flip, lower is better)")


def print_stats(tracker, title: str = "All-time") -> None:
    print(f"\n{'=' * 60}\n{title} calibration")
    if not tracker.rounds:
        print("  No resolved rounds yet. Go play!")
        return
    arch = tracker.archetype()
    print(f"  Rounds: {len(tracker.rounds)}  "
          f"Accuracy: {tracker.accuracy:.0%}  "
          f"Mean Brier: {tracker.mean_brier:.3f}")
    print(f"  Archetype: {arch['title']} — {arch['summary']}")
    print("\n  Calibration curve (stated confidence vs. actual hit rate):")
    print(f"  {'Bin':<12}{'N':>4}{'Stated':>9}{'Actual':>9}   Bar")
    for row in tracker.curve():
        stated = f"{row['stated']:.0%}"
        actual = f"{row['actual']:.0%}" if row["actual"] is not None else "--"
        bar = "#" * int(round(row["actual"] * 10)) if row["actual"] is not None else ""
        print(f"  {row['bin']:<12}{row['n']:>4}{stated:>9}{actual:>9}   {bar}")
    print("\n  A calibrated player's 'Actual' tracks 'Stated' across bins.")
    print("  'Actual' below 'Stated' in the high bins = overconfidence.")
    mods = tracker.by_module()
    if len(mods) > 1:
        print("\n  By module:")
        for name, d in sorted(mods.items()):
            print(f"    {name:<12} n={d['n']:<3} acc={d['accuracy']:.0%}  "
                  f"brier={d['mean_brier']:.3f}")


def run_module(key: str, history) -> None:
    module = MODULES[key]
    print(f"\n{module.name}: {module.blurb}")
    session = Session(key)
    session.tracker.rounds = history.rounds[:]
    while True:
        q = module.next_question()
        play_round(session, q)
        save_history(session.tracker, HISTORY_FILE)
        more = input("\n  [Enter] next round, (s)top: ").strip().lower()
        if more.startswith("s"):
            break
    print_stats(session.tracker, "Session-so-far (all time)")


def run_team_mode() -> None:
    print(f"\n{'=' * 60}\nTEAM MODE — Head-to-Head + Wisdom of the Crowd")
    raw_names = input("  Enter player/team names separated by commas (e.g. Alex, Maya, Sam): ").strip()
    players = [p.strip() for p in raw_names.split(",") if p.strip()]
    if len(players) < 2:
        players = ["Team Alpha", "Team Beta"]
        print(f"  Using default roster: {', '.join(players)}")

    print(f"\n  Available modules: mixed, {', '.join(INSTANT_MODULE_KEYS)}")
    mod_key = input("  Choose module [mixed]: ").strip().lower() or "mixed"
    if mod_key != "mixed" and mod_key not in INSTANT_MODULE_KEYS:
        print("  Defaulting to 'mixed'.")
        mod_key = "mixed"

    rounds_total = ask_int("  Number of rounds [1-15]: ", 1, 15)
    match = TeamMatch(players)
    seen = set()

    for r_idx in range(1, rounds_total + 1):
        mod, q = pick_question(mod_key, exclude_qids=seen)
        seen.add(q.qid)
        print(f"\n{'=' * 60}")
        print(f"ROUND {r_idx}/{rounds_total} [{mod.name.upper()}]")
        print(q.prompt)
        if q.choices:
            for i, choice in enumerate(q.choices, 1):
                print(f"  {i}. {choice}")

        submissions = []
        for p in players:
            print(f"\n  --- {p}'s turn ---")
            if q.choices:
                ans = ask_int(f"  {p}'s answer (1-{len(q.choices)}): ", 1, len(q.choices))
            else:
                while True:
                    ans = input(f"  {p}'s numeric estimate: ").strip()
                    if ans:
                        break
            conf = ask_confidence(f"{p}'s confidence")
            submissions.append({"player": p, "answer": ans, "confidence": conf})

        outcome = match.record_round(q, mod.key, submissions)
        print(f"\n  >>> REVEAL — Answer: {outcome['reference_answer']}")
        if outcome["explanation"]:
            print(f"  {outcome['explanation']}")
        for pr in outcome["players"]:
            tag = "HIT " if pr["correct"] else "MISS"
            print(f"    {pr['player']:<16} {tag} ({pr['formatted_answer']} @ {pr['confidence']:.0%}) -> Brier {pr['brier']:.3f}")
        c = outcome["crowd"]
        c_tag = "HIT" if c["correct"] else "MISS"
        print(f"    [TEAM CROWD]     {c_tag} ({c['formatted_answer']} @ {c['confidence']:.0%}) -> Brier {c['brier']:.3f}")

    print(f"\n{'=' * 60}\nFINAL TEAM STANDINGS (Lower Brier Wins)")
    for idx, row in enumerate(match.leaderboard(), 1):
        print(f"  #{idx} {row['player']:<16} Mean Brier: {row['mean_brier']:.3f}  "
              f"Acc: {row['accuracy']:.0%}  ({row['archetype']['title']})")
    if match.crowd_tracker.mean_brier is not None:
        print(f"\n  Wisdom of the Crowd Mean Brier: {match.crowd_tracker.mean_brier:.3f} "
              f"(Acc: {match.crowd_tracker.accuracy:.0%})")


def resolve_forecasts(history) -> None:
    pending = load_pending()
    if not pending:
        print("\n  No pending forecasts. Make some in the forecasting module.")
        return
    print(f"\n{'=' * 60}\nPending forecasts: {len(pending)}")
    remaining = []
    for item in pending:
        pred_yes = item.get("prediction", True)
        call_str = "YES" if pred_yes else "NO"
        print(f"\n  {item['prompt']}")
        print(f"  Your call: {call_str} @ {item['forecast']:.0%}   Due: {item['resolve_by']}")
        while True:
            choice = input("  Actual outcome: (h)appened, (n)ot happened, (k)eep pending: ").strip().lower()
            if choice in ("h", "n", "k"):
                break
            print("  Type h, n, or k.")
        if choice == "k":
            remaining.append(item)
            continue
        happened = choice == "h"
        correct = happened == pred_yes
        score = brier(item["forecast"], correct)
        history.add(
            item["forecast"],
            correct,
            module=item.get("module", "forecasting"),
            question=item["prompt"],
        )
        print(f"  {'CORRECT' if correct else 'WRONG'} call -> Brier {score:.3f}. Recorded.")
    save_pending(remaining)
    save_history(history, HISTORY_FILE)
    print_stats(history, "Updated all-time")


def main() -> None:
    args = sys.argv[1:]
    history = load_history(HISTORY_FILE)

    if args and args[0] == "stats":
        print_stats(history)
        return
    if args and args[0] == "resolve":
        resolve_forecasts(history)
        return
    if args and args[0] == "team":
        run_team_mode()
        return
    if args and args[0] in MODULES:
        run_module(args[0], history)
        return

    print("\nBET ON YOURSELF — Calibration Studio & Team Arena")
    print("Answer questions, then bet on your confidence (50-99%).")
    print("You're scored on the match between confidence and truth.\n")
    print("Solo Modules:")
    for m in module_summaries():
        print(f"  {m['key']:<12} {m['name']:<12} ({m['count']} Qs) {m['blurb']}")
    print("\nModes & Tools:")
    print("  team         Multiplayer / Team Huddle + Wisdom of the Crowd")
    print("  stats        View your calibration curve & archetype")
    print("  resolve      Report outcomes of pending forecasts")
    key = input("\nSelection (or blank to quit): ").strip().lower()
    if key == "team":
        run_team_mode()
    elif key == "stats":
        print_stats(history)
    elif key == "resolve":
        resolve_forecasts(history)
    elif key in MODULES:
        run_module(key, history)
    elif key:
        print(f"Unknown option '{key}'.")


if __name__ == "__main__":
    main()
