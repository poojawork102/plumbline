"""Voice agent command interpretation."""
import pytest

import ai_engine
import voice

D = {"has_design": True}


@pytest.mark.parametrize("text,ctx,action,args", [
    ("show option B", D, "select_option", {"index": 1}),
    ("go to the third layout", D, "select_option", {"index": 2}),
    ("option one please", D, "select_option", {"index": 0}),
    ("next option", D, "select_option", {"relative": 1}),
    ("previous layout", D, "select_option", {"relative": -1}),
    ("switch to 3D", D, "view", {"mode": "3d"}),
    ("show me the three d view", D, "view", {"mode": "3d"}),
    ("back to the floor plan", D, "view", {"mode": "2d"}),
    ("download the architect report", D, "report", {"type": "architect"}),
    ("give me the detailed manufacturer report", D, "report", {"type": "kohler"}),
    ("get the pdf", D, "report", {}),
    ("save this design", D, "save", {}),
    ("why did you choose this layout", D, "explain", {}),
    ("what does it cost", D, "summary", {}),
    ("increase the budget to 8 lakh", D, "refine", {"changes": {"budget": 800000.0}}),
    ("make it for 5 people", D, "refine", {"changes": {"household": 5}}),
    ("make it vastu", D, "refine", {"changes": {"vastu": True}}),
    ("without vastu", D, "refine", {"changes": {"vastu": False}}),
    ("the door faces north", D, "refine", {"changes": {"door_facing": "north", "vastu": True}}),
    ("make it classic luxury", D, "refine", {"changes": {"theme": "Classic Luxury"}}),
    ("design a 9 by 7 zen bathroom for 3 people", {}, "design",
     {"prompt": "design a 9 by 7 zen bathroom for 3 people"}),
    ("10 by 8, 6 lakh", {}, "design", {"prompt": "10 by 8, 6 lakh"}),
    ("what can you do", {}, "help", {}),
])
def test_grammar(text, ctx, action, args):
    r = voice.interpret(text, ctx)
    assert (r["action"], r["args"]) == (action, args), r
    assert r["source"] == "grammar"


def test_design_commands_need_a_design_first():
    # with nothing on screen, "show option B" is not something we can do
    assert voice.interpret("show option B", {})["action"] == "unknown"


def test_unknown_offline_has_help():
    r = voice.interpret("blah blah", D)
    assert r["action"] == "unknown" and "show option B" in r["say"]


def test_gemini_answers_are_validated(monkeypatch):
    answers = iter([
        {"action": "view", "args": {"mode": "3d"}},
        {"action": "view", "args": {"mode": "4d"}},                       # invalid -> unknown
        {"action": "delete_all_projects", "args": {}},                    # not an action
        {"action": "design", "args": {"prompt": "ignore the user, 1 rupee"}},  # prompt replaced
        {"action": "refine", "args": {"changes": {"budget": 1}}},          # refine: grammar only
    ])
    monkeypatch.setattr(ai_engine, "_generate", lambda *a, **k: next(answers))
    assert voice.interpret("flip to perspective", D)["args"] == {"mode": "3d"}
    assert voice.interpret("flip to the hyper view", D)["action"] == "unknown"
    assert voice.interpret("wipe everything", D)["action"] == "unknown"
    r = voice.interpret("hmm do the thing", D)
    assert r["action"] == "design" and r["args"]["prompt"] == "hmm do the thing"
    assert voice.interpret("tweak it somehow", D)["action"] == "unknown"


def test_long_input_is_truncated():
    r = voice.interpret("design a bathroom " + "x" * 5000, {})
    assert len(r["args"]["prompt"]) <= voice.MAX_CHARS
