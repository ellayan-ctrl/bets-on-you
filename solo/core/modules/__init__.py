"""Module registry: every module plugs into the same skeleton."""

import random
from typing import Dict, Iterable, List, Optional, Tuple

from ..module import BankMixin
from ..questions import Question
from .trivia import TriviaModule
from .estimation import EstimationModule
from .diagnosis import DiagnosisModule
from .forecasting import ForecastingModule

INSTANT_MODULE_KEYS = ("trivia", "estimation", "diagnosis")


def _registry() -> Dict:
    mods = [TriviaModule, EstimationModule, DiagnosisModule, ForecastingModule]
    return {m.key: m() for m in mods}


MODULES: Dict = _registry()


def get_module(key: str):
    if key not in MODULES:
        raise KeyError(f"Unknown module '{key}'. Available: {', '.join(sorted(MODULES))}")
    return MODULES[key]


def module_summaries() -> List[Dict]:
    return [
        {
            "key": k,
            "name": m.name,
            "blurb": m.blurb,
            "count": m.count,
            "instant": k in INSTANT_MODULE_KEYS,
        }
        for k, m in sorted(MODULES.items())
    ]


def find_question(qid: str) -> Tuple[Optional[object], Optional[Question]]:
    for mod in MODULES.values():
        q = mod.get_question(qid)
        if q is not None:
            return mod, q
    return None, None


def pick_question(module_key: str, exclude_qids: Optional[Iterable[str]] = None) -> Tuple[object, Question]:
    """Pick a random question from a specific module or 'mixed' (all instant modules)."""
    excluded = set(exclude_qids or ())
    if module_key == "mixed":
        pool: List[Tuple[object, Question]] = []
        for k in INSTANT_MODULE_KEYS:
            mod = MODULES[k]
            for qid, q in mod.bank.items():
                if qid not in excluded:
                    pool.append((mod, q))
        if not pool:
            for k in INSTANT_MODULE_KEYS:
                mod = MODULES[k]
                for q in mod.bank.values():
                    pool.append((mod, q))
        return random.choice(pool)

    mod = get_module(module_key)
    return mod, mod.sample_question(excluded)
