"""Team Mode engine: multi-player rounds, Wisdom-of-the-Crowd pooling,
deterministic challenge decks, and stateless shareable result tokens.
"""

import base64
import hashlib
import hmac
import json
import os
import random
import statistics
import tempfile
import time
from typing import Any, Dict, List, Optional

from .engine import CalibrationTracker, brier, describe_calibration
from .modules import INSTANT_MODULE_KEYS, MODULES, get_module
from .questions import EstimationQuestion, Question, format_number, parse_numeric_guess

CHALLENGE_WORDS = [
    "APEX", "SIGNAL", "ORBIT", "PRISM", "SIGMA", "VECTOR",
    "BAYES", "DELTA", "NOVA", "QUANTA", "PULSE", "ANCHOR",
]

ROOM_STORE_PATH = os.path.join(tempfile.gettempdir(), "bet_on_yourself_rooms.json")
TOKEN_SECRET = os.environ.get("BOY_SECRET_KEY", "bet-on-yourself-calibration-v1").encode("utf-8")


def generate_room_code() -> str:
    word = random.choice(CHALLENGE_WORDS)
    num = random.randint(100, 999)
    return f"{word}-{num}"


def normalize_code(code: str) -> str:
    cleaned = "".join(ch for ch in str(code).upper().strip() if ch.isalnum() or ch == "-")
    return cleaned[:24] or "TEAM-101"


def build_challenge_deck(code: str, module_key: str = "mixed", rounds: int = 5) -> List[Dict]:
    """Deterministically select `rounds` questions from a seed code."""
    norm_code = normalize_code(code)
    rounds = max(1, min(int(rounds), 20))

    if module_key == "mixed":
        candidates: List[tuple] = []
        for k in INSTANT_MODULE_KEYS:
            mod = MODULES[k]
            for q in mod.ordered_questions():
                candidates.append((mod.key, q))
    else:
        if module_key not in INSTANT_MODULE_KEYS:
            raise ValueError(f"Challenge decks require an instant module ({', '.join(INSTANT_MODULE_KEYS)} or mixed)")
        mod = get_module(module_key)
        candidates = [(mod.key, q) for q in mod.ordered_questions()]

    rng = random.Random(f"boy-deck-v1:{module_key}:{norm_code}")
    chosen = rng.sample(candidates, k=min(rounds, len(candidates)))

    deck = []
    for idx, (mkey, q) in enumerate(chosen, 1):
        pub = q.public()
        pub["module"] = mkey
        pub["domain_prompt"] = q.domain_prompt
        pub["round_number"] = idx
        deck.append(pub)
    return deck


def score_team_round(question: Question, module_key: str, submissions: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Score multiple players on the same question and compute Crowd Consensus."""
    if not submissions:
        raise ValueError("At least one player submission is required")

    player_results = []
    for sub in submissions:
        name = str(sub.get("player") or "Player").strip()[:32] or "Player"
        answer = sub.get("answer")
        conf = float(sub.get("confidence", 0.5))
        conf = max(0.50, min(0.99, conf))
        correct = question.check(answer)
        score = brier(conf, correct)
        # Calibration points relative to 0.25 coin-flip baseline (positive = beat coin flip)
        skill_points = round((0.25 - score) * 100, 1)
        player_results.append({
            "player": name,
            "answer": answer,
            "formatted_answer": question.format_player_answer(answer),
            "confidence": conf,
            "correct": correct,
            "brier": score,
            "skill_points": skill_points,
        })

    best_brier = min(r["brier"] for r in player_results)
    mvp_players = [r["player"] for r in player_results if abs(r["brier"] - best_brier) < 1e-9]
    mean_ind_brier = sum(r["brier"] for r in player_results) / len(player_results)

    crowd = _compute_crowd_consensus(question, submissions, player_results)
    crowd["advantage"] = mean_ind_brier - crowd["brier"]
    crowd["beat_average"] = crowd["brier"] <= mean_ind_brier + 1e-9

    return {
        "qid": question.qid,
        "module": module_key,
        "reference_answer": question.reference_answer(),
        "explanation": question.explanation,
        "players": player_results,
        "mvp_players": mvp_players,
        "mean_individual_brier": mean_ind_brier,
        "crowd": crowd,
    }


def _compute_crowd_consensus(question: Question,
                             submissions: List[Dict[str, Any]],
                             player_results: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Pool individual answers + confidences into a Wisdom-of-the-Crowd bet."""
    if question.choices:
        m = len(question.choices)
        probs = [0.0] * m
        valid_count = 0
        for sub in submissions:
            conf = max(0.50, min(0.99, float(sub.get("confidence", 0.5))))
            try:
                idx = int(sub.get("answer")) - 1
            except (TypeError, ValueError):
                idx = -1
            if 0 <= idx < m:
                valid_count += 1
                spill = (1.0 - conf) / max(1, m - 1)
                for j in range(m):
                    probs[j] += conf if j == idx else spill

        if valid_count > 0:
            probs = [p / valid_count for p in probs]
        else:
            probs = [1.0 / m] * m

        best_idx = max(range(m), key=lambda j: probs[j])
        raw_prob = probs[best_idx]
        crowd_conf = max(0.50, min(0.99, raw_prob))
        crowd_answer = best_idx + 1
        crowd_correct = question.check(crowd_answer)
        crowd_brier = brier(crowd_conf, crowd_correct)
        return {
            "method": "Probability Pool",
            "answer": crowd_answer,
            "formatted_answer": question.choices[best_idx],
            "raw_consensus": raw_prob,
            "confidence": crowd_conf,
            "correct": crowd_correct,
            "brier": crowd_brier,
            "distribution": [round(p, 4) for p in probs],
        }

    if isinstance(question, EstimationQuestion):
        guesses = []
        confs = []
        for sub in submissions:
            g = parse_numeric_guess(sub.get("answer"))
            if g is not None:
                guesses.append(g)
            confs.append(max(0.50, min(0.99, float(sub.get("confidence", 0.5)))))
        median_guess = statistics.median(guesses) if guesses else 0.0
        crowd_conf = max(0.50, min(0.99, sum(confs) / len(confs)))
        crowd_correct = question.check(median_guess) if guesses else False
        crowd_brier = brier(crowd_conf, crowd_correct)
        return {
            "method": "Median Estimate (Galton Pool)",
            "answer": median_guess,
            "formatted_answer": format_number(round(median_guess, 2)) if guesses else "N/A",
            "raw_consensus": crowd_conf,
            "confidence": crowd_conf,
            "correct": crowd_correct,
            "brier": crowd_brier,
        }

    # Fallback for generic binary/other questions
    first = player_results[0]
    return {
        "method": "Majority Pool",
        "answer": first["answer"],
        "formatted_answer": first["formatted_answer"],
        "raw_consensus": first["confidence"],
        "confidence": first["confidence"],
        "correct": first["correct"],
        "brier": first["brier"],
    }


class TeamMatch:
    """Stateful multi-round team match tracker (used by CLI and tests)."""

    def __init__(self, players: List[str]) -> None:
        self.players = [p.strip() for p in players if p.strip()]
        if len(self.players) < 2:
            raise ValueError("Team mode requires at least 2 players or teams")
        self.trackers: Dict[str, CalibrationTracker] = {
            p: CalibrationTracker() for p in self.players
        }
        self.crowd_tracker = CalibrationTracker()
        self.rounds_played = 0

    def record_round(self, question: Question, module_key: str,
                     submissions: List[Dict[str, Any]]) -> Dict[str, Any]:
        outcome = score_team_round(question, module_key, submissions)
        for r in outcome["players"]:
            tracker = self.trackers.setdefault(r["player"], CalibrationTracker())
            tracker.add(r["confidence"], r["correct"], module=module_key, question=question.prompt)
        c = outcome["crowd"]
        self.crowd_tracker.add(c["confidence"], c["correct"], module=module_key, question=question.prompt)
        self.rounds_played += 1
        return outcome

    def leaderboard(self) -> List[Dict[str, Any]]:
        board = []
        for name, tracker in self.trackers.items():
            mb = tracker.mean_brier
            board.append({
                "player": name,
                "rounds": len(tracker.rounds),
                "mean_brier": mb,
                "accuracy": tracker.accuracy,
                "mean_confidence": tracker.mean_confidence,
                "skill_score": round((0.25 - mb) * 100 * len(tracker.rounds), 1) if mb is not None else 0.0,
                "archetype": tracker.archetype(),
            })
        board.sort(key=lambda r: (r["mean_brier"] if r["mean_brier"] is not None else 9.0, -(r["accuracy"] or 0.0)))
        return board


def encode_result_token(entry: Dict[str, Any]) -> str:
    """Create a compact URL-safe signed token for serverless cross-device score sharing."""
    compact = {
        "c": normalize_code(entry.get("code", "")),
        "m": entry.get("module", "mixed"),
        "r": int(entry.get("rounds", 0)),
        "p": str(entry.get("player", "Player"))[:28],
        "b": round(float(entry.get("mean_brier", 0.25)), 4),
        "a": round(float(entry.get("accuracy", 0.0)), 4),
        "mc": round(float(entry.get("mean_confidence", 0.5)), 4),
        "rb": [round(float(x), 4) for x in (entry.get("round_briers") or [])[:20]],
        "ts": int(entry.get("timestamp") or time.time()),
    }
    raw = json.dumps(compact, separators=(",", ":"), sort_keys=True).encode("utf-8")
    sig = hmac.new(TOKEN_SECRET, raw, hashlib.sha256).digest()[:10]
    b64_payload = base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")
    b64_sig = base64.urlsafe_b64encode(sig).decode("ascii").rstrip("=")
    return f"{b64_payload}.{b64_sig}"


def decode_result_token(token: str) -> Optional[Dict[str, Any]]:
    """Verify and decode a signed share token."""
    if not token or "." not in token:
        return None
    b64_payload, b64_sig = token.split(".", 1)
    try:
        raw = base64.urlsafe_b64decode(b64_payload + "=" * (-len(b64_payload) % 4))
        sig = base64.urlsafe_b64decode(b64_sig + "=" * (-len(b64_sig) % 4))
    except Exception:
        return None
    expected = hmac.new(TOKEN_SECRET, raw, hashlib.sha256).digest()[:10]
    if not hmac.compare_digest(sig, expected):
        return None
    try:
        d = json.loads(raw.decode("utf-8"))
        overconf = d["mc"] - d["a"]
        return {
            "code": d["c"],
            "module": d["m"],
            "rounds": d["r"],
            "player": d["p"],
            "mean_brier": d["b"],
            "accuracy": d["a"],
            "mean_confidence": d["mc"],
            "round_briers": d.get("rb", []),
            "archetype": describe_calibration(d["b"], overconf, d["r"]),
            "timestamp": d.get("ts", 0),
        }
    except Exception:
        return None


def _load_rooms() -> Dict[str, Any]:
    if os.path.exists(ROOM_STORE_PATH):
        try:
            with open(ROOM_STORE_PATH) as f:
                return json.load(f)
        except Exception:
            return {}
    return {}


def _save_rooms(rooms: Dict[str, Any]) -> None:
    try:
        # Prune rooms older than 48 hours to keep /tmp tidy
        cutoff = time.time() - 48 * 3600
        pruned = {k: v for k, v in rooms.items() if v.get("updated_at", 0) >= cutoff}
        with open(ROOM_STORE_PATH, "w") as f:
            json.dump(pruned, f)
    except Exception:
        pass


def save_room_entry(code: str, module_key: str, rounds: int, entry: Dict[str, Any]) -> Dict[str, Any]:
    norm = normalize_code(code)
    rooms = _load_rooms()
    room = rooms.setdefault(norm, {
        "code": norm,
        "module": module_key,
        "rounds": rounds,
        "entries": [],
        "updated_at": time.time(),
    })
    room["updated_at"] = time.time()
    # Replace existing entry by same player name (case-insensitive) or append
    pname = entry["player"].strip().lower()
    room["entries"] = [e for e in room["entries"] if e["player"].strip().lower() != pname]
    room["entries"].append(entry)
    room["entries"].sort(key=lambda e: (e["mean_brier"], -e["accuracy"]))
    _save_rooms(rooms)
    return room


def get_room_state(code: str) -> Dict[str, Any]:
    norm = normalize_code(code)
    rooms = _load_rooms()
    room = rooms.get(norm)
    if not room:
        return {"code": norm, "entries": []}
    return room
