"""Persistence for pending forecasts and play history."""

import json
import os

DATA_DIR = os.path.join(os.path.expanduser("~"), ".bet_on_yourself")
HISTORY_FILE = os.path.join(DATA_DIR, "history.json")
PENDING_FILE = os.path.join(DATA_DIR, "pending_forecasts.json")


def _load(path, default):
    if os.path.exists(path):
        with open(path) as f:
            return json.load(f)
    return default


def _save(path, data):
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    with open(path, "w") as f:
        json.dump(data, f, indent=2)


def load_pending():
    return _load(PENDING_FILE, [])


def save_pending(items):
    _save(PENDING_FILE, items)


def load_history_data():
    return _load(HISTORY_FILE, {"rounds": []})


def save_history_data(data):
    _save(HISTORY_FILE, data)
