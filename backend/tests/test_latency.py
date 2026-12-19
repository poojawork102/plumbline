"""A slow or stuck Gemini must never hold a design request.

Regression: the old timeout wrapper used `with ThreadPoolExecutor()`, whose
exit waits for the worker, so a "12 s timeout" waited as long as the model
took. These tests use a fake model that sleeps far longer than the limits.
"""
import time

import ai_engine
from layout import verify_layout

REAL_GENERATE = ai_engine._generate          # captured before conftest stubs it
FIXTURES = [
    {"category": "shower", "width": 36, "depth": 36, "side_min": 0, "front_min": 24},
    {"category": "toilet", "width": 20, "depth": 28, "side_min": 15, "front_min": 21},
    {"category": "vanity", "width": 30, "depth": 22, "side_min": 0, "front_min": 21},
]
SLOW_S = 3.0


def _slow_model(monkeypatch, delay=SLOW_S, calls=None):
    def slow(prompt, *a, **k):
        if calls is not None:
            calls.append(time.monotonic())
        time.sleep(delay)
        return None
    monkeypatch.setattr(ai_engine, "_generate", REAL_GENERATE)
    monkeypatch.setattr(ai_engine, "_generate_raw", slow)
    monkeypatch.setattr(ai_engine, "get_client", lambda: object())


def test_a_call_stops_waiting_at_its_timeout(monkeypatch):
    _slow_model(monkeypatch)
    t = time.monotonic()
    assert ai_engine._generate("x", timeout=0.3) is None
    assert time.monotonic() - t < 1.0


def test_a_spent_budget_skips_the_call_entirely(monkeypatch):
    calls = []
    _slow_model(monkeypatch, calls=calls)
    with ai_engine.time_budget(0.5):
        time.sleep(0.6)
        assert ai_engine._generate("x") is None
    assert calls == []


def test_layout_options_finish_within_the_budget_and_stay_valid(monkeypatch):
    _slow_model(monkeypatch)
    t = time.monotonic()
    with ai_engine.time_budget(1.5):
        opts, trace, source = ai_engine.layout_options(FIXTURES, 96, 120, "Japanese Zen", "")
    took = time.monotonic() - t
    assert took < 2.5, took
    assert source == "deterministic" and len(opts) == 3
    for o in opts:
        assert verify_layout(o["placements"], 96, 120) == []


def test_alternatives_run_in_parallel_with_the_primary_loop(monkeypatch):
    calls = []
    _slow_model(monkeypatch, delay=0.8, calls=calls)
    with ai_engine.time_budget(5):
        ai_engine.layout_options(FIXTURES, 96, 120, "Japanese Zen", "")
    # the first arrange call and the alternatives call start together
    assert len(calls) >= 2 and calls[1] - calls[0] < 0.3


def test_design_endpoint_answers_quickly_with_a_stuck_model(monkeypatch):
    from app import create_app
    _slow_model(monkeypatch)
    monkeypatch.setattr(ai_engine, "DESIGN_BUDGET_S", 1.5)
    ai_engine._CACHE.clear()
    client = create_app(database_url="sqlite://", secret_key="t").test_client()
    t = time.monotonic()
    r = client.post("/api/design", json={"prompt": "8x10 spa bathroom, family of 4, 6 lakh"})
    took = time.monotonic() - t
    d = r.get_json()["data"]
    assert r.status_code == 200 and d["status"] == "ok" and len(d["options"]) == 3
    assert took < 3.0, f"design took {took:.1f}s with a stuck model"



# ------------------------------------------------------------ breaker -----
def _failing_model(monkeypatch, message, calls):
    def fail(prompt, *a, **k):
        calls.append(prompt[:20])
        raise RuntimeError(message)
    monkeypatch.setattr(ai_engine, "_generate", REAL_GENERATE)
    monkeypatch.setattr(ai_engine, "get_client", lambda: object())
    # run the real _generate_raw, with a client whose call raises like the SDK does
    class Models:
        def generate_content(self, **kw):
            return fail(kw.get("contents", ""))
    class Client:
        models = Models()
    monkeypatch.setattr(ai_engine, "get_client", lambda: Client())


def test_an_overloaded_model_opens_the_breaker_and_later_calls_skip(monkeypatch):
    calls = []
    _failing_model(monkeypatch, "503 UNAVAILABLE. This model is currently experiencing high demand.", calls)
    assert ai_engine._generate("first") is None
    assert ai_engine.breaker_open() and ai_engine.ai_status() == "cooling-down"
    assert ai_engine._generate("second") is None
    assert len(calls) == 1                     # the second call never reached Gemini


def test_a_bad_request_does_not_open_the_breaker(monkeypatch):
    calls = []
    _failing_model(monkeypatch, "400 INVALID_ARGUMENT: bad prompt", calls)
    ai_engine._generate("x")
    assert not ai_engine.breaker_open()


def test_a_full_timeout_opens_the_breaker(monkeypatch):
    _slow_model(monkeypatch, delay=1.0)
    monkeypatch.setattr(ai_engine, "CALL_TIMEOUT_S", 0.2)
    assert ai_engine._generate("x", timeout=0.2) is None
    assert ai_engine.breaker_open()


def test_the_breaker_closes_after_its_cooldown(monkeypatch):
    monkeypatch.setattr(ai_engine, "BREAKER_COOLDOWN_S", 0.2)
    ai_engine._trip_breaker("test")
    assert ai_engine.breaker_open()
    time.sleep(0.25)
    assert not ai_engine.breaker_open()


def test_design_while_gemini_is_overloaded_is_fast(monkeypatch):
    """Production, Dec 2026: every call 503'd and a design still took 13-18 s."""
    from app import create_app
    calls = []
    _failing_model(monkeypatch, "503 UNAVAILABLE high demand", calls)
    client = create_app(database_url="sqlite://", secret_key="t").test_client()
    t = time.monotonic()
    d = client.post("/api/design", json={"prompt": "8x10 spa bathroom, family of 4, 6 lakh"}).get_json()["data"]
    assert d["status"] == "ok" and len(d["options"]) == 3
    assert time.monotonic() - t < 2.0
    assert len(calls) <= 2                     # first failure (plus the parallel one) only
