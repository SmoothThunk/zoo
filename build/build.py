"""Validate the dataset and emit out/data.json for the page.

Run from the project root:  uv run python -I build/build.py
"""
import json, os, re, sys
from collections import defaultdict, deque

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import data as D  # noqa: E402

SRC = os.path.join(HERE, "sources")
zoo = json.load(open(os.path.join(SRC, "zoo2026.json"), encoding="utf-8"))
kup = json.load(open(os.path.join(SRC, "kup2006.json"), encoding="utf-8"))
refs = json.load(open(os.path.join(SRC, "refs2026.json"), encoding="utf-8"))

problems, warnings = [], []
cls = {c[0]: {"id": c[0], "label": c[1], "zoo": c[2], "desc": c[3]} for c in D.CLASSES}
if len(cls) != len(D.CLASSES):
    problems.append("duplicate class id")

# ---------- normalize facts ----------
facts = []
for i, f in enumerate(D.FACTS):
    kind, a, b, src, rf, note = f[:6]
    flags = f[6] if len(f) > 6 else {}
    for x in (a, b):
        if x not in cls:
            problems.append(f"fact {i}: unknown class {x}")
    srcs = src if isinstance(src, list) else [src]
    for r in rf:
        if r not in refs:
            problems.append(f"fact {i}: unknown ref {r}")
    facts.append({"kind": kind, "a": a, "b": b, "src": srcs, "refs": rf, "note": note,
                  "rel": flags.get("rel")})

# ---------- Kuperberg 2006 closure (for all oracles X) ----------
def kbase(n):
    for pre in ("cocap.", "co."):
        if n.startswith(pre):
            return n[len(pre):]
    return n

def knorm(n):
    if n == "cocap.RP":  # ZPP is defined as RP ∩ coRP (Zoo: ZPP)
        return "ZPP"
    for pre in ("co.", "cocap."):
        if n.startswith(pre) and n[len(pre):] in D.SELF_DUAL:
            return n[len(pre):]
    return n

def kco(n):
    if n.startswith("cocap."):
        return n
    if n.startswith("co."):
        return n[3:]
    return knorm("co." + n)

kedges = defaultdict(set)
names = set()
for a, b, _ in kup["incl"]:
    a, b = knorm(a), knorm(b)
    kedges[a].add(b); kedges[kco(a)].add(kco(b)); names |= {a, b, kco(a), kco(b)}
for n in list(names) + list(kup["classes"].keys()):
    base = kbase(n)
    if base not in D.SELF_DUAL:
        kedges[knorm("cocap." + base)] |= {base, "co." + base}

def reach_from(edges, s):
    seen, dq = {s}, deque([s])
    while dq:
        u = dq.popleft()
        for v in edges.get(u, ()):
            if v not in seen:
                seen.add(v); dq.append(v)
    return seen

kreach_cache = {}
def kreach(a, b):
    a, b = knorm(a), knorm(b)
    if a not in kreach_cache:
        kreach_cache[a] = reach_from(kedges, a)
    if b in kreach_cache[a]:
        return True
    if b.startswith("cocap."):  # a ⊆ B and a ⊆ coB give a ⊆ B ∩ coB
        base = b[6:]
        return kreach(a, base) and kreach(a, "co." + base)
    return False

ksep_base = []
for a, b, rf in kup["sep"]:
    a, b = knorm(a), knorm(b)
    ksep_base.append((a, b, rf)); ksep_base.append((kco(a), kco(b), rf))

def ksep(a, b):
    """exists X: a^X not in b^X, derivable in the 2006 data."""
    for x, y, rf in ksep_base:
        if kreach(x, a) and kreach(b, y):
            return rf
    return None

def kname(i):
    return D.KUP_NAMES.get(i)

# ---------- check each fact against its stated source ----------
def mentions(entry_id, other):
    e = zoo.get(entry_id)
    if not e:
        return False
    t = e["text"]
    o = cls[other]
    keys = {"{" + (o["zoo"] or "@@") + "}", "{" + other + "}"}
    plain = re.sub(r"[_^{}]", "", o["label"])
    return any(k in t for k in keys) or plain in t.replace("_", "").replace("^", "")

for i, f in enumerate(facts):
    ok_any = False
    for s in f["src"]:
        if s.startswith("zoo:"):
            ent = s[4:]
            if ent not in zoo:
                problems.append(f"fact {i}: zoo entry {ent} missing"); continue
            # the entry must mention the other class (or the class itself is the entry)
            mine = {cls[f['a']]['zoo'], cls[f['b']]['zoo']}
            other = f["b"] if cls[f["a"]]["zoo"] == ent else f["a"]
            if ent in mine and mentions(ent, other):
                ok_any = True
            elif ent not in mine and (mentions(ent, f["a"]) or mentions(ent, f["b"])):
                ok_any = True
        elif s == "kup":
            ka, kb = kname(f["a"]), kname(f["b"])
            if f["kind"] in ("sub",) and ka and kb and kreach(ka, kb):
                ok_any = True
            elif f["kind"] == "osep" and ka and kb and ksep(ka, kb):
                ok_any = True
            else:
                problems.append(f"fact {i} ({f['a']} {f['kind']} {f['b']}): not found in 2006 Zoology data")
        elif s in ("def", "wiki:AH") or s.startswith("thm:"):
            ok_any = True
            if s.startswith("thm:") and s[4:] not in zoo:
                problems.append(f"fact {i}: theorem entry {s} missing")
    if not ok_any and not any(s == "kup" for s in f["src"]):
        warnings.append(f"fact {i} ({f['a']} {f['kind']} {f['b']}): Zoo entry {f['src']} does not visibly mention the other class")

# ---------- relativization flags ----------
for f in facts:
    if f["kind"] in ("sub", "eq"):
        ka, kb = kname(f["a"]), kname(f["b"])
        fw = bool(ka and kb and kreach(ka, kb))
        bw = bool(ka and kb and kreach(kb, ka))
        if f["kind"] == "sub":
            if f["rel"] is None and (fw or "def" in f["src"]):  # definitional inclusions relativize
                f["rel"] = True
        else:
            f["relAB"] = True if fw else None
            f["relBA"] = True if bw else None
            if f["a"] == "l" and f["b"] == "sl":  # Zoo: "even relative to an oracle"
                f["relAB"] = f["relBA"] = True

# ---------- import 2006 oracle separations among our classes ----------
existing = {(f["a"], f["b"]) for f in facts if f["kind"] == "osep"}
mapped = [i for i in cls if kname(i)]
imported = 0
for i in mapped:
    for j in mapped:
        if i == j or (i, j) in existing:
            continue
        rf = ksep(kname(i), kname(j))
        if rf is not None and not kreach(kname(i), kname(j)):
            facts.append({"kind": "osep", "a": i, "b": j, "src": ["kup"], "refs": [r for r in dict.fromkeys(rf) if r in refs],
                          "note": "Listed or inferred in the 2006 Zoology relations.", "rel": None, "imported": True})
            imported += 1

# keep only imported separations not derivable from another separation via relativizing inclusions
relg = defaultdict(set)
for f in facts:
    if f["kind"] == "sub" and f["rel"] is True:
        relg[f["a"]].add(f["b"])
    elif f["kind"] == "eq":
        if f.get("relAB"): relg[f["a"]].add(f["b"])
        if f.get("relBA"): relg[f["b"]].add(f["a"])
relreach = {i: reach_from(relg, i) for i in cls}
oseps = [f for f in facts if f["kind"] == "osep"]
def derives(g, h):  # does separation g = (x ⊄ y) give h = (a ⊄ b)?
    return h["a"] in relreach[g["a"]] and g["b"] in relreach[h["b"]]
keep = []
for h in oseps:
    if h.get("imported") and any(g is not h and derives(g, h) and not (derives(h, g) and oseps.index(g) > oseps.index(h)) for g in oseps):
        continue
    keep.append(h)
facts = [f for f in facts if f["kind"] != "osep"] + keep
imported = sum(1 for f in keep if f.get("imported"))

# ---------- equivalence classes ----------
parent = {i: i for i in cls}
def find(x):
    while parent[x] != x:
        parent[x] = parent[parent[x]]; x = parent[x]
    return x
order = {c[0]: k for k, c in enumerate(D.CLASSES)}
for f in facts:
    if f["kind"] == "eq":
        ra, rb = find(f["a"]), find(f["b"])
        if ra != rb:
            if order[ra] < order[rb]:
                parent[rb] = ra
            else:
                parent[ra] = rb
sub = defaultdict(set)
for f in facts:
    if f["kind"] == "sub":
        sub[f["a"]].add(f["b"])
    elif f["kind"] == "eq":
        sub[f["a"]].add(f["b"]); sub[f["b"]].add(f["a"])
reach = {i: reach_from(sub, i) for i in cls}
for i in cls:  # two inclusions in opposite directions also make one class
    for j in reach[i]:
        if i in reach[j] and find(i) != find(j):
            ri, rj = find(i), find(j)
            if order[ri] < order[rj]:
                parent[rj] = ri
            else:
                parent[ri] = rj

# consistency: no proven inclusion contradicts a proven non-inclusion
for f in facts:
    if f["kind"] == "nsub":
        for x in cls:
            if f["a"] in reach[x] or x == f["a"]:
                pass
        if f["b"] in reach[f["a"]]:
            problems.append(f"contradiction: {f['a']} ⊆ {f['b']} proven and also ⊄")

# ---------- "new since 2006" flags ----------
def year(r):
    m = re.search(r"(\d\d)[a-z]?$", r)
    if not m:
        return None
    y = int(m.group(1))
    return 1900 + y if y >= 30 else 2000 + y

for f in facts:
    yrs = [year(r) for r in f["refs"] if year(r)]
    recent = any(y is not None and y >= 2006 for y in yrs)
    ka, kb = kname(f["a"]), kname(f["b"])
    if f["kind"] == "sub":
        known = bool(ka and kb and kreach(ka, kb))
    elif f["kind"] == "eq":
        known = bool(ka and kb and kreach(ka, kb) and kreach(kb, ka))
    elif f["kind"] == "osep":
        known = bool(ka and kb and ksep(ka, kb))
    else:
        known = False
    f["new"] = bool(recent and not known)

# ---------- views ----------
views = []
for v in D.VIEWS:
    seen = {}
    for nid, x, y, *_ in v["nodes"]:
        if nid not in cls:
            problems.append(f"view {v['id']}: unknown node {nid}")
            continue
        r = find(nid)
        if r in seen:
            problems.append(f"view {v['id']}: {nid} and {seen[r]} are the same class")
        seen[r] = nid
    views.append({"id": v["id"], "title": v["title"], "blurb": v["blurb"],
                  "nodes": [dict({"id": t[0], "x": t[1], "y": t[2]}, **(t[3] if len(t) > 3 else {})) for t in v["nodes"]]})
    if "venn" in v:
        vn = v["venn"]
        drawn = vn["chain"] + [c for l in vn["lenses"] for c in l] + vn["outer"]
        if sorted(drawn) != sorted(t[0] for t in v["nodes"]):
            problems.append(f"view {v['id']}: venn classes differ from the view's nodes")
        views[-1]["venn"] = vn

for n in D.NEWS:
    for r in n["refs"]:
        if r not in refs:
            problems.append(f"news {n['title']}: unknown ref {r}")
    for c in n["classes"]:
        if c not in cls:
            problems.append(f"news {n['title']}: unknown class {c}")

# ---------- hidden classes and example problems ----------
hidden = set(getattr(D, "HIDDEN", set()))
for h in hidden:
    if h not in cls:
        problems.append(f"hidden class {h} unknown")
for v in D.VIEWS:
    for t in v["nodes"]:
        if t[0] in hidden:
            problems.append(f"view {v['id']} shows hidden class {t[0]}")
garden_ids = set(re.findall(r'id="([^"]+)"', open(os.path.join(SRC, "garden.raw"), encoding="utf-8").read())) | \
    set(re.findall(r"\|id=([\w-]+)", open(os.path.join(SRC, "garden.raw"), encoding="utf-8").read()))
probs = []
for pr in D.PROBLEMS:
    entries = []
    for c, kind, src, rf, note in pr["in"]:
        srcs = src if isinstance(src, list) else [src]
        if c not in cls:
            problems.append(f"problem {pr['id']}: unknown class {c}")
        if kind not in ("complete", "promise", "in", "hard", "outside"):
            problems.append(f"problem {pr['id']}: bad kind {kind}")
        for r in rf:
            if r not in refs:
                problems.append(f"problem {pr['id']}: unknown ref {r}")
        for s_ in srcs:
            if s_.startswith("zoo:") and s_[4:] not in zoo:
                problems.append(f"problem {pr['id']}: zoo entry {s_} missing")
            if s_.startswith("garden:") and s_[7:] not in garden_ids:
                problems.append(f"problem {pr['id']}: garden id {s_} missing")
        entries.append({"cls": c, "kind": kind, "src": srcs, "refs": rf, "note": note})
    probs.append({"id": pr["id"], "name": pr["name"], "ask": pr["ask"], "in": entries})
covered = {find(e["cls"]) for p_ in probs for e in p_["in"] if e["kind"] != "outside"}
shown = {find(t[0]) for v in D.VIEWS for t in v["nodes"]}
for r_ in sorted(shown - covered):
    warnings.append(f"no example problem for {r_}")

in2006 = {i: bool(kname(i)) for i in cls}
used_refs = sorted({r for f in facts for r in f["refs"]} | {r for n in D.NEWS for r in n["refs"]} |
                   {r for p_ in probs for e in p_["in"] for r in e["refs"]})
out = {
    "generated": "2026-11-21",
    "classes": [dict(cls[c[0]], rep=find(c[0]), in2006=in2006[c[0]], hidden=c[0] in hidden) for c in D.CLASSES],
    "problems": probs,
    "facts": facts,
    "news": D.NEWS,
    "views": views,
    "refs": {r: {"key": refs[r]["key"], "text": refs[r]["text"]} for r in used_refs if r in refs},
    "zooTitles": {c["zoo"]: zoo[c["zoo"]]["letter"] for c in cls.values() if c["zoo"] and c["zoo"] in zoo},
}
os.makedirs(os.path.join(HERE, "out"), exist_ok=True)
json.dump(out, open(os.path.join(HERE, "out", "data.json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))

print(f"classes {len(cls)}, facts {len(facts)} (imported 2006 oracle separations: {imported})")
print("new-since-2006 facts:", [(f['a'], f['kind'], f['b']) for f in facts if f.get('new')])
print("rel flags:", sum(1 for f in facts if f.get('rel') is True), "sub facts relativize per 2006 data")
for w in warnings:
    print("WARN", w)
for p in problems:
    print("PROBLEM", p)
sys.exit(1 if problems else 0)
