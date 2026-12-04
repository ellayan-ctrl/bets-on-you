"""Estimation module: Fermi-style quantity questions.

The player guesses a number; the bet is their confidence that the guess
is within the stated tolerance of the truth. This mirrors real
estimation: you rarely nail the exact number, the skill is knowing your
error bars.
"""

from typing import List

from ..module import BankMixin
from ..questions import EstimationQuestion

QUESTIONS: List[dict] = [
    {"prompt": "How many bones are in an adult human body?", "truth": 206,
     "tolerance": 0.15, "explanation": "206 (babies start around 270; bones fuse as you grow)."},
    {"prompt": "How many minutes does it take sunlight to reach Earth?", "truth": 8.3,
     "tolerance": 0.3, "explanation": "About 8 minutes 20 seconds (~499 seconds)."},
    {"prompt": "How many keys are on a standard full-size piano?", "truth": 88,
     "tolerance": 0.1, "explanation": "88 keys (52 white, 36 black)."},
    {"prompt": "How deep is the deepest point of the ocean, in meters?", "truth": 10935,
     "tolerance": 0.25, "explanation": "Challenger Deep in the Mariana Trench, ~10,935 m (about 11 km)."},
    {"prompt": "How many people live in Tokyo's metropolitan area (millions)?", "truth": 37,
     "tolerance": 0.25, "explanation": "~37 million, the largest metro area on Earth."},
    {"prompt": "How many moons does Mars have?", "truth": 2,
     "tolerance": 0.5, "explanation": "Two small moons: Phobos and Deimos."},
    {"prompt": "What percentage of Earth's surface is ocean?", "truth": 71,
     "tolerance": 0.08, "explanation": "About 71% water, 29% land."},
    {"prompt": "How fast does a commercial jet cruise, in km/h?", "truth": 900,
     "tolerance": 0.25, "explanation": "~900 km/h, around Mach 0.82–0.85."},
    {"prompt": "How tall is the Eiffel Tower, in meters (excluding antennas)?", "truth": 300,
     "tolerance": 0.15, "explanation": "300 m to the architectural top; ~330 m including broadcast antennas."},
    {"prompt": "How many letters are in the German alphabet?", "truth": 26,
     "tolerance": 0.15, "explanation": "26 ISO Latin letters, plus 4 extra characters (ä, ö, ü, ß) not counted as base letters."},
    {"prompt": "Roughly how many human heartbeats per day?", "truth": 100000,
     "tolerance": 0.3, "explanation": "~100,000 beats per day (around 70 bpm × 1,440 minutes)."},
    {"prompt": "How many time zones does Russia span?", "truth": 11,
     "tolerance": 0.2, "explanation": "11 contiguous time zones, from Kaliningrad (UTC+2) to Kamchatka (UTC+12)."},
    {"prompt": "What is the speed of sound in dry air at 20°C, in meters per second?", "truth": 343,
     "tolerance": 0.15, "explanation": "343 m/s (about 1,235 km/h)."},
    {"prompt": "How many countries are members of the United Nations?", "truth": 193,
     "tolerance": 0.08, "explanation": "193 UN member states (plus 2 observer states)."},
    {"prompt": "What is the distance from Earth to the Moon, in kilometers?", "truth": 384400,
     "tolerance": 0.25, "explanation": "Mean orbital distance is ~384,400 km."},
    {"prompt": "At standard pressure, at what temperature in Kelvin does water boil?", "truth": 373.15,
     "tolerance": 0.05, "explanation": "373.15 K (100°C + 273.15)."},
]


class EstimationModule(BankMixin):
    key = "estimation"
    name = "Estimation"
    blurb = "Fermi questions. Your number won't be exact; the bet is whether it's inside your error bar."
    domain_prompt = "How confident are you that your estimate is within the stated tolerance?"

    def __init__(self) -> None:
        bank = []
        for raw in QUESTIONS:
            q = EstimationQuestion(
                f"{raw['prompt']} (within {int(raw['tolerance'] * 100)}% "
                f"of the truth counts as correct)",
                float(raw["truth"]),
                float(raw["tolerance"]),
                raw["explanation"],
                clean_prompt=raw["prompt"],
            )
            q.domain_prompt = self.domain_prompt
            bank.append(q)
        self._build_bank(self.key, bank)
