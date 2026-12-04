"""Bet on Yourself — HTTP API & Web App Server (Vercel + Local).

Stateless single-round scoring, Team Mode Wisdom-of-the-Crowd pooling,
and deterministic seeded Team Challenges. Shares the `core/` engine
verbatim with `cli.py`.

Endpoints:
  GET  /                              Web UI (public/index.html)
  GET  /api/health                    Health check
  GET  /api/modules                   Module list + question counts
  GET  /api/question?module=key       Random question (supports ?exclude=q1,q2 & module=mixed)
  POST /api/score                     {qid, answer, confidence} -> scored round
  POST /api/resolve                   {probability|confidence, happened, [prediction]} -> forecast score
  POST /api/stats                     {rounds} -> CalibrationTracker summary & curve
  POST /api/team/score-round          {qid, submissions} -> multi-player + Crowd Consensus score
  GET|POST /api/team/challenge        Create or fetch a seeded Challenge Deck + room leaderboard
  POST /api/team/challenge/submit     Score a player's full challenge run & mint signed share token
  POST /api/team/challenge/import     Verify & decode a teammate's signed result token
"""

import os
import sys
import time

# api/index.py lives at solo/api/index.py
# ROOT_DIR = solo/ whether Vercel runs from repo root or from solo/
ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# When deployed from repo root, __file__ = solo/api/index.py so ROOT_DIR = solo/ ✓
# But if Vercel resolves to repo root, solo/core/ won't be on the path — add it explicitly
SOLO_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
SOLO_DIR = os.path.normpath(SOLO_DIR)
for d in (ROOT_DIR, SOLO_DIR):
    if d not in sys.path:
        sys.path.insert(0, d)

from urllib.parse import parse_qs, urlencode
from flask import Flask, jsonify, request, send_from_directory

from core import (
    CalibrationTracker,
    MODULES,
    brier,
    build_challenge_deck,
    decode_result_token,
    describe_calibration,
    encode_result_token,
    find_question,
    generate_room_code,
    get_room_state,
    module_summaries,
    normalize_code,
    pick_question,
    save_room_entry,
    score_team_round,
)
from core.modules import INSTANT_MODULE_KEYS
from core.questions import ForecastQuestion

PUBLIC_DIR = os.path.join(SOLO_DIR, "public")
API_SUBPATHS = ("health", "modules", "question", "score", "resolve", "stats", "team")


class VercelPathMiddleware:
    """Normalize WSGI PATH_INFO across Vercel serverless rewrites and local dev."""

    def __init__(self, wsgi_app):
        self.wsgi_app = wsgi_app

    def __call__(self, environ, start_response):
        path = environ.get("PATH_INFO", "") or "/"
        qs = environ.get("QUERY_STRING", "") or ""

        # 1. Explicit __path query param from vercel.json rewrite: /api/index?__path=$1
        if "__path=" in qs and path in ("/", "/index", "/index.py", "/api", "/api/", "/api/index", "/api/index.py"):
            parsed = parse_qs(qs, keep_blank_values=True)
            sub_list = parsed.pop("__path", None)
            if sub_list and sub_list[0]:
                sub = sub_list[0].lstrip("/")
                path = f"/api/{sub}" if not sub.startswith("api/") else f"/{sub}"
                environ["PATH_INFO"] = path
                environ["QUERY_STRING"] = urlencode(parsed, doseq=True)

        # 2. Fallback: check raw request URI if Vercel rewrote PATH_INFO to /api/index(.py)
        elif path in ("/api/index", "/api/index.py", "/index.py"):
            raw_uri = (
                environ.get("HTTP_X_VERCEL_ORIGINAL_PATH")
                or environ.get("REQUEST_URI")
                or environ.get("RAW_URI")
                or ""
            )
            raw_path = raw_uri.split("?", 1)[0]
            if raw_path.startswith("/api/") and raw_path not in ("/api/index", "/api/index.py"):
                environ["PATH_INFO"] = raw_path

        # 3. Prefix stripped (e.g. /question or /team/score-round)
        else:
            trimmed = path.lstrip("/")
            first_seg = trimmed.split("/", 1)[0]
            if first_seg in API_SUBPATHS:
                environ["PATH_INFO"] = f"/api/{trimmed}"

        return self.wsgi_app(environ, start_response)


app = Flask(__name__, static_folder=PUBLIC_DIR, static_url_path="")
app.wsgi_app = VercelPathMiddleware(app.wsgi_app)


def bad(msg: str, code: int = 400):
    return jsonify({"error": msg}), code


def read_confidence(payload: dict, lo: float = 0.10, hi: float = 0.99):
    val = payload.get("confidence")
    if val is None:
        val = payload.get("probability")
    if val is None:
        return None, bad(f"confidence is required ({lo:.2f}-{hi:.2f})")
    try:
        p = float(val)
    except (TypeError, ValueError):
        return None, bad("confidence must be a number")
    if not lo <= p <= hi:
        return None, bad(f"confidence must be between {lo:.2f} and {hi:.2f}")
    return p, None


@app.get("/")
def index():
    return send_from_directory(PUBLIC_DIR, "index.html")


@app.get("/api/health")
def health():
    return jsonify({"ok": True})


@app.get("/api/modules")
def modules():
    return jsonify({
        "modules": module_summaries(),
        "instant_modules": list(INSTANT_MODULE_KEYS),
    })


@app.get("/api/question")
def question():
    key = request.args.get("module", "trivia").strip().lower()
    if key != "mixed" and key not in MODULES:
        return bad(f"unknown module '{key}'", 404)

    raw_exclude = request.args.get("exclude", "")
    exclude = [x.strip() for x in raw_exclude.split(",") if x.strip()]

    mod, q = pick_question(key, exclude_qids=exclude)
    data = q.public()
    data["module"] = mod.key
    data["module_name"] = mod.name
    data["domain_prompt"] = q.domain_prompt
    data["resolve_by"] = getattr(q, "resolve_by", None)
    return jsonify(data)


@app.post("/api/score")
def score():
    payload = request.get_json(force=True, silent=True) or {}
    qid = payload.get("qid")
    if not qid:
        return bad("qid is required")
    mod, q = find_question(qid)
    if q is None:
        return bad(f"unknown qid '{qid}'", 404)
    if isinstance(q, ForecastQuestion):
        return bad("forecasting questions are scored via /api/resolve once the outcome is known")
    if "answer" not in payload or str(payload.get("answer", "")).strip() == "":
        return bad("answer is required")

    confidence, err = read_confidence(payload)
    if err:
        return err

    ans = payload.get("answer")
    correct = q.check(ans)
    return jsonify({
        "qid": qid,
        "correct": correct,
        "confidence": confidence,
        "brier": brier(confidence, correct),
        "explanation": q.explanation,
        "module": mod.key,
        "formatted_answer": q.format_player_answer(ans),
        "reference_answer": q.reference_answer(),
    })


@app.post("/api/resolve")
def resolve():
    """Score a self-reported forecast outcome."""
    payload = request.get_json(force=True, silent=True) or {}
    if "happened" not in payload or not isinstance(payload["happened"], bool):
        if "happened" not in payload:
            return bad("happened (true/false) is required")
    happened = bool(payload["happened"])

    if "prediction" in payload and payload["prediction"] is not None:
        confidence, err = read_confidence(payload, 0.50, 0.99)
        if err:
            return err
        pred_raw = payload["prediction"]
        if isinstance(pred_raw, bool):
            pred_yes = pred_raw
        else:
            pred_yes = str(pred_raw).strip().lower() in ("yes", "y", "true", "1")
        correct = happened == pred_yes
        score_val = brier(confidence, correct)
        return jsonify({
            "brier": score_val,
            "correct": correct,
            "prediction": pred_yes,
            "happened": happened,
            "confidence": confidence,
            "note": "Record this round with your local history or client store.",
        })

    confidence, err = read_confidence(payload, 0.01, 0.99)
    if err:
        return err
    return jsonify({
        "brier": brier(confidence, happened),
        "correct": happened if confidence >= 0.5 else (not happened),
        "happened": happened,
        "confidence": confidence,
        "note": "Record this round with your local history or client store.",
    })


@app.post("/api/stats")
def stats():
    payload = request.get_json(force=True, silent=True) or {}
    rounds = payload.get("rounds")
    if not isinstance(rounds, list):
        return bad("rounds list is required")
    tracker = CalibrationTracker()
    for r in rounds[:1000]:
        try:
            c = float(r.get("confidence", 0.5))
            ok = bool(r.get("correct", False))
            mod = str(r.get("module", ""))
            if 0.10 <= c <= 1.0:
                tracker.add(c, ok, module=mod)
        except (TypeError, ValueError):
            continue
    return jsonify(tracker.summary())


@app.post("/api/team/score-round")
def team_score_round():
    payload = request.get_json(force=True, silent=True) or {}
    qid = payload.get("qid")
    if not qid:
        return bad("qid is required")
    mod, q = find_question(qid)
    if q is None:
        return bad(f"unknown qid '{qid}'", 404)
    if isinstance(q, ForecastQuestion):
        return bad("forecasting questions cannot be scored immediately in team mode")

    submissions = payload.get("submissions")
    if not isinstance(submissions, list) or len(submissions) < 1:
        return bad("submissions must be a non-empty list of {player, answer, confidence}")

    cleaned = []
    for sub in submissions[:16]:
        if not isinstance(sub, dict):
            return bad("each submission must be an object")
        if "answer" not in sub or str(sub.get("answer", "")).strip() == "":
            return bad(f"answer is required for {sub.get('player', 'player')}")
        conf, err = read_confidence(sub)
        if err:
            return err
        cleaned.append({
            "player": str(sub.get("player") or "Player").strip()[:32] or "Player",
            "answer": sub.get("answer"),
            "confidence": conf,
        })

    result = score_team_round(q, mod.key, cleaned)
    return jsonify(result)


@app.route("/api/team/challenge", methods=["GET", "POST"])
def team_challenge():
    if request.method == "POST":
        payload = request.get_json(force=True, silent=True) or {}
        raw_code = payload.get("code") or generate_room_code()
        module_key = str(payload.get("module") or "mixed").strip().lower()
        rounds = payload.get("rounds", 5)
    else:
        raw_code = request.args.get("code") or generate_room_code()
        module_key = request.args.get("module", "mixed").strip().lower()
        rounds = request.args.get("rounds", 5)

    try:
        rounds_int = max(1, min(int(rounds), 15))
    except (TypeError, ValueError):
        return bad("rounds must be an integer between 1 and 15")

    if module_key != "mixed" and module_key not in INSTANT_MODULE_KEYS:
        return bad(f"module must be 'mixed' or one of {', '.join(INSTANT_MODULE_KEYS)}")

    code = normalize_code(raw_code)
    deck = build_challenge_deck(code, module_key=module_key, rounds=rounds_int)
    room = get_room_state(code)
    return jsonify({
        "code": code,
        "module": module_key,
        "rounds": len(deck),
        "deck": deck,
        "entries": room.get("entries", []),
    })


@app.post("/api/team/challenge/submit")
def team_challenge_submit():
    payload = request.get_json(force=True, silent=True) or {}
    code = normalize_code(payload.get("code") or "")
    module_key = str(payload.get("module") or "mixed").strip().lower()
    player = str(payload.get("player") or "").strip()[:28]
    answers = payload.get("answers")

    if not player:
        return bad("player name is required")
    if not isinstance(answers, list) or not answers:
        return bad("answers list is required")

    tracker = CalibrationTracker()
    scored_rounds = []
    round_briers = []

    for item in answers[:20]:
        qid = item.get("qid")
        mod, q = find_question(qid)
        if q is None or isinstance(q, ForecastQuestion):
            return bad(f"invalid qid '{qid}'")
        conf, err = read_confidence(item)
        if err:
            return err
        ans = item.get("answer")
        correct = q.check(ans)
        b = brier(conf, correct)
        tracker.add(conf, correct, module=mod.key, question=q.prompt)
        round_briers.append(round(b, 4))
        scored_rounds.append({
            "qid": qid,
            "prompt": q.prompt,
            "module": mod.key,
            "formatted_answer": q.format_player_answer(ans),
            "reference_answer": q.reference_answer(),
            "correct": correct,
            "confidence": conf,
            "brier": b,
            "explanation": q.explanation,
        })

    entry = {
        "code": code,
        "module": module_key,
        "rounds": len(scored_rounds),
        "player": player,
        "mean_brier": round(tracker.mean_brier or 0.25, 4),
        "accuracy": round(tracker.accuracy or 0.0, 4),
        "mean_confidence": round(tracker.mean_confidence or 0.5, 4),
        "round_briers": round_briers,
        "archetype": tracker.archetype(),
        "timestamp": int(time.time()),
    }
    token = encode_result_token(entry)
    entry["share_token"] = token
    room = save_room_entry(code, module_key, len(scored_rounds), entry)

    return jsonify({
        "entry": entry,
        "share_token": token,
        "scored_rounds": scored_rounds,
        "entries": room.get("entries", []),
    })


@app.post("/api/team/challenge/import")
def team_challenge_import():
    payload = request.get_json(force=True, silent=True) or {}
    token = str(payload.get("token") or "").strip()
    decoded = decode_result_token(token)
    if not decoded:
        return bad("Invalid or corrupted result token")
    decoded["share_token"] = token
    room = save_room_entry(decoded["code"], decoded["module"], decoded["rounds"], decoded)
    return jsonify({
        "entry": decoded,
        "entries": room.get("entries", []),
    })


@app.errorhandler(404)
def fallback_spa(err):
    if request.path.startswith("/api/"):
        return bad("endpoint not found", 404)
    return send_from_directory(PUBLIC_DIR, "index.html")


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    app.run(host="127.0.0.1", port=port, debug=True)
