"""Shared bank plumbing for modules.

A module owns an ordered bank of Questions with stable ids
(<module key>-<index>). The CLI draws randomly without repeats; the API
looks questions up by id (serverless is stateless, so ids are the
contract between "give me a question" and "score my answer").
"""

import random
from typing import Dict, Iterable, List, Optional

from .questions import Question


class BankMixin:
    def _build_bank(self, key: str, questions: List[Question]) -> None:
        self.key = key
        for i, q in enumerate(questions):
            q.qid = f"{key}-{i:03d}"
        self.bank: Dict[str, Question] = {q.qid: q for q in questions}
        self._pool: List[str] = list(self.bank)

    def next_question(self) -> Question:
        if not self._pool:
            self._pool = list(self.bank)
        return self.bank[self._pool.pop(random.randrange(len(self._pool)))]

    def sample_question(self, exclude: Optional[Iterable[str]] = None) -> Question:
        """Stateless draw that avoids client-supplied excluded qids when possible."""
        excluded = set(exclude or ())
        candidates = [qid for qid in self.bank if qid not in excluded]
        if not candidates:
            candidates = list(self.bank)
        return self.bank[random.choice(candidates)]

    def ordered_questions(self) -> List[Question]:
        return [self.bank[qid] for qid in sorted(self.bank)]

    def get_question(self, qid: str) -> Optional[Question]:
        return self.bank.get(qid)

    @property
    def count(self) -> int:
        return len(self.bank)
