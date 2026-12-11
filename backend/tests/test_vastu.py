"""Vastu ranking: compass maths, scoring, and that safety always comes first."""
import pytest

import ai_engine
import vastu
from intent_parser import parse_prompt
from layout import place_fixtures, shared_clearances, verify_layout, wall_signature

FIXTURES = [
    {"category": "shower", "width": 36, "depth": 36, "side_min": 0, "front_min": 24},
    {"category": "toilet", "width": 20, "depth": 28, "side_min": 15, "front_min": 21},
    {"category": "vanity", "width": 30, "depth": 22, "side_min": 0, "front_min": 21},
]
W, L = 96.0, 120.0


@pytest.mark.parametrize("door,expected", [
    ("south", {"top": "north", "right": "east", "bottom": "south", "left": "west"}),
    ("north", {"top": "south", "right": "west", "bottom": "north", "left": "east"}),
    ("east", {"top": "west", "right": "north", "bottom": "east", "left": "south"}),
    ("west", {"top": "east", "right": "south", "bottom": "west", "left": "north"}),
])
def test_wall_compass_is_clockwise_from_the_door(door, expected):
    assert vastu.wall_compass(door) == expected


def test_zones():
    c = vastu.wall_compass("south")            # top = north, right = east
    assert vastu.zone_of((80, 0, 16, 16), W, L, c) == "north-east"
    assert vastu.zone_of((0, 104, 16, 16), W, L, c) == "south-west"
    assert vastu.zone_of((40, 50, 16, 16), W, L, c) == "centre"
    assert vastu.zone_of((0, 50, 16, 16), W, L, c) == "west"


def _layout(walls_offsets):
    return ai_engine._apply({c: {"wall": w, "offset": o} for c, (w, o) in walls_offsets.items()},
                            FIXTURES, W, L)


def test_score_rewards_the_textbook_layout_and_penalises_a_north_east_toilet():
    # door faces south -> top = north, right = east, left = west
    good = _layout({"shower": ("top", 60), "toilet": ("left", 30), "vanity": ("right", 60)})
    assert verify_layout(good, W, L) == []
    r = vastu.score(good, W, L, "south")
    assert r["zones"]["shower"] == "north-east" and r["zones"]["toilet"] == "west"
    by_id = {x["id"]: x["passed"] for x in r["rules"]}
    assert by_id["toilet_zone"] and by_id["toilet_ne"] and by_id["shower_zone"] and by_id["vanity_wall"]
    assert by_id["toilet_axis"] is False      # on the west wall you face east
    assert by_id["door"] is False             # south-facing door
    assert r["score"] == round(100 * 9 / 12)

    bad = _layout({"toilet": ("top", 70), "shower": ("left", 0), "vanity": ("bottom", 50)})
    rb = vastu.score(bad, W, L, "south")
    assert rb["zones"]["toilet"] == "north-east"
    assert rb["score"] < r["score"]


def test_vastu_options_are_verified_distinct_and_ranked():
    for door in vastu.DIRECTIONS:
        for w, l in [(96, 120), (72, 96), (60, 96)]:
            opts, _, _ = ai_engine.layout_options(FIXTURES, w, l, "Japanese Zen", "", vastu_door=door)
            assert len(opts) == 3, (door, w, l)
            assert len({wall_signature(o["placements"]) for o in opts}) == 3
            scores = [o["vastu"]["score"] for o in opts]
            for o in opts:
                assert verify_layout(o["placements"], w, l) == []      # safety is never traded
                assert "Vastu" in o["summary"]
            shared = [bool(shared_clearances(o["placements"])) for o in opts]
            # within the same clearance class, better Vastu comes first
            for i in range(2):
                if shared[i] == shared[i + 1]:
                    assert scores[i] >= scores[i + 1], (door, w, l, scores)


def test_vastu_beats_the_plain_layout_in_a_roomy_bathroom():
    plain = place_fixtures(W, L, FIXTURES, strict=True)
    best = ai_engine.layout_options(FIXTURES, W, L, "Japanese Zen", "", vastu_door="east")[0][0]
    assert best["vastu"]["score"] >= vastu.score(plain, W, L, "east")["score"]
    assert best["vastu"]["score"] >= 90


def test_llm_is_told_the_compass_and_rules(monkeypatch):
    prompts = []
    monkeypatch.setattr(ai_engine, "_generate", lambda p, *a, **k: prompts.append(p))
    monkeypatch.setattr(ai_engine, "get_client", lambda: object())
    ai_engine.layout_options(FIXTURES, W, L, "Japanese Zen", "spa", vastu_door="north")
    assert prompts and "Vastu" in prompts[0] and "bottom wall (door) = north" in prompts[0]


@pytest.mark.parametrize("text,vastu_on,door", [
    ("8x10 vastu bathroom, 6 lakh", True, "east"),
    ("Vaastu compliant bath, door facing north", True, "north"),
    ("10x8 bathroom, west facing, vastu shastra", True, "west"),
    ("entrance on the south, vastu please", True, "south"),
    ("8x10 spa bathroom", False, None),
])
def test_parser_reads_vastu_and_door(text, vastu_on, door):
    p = parse_prompt(text)
    assert p["vastu"] is vastu_on and p["door_facing"] == door
    if vastu_on and "door" not in text and "facing" not in text and "entrance" not in text:
        assert "door direction (east)" in p["assumed"]
