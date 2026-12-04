#!/usr/bin/env python3
"""Local launcher for Bet on Yourself Web UI & API.

Run `python app.py` (or click Run in PyCharm) to start the web server
and open the interface in your browser.
"""

import os
import socket
import threading
import webbrowser

from api.index import app


def find_open_port(preferred: int = 8000) -> int:
    for port in range(preferred, preferred + 20):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            if sock.connect_ex(("127.0.0.1", port)) != 0:
                return port
    return preferred


def launch(open_browser: bool = True) -> None:
    env_port = os.environ.get("PORT")
    port = int(env_port) if env_port else find_open_port(8000)
    url = f"http://127.0.0.1:{port}"
    print(f"\n  Bet on Yourself running at {url}")
    print("  Press Ctrl+C to stop.\n")
    if open_browser and os.environ.get("WERKZEUG_RUN_MAIN") != "true":
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    app.run(host="127.0.0.1", port=port, debug=False)


if __name__ == "__main__":
    launch(open_browser=os.environ.get("NO_BROWSER") != "1")
