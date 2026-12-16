"""
Step 3: turn the parsed bills into a list of ties between legislators.

A tie is one piece of evidence that two legislators filed together:
  Joint authors        both are listed as authors of the same bill (same chamber)
  Coauthors            one or both are listed as coauthors of the same bill (none yet in the 90th)
  Duplicate bills      the Legislature marks their two bills as duplicates (same chamber)
  Companion bills      the Legislature marks a House bill and a Senate bill as
                       Identical, Very Similar or Similar companions (across chambers)

Members are matched to bill pages through the member codes in the Legislative
Council's author index (e.g. "Bucy (H-A3595)"), which are the same codes as the
"TLO member code" column in the members workbook.

Inputs:  data/processed/<date>/bills.csv, companions.csv      (step 2)
         data/raw/<date>/lists/ftp_author_index.htm
         data/inputs/Texas_90th_Legislature_Members_and_Party_2026-12-10.xlsx
Outputs: data/processed/<date>/members.csv      one row per seat (181), with filing counts
         data/processed/<date>/ties.csv         one row per tie (pair of members x bill or bill pair)
         data/processed/<date>/checks_step3.txt

Run:  ~/.venvs/tools/bin/python -I scripts/03_build_ties.py 2026-12-15
"""
import csv, html, itertools, os, re, sys
from collections import Counter, defaultdict
import openpyxl

PROJECT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATE = sys.argv[1]
RAW = os.path.join(PROJECT, "data", "raw", DATE)
PROC = os.path.join(PROJECT, "data", "processed", DATE)
MEMBERS_XLSX = os.path.join(PROJECT, "data", "inputs", "Texas_90th_Legislature_Members_and_Party_2026-12-10.xlsx")
checks = []

# --- 1. author index: display name on bill pages -> member code, by chamber
index_html = open(os.path.join(RAW, "lists", "ftp_author_index.htm"), encoding="utf-8", errors="replace").read()
code_of = {}
for name, ch, code in re.findall(r'<a href="A\d+\.htm">([^<]+?)\s*\(([HS])-(A\d+)\)</a>', index_html):
    code_of[("House" if ch == "H" else "Senate", html.unescape(name).strip())] = code
checks.append(f"author index entries: {len(code_of)}")

# --- 2. members workbook: one row per seat
wb = openpyxl.load_workbook(MEMBERS_XLSX, data_only=True)
ws = wb["Members"]
header = [c.value for c in ws[1]]
members = []
for row in ws.iter_rows(min_row=2, values_only=True):
    r = dict(zip(header, row))
    members.append(r)
by_code = {r["TLO member code"]: r for r in members if r["TLO member code"]}
checks.append(f"seats in members workbook: {len(members)}; with a member code: {len(by_code)}")

unmatched_codes = [k for k in code_of.items() if k[1] not in by_code]
checks.append(f"author-index codes not in the members workbook: {unmatched_codes}")

# --- 3. bills and their authors
bills = list(csv.DictReader(open(os.path.join(PROC, "bills.csv"), encoding="utf-8")))
bill_by_id = {b["bill"]: b for b in bills}


def to_codes(bill, field):
    out = []
    for n in [x.strip() for x in bill[field].split("|") if x.strip()]:
        key = (bill["chamber"], n)
        if key not in code_of:
            raise SystemExit(f"name not in author index: {key} on {bill['bill']}")
        out.append(code_of[key])
    return out


authors = {b["bill"]: to_codes(b, "authors") for b in bills}
coauthors = {b["bill"]: to_codes(b, "coauthors") for b in bills}

ties = []
# 3a. same bill: every pair of people named on it
for b in bills:
    a, c = authors[b["bill"]], coauthors[b["bill"]]
    people = [(p, "author") for p in a] + [(p, "coauthor") for p in c]
    for (p1, r1), (p2, r2) in itertools.combinations(people, 2):
        if p1 == p2:
            continue
        tie_type = "Joint authors" if r1 == r2 == "author" else "Coauthors"
        ties.append({"tie_type": tie_type, "chamber_scope": b["chamber"],
                     "member_a": min(p1, p2), "member_b": max(p1, p2),
                     "evidence": b["bill"], "bill_1": b["bill"], "bill_2": "",
                     "people_on_bill": len(people)})

# 3b. companion and duplicate bills (each pair of bills counted once)
comps = list(csv.DictReader(open(os.path.join(PROC, "companions.csv"), encoding="utf-8")))
listed = defaultdict(set)
for r in comps:
    listed[tuple(sorted([r["bill"], r["companion_bill"]]))].add((r["bill"], r["relation"]))
one_sided, relation_conflicts, not_filed, self_pairs = [], [], [], 0
for (b1, b2), seen in sorted(listed.items()):
    if b1 not in bill_by_id or b2 not in bill_by_id:
        not_filed.append((b1, b2)); continue
    if len({x[0] for x in seen}) < 2:
        one_sided.append((b1, b2, sorted(seen)))
    rels = {x[1] for x in seen}
    if len(rels) > 1:
        relation_conflicts.append((b1, b2, sorted(rels)))
    relation = sorted(rels)[0]
    same = bill_by_id[b1]["chamber"] == bill_by_id[b2]["chamber"]
    if same and relation != "Duplicate":
        relation_conflicts.append((b1, b2, "same chamber but " + relation))
    if not same and relation == "Duplicate":
        relation_conflicts.append((b1, b2, "cross chamber but Duplicate"))
    tie_type = "Duplicate bills" if relation == "Duplicate" else f"Companion bills: {relation}"
    scope = bill_by_id[b1]["chamber"] if same else "Both chambers"
    for p1 in authors[b1]:
        for p2 in authors[b2]:
            if p1 == p2:
                self_pairs += 1
                continue
            ties.append({"tie_type": tie_type, "chamber_scope": scope,
                         "member_a": min(p1, p2), "member_b": max(p1, p2),
                         "evidence": f"{b1} & {b2}", "bill_1": b1, "bill_2": b2,
                         "people_on_bill": ""})

checks.append(f"companion bill pairs: {len(listed)}; listed on only one of the two bills: {len(one_sided)} {one_sided[:10]}")
checks.append(f"companion pairs with conflicting relations: {relation_conflicts}")
checks.append(f"companion bills not on today's filed lists: {not_filed}")
checks.append(f"companion pairs skipped because one member filed both bills: {self_pairs}")
checks.append("ties by type: " + str(dict(Counter(t["tie_type"] for t in ties))))

# --- 4. member table with filing counts
lead = Counter(a[0] for a in authors.values() if a)
any_author = Counter(p for a in authors.values() for p in a)
rows = []
for r in members:
    code = r["TLO member code"]
    rows.append({
        "member_code": code or "",
        "chamber": r["Chamber"], "district": r["District"], "name": r["Member"],
        "party": r["Party"], "new": r["New this session?"],
        "hometown": r["Hometown / county (LRL)"] or "",
        "vote_share": r["Vote share (%)"] if r["Vote share (%)"] is not None else "",
        "margin": r["Win margin (points)"] if r["Win margin (points)"] is not None else "",
        "seat_safety": r["How safe is the seat"] or "",
        "seated": r["Seated for the 90th?"], "note": r["Note"] or "",
        "bills_as_lead_author": lead.get(code, 0),
        "bills_as_any_author": any_author.get(code, 0),
        "in_author_index": "Yes" if code in set(code_of.values()) else "No",
        # Network nodes are members who will serve in the 90th. Left out: HD 93 (winner ruled
        # ineligible) and SD 14 / SD 16 (Eckhardt and Johnson take statewide office; Texas
        # Legislature Online does not list them as 90th members).
        "in_network": "Yes" if r["Seated for the 90th?"] == "Yes" else "No",
    })
codes_in_ties = {t["member_a"] for t in ties} | {t["member_b"] for t in ties}
missing = codes_in_ties - set(by_code)
checks.append(f"members in ties but not in the members workbook: {sorted(missing)}")
filers = set(any_author)
checks.append(f"network members: House {sum(1 for x in rows if x['in_network']=='Yes' and x['chamber']=='House')}, Senate {sum(1 for x in rows if x['in_network']=='Yes' and x['chamber']=='Senate')}")
checks.append(f"members who filed at least one bill: {len(filers)}; filers not in workbook: {sorted(filers - set(by_code))}")

with open(os.path.join(PROC, "members.csv"), "w", newline="", encoding="utf-8") as f:
    w = csv.DictWriter(f, fieldnames=list(rows[0])); w.writeheader(); w.writerows(rows)
with open(os.path.join(PROC, "ties.csv"), "w", newline="", encoding="utf-8") as f:
    w = csv.DictWriter(f, fieldnames=list(ties[0])); w.writeheader(); w.writerows(ties)
open(os.path.join(PROC, "checks_step3.txt"), "w").write("\n".join(checks) + "\n")
print("\n".join(checks))
