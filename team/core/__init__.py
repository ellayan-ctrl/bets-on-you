"""Bet on Yourself — core engine: ask -> answer -> bet -> resolve -> score."""

from .engine import CalibrationTracker, Session, brier, describe_calibration, load_history, save_history
from .modules import INSTANT_MODULE_KEYS, MODULES, find_question, get_module, module_summaries, pick_question
from .team import (
    TeamMatch,
    build_challenge_deck,
    decode_result_token,
    encode_result_token,
    generate_room_code,
    get_room_state,
    normalize_code,
    save_room_entry,
    score_team_round,
)

__all__ = [
    "brier",
    "describe_calibration",
    "CalibrationTracker",
    "Session",
    "load_history",
    "save_history",
    "MODULES",
    "INSTANT_MODULE_KEYS",
    "get_module",
    "module_summaries",
    "find_question",
    "pick_question",
    "TeamMatch",
    "score_team_round",
    "build_challenge_deck",
    "generate_room_code",
    "normalize_code",
    "encode_result_token",
    "decode_result_token",
    "save_room_entry",
    "get_room_state",
]
