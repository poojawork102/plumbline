"""Voice agent: turn one spoken (or typed) utterance into one planner action.

The browser does speech-to-text and text-to-speech; this module only decides
what the words mean. A deterministic grammar handles the commands people
actually say ("show option B", "make it vastu", "increase the budget to
8 lakh", "download the architect report"). Only when it cannot tell, and
Gemini is configured, is the model asked to classify the utterance -- and
its answer is validated against the same action schema, so a bad or
injected reply can never trigger anything outside it.

Actions
    design         {prompt}                 read a new brief into the controls (no build yet)
    refine         {changes}                change some inputs (no build yet)
    confirm        {}                       "yes" -- build with the reviewed inputs
    cancel         {}                       "no" -- discard the pending brief
    select_option  {index} | {relative}     switch layout option
    view           {mode: "2d" | "3d"}
    report         {type}                   download a PDF
    save           {}
    explain        {}                       read out why this design
    summary        {}                       read out cost / water / Vastu
    help           {}
    chat           {kind}                   a remark, not a command: dislike,
                                            thanks, later, greeting -- answered
                                            with a short reply, nothing changes
    unknown        {}
"""
import re

import ai_engine
import vastu
from intent_parser import (_BUDGET_PATTERNS, _DIMS, _HOUSEHOLD, _number, THEME_ALIASES,
                           _DOOR, _VASTU)

ACTIONS = ("design", "refine", "confirm", "cancel", "select_option", "view", "report", "save",
           "explain", "summary", "help", "chat", "unknown")
REPORT_TYPES = ("homeowner", "architect", "kohler")
MAX_CHARS = 500

HELP = ("Try: 'design an 8 by 10 spa bathroom for 4 people, 6 lakh', 'make it Vastu "
        "with the door facing east', 'show option B', 'switch to 3D', 'why this layout', "
        "'what does it cost', or 'download the architect report'.")

_ORDINAL = {"a": 0, "one": 0, "first": 0, "1": 0, "b": 1, "two": 1, "second": 1, "2": 1,
            "c": 2, "three": 2, "third": 2, "3": 2}
_OPTION = re.compile(r"\b(?:option|layout|plan|design)\s+(a|b|c|one|two|three|1|2|3)\b"
                     r"|\b(first|second|third)\s+(?:option|layout|plan|one)\b", re.I)
_RELATIVE = re.compile(r"\b(next|previous|prev|last|other)\s+(?:option|layout|plan|one)\b", re.I)
_VIEW_3D = re.compile(r"\b(?:3\s*-?\s*d|three\s*d(?:imensional)?)\b", re.I)
_VIEW_2D = re.compile(r"\b(?:2\s*-?\s*d|two\s*d|floor\s*plan|plan\s+view|top\s+view)\b", re.I)
_REPORT = re.compile(r"\b(report|pdf)\b", re.I)
_SAVE = re.compile(r"\b(save|store)\b.*\b(design|project|this|it)\b|^\s*save\b", re.I)
_EXPLAIN = re.compile(r"\b(why|explain|reason|reasoning|rationale)\b", re.I)
_SUMMARY = re.compile(r"\b(summar\w*|how much|cost|price|total|water|saving|savings|score|"
                      r"read (?:it|that) out|tell me about)\b", re.I)
_CONFIRM = re.compile(r"^\W*(?:yes|yeah|yep|yup|ok(?:ay)?|sure|confirm(?:ed)?|correct|right|"
                      r"go ahead|do it|build(?: it)?|generate(?: it)?|looks good|perfect|"
                      r"that'?s right|please do)\b(?!.*\b(?:but|change|make|instead|not)\b)", re.I)
_CANCEL = re.compile(r"^\W*(?:no|nope|cancel|stop|never ?mind|discard|forget it|don'?t)\b", re.I)
# Remarks people make to an assistant that are not commands.
_DISLIKE = re.compile(r"\b(?:don'?t|do not|didn'?t|not)\s+(?:really\s+)?(?:like|love|want|happy with|"
                      r"satisfied|convinced|sure about|a fan of)\b|\b(?:hate|dislike|ugly|boring|"
                      r"not (?:good|great|nice|right|it)|doesn'?t (?:work|look right)|something else|"
                      r"another one|try again)\b", re.I)
_THANKS = re.compile(r"\b(?:thanks?|thank you|thx|great|awesome|nice|lovely|beautiful|love (?:it|this)|"
                     r"(?:i )?like (?:it|this|that)|good job|well done|cool|amazing)\b", re.I)
_LATER = re.compile(r"\b(?:consider(?:ing)?|think (?:about|it over)|thinking|later|maybe|not sure|"
                    r"let me see|get back|need (?:some )?time|discuss)\b", re.I)
_GREETING = re.compile(r"^\W*(?:hi|hello|hey|namaste|good (?:morning|afternoon|evening))\b", re.I)
_HELP = re.compile(r"\b(help|what can (?:you|i) (?:do|say)|commands)\b", re.I)
_VASTU_OFF = re.compile(r"\b(?:without|no|remove|turn off|disable|skip|drop)\s+vaa?stu\b|"
                        r"\b(?:don'?t|do not|doesn'?t|not)\s+(?:want|need|follow|care about|use)\s+"
                        r"(?:the\s+)?vaa?stu\b|\bvaa?stu\s+off\b", re.I)
_SMART_ON = re.compile(r"\b(?:with|add|want|prioriti[sz]e)\s+(?:smart|touchless)\b", re.I)
_SMART_OFF = re.compile(r"\b(?:no|without|skip)\s+(?:smart|touchless)\b", re.I)
_NEW_DESIGN = re.compile(r"\b(design|create|make|plan|build|start)\b.*\b(bath\w*|washroom|toilet room)\b|"
                         r"\b(bath\w*|washroom)\b.*\b(for|with|budget)\b|\bnew design\b", re.I)


def _chat_reply(kind, has_design, has_draft):
    if kind == "dislike":
        if has_draft:
            return ("No problem. Tell me what to change, like the size, budget or theme, "
                    "or say 'no' to discard it.")
        if has_design:
            return ("No problem. Say 'next option' to see another layout, or tell me what to "
                    "change, for example 'make it Japanese Zen' or 'budget 8 lakh'.")
        return "Okay. Describe the bathroom you'd like and I'll read it back before building."
    if kind == "thanks":
        if has_draft:
            return "Glad it sounds right. Say 'yes' to build it."
        if has_design:
            return "Glad you like it. Say 'save this design' to keep it, or 'download the report'."
        return "You're welcome. Describe a bathroom whenever you're ready."
    if kind == "later":
        if has_draft:
            return "Sure, take your time. Say 'yes' when you want me to build it."
        if has_design:
            return ("Sure, take your time. The design stays here; say 'save this design' to "
                    "keep it in your projects.")
        return "Sure. Describe a bathroom whenever you're ready."
    return ("Hello! Describe your bathroom, for example 'a 10 by 8 spa bathroom for 4 "
            "people, 6 lakh', and I'll read it back before building.")


def _say(action, args, ctx=None):
    ctx = ctx or {}
    if action == "chat":
        return _chat_reply(args.get("kind"), bool(ctx.get("has_design")), bool(ctx.get("has_draft")))
    if action == "select_option":
        if "index" in args:
            return f"Showing option {'ABC'[args['index']]}."
        return "Showing the next option." if args["relative"] > 0 else "Showing the previous option."
    return {
        "design": None,            # the planner reads back what it understood
        "refine": None,
        "confirm": "Building it now.",
        "cancel": "Okay, discarded.",
        "view": f"Switching to the {args.get('mode', '').upper()} view.",
        "report": "Preparing the PDF report.",
        "save": "Saving to the cloud.",
        "help": HELP,
        "unknown": ("I'm not sure what to do with that. You can say things like 'next option', "
                    "'make it 12 by 10', 'why this layout' or 'help'."),
    }.get(action)


def _result(action, args=None, source="grammar", ctx=None):
    args = args or {}
    return {"action": action, "args": args, "say": _say(action, args, ctx), "source": source}


def _changes(text):
    """Which design inputs the utterance mentions, and their new values."""
    out = {}
    m = _DIMS.search(text)
    if m:
        a, b = float(m.group(1)), float(m.group(2))
        out["length_ft"], out["width_ft"] = max(a, b), min(a, b)
    for pat in _BUDGET_PATTERNS:
        bm = pat.search(text)
        if bm:
            out["budget"] = _number(bm.group(1), bm.group(2))
            break
    for pat in _HOUSEHOLD:
        hm = pat.search(text)
        if hm and 1 <= int(hm.group(1)) <= 12:
            out["household"] = int(hm.group(1))
            break
    lowered = text.lower()
    theme = next((canon for key, canon in THEME_ALIASES
                  if re.search(rf"\b{re.escape(key)}\b", lowered)), None)
    if theme:
        out["theme"] = theme
    if _VASTU_OFF.search(text):
        out["vastu"] = False
    elif _VASTU.search(text):
        out["vastu"] = True
    for pat in _DOOR:
        dm = pat.search(text)
        if dm:
            out["door_facing"] = dm.group(1).lower()
            out.setdefault("vastu", True)       # a door direction only matters for Vastu
            break
    if _SMART_OFF.search(text):
        out["prioritize_smart"] = False
    elif _SMART_ON.search(text):
        out["prioritize_smart"] = True
    return out


def grammar(text, context=None):
    """Deterministic interpretation; returns None when unsure."""
    ctx = context or {}
    has_design = bool(ctx.get("has_design"))
    has_draft = bool(ctx.get("has_draft"))
    t = text.strip()

    if _HELP.search(t):
        return _result("help")
    if has_draft:
        if _CONFIRM.search(t):
            return _result("confirm")
        if _CANCEL.search(t) and not _changes(t):
            return _result("cancel")
    if has_design:
        m = _OPTION.search(t)
        if m:
            return _result("select_option", {"index": _ORDINAL[(m.group(1) or m.group(2)).lower()]})
        r = _RELATIVE.search(t)
        if r:
            word = r.group(1).lower()
            return _result("select_option", {"relative": -1 if word in ("previous", "prev", "last") else 1})
        if _REPORT.search(t):
            lowered = t.lower()
            kind = ("architect" if re.search(r"\b(architect|designer|technical)\b", lowered) else
                    "kohler" if re.search(r"\b(manufacturer|kohler|team|detailed|full)\b", lowered) else
                    "homeowner" if re.search(r"\b(homeowner|home owner|simple|basic)\b", lowered) else None)
            return _result("report", {"type": kind} if kind else {})
        if _VIEW_3D.search(t):
            return _result("view", {"mode": "3d"})
        if _VIEW_2D.search(t):
            return _result("view", {"mode": "2d"})
        if _SAVE.search(t):
            return _result("save")
        if _EXPLAIN.search(t):
            return _result("explain")

    changes = _changes(t)
    fresh_brief = not has_design and not has_draft and ("length_ft" in changes or "budget" in changes)
    if _NEW_DESIGN.search(t) or fresh_brief:
        return _result("design", {"prompt": t})
    if (has_design or has_draft) and changes:
        return _result("refine", {"changes": changes})
    # Not a command: answer the remark instead of reciting the help text.
    # A dislike wins over keywords like "price" ("I don't like the price").
    kind = ("greeting" if _GREETING.search(t) else "dislike" if _DISLIKE.search(t) else
            "later" if _LATER.search(t) else "thanks" if _THANKS.search(t) else None)
    if kind == "dislike":
        return _result("chat", {"kind": kind}, ctx=ctx)
    if has_design and _SUMMARY.search(t):
        return _result("summary")
    if kind:
        return _result("chat", {"kind": kind}, ctx=ctx)
    if not has_design and not has_draft and changes:
        return _result("design", {"prompt": t})
    return None


CLASSIFY_SYSTEM = ("You route voice commands for a bathroom design app. You only ever "
                   "return JSON choosing one action from the list you are given.")
CLASSIFY_PROMPT = """The user said: "{text}"
A design is {state} on screen. A brief {draft} waiting for their yes/no.

Choose exactly one action:
  design         the user describes a new bathroom     args {{"prompt": "<their words>"}}
  confirm        they agree to build what was read back  args {{}}
  cancel         they decline / want to discard it       args {{}}
  select_option  pick layout option A, B or C           args {{"index": 0|1|2}}
  view           2D plan or 3D view                     args {{"mode": "2d"|"3d"}}
  report         download a PDF report                  args {{"type": "homeowner"|"architect"|"kohler"|null}}
  save           save the design                        args {{}}
  explain        explain why this design                args {{}}
  summary        read out cost / water / scores         args {{}}
  help           they ask what they can say             args {{}}
  chat           a remark, not a command                args {{"kind": "dislike"|"thanks"|"later"|"greeting"}}
  unknown        none of the above                      args {{}}

Return JSON: {{"action": "...", "args": {{...}}}}
"""


def _validate(data, text, has_design, has_draft=False):
    """Accept an LLM answer only if it fits the schema exactly."""
    if not isinstance(data, dict) or data.get("action") not in ACTIONS:
        return None
    action, args = data["action"], data.get("args") or {}
    if not isinstance(args, dict):
        return None
    if action == "design":
        return _result("design", {"prompt": text}, "gemini")       # always the user's own words
    if action in ("confirm", "cancel"):
        return _result(action, {}, "gemini") if has_draft else None
    if not has_design and action not in ("help", "unknown", "chat"):
        return None
    if action == "select_option":
        idx = args.get("index")
        return _result(action, {"index": idx}, "gemini") if idx in (0, 1, 2) else None
    if action == "view":
        mode = args.get("mode")
        return _result(action, {"mode": mode}, "gemini") if mode in ("2d", "3d") else None
    if action == "report":
        kind = args.get("type")
        return _result(action, {"type": kind} if kind in REPORT_TYPES else {}, "gemini")
    if action == "refine":
        return None                       # refinements come from the grammar only
    if action == "chat":
        kind = args.get("kind")
        if kind not in ("dislike", "thanks", "later", "greeting"):
            return None
        return _result("chat", {"kind": kind}, "gemini",
                       ctx={"has_design": has_design, "has_draft": has_draft})
    return _result(action, {}, "gemini")


def interpret(text, context=None):
    text = str(text or "").strip()[:MAX_CHARS]
    ctx = context if isinstance(context, dict) else {}
    if not text:
        return _result("unknown", ctx=ctx)
    hit = grammar(text, ctx)
    if hit:
        if hit["action"] == "refine":
            door = hit["args"]["changes"].get("door_facing")
            if door and not vastu.normalize_direction(door):
                hit["args"]["changes"].pop("door_facing")
        return hit
    data = ai_engine._generate(
        CLASSIFY_PROMPT.format(text=text.replace('"', "'"),
                               state="shown" if ctx.get("has_design") else "not yet",
                               draft="IS" if ctx.get("has_draft") else "is not"),
        system=CLASSIFY_SYSTEM, temperature=0.0, timeout=6.0)
    return _validate(data, text, bool(ctx.get("has_design")), bool(ctx.get("has_draft"))) \
        or _result("unknown", ctx=ctx)
