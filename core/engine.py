"""Scoring and calibration math.

The Brier score for a round: you answer a question, then state your
confidence p (0.10-0.99) that your answer is correct. The outcome o is
1 if you were right, 0 if wrong. Brier = (p - o)^2.

Lower is better. Saying 10% when you get it right scores 0.81 — a heavy
penalty for being right while claiming near-certainty you were wrong.
The sweet spot is matching your stated probability to your actual hit rate.
"""

import json
import os
from typing import Dict, List, Optional

# Half-open confidence bins [lo, hi) covering [0.10, 1.00] with no gaps.
BINS = [
    (0.10, 0.20, "10%-19%"),
    (0.20, 0.30, "20%-29%"),
    (0.30, 0.40, "30%-39%"),
    (0.40, 0.50, "40%-49%"),
    (0.50, 0.60, "50%-59%"),
    (0.60, 0.70, "60%-69%"),
    (0.70, 0.80, "70%-79%"),
    (0.80, 0.90, "80%-89%"),
    (0.90, 1.001, "90%-99%"),
]


def brier(confidence: float, correct: bool) -> float:
    """Brier score for one resolved bet."""
    outcome = 1.0 if correct else 0.0
    return (confidence - outcome) ** 2


def describe_calibration(mean_brier_val: Optional[float],
                         overconfidence: Optional[float],
                         rounds_count: int) -> Dict[str, str]:
    """Return a clear, plain-spoken calibration summary."""
    if rounds_count < 3 or mean_brier_val is None:
        return {
            "title": "Warming up",
            "badge": "warming-up",
            "summary": "Play at least 3 rounds to see your calibration trend.",
        }
    bias = overconfidence or 0.0
    if mean_brier_val <= 0.14 and abs(bias) <= 0.08:
        return {
            "title": "Sharp & calibrated",
            "badge": "elite",
            "summary": "High accuracy paired with well-sized confidence.",
        }
    if bias > 0.12:
        return {
            "title": "Tends overconfident",
            "badge": "overconfident",
            "summary": "Your stated odds run higher than your actual hit rate.",
        }
    if bias < -0.12:
        return {
            "title": "Tends cautious",
            "badge": "underconfident",
            "summary": "You're right more often than your bets suggest.",
        }
    if mean_brier_val <= 0.21:
        return {
            "title": "Well calibrated",
            "badge": "calibrated",
            "summary": "Your hit rate closely tracks your stated probabilities.",
        }
    return {
        "title": "Near baseline",
        "badge": "hedger",
        "summary": "Close to the 0.25 coin-flip mark — bet higher when you know it.",
    }


class CalibrationTracker:
    """Aggregates (confidence, correct) pairs into a calibration curve."""

    def __init__(self) -> None:
        self.rounds: List[Dict] = []

    def add(self, confidence: float, correct: bool,
            module: str = "", question: str = "") -> None:
        self.rounds.append({
            "confidence": confidence,
            "correct": bool(correct),
            "module": module,
            "question": question,
        })

    @property
    def mean_brier(self) -> Optional[float]:
        if not self.rounds:
            return None
        return sum(brier(r["confidence"], r["correct"]) for r in self.rounds) / len(self.rounds)

    @property
    def accuracy(self) -> Optional[float]:
        if not self.rounds:
            return None
        return sum(1 for r in self.rounds if r["correct"]) / len(self.rounds)

    @property
    def mean_confidence(self) -> Optional[float]:
        if not self.rounds:
            return None
        return sum(r["confidence"] for r in self.rounds) / len(self.rounds)

    @property
    def overconfidence(self) -> Optional[float]:
        """Mean(confidence) - Mean(correct). Positive = overconfident."""
        if not self.rounds:
            return None
        return (self.mean_confidence or 0.0) - (self.accuracy or 0.0)

    @property
    def calibration_error(self) -> Optional[float]:
        """Expected Calibration Error (ECE): weighted |stated - actual| across bins."""
        if not self.rounds:
            return None
        total = len(self.rounds)
        err = 0.0
        for row in self.curve():
            if row["n"] > 0 and row["actual"] is not None:
                err += (row["n"] / total) * abs(row["stated"] - row["actual"])
        return err

    def archetype(self) -> Dict[str, str]:
        return describe_calibration(self.mean_brier, self.overconfidence, len(self.rounds))

    def curve(self) -> List[Dict]:
        """Bin the bets and return stated confidence vs. actual hit rate."""
        rows = []
        for lo, hi, label in BINS:
            in_bin = [r for r in self.rounds if lo <= r["confidence"] < hi]
            midpoint = (lo + min(hi, 1.0)) / 2
            if not in_bin:
                rows.append({
                    "bin": label,
                    "n": 0,
                    "stated": midpoint,
                    "midpoint": midpoint,
                    "actual": None,
                })
                continue
            stated = sum(r["confidence"] for r in in_bin) / len(in_bin)
            actual = sum(1 for r in in_bin if r["correct"]) / len(in_bin)
            rows.append({
                "bin": label,
                "n": len(in_bin),
                "stated": stated,
                "midpoint": midpoint,
                "actual": actual,
            })
        return rows

    def by_module(self) -> Dict[str, Dict]:
        out: Dict[str, Dict] = {}
        for r in self.rounds:
            m = r["module"] or "unknown"
            out.setdefault(m, {"rounds": []})
            out[m]["rounds"].append(r)
        for m, d in out.items():
            rounds = d.pop("rounds")
            n = len(rounds)
            d["n"] = n
            d["accuracy"] = sum(1 for r in rounds if r["correct"]) / n
            d["mean_brier"] = sum(brier(r["confidence"], r["correct"]) for r in rounds) / n
        return out

    def summary(self) -> Dict:
        return {
            "rounds_count": len(self.rounds),
            "mean_brier": self.mean_brier,
            "accuracy": self.accuracy,
            "mean_confidence": self.mean_confidence,
            "overconfidence": self.overconfidence,
            "calibration_error": self.calibration_error,
            "archetype": self.archetype(),
            "curve": self.curve(),
            "by_module": self.by_module(),
        }

    def to_dict(self) -> Dict:
        return {"rounds": self.rounds}

    @classmethod
    def from_dict(cls, data: Dict) -> "CalibrationTracker":
        t = cls()
        t.rounds = data.get("rounds", [])
        return t


class Session:
    """One play session: tracks module choice and running stats."""

    def __init__(self, module_key: str) -> None:
        from .modules import get_module
        self.module = get_module(module_key)
        self.tracker = CalibrationTracker()

    def resolve(self, question, answer, confidence: float) -> Dict:
        """Check the answer, score the bet, record the round."""
        correct = question.check(answer)
        score = brier(confidence, correct)
        self.tracker.add(confidence, correct,
                         module=self.module.key, question=question.prompt)
        return {
            "correct": correct,
            "confidence": confidence,
            "brier": score,
            "explanation": getattr(question, "explanation", ""),
            "reference_answer": question.reference_answer(),
        }


def load_history(path: str) -> CalibrationTracker:
    if os.path.exists(path):
        with open(path) as f:
            return CalibrationTracker.from_dict(json.load(f))
    return CalibrationTracker()


def save_history(tracker: CalibrationTracker, path: str) -> None:
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    with open(path, "w") as f:
        json.dump(tracker.to_dict(), f, indent=2)
