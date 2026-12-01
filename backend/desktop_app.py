from __future__ import annotations

import json
import os
import socket
import sys
import threading
import time
import urllib.request
import webbrowser
from pathlib import Path

# Guard stdout/stderr if packaged without a console window.
if sys.stdout is None:
    sys.stdout = open(os.devnull, "w", encoding="utf-8")
if sys.stderr is None:
    sys.stderr = open(os.devnull, "w", encoding="utf-8")

BACKEND_DIR = Path(__file__).resolve().parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import uvicorn  # noqa: E402
from app.main import app  # noqa: E402

DEFAULT_HOST = "127.0.0.1"
DEFAULT_PORT = 8765


def _is_our_server_running(host: str, port: int) -> bool:
    try:
        with urllib.request.urlopen(f"http://{host}:{port}/api/health", timeout=0.6) as resp:
            if resp.status != 200:
                return False
            data = json.loads(resp.read().decode("utf-8"))
            if data.get("status") != "ok":
                return False
        with urllib.request.urlopen(f"http://{host}:{port}/api/meta", timeout=0.6) as meta_resp:
            meta = json.loads(meta_resp.read().decode("utf-8"))
            return any(a.get("id") == "sSFCM" for a in meta.get("algorithms", []))
    except Exception:
        return False


def _pick_port(host: str, preferred: int) -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        if sock.connect_ex((host, preferred)) != 0:
            try:
                with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as bind_sock:
                    bind_sock.bind((host, preferred))
                    return preferred
            except OSError:
                pass
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as free_sock:
        free_sock.bind((host, 0))
        return int(free_sock.getsockname()[1])


def _open_browser_when_ready(host: str, port: int) -> None:
    url = f"http://{host}:{port}"
    deadline = time.monotonic() + 15.0
    while time.monotonic() < deadline:
        try:
            with socket.create_connection((host, port), timeout=0.25):
                webbrowser.open(url)
                return
        except OSError:
            time.sleep(0.08)


def main() -> None:
    if _is_our_server_running(DEFAULT_HOST, DEFAULT_PORT):
        webbrowser.open(f"http://{DEFAULT_HOST}:{DEFAULT_PORT}")
        return

    port = _pick_port(DEFAULT_HOST, DEFAULT_PORT)
    print(f"Phong Thi Nghiem Fuzzy K-Means dang chay tai: http://{DEFAULT_HOST}:{port}")
    print("Giu cua so nay mo khi su dung. Dong cua so hoac nhan Ctrl+C de tat ung dung.")

    threading.Thread(target=_open_browser_when_ready, args=(DEFAULT_HOST, port), daemon=True).start()
    config = uvicorn.Config(
        app=app,
        host=DEFAULT_HOST,
        port=port,
        log_level="warning",
        log_config=None,
    )
    server = uvicorn.Server(config)
    server.run()


if __name__ == "__main__":
    main()
