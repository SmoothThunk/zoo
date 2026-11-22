"""Pull the current Complexity Zoo into build/sources and report what changed since the last pull.

    uv run python -I build/pull_zoo.py

Writes build/sources/{zoo2026.json, refs2026.json, garden.raw, zoo_revisions.json} and keeps the raw
wikitext under build/sources/raw/. Nothing on the site changes until build/build.py and
build/zoology.mjs run again (build/update.sh does all of it).
"""
import datetime
import difflib
import html
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "sources")
RAW = os.path.join(SRC, "raw")
API = "https://complexityzoo.net/api.php"
UA = "zoo-atlas-build/1.0"
LETTERS = list("ABCDEFGHIJKLMNOPQRSTUVWXYZ") + ["Symbols"]
PAGES = {f"Complexity Zoo:{L}": f"z_{L}.raw" for L in LETTERS}
PAGES.update({"Complexity Zoo References": "refs.raw", "Complexity Garden": "garden.raw", "Complexity Zoo": "main.raw"})


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read().decode("utf-8")


def raw_page(title):
    try:
        return get("https://complexityzoo.net/" + urllib.parse.quote(title.replace(" ", "_")) + "?action=raw")
    except urllib.error.HTTPError as e:
        if e.code == 404:
            return ""
        raise


def revisions(titles):
    q = urllib.parse.urlencode({"action": "query", "prop": "revisions", "rvprop": "ids|timestamp", "format": "json",
                                "titles": "|".join(titles)})
    d = json.loads(get(API + "?" + q))
    return {p["title"]: {"revid": p["revisions"][0]["revid"], "timestamp": p["revisions"][0]["timestamp"]}
            for p in d["query"]["pages"].values() if "revisions" in p}


# ---------- parsing (entries of the letter pages, and the bibliography) ----------
def clean(s):
    s = re.sub(r"\[\[zooref#([^|\]]+)\|([^\]]+)\]\]", r"\2", s)
    s = re.sub(r"\[\[(?:Complexity[ _]Zoo:[^#|\]]*)?#([^|\]]+)\|([^\]]+)\]\]", r"\2{\1}", s)
    s = re.sub(r"\[\[[^|\]]*\|([^\]]+)\]\]", r"\1", s)
    s = re.sub(r"\[https?://\S+ ([^\]]+)\]", r"\1", s)
    s = re.sub(r"<sub>(.*?)</sub>", r"_\1", s)
    s = re.sub(r"<sup>(.*?)</sup>", r"^\1", s)
    s = re.sub(r"<[^>]+>", "", s)
    s = html.unescape(s)
    s = re.sub(r"\n-{4,}\s*", "\n", s)
    s = re.sub(r"\n{2,}", "\n", s)
    return s.strip()


def parse_entries(raws):
    entries = {}
    for letter, txt in raws.items():
        heads = list(re.finditer(r'^=====\s*<span id="([^"]+)"[^>]*>(.*?)</span>\s*:?(.*?)=====\s*$', txt, re.M))
        for i, m in enumerate(heads):
            body = txt[m.end(): heads[i + 1].start() if i + 1 < len(heads) else len(txt)]
            entries[m.group(1)] = {"letter": letter, "title": m.group(2), "sub": m.group(3), "raw": body,
                                   "text": clean(body), "name": clean(m.group(2)), "subtitle": clean(m.group(3))}
    return entries


def parse_refs(txt):
    out = {}
    parts = re.split(r'<span id="([^"]+)" style="color:\s*maroon">\[([^\]]+)\]</span>', txt)
    for i in range(1, len(parts), 3):
        rid, key, body = parts[i], parts[i + 1], parts[i + 2]
        body = body.split("\n\n")[0]
        body = re.sub(r"\[(https?://\S+)\s+([^\]]+)\]", r"\2", body)
        body = re.sub(r"\[\[[^|\]]*\|([^\]]+)\]\]", r"\1", body)
        body = re.sub(r"'''?", "", body)
        body = re.sub(r"<[^>]+>", "", body)
        out[rid.lower()] = {"id": rid, "key": key, "text": html.unescape(re.sub(r"\s+", " ", body)).strip()}
    for m in re.finditer(r"\{\{Reference(.*?)\}\}", txt, re.S):  # template-style references
        f = dict((k.strip(), v.strip()) for k, v in re.findall(r"\|\s*(\w+)\s*=([^|]*)", m.group(1)))
        tag = f.get("tag")
        if not tag:
            continue
        rid = (f.get("id") or tag).lower()
        bits = [f.get("authors", ""), f.get("title", ""), f.get("journal", "") or f.get("booktitle", ""),
                f.get("srcdetail", "") or f.get("year", "")]
        t = ". ".join(b for b in bits if b)
        t = re.sub(r"\[(https?://\S+)\s+([^\]]+)\]", r"\2", t)
        t = html.unescape(re.sub(r"'''?|<[^>]+>", "", t))
        out.setdefault(rid, {"id": rid, "key": tag, "text": re.sub(r"\s+", " ", t).strip()})
    return out


def main():
    os.makedirs(RAW, exist_ok=True)
    sys.path.insert(0, HERE)
    import data as D  # the site's classes, to flag entries the site uses
    ours = {c[2]: c[0] for c in D.CLASSES if c[2]}

    print("Pulling the Complexity Zoo ...")
    raws = {t: raw_page(t) for t in PAGES}
    revs = revisions(list(PAGES))
    old_revs = {}
    path_revs = os.path.join(SRC, "zoo_revisions.json")
    if os.path.exists(path_revs):
        old_revs = json.load(open(path_revs, encoding="utf-8"))["pages"]

    changed_pages = [t for t in revs if old_revs.get(t, {}).get("revid") != revs[t]["revid"]]
    entries = parse_entries({t.split(":")[1]: raws[t] for t in PAGES if t.startswith("Complexity Zoo:")})
    refs = parse_refs(raws["Complexity Zoo References"])
    old_entries = json.load(open(os.path.join(SRC, "zoo2026.json"), encoding="utf-8"))
    old_refs = json.load(open(os.path.join(SRC, "refs2026.json"), encoding="utf-8"))

    # sanity: a truncated download must not replace the snapshot
    if len(entries) < 0.9 * len(old_entries) or len(refs) < 0.9 * len(old_refs):
        sys.exit(f"Refusing to save: got {len(entries)} entries and {len(refs)} references "
                 f"(last pull had {len(old_entries)} and {len(old_refs)}). Try again later.")

    added = sorted(set(entries) - set(old_entries))
    removed = sorted(set(old_entries) - set(entries))
    edited = sorted(a for a in set(entries) & set(old_entries) if entries[a]["raw"] != old_entries[a]["raw"])
    new_refs = sorted(set(refs) - set(old_refs))

    if old_revs:
        print(f"Zoo pages edited since the last pull: {', '.join(changed_pages) or 'none'}")
    else:
        print("No earlier revision record; recording the current revision of every page.")
    tag = lambda a: f"  [on the site as {ours[a]}]" if a in ours else ""
    for a in added:
        print(f"  NEW CLASS   {entries[a]['name']} ({a}): {entries[a]['subtitle']}{tag(a)}")
    for a in removed:
        print(f"  REMOVED     {old_entries[a]['name']} ({a}){tag(a)}")
    for a in edited:
        print(f"  EDITED      {entries[a]['name']} ({a}){tag(a)}")
        for line in difflib.unified_diff(old_entries[a]["text"].splitlines(), entries[a]["text"].splitlines(), lineterm="", n=0):
            if line.startswith(("+", "-")) and not line.startswith(("+++", "---")):
                print("      " + line[:220])
    for r in new_refs:
        print(f"  NEW REF     [{refs[r]['key']}] {refs[r]['text'][:160]}")
    if not (added or removed or edited or new_refs):
        print("No changes to class entries or references.")

    for t, f in PAGES.items():
        open(os.path.join(RAW, f), "w", encoding="utf-8").write(raws[t])
    json.dump(entries, open(os.path.join(SRC, "zoo2026.json"), "w", encoding="utf-8"), indent=0)
    json.dump(refs, open(os.path.join(SRC, "refs2026.json"), "w", encoding="utf-8"), indent=0, ensure_ascii=False)
    open(os.path.join(SRC, "garden.raw"), "w", encoding="utf-8").write(raws["Complexity Garden"])
    fetched = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    json.dump({"fetched": fetched, "pages": revs}, open(path_revs, "w", encoding="utf-8"), indent=1)
    print(f"Saved {len(entries)} entries and {len(refs)} references (pulled {fetched}).")
    if added or edited or new_refs:
        print("Review the entries above; relations reach the site only once they are added to build/data.py.")


if __name__ == "__main__":
    main()
