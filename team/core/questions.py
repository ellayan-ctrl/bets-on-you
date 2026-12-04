"""Question types shared by all modules.

A Question is: prompt, optional choices, a check() that judges the
player's answer, a known ground truth, and an explanation shown after
resolution. Modules own the flavor; the engine only cares about
check() and the qid.
"""

from typing import Any, Optional


def parse_numeric_guess(raw: Any) -> Optional[float]:
    """Parse a human numeric input (supports commas, %, and k/m/b suffixes)."""
    if raw is None or isinstance(raw, bool):
        return None
    if isinstance(raw, (int, float)):
        return float(raw)
    text = str(raw).strip().lower().replace(",", "").replace("_", "").replace(" ", "")
    if text.startswith(("~", "$", "≈")):
        text = text[1:]
    if text.endswith("%"):
        text = text[:-1]
    if not text:
        return None
    multiplier = 1.0
    if text[-1] in ("k", "m", "b"):
        suffix = text[-1]
        text = text[:-1]
        multiplier = {"k": 1e3, "m": 1e6, "b": 1e9}[suffix]
    try:
        return float(text) * multiplier
    except ValueError:
        return None


def format_number(val: float) -> str:
    """Format floats cleanly without trailing .0 when integral."""
    if float(val).is_integer():
        return f"{int(val):,}"
    return f"{val:g}"


class Question:
    """Multiple-choice or free-form question with a known answer."""

    def __init__(self, prompt: str, choices: Optional[list],
                 answer_index: Optional[int], explanation: str = "",
                 domain_prompt: str = "How sure are you that your pick is right?") -> None:
        self.qid = ""
        self.prompt = prompt
        self.choices = choices
        self.answer_index = answer_index
        self.explanation = explanation
        self.domain_prompt = domain_prompt

    def check(self, answer: Any) -> bool:
        """answer is a 1-based choice index (int) or raw text."""
        if self.choices:
            try:
                return int(answer) - 1 == self.answer_index
            except (TypeError, ValueError):
                return False
        raise NotImplementedError("free-form questions must subclass check()")

    def reference_answer(self) -> str:
        if self.choices and self.answer_index is not None:
            return self.choices[self.answer_index]
        return str(getattr(self, "truth", ""))

    def format_player_answer(self, answer: Any) -> str:
        if self.choices:
            try:
                idx = int(answer) - 1
                if 0 <= idx < len(self.choices):
                    return self.choices[idx]
            except (TypeError, ValueError):
                pass
        return str(answer)

    def public(self) -> dict:
        """What the client is allowed to see before the bet resolves."""
        return {
            "qid": self.qid,
            "prompt": self.prompt,
            "choices": self.choices,
            "type": type(self).__name__,
        }


class EstimationQuestion(Question):
    """Numeric estimate, correct if within a tolerance factor of the truth.

    The confidence bet is about being inside the tolerance, which is
    stated up front so the bet is well-defined.
    """

    def __init__(self, prompt: str, truth: float, tolerance: float,
                 explanation: str = "", clean_prompt: str = "") -> None:
        super().__init__(prompt, None, None, explanation)
        self.truth = truth
        self.tolerance = tolerance
        self.clean_prompt = clean_prompt or prompt

    def check(self, answer: Any) -> bool:
        guess = parse_numeric_guess(answer)
        if guess is None:
            return False
        return abs(guess - self.truth) <= self.tolerance * abs(self.truth)

    def accepted_bounds(self) -> tuple:
        delta = self.tolerance * abs(self.truth)
        return (self.truth - delta, self.truth + delta)

    def reference_answer(self) -> str:
        lo, hi = self.accepted_bounds()
        return f"{format_number(self.truth)} (accepted: {format_number(round(lo, 2))} – {format_number(round(hi, 2))})"

    def format_player_answer(self, answer: Any) -> str:
        guess = parse_numeric_guess(answer)
        if guess is not None:
            return format_number(guess)
        return str(answer)

    def public(self) -> dict:
        data = super().public()
        data["tolerance"] = self.tolerance
        data["clean_prompt"] = self.clean_prompt
        return data


class BinaryQuestion(Question):
    """Yes/no question with a known ground truth (used for testing/demo)."""

    def __init__(self, prompt: str, truth: bool, explanation: str = "") -> None:
        super().__init__(prompt, None, None, explanation)
        self.truth = truth

    def check(self, answer: Any) -> bool:
        if isinstance(answer, bool):
            return answer == self.truth
        return str(answer).strip().lower().startswith("y") == self.truth

    def reference_answer(self) -> str:
        return "Yes" if self.truth else "No"


class ForecastQuestion(Question):
    """Yes/no question about the future, resolved later by the player.

    The engine never resolves these immediately; they go into a pending queue
    and the player reports the outcome once known.
    """

    def __init__(self, prompt: str, resolve_by: str, explanation: str = "",
                 known_outcome: Optional[bool] = None) -> None:
        super().__init__(prompt, None, None, explanation)
        self.resolve_by = resolve_by
        self.known_outcome = known_outcome
        self.domain_prompt = (
            "How confident are you in your Yes/No call, 50-99%?"
        )

    def check(self, answer: Any) -> bool:
        raise RuntimeError("Forecasts are resolved by the player, not by check()")

    def public(self) -> dict:
        data = super().public()
        data["resolve_by"] = self.resolve_by
        return data
