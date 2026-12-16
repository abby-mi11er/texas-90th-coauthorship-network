"""
Step 3b: attach the promise-alignment scores to every bill.

Source: "What's in a Good Bill? - by topic (16 Dec 2026, all elements).xlsx" (copied into data/inputs; the
original is on Edith in Gina For Texas/Hinojosa and Abbott records). Two tabs are used:
  "Percent by policy area"  one row per bill: 0-100% for each of the 14 scored policy areas,
                            Best policy area, Best %, and the elements the bill moves against
  "Promise x bill"          one row per (bill, element, promise) with a non-zero score, the
                            promise in plain words and the quoted evidence
A bill "aligns with Hinojosa's campaign promises" when its Best % is above 0 in some area.
Promises are written in her exact words (not the codebook's summaries), and the elements a bill
moves against are given in the bill's own words (the evidence recorded for that score).
Also read: "Priority Bills - updated (16 Dec 2026, all elements).xlsx", tab "All Bills"
(the campaign's bill tracker): each bill's topic tag and its earlier versions (2017-2025). The scoring covered
every filing as of 16 Dec 2026 with text posted (all 76 elements); a filing with no text posted is marked "not scored yet".

Inputs:  data/processed/<date>/bills.csv (step 2), the workbook above
Output:  data/processed/<date>/bill_promise.csv   one row per filed bill

Run:  ~/.venvs/tools/bin/python -I scripts/03b_promise_scores.py 2026-12-16
"""
import csv, json, os, re, sys
from collections import defaultdict
import openpyxl

PROJECT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATE = sys.argv[1]
PROC = os.path.join(PROJECT, "data", "processed", DATE)
BOOK = os.path.join(PROJECT, "data", "inputs", "What's in a Good Bill? - by topic (16 Dec 2026, all elements).xlsx")
TRACKER = os.path.join(PROJECT, "data", "inputs", "Priority Bills - updated (16 Dec 2026, all elements).xlsx")

wb = openpyxl.load_workbook(BOOK, read_only=True, data_only=True)

# --- Percent by policy area: header is the third row
rows = list(wb["Percent by policy area"].iter_rows(values_only=True))
hdr = rows[2]
col = {h: k for k, h in enumerate(hdr)}
area_cols = [h for h in hdr if h and re.match(r"T\d+ ", h)]
pct = {}
for r in rows[3:]:
    if not r[0]:
        continue
    bill = r[0].replace(" ", "")
    if all(r[col[h]] is None for h in area_cols):   # not read: no bill text posted yet
        continue
    areas = {}
    for h in area_cols:
        v = r[col[h]] or 0
        if v > 0:
            areas[h.split(" (")[0]] = v          # "T3 Data centers" -> percent
    pct[bill] = {
        "best_area": (r[col["Best policy area"]] or ""),
        "best_pct": r[col["Best %"]] or 0,
        "areas": areas,
        "moves_against": r[col["Moves against (elements scored -1)"]] or "",
    }

# --- Hinojosa's exact words for every promise (Promises and Website promises tabs). The scoring
# writes "P28" for her six-point data-center plan; the Promises tab splits it into P28a-P28f by
# element, so a P28 score is quoted as the priority whose element the bill matched.
def tab(name):
    rows = list(wb[name].iter_rows(values_only=True))
    hi = next(i for i, r in enumerate(rows[:8]) if r and sum(1 for x in r if isinstance(x, str)) >= 3)
    return [dict(zip(rows[hi], r)) for r in rows[hi + 1:] if r and r[0]]


EXACT, P28_BY_ELEMENT = {}, {}
for r in tab("Promises"):
    EXACT[r["Promise"]] = r["Exact words"]
    if re.fullmatch(r"P28[a-f]", str(r["Promise"])):
        for e in re.findall(r"T\d+\.\d+", r["Elements"] or ""):
            P28_BY_ELEMENT[e] = r["Promise"]
for r in tab("Website promises"):
    EXACT[r["W#"]] = r["Exact words"]

# --- Promise x bill: header is the third row
px = list(wb["Promise x bill"].iter_rows(values_only=True))
ph = px[2]
pc = {h: k for k, h in enumerate(ph)}
promises = defaultdict(dict)   # bill -> promise code -> (her exact words, best score)
evidence = {}                  # (bill, element) -> the bill's own words behind the score
for r in px[3:]:
    if not r[0] or not r[pc["Bill"]]:
        continue
    bill = r[pc["Bill"]].replace(" ", "")
    p, element, score = r[pc["Promise"]], r[pc["Element"]], r[pc["Score"]]
    evidence[(bill, element)] = (score, re.sub(r"^T\d+\.\d+\s*\(-?\d\)\s*", "", r[pc["Evidence"]]))
    if p == "P28":
        p = P28_BY_ELEMENT[element]          # fails loudly if an element has no P28 priority
    old = promises[bill].get(p)
    if old is None or score > old[1]:
        promises[bill][p] = (EXACT[p], score)

# --- Priority Bills tracker, tab All Bills: header is the third row
tw = openpyxl.load_workbook(TRACKER, read_only=True, data_only=True)
tr = list(tw["All Bills"].iter_rows(values_only=True))
th = tr[2]
tc = {h: k for k, h in enumerate(th)}
tracker = {}
for r in tr[3:]:
    if not r[0]:
        continue
    tracker[r[0].replace(" ", "")] = {
        "tag": (r[tc["Tag "]] or "").strip(),
        "earlier": r[tc["Earlier version(s), 2017–2025"]] or "",
    }

bills = list(csv.DictReader(open(os.path.join(PROC, "bills.csv"), encoding="utf-8")))


def order(item):
    m = re.match(r"([PW])(\d+)([a-f]?)", item[0])
    return (m.group(1), int(m.group(2)), m.group(3))


out = []
for b in bills:
    s = pct.get(b["bill"])
    pr = promises.get(b["bill"], {})
    out.append({
        "bill": b["bill"],
        "scored": "Yes" if s else "No (no bill text posted yet)",
        "matches_promise": "Yes" if s and s["best_pct"] > 0 else "No",
        "best_area": s["best_area"] if s else "",
        "best_pct": s["best_pct"] if s else "",
        "areas_json": json.dumps(s["areas"]) if s else "{}",
        "promises_for": " | ".join(f"{p}: {w}" for p, (w, sc) in sorted(pr.items(), key=order) if sc > 0),
        "promises_against": " | ".join(f"{p}: {w}" for p, (w, sc) in sorted(pr.items(), key=order) if sc < 0),
        "moves_against": s["moves_against"] if s else "",
        # the bill's own words behind each element it moves against (no codebook codes)
        "moves_against_quotes": " | ".join(evidence[(b["bill"], e)][1] for e in re.findall(r"T\d+\.\d+", s["moves_against"] if s else "")),
        "tracker_tag": tracker.get(b["bill"], {}).get("tag", ""),
        "earlier_versions": tracker.get(b["bill"], {}).get("earlier", ""),
    })

with open(os.path.join(PROC, "bill_promise.csv"), "w", newline="", encoding="utf-8") as f:
    w = csv.DictWriter(f, fieldnames=list(out[0])); w.writeheader(); w.writerows(out)
n_scored = sum(r["scored"] == "Yes" for r in out)
print(f"bills: {len(out)}; scored: {n_scored}; not scored yet: {len(out) - n_scored} "
      f"{[r['bill'] for r in out if r['scored'] != 'Yes'][:30]}")
print(f"match a promise (best % > 0): {sum(r['matches_promise'] == 'Yes' for r in out)}; "
      f"move against a promise: {sum(bool(r['moves_against']) for r in out)}")
print(f"scored bills not on today's filed lists: {sorted(set(pct) - {b['bill'] for b in bills})}")
print(f"tracker rows: {len(tracker)}; bills in the scoring but not the tracker: {sorted(set(pct) - set(tracker))}")
