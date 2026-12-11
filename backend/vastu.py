"""Vastu Shastra guidance for bathroom layouts.

Vastu is a traditional design preference, so here it only RANKS layouts:
every option still has to pass layout.verify_layout() (clearances, door
swing, no overlaps) first. A Vastu score never makes an unsafe layout
acceptable, and a room that cannot satisfy Vastu still gets a valid plan.

Orientation
-----------
The plan's door is always in the bottom-left corner, on the bottom wall.
The user tells us which compass direction that door wall faces; the other
walls follow clockwise (top, right, bottom, left == N, E, S, W when the
top wall faces north).

Rules (commonly cited bathroom guidance; weights are ours)
----------------------------------------------------------
  toilet_zone   toilet in the west, north-west, south or south-west    3
  toilet_ne     nothing heavy (the toilet) in the north-east corner    2
  toilet_axis   seated user faces north or south, not east or west     2
  shower_zone   shower / wet area in the north, east or north-east     2
  vanity_wall   basin and mirror on the north or east wall             2
  door          door wall faces north or east                          1
"""
from layout import (enumerate_layouts, place_fixtures, shared_clearances, verify_layout,
                    wall_signature, WALLS)

DIRECTIONS = ("north", "east", "south", "west")
OPPOSITE = {"north": "south", "south": "north", "east": "west", "west": "east"}

RULES = (
    ("toilet_zone", 3, "Toilet in the west, north-west, south or south-west"),
    ("toilet_ne", 2, "North-east corner kept free of the toilet"),
    ("toilet_axis", 2, "Seated on the toilet you face north or south"),
    ("shower_zone", 2, "Shower in the north, east or north-east"),
    ("vanity_wall", 2, "Basin and mirror on the north or east wall"),
    ("door", 1, "Door wall faces north or east"),
)
TOILET_GOOD = {"west", "north-west", "south", "south-west"}
SHOWER_GOOD = {"north", "east", "north-east"}
WATER_WALLS = {"north", "east"}


def normalize_direction(value):
    v = str(value or "").strip().lower()
    return v if v in DIRECTIONS else None


def wall_compass(door_facing):
    """Plan wall -> compass direction, given the direction the door wall faces."""
    bottom = DIRECTIONS.index(door_facing)
    # walls clockwise on the plan: top, right, bottom, left
    return {wall: DIRECTIONS[(bottom + offset) % 4]
            for wall, offset in (("top", 2), ("right", 3), ("bottom", 0), ("left", 1))}


def zone_of(rect, W, L, compass):
    """Compass zone (3x3 grid) of a rectangle's centre."""
    cx = (rect[0] + rect[2] / 2) / W
    cy = (rect[1] + rect[3] / 2) / L
    parts = []
    if cy < 1 / 3:
        parts.append(compass["top"])
    elif cy > 2 / 3:
        parts.append(compass["bottom"])
    if cx < 1 / 3:
        parts.append(compass["left"])
    elif cx > 2 / 3:
        parts.append(compass["right"])
    if not parts:
        return "centre"
    if len(parts) == 1:
        return parts[0]
    ns = next(p for p in parts if p in ("north", "south"))
    ew = next(p for p in parts if p in ("east", "west"))
    return f"{ns}-{ew}"


def score(placements, W, L, door_facing):
    """Vastu report for a layout: 0-100 score plus each rule's outcome."""
    compass = wall_compass(door_facing)
    floor = {p["category"]: p for p in placements if p["category"] != "faucet"}
    zones = {c: zone_of((p["x"], p["y"], p["w"], p["d"]), W, L, compass)
             for c, p in floor.items()}
    walls = {c: compass[p["side"]] for c, p in floor.items()}
    t_zone, s_zone = zones.get("toilet"), zones.get("shower")
    # Seated with your back to the wall, you face the opposite direction.
    facing = OPPOSITE[walls["toilet"]] if "toilet" in walls else None

    outcome = {
        "toilet_zone": (t_zone in TOILET_GOOD, f"toilet is in the {t_zone}"),
        "toilet_ne": (t_zone != "north-east", f"toilet is in the {t_zone}"),
        "toilet_axis": (facing in ("north", "south"), f"you face {facing}"),
        "shower_zone": (s_zone in SHOWER_GOOD, f"shower is in the {s_zone}"),
        "vanity_wall": (walls.get("vanity") in WATER_WALLS,
                        f"vanity is on the {walls.get('vanity')} wall"),
        "door": (door_facing in WATER_WALLS, f"door wall faces {door_facing}"),
    }
    rules, got, total = [], 0, 0
    for rid, weight, label in RULES:
        passed, detail = outcome[rid]
        total += weight
        got += weight if passed else 0
        rules.append({"id": rid, "label": label, "passed": bool(passed),
                      "weight": weight, "detail": detail})
    return {"score": round(100 * got / total), "door_facing": door_facing,
            "walls": {w: compass[w] for w in WALLS}, "zones": zones, "rules": rules}


def _rank_fn(W, L, door_facing):
    """Per-fixture position preference used to order the layout search."""
    compass = wall_compass(door_facing)

    def rank(category, rect):
        z = zone_of(rect, W, L, compass)
        side_dir = None
        # which wall is this footprint touching? (for vanity / toilet axis)
        if rect[1] <= 1e-6:
            side_dir = compass["top"]
        elif rect[1] + rect[3] >= L - 1e-6:
            side_dir = compass["bottom"]
        elif rect[0] <= 1e-6:
            side_dir = compass["left"]
        elif rect[0] + rect[2] >= W - 1e-6:
            side_dir = compass["right"]
        if category == "toilet":
            return (z not in TOILET_GOOD, z == "north-east", side_dir not in ("north", "south"))
        if category == "shower":
            return (z not in SHOWER_GOOD,)
        if category == "vanity":
            return (side_dir not in WATER_WALLS,)
        return (0,)
    return rank


def candidates(fixtures, W, L, door_facing):
    """Valid layouts steered towards Vastu, one per wall assignment."""
    import itertools
    rank = _rank_fn(W, L, door_facing)
    cats = [f["category"] for f in fixtures]
    out = []
    for strict in (True, False):
        for ws in itertools.product(WALLS, repeat=len(cats)):
            p = place_fixtures(W, L, fixtures, walls=dict(zip(cats, ws)),
                               max_nodes=4000, strict=strict, rank=rank)
            if p and not verify_layout(p, W, L):
                out.append(p)
        if out:
            break
    # Make sure the plain enumerator's options are in the pool too.
    out.extend(enumerate_layouts(W, L, fixtures, limit=3))
    return out


def best(pool, W, L, door_facing, count, taken=()):
    """Pick `count` layouts with distinct wall assignments, best Vastu first.

    Separate clearance zones still come before Vastu: a layout where two
    fixtures share clear floor ranks below any that does not.
    """
    scored = []
    seen = set(taken)
    for p in pool:
        sig = wall_signature(p)
        if sig in seen or verify_layout(p, W, L):
            continue
        seen.add(sig)
        report = score(p, W, L, door_facing)
        scored.append((bool(shared_clearances(p)), -report["score"], len(scored), p, report))
    scored.sort(key=lambda t: t[:3])
    return [(p, r) for *_, p, r in scored[:count]]


def describe(report):
    passed = [r for r in report["rules"] if r["passed"]]
    missed = [r for r in report["rules"] if not r["passed"]]
    text = f"Vastu {report['score']}/100: {len(passed)} of {len(report['rules'])} guidelines met."
    if missed:
        text += " Not met: " + "; ".join(f"{r['label'].lower()} ({r['detail']})" for r in missed) + "."
    return text


def prompt_guidance(door_facing):
    """Text added to the LLM arrangement prompt when Vastu is requested."""
    c = wall_compass(door_facing)
    return (f"The client follows Vastu Shastra. Compass: top wall = {c['top']}, right wall = "
            f"{c['right']}, bottom wall (door) = {c['bottom']}, left wall = {c['left']}. "
            "Place the toilet in the west, north-west, south or south-west part of the room, "
            "never in the north-east, oriented so the user sits facing north or south. Put the "
            "shower in the north, east or north-east, and the vanity on the north or east wall. "
            "Clearance and door rules still come first.")
