"""Comprehensive test suite for Bet on Yourself (core, modules, team mode, CLI helpers, and Flask API)."""

import json
import os
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

from api.index import app
from core import (
    CalibrationTracker,
    MODULES,
    Session,
    TeamMatch,
    brier,
    build_challenge_deck,
    decode_result_token,
    encode_result_token,
    find_question,
    load_history,
    module_summaries,
    pick_question,
    save_history,
    score_team_round,
)
from core.questions import BinaryQuestion, EstimationQuestion, ForecastQuestion, parse_numeric_guess


class CoreEngineTests(unittest.TestCase):
    def test_brier_math(self):
        self.assertAlmostEqual(brier(0.50, True), 0.25)
        self.assertAlmostEqual(brier(0.50, False), 0.25)
        self.assertAlmostEqual(brier(0.80, True), 0.04)
        self.assertAlmostEqual(brier(0.80, False), 0.64)

    def test_numeric_guess_parsing_and_estimation(self):
        self.assertEqual(parse_numeric_guess("100k"), 100000.0)
        self.assertEqual(parse_numeric_guess("37m"), 37000000.0)
        self.assertEqual(parse_numeric_guess("10,935"), 10935.0)
        self.assertEqual(parse_numeric_guess("71%"), 71.0)
        self.assertIsNone(parse_numeric_guess("not-a-number"))

        eq = EstimationQuestion("Heartbeats?", 100000, 0.3)
        self.assertTrue(eq.check("100k"))
        self.assertTrue(eq.check("85,000"))
        self.assertFalse(eq.check("40k"))

    def test_calibration_tracker_bins_have_no_gaps(self):
        t = CalibrationTracker()
        # Previously 0.5995 fell between (0.50, 0.599) and (0.60, 0.699)
        for conf in (0.50, 0.5995, 0.60, 0.75, 0.8999, 0.99):
            t.add(conf, True, module="trivia")
        curve = t.curve()
        total_binned = sum(row["n"] for row in curve)
        self.assertEqual(total_binned, 6)
        self.assertAlmostEqual(t.accuracy, 1.0)
        self.assertIsNotNone(t.calibration_error)

    def test_history_persistence(self):
        t = CalibrationTracker()
        t.add(0.8, True, module="trivia", question="Test?")
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, "hist.json")
            save_history(t, path)
            loaded = load_history(path)
            self.assertEqual(len(loaded.rounds), 1)
            self.assertAlmostEqual(loaded.mean_brier, 0.04)

    def test_all_modules_and_balanced_choices(self):
        summaries = module_summaries()
        self.assertEqual(len(summaries), 4)
        # README example trivia-000 choice 2 = Saturn must stay correct
        mod, q0 = find_question("trivia-000")
        self.assertEqual(mod.key, "trivia")
        self.assertTrue(q0.check(2))

        # Diagnosis choices should have varied answer indices across 0..3
        diag = MODULES["diagnosis"]
        ans_indices = {q.answer_index for q in diag.bank.values()}
        self.assertEqual(ans_indices, {0, 1, 2, 3})


class TeamModeTests(unittest.TestCase):
    def test_team_crowd_consensus_mc(self):
        _, q = find_question("trivia-000")  # Correct 1-based answer is 2
        outcome = score_team_round(q, "trivia", [
            {"player": "Alex", "answer": 2, "confidence": 0.85},
            {"player": "Maya", "answer": 2, "confidence": 0.75},
            {"player": "Sam", "answer": 1, "confidence": 0.60},
        ])
        self.assertEqual(outcome["crowd"]["answer"], 2)
        self.assertTrue(outcome["crowd"]["correct"])
        self.assertIn("Alex", outcome["mvp_players"])

    def test_team_crowd_consensus_estimation_median(self):
        _, q = find_question("estimation-000")  # 206 bones ±15%
        outcome = score_team_round(q, "estimation", [
            {"player": "Low", "answer": "150", "confidence": 0.70},
            {"player": "Mid", "answer": "205", "confidence": 0.80},
            {"player": "High", "answer": "310", "confidence": 0.70},
        ])
        # Individual Low and High miss, but Crowd Median (205) hits!
        self.assertTrue(outcome["crowd"]["correct"])
        self.assertTrue(outcome["crowd"]["beat_average"])

    def test_deterministic_challenge_deck_and_tokens(self):
        d1 = build_challenge_deck("ORBIT-777", module_key="mixed", rounds=6)
        d2 = build_challenge_deck("orbit-777", module_key="mixed", rounds=6)
        self.assertEqual([x["qid"] for x in d1], [x["qid"] for x in d2])
        self.assertEqual(len(d1), 6)

        token = encode_result_token({
            "code": "ORBIT-777",
            "module": "mixed",
            "rounds": 5,
            "player": "Ella",
            "mean_brier": 0.112,
            "accuracy": 0.8,
            "mean_confidence": 0.78,
            "round_briers": [0.04, 0.09, 0.25, 0.09, 0.09],
        })
        decoded = decode_result_token(token)
        self.assertIsNotNone(decoded)
        self.assertEqual(decoded["player"], "Ella")
        self.assertAlmostEqual(decoded["mean_brier"], 0.112)
        # Tampered token must be rejected
        self.assertIsNone(decode_result_token(token[:-2] + "XX"))

    def test_team_match_class(self):
        match = TeamMatch(["Alpha", "Beta"])
        _, q = find_question("trivia-000")
        match.record_round(q, "trivia", [
            {"player": "Alpha", "answer": 2, "confidence": 0.90},
            {"player": "Beta", "answer": 1, "confidence": 0.90},
        ])
        lb = match.leaderboard()
        self.assertEqual(lb[0]["player"], "Alpha")
        self.assertLess(lb[0]["mean_brier"], lb[1]["mean_brier"])


class ApiTests(unittest.TestCase):
    def setUp(self):
        self.client = app.test_client()

    def test_index_and_static_assets(self):
        with self.client.get("/") as r:
            self.assertEqual(r.status_code, 200)
            self.assertIn(b"Bet on Yourself", r.data)

        with self.client.get("/styles.css") as css:
            self.assertEqual(css.status_code, 200)

        with self.client.get("/app.js") as js:
            self.assertEqual(js.status_code, 200)

    def test_solo_endpoints(self):
        h = self.client.get("/api/health")
        self.assertEqual(h.status_code, 200)
        self.assertTrue(h.get_json()["ok"])

        m = self.client.get("/api/modules").get_json()
        self.assertEqual(len(m["modules"]), 4)

        q = self.client.get("/api/question?module=mixed").get_json()
        self.assertIn("qid", q)
        self.assertNotIn("answer_index", q)
        self.assertNotIn("truth", q)

        sc = self.client.post("/api/score", json={
            "qid": "trivia-000",
            "answer": 2,
            "confidence": 0.8,
        })
        self.assertEqual(sc.status_code, 200)
        body = sc.get_json()
        self.assertTrue(body["correct"])
        self.assertAlmostEqual(body["brier"], 0.04)

    def test_forecast_resolve_both_modes(self):
        # Legacy README curl payload
        r1 = self.client.post("/api/resolve", json={"probability": 0.7, "happened": False})
        self.assertEqual(r1.status_code, 200)
        self.assertAlmostEqual(r1.get_json()["brier"], 0.49)

        # Yes/No prediction + 50-99% confidence
        r2 = self.client.post("/api/resolve", json={
            "prediction": "no",
            "confidence": 0.8,
            "happened": False,
        })
        self.assertEqual(r2.status_code, 200)
        self.assertTrue(r2.get_json()["correct"])
        self.assertAlmostEqual(r2.get_json()["brier"], 0.04)

    def test_team_endpoints(self):
        # 1. Huddle score-round
        tr = self.client.post("/api/team/score-round", json={
            "qid": "trivia-000",
            "submissions": [
                {"player": "Ella", "answer": 2, "confidence": 0.90},
                {"player": "Teammate", "answer": 2, "confidence": 0.70},
            ],
        })
        self.assertEqual(tr.status_code, 200)
        tr_data = tr.get_json()
        self.assertTrue(tr_data["crowd"]["correct"])
        self.assertEqual(tr_data["mvp_players"], ["Ella"])

        # 2. Seeded Challenge Deck + Submit + Import
        ch = self.client.post("/api/team/challenge", json={
            "code": "TEST-999",
            "module": "trivia",
            "rounds": 3,
        }).get_json()
        self.assertEqual(ch["code"], "TEST-999")
        self.assertEqual(len(ch["deck"]), 3)

        answers = [
            {"qid": q["qid"], "answer": 1, "confidence": 0.65}
            for q in ch["deck"]
        ]
        sub = self.client.post("/api/team/challenge/submit", json={
            "code": "TEST-999",
            "module": "trivia",
            "rounds": 3,
            "player": "Ella",
            "answers": answers,
        })
        self.assertEqual(sub.status_code, 200)
        sub_data = sub.get_json()
        self.assertIn("share_token", sub_data)

        imp = self.client.post("/api/team/challenge/import", json={
            "token": sub_data["share_token"],
        })
        self.assertEqual(imp.status_code, 200)
        self.assertEqual(imp.get_json()["entry"]["player"], "Ella")

    def test_vercel_rewrite_path_normalization(self):
        # 1. Explicit __path query rewrite from vercel.json: /api/index?__path=$1
        r1 = self.client.get("/api/index?__path=question&module=mixed")
        self.assertEqual(r1.status_code, 200)
        self.assertIn("qid", r1.get_json())

        # 2. Nested subpath via __path (e.g. team/score-round)
        r2 = self.client.post("/api/index?__path=team/score-round", json={
            "qid": "trivia-000",
            "submissions": [{"player": "A", "answer": 2, "confidence": 0.8}],
        })
        self.assertEqual(r2.status_code, 200)
        self.assertTrue(r2.get_json()["crowd"]["correct"])

        # 3. Raw REQUEST_URI fallback when PATH_INFO is /api/index.py
        r3 = self.client.get(
            "/api/index.py",
            environ_overrides={"REQUEST_URI": "/api/question?module=trivia"},
        )
        self.assertEqual(r3.status_code, 200)
        self.assertIn("qid", r3.get_json())

        # 4. Prefix-stripped path fallback (/question -> /api/question)
        r4 = self.client.get("/question?module=trivia")
        self.assertEqual(r4.status_code, 200)
        self.assertIn("qid", r4.get_json())


if __name__ == "__main__":
    unittest.main()
