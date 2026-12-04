"""Forecasting module: will X happen by Y?

These questions can't be resolved immediately by the app. The player makes a
Yes/No call with a 50-99% confidence bet; it's scored when the outcome is
known and reported. This is closest to real superforecasting practice:
predict, wait, resolve, score.
"""

from typing import List

from ..module import BankMixin
from ..questions import ForecastQuestion

FORECASTS: List[dict] = [
    {"prompt": "A major sports league adopts automated ball/strike calls in regular-season games before 2027.",
     "resolve_by": "2027-01-01"},
    {"prompt": "The next iPhone announcement includes an on-device model marketed as an 'AI assistant' with a new name.",
     "resolve_by": "2027-09-30"},
    {"prompt": "A prominent open-source project with 50k+ stars archives itself over an AI-licensing dispute before 2028.",
     "resolve_by": "2028-01-01"},
    {"prompt": "The S&P 500 ends the current calendar year higher than it started.",
     "resolve_by": "End of calendar year"},
    {"prompt": "A city of over 1M people bans private car traffic in its historic center before 2030.",
     "resolve_by": "2030-01-01"},
    {"prompt": "A chess engine using only classical search (no neural nets) re-enters the top 3 engines before 2028.",
     "resolve_by": "2028-01-01"},
    {"prompt": "A major airline operates a commercial passenger route powered at least 50% by synthetic e-fuel before 2028.",
     "resolve_by": "2028-01-01"},
    {"prompt": "A G7 nation enforces mandatory provenance watermarks on commercial AI-generated video before 2028.",
     "resolve_by": "2028-01-01"},
    {"prompt": "A crewed space mission orbits or lands on the Moon before 2029.",
     "resolve_by": "2029-01-01"},
    {"prompt": "Global solar + wind share of electricity generation surpasses 25% for a full calendar year before 2029.",
     "resolve_by": "2029-01-01"},
    {"prompt": "An AI system formally proves a previously open Erdős problem with machine-checked verification in Lean before 2028.",
     "resolve_by": "2028-01-01"},
    {"prompt": "US 10-year Treasury yield trades below 3.0% at any point before 2028.",
     "resolve_by": "2028-01-01"},
]


class ForecastingModule(BankMixin):
    key = "forecasting"
    name = "Forecasting"
    blurb = ("Real-world future events with resolution dates. Call Yes or No, "
             "bet your confidence, and score when the outcome is known.")
    domain_prompt = "How confident are you in your Yes/No forecast, 50-99%?"

    def __init__(self) -> None:
        bank = [ForecastQuestion(f["prompt"], f["resolve_by"]) for f in FORECASTS]
        self._build_bank(self.key, bank)
