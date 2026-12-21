"""Runs the collector against a fake web: every address answers the same way, without leaving this machine.
    python tests/fake_web.py <empty|404> <collector arguments...>
'empty' answers 200 with an empty page; '404' answers 404 Not Found. Pauses between requests are skipped."""
import os
import sys
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "collector"))

import requests  # noqa: E402

MODE = sys.argv[1]
CALLS = {"get": 0, "post": 0}


class FakeResponse:
    def __init__(self, url):
        self.url = url
        self.status_code = 404 if MODE == "404" else 200
        self.text = ""
        self.content = b""
        self.headers = {}
        self.ok = self.status_code == 200

    def json(self):
        raise ValueError("empty page")


class FakeSession:
    def __init__(self):
        self.headers = {}

    def get(self, url, **kw):
        CALLS["get"] += 1
        return FakeResponse(url)

    def post(self, url, **kw):
        CALLS["post"] += 1
        return FakeResponse(url)

    def close(self):
        pass


requests.Session = FakeSession
time.sleep = lambda s: None

import car_collector as cc  # noqa: E402

try:
    cc.main(sys.argv[2:])
finally:
    print(f"fake web: {CALLS['get']} pages asked for, {CALLS['post']} messages", flush=True)
