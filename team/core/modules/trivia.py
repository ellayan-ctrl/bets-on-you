"""Trivia module: general-knowledge multiple choice."""

from typing import List

from ..module import BankMixin
from ..questions import Question

QUESTIONS: List[dict] = [
    {"prompt": "Which planet has the most moons?",
     "choices": ["Jupiter", "Saturn", "Uranus", "Neptune"],
     "answer": 1,
     "explanation": "Saturn passed Jupiter after batches of discoveries in 2023-2025, holding well over 250 confirmed moons."},
    {"prompt": "Who wrote 'The Master and Margarita'?",
     "choices": ["Nabokov", "Bulgakov", "Pasternak", "Grossman"],
     "answer": 1,
     "explanation": "Mikhail Bulgakov, written in secret under Stalin and published decades after his death."},
    {"prompt": "What is the capital of Australia?",
     "choices": ["Sydney", "Melbourne", "Canberra", "Perth"],
     "answer": 2,
     "explanation": "Canberra, built as a compromise between rivals Sydney and Melbourne."},
    {"prompt": "Which element has the chemical symbol 'W'?",
     "choices": ["Vanadium", "Yttrium", "Waterstonium", "Wolfram (Tungsten)"],
     "answer": 3,
     "explanation": "Tungsten's symbol W comes from its German name, Wolfram."},
    {"prompt": "In what year did the Berlin Wall fall?",
     "choices": ["1987", "1989", "1991", "1993"],
     "answer": 1,
     "explanation": "November 9, 1989."},
    {"prompt": "Which of these animals is a ruminant?",
     "choices": ["Horse", "Pig", "Deer", "Rabbit"],
     "answer": 2,
     "explanation": "Deer have four-chambered stomachs. Rabbits re-ingest caecotrophs instead, which is not rumination."},
    {"prompt": "Who painted 'The Garden of Earthly Delights'?",
     "choices": ["Bruegel", "Durer", "Van Eyck", "Bosch"],
     "answer": 3,
     "explanation": "Hieronymus Bosch, circa 1500."},
    {"prompt": "What's the largest organ of the human body?",
     "choices": ["Liver", "Brain", "Skin", "Lungs"],
     "answer": 2,
     "explanation": "Skin, about 2 square meters and up to 15% of body weight."},
    {"prompt": "The Treaty of Westphalia ended which conflict?",
     "choices": ["The Hundred Years' War", "The Thirty Years' War", "The War of the Spanish Succession", "The Napoleonic Wars"],
     "answer": 1,
     "explanation": "1648, ending the Thirty Years' War (and the Eighty Years' Dutch revolt)."},
    {"prompt": "How many strings does a standard violin have?",
     "choices": ["4", "5", "6", "7"],
     "answer": 0,
     "explanation": "Four strings tuned G, D, A, E."},
    {"prompt": "Which of these bodies of water is the saltiest?",
     "choices": ["Dead Sea", "Red Sea", "Caspian Sea", "Baltic Sea"],
     "answer": 0,
     "explanation": "The Dead Sea, around 34% salinity — nearly 10x ocean water."},
    {"prompt": "What is the most abundant gas in Earth's atmosphere?",
     "choices": ["Oxygen", "Nitrogen", "Carbon dioxide", "Argon"],
     "answer": 1,
     "explanation": "Nitrogen makes up about 78% of dry air; oxygen is ~21%."},
    {"prompt": "Which mathematician's incompleteness theorems proved limits of formal axiomatic systems?",
     "choices": ["Alan Turing", "David Hilbert", "Bertrand Russell", "Kurt Gödel"],
     "answer": 3,
     "explanation": "Kurt Gödel published his two incompleteness theorems in 1931."},
    {"prompt": "Which ocean current warms Western Europe relative to other regions at the same latitude?",
     "choices": ["Kuroshio Current", "Humboldt Current", "North Atlantic Drift (Gulf Stream)", "Benguela Current"],
     "answer": 2,
     "explanation": "The Gulf Stream / North Atlantic Drift carries warm tropical water northeastward toward Europe."},
    {"prompt": "Which programming language introduced the actor model to telecom switches at Ericsson in the 1980s?",
     "choices": ["Erlang", "Ada", "Smalltalk", "Prolog"],
     "answer": 0,
     "explanation": "Erlang was created by Joe Armstrong, Robert Virding, and Mike Williams at Ericsson CSLab."},
    {"prompt": "Which spice comes from the dried stigma of a crocus flower?",
     "choices": ["Cardamom", "Turmeric", "Sumac", "Saffron"],
     "answer": 3,
     "explanation": "Saffron threads are hand-harvested stigmas of Crocus sativus."},
]


class TriviaModule(BankMixin):
    key = "trivia"
    name = "Trivia"
    blurb = "General knowledge. You either know it or you don't — the point is knowing which is which."
    domain_prompt = "How sure are you that your pick is right?"

    def __init__(self) -> None:
        bank = [
            Question(raw["prompt"], raw["choices"], raw["answer"],
                     raw["explanation"], self.domain_prompt)
            for raw in QUESTIONS
        ]
        self._build_bank(self.key, bank)
