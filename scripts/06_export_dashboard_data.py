"""
Step 6: write the one data file the dashboard reads.

Everything shown on the dashboard comes from this file, which is copied from the
checked outputs of steps 2-5 (no number is typed into the dashboard code).
It also fixes a layout (positions of members in the picture) for each chamber view,
using the fullest version of that view, so members stay in place when switches change.

Inputs:  data/processed/<date>/*.csv, double_check_report.txt, data/raw/<date>/lists/
Output:  public/data/network.json
         data/processed/<date>/network.json   (same file, kept with the run)

Run:  ~/.venvs/tools/bin/python -I scripts/06_export_dashboard_data.py 2026-12-15
"""
import csv, html, json, math, os, re, shutil, sys
from collections import Counter, defaultdict
import networkx as nx

PROJECT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATE = sys.argv[1]
RAW = os.path.join(PROJECT, "data", "raw", DATE)
PROC = os.path.join(PROJECT, "data", "processed", DATE)


def rows(name):
    return list(csv.DictReader(open(os.path.join(PROC, name), encoding="utf-8")))


def num(x):
    if x in ("", "NA", "NaN", None):
        return None
    v = float(x)
    return None if math.isnan(v) else v


report = open(os.path.join(PROC, "double_check_report.txt"), encoding="utf-8").read()
assert "RESULT: all checks passed" in report, "double check has not passed; not exporting"

members = rows("members.csv")
bills = {b["bill"]: b for b in rows("bills.csv")}
ties = rows("ties.csv")
views = rows("views.csv")
measures = rows("measures_by_member.csv")
summaries = {s["view_id"]: s for s in rows("summary_by_view.csv")}
promise = {r["bill"]: r for r in rows("bill_promise.csv")}
matching = {b for b, r in promise.items() if r["matches_promise"] == "Yes"}

counts = {}
for ch, f in [("House", "tlo_housefiled.html"), ("Senate", "tlo_senatefiled.html")]:
    t = open(os.path.join(RAW, "lists", f), encoding="utf-8", errors="replace").read()
    counts[ch] = int(re.search(r"Number of Bills:\s*([\d,]+)", t).group(1).replace(",", ""))
    counts[ch + "_report_date"] = re.search(r"Report Date:\s*([\d/]+)", t).group(1)
downloaded = open(os.path.join(RAW, "lists", "downloaded_at.txt")).read().strip()
# "2026-12-16 09:09 CST" -> "Dec. 16, 2026, 9:09 a.m. CT" (plain style for general readers)
_m = re.match(r"(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})", downloaded)
if _m:
    _y, _mo, _d, _h, _mi = (int(x) for x in _m.groups())
    _mon = ["Jan.", "Feb.", "March", "April", "May", "June", "July", "Aug.", "Sept.", "Oct.", "Nov.", "Dec."][_mo - 1]
    downloaded = f"{_mon} {_d}, {_y}, {(_h % 12) or 12}:{_mi:02d} {'a.m.' if _h < 12 else 'p.m.'} CT"

# ---- layouts: one per view (switch combination), from exactly the ties that view shows,
# so every separate group in the picture really is drawn apart from the others.
# Each connected group is laid out on its own (Kamada-Kawai) in a square whose side grows with
# the square root of its size, and the squares are packed in rows, largest first. Pairs tied
# ONLY through the big sign-on bills (10+ authors) are placed 3 times farther apart than other
# pairs, so those bills do not pull the whole Senate into one clump (their lines are still
# drawn). Members with no ties go in rows under the picture, by party.
idx_html = open(os.path.join(RAW, "lists", "ftp_author_index.htm"), encoding="utf-8").read()
code_of = {}
for name, ch, code in re.findall(r'<a href="A\d+\.htm">([^<]+?)\s*\(([HS])-(A\d+)\)</a>', idx_html):
    code_of[("House" if ch == "H" else "Senate", html.unescape(name).strip())] = code
author_codes = {b: [code_of[(bills[b]["chamber"], n.strip())] for n in bills[b]["authors"].split("|") if n.strip()] for b in bills}
net_members = [m for m in members if m["in_network"] == "Yes"]
party = {m["member_code"]: m["party"] for m in net_members}
WIDTH = 1000
COMP = {"none": set(), "identical": {"Identical"}, "identical_very_similar": {"Identical", "Very Similar"},
        "all": {"Identical", "Very Similar", "Similar"}}


def in_view(t, v):
    if v["promise_only"] == "TRUE" and not (t["bill_1"] in matching or (t["bill_2"] and t["bill_2"] in matching)):
        return False
    same_bill = t["tie_type"] in ("Joint authors", "Coauthors")
    if v["chamber"] != "Both" and t["chamber_scope"] != v["chamber"]:
        return False
    if same_bill:
        if v["same_bill"] != "TRUE":
            return False
        return v["big_bills"] == "TRUE" or not (t["people_on_bill"] and int(t["people_on_bill"]) >= 10)
    if t["tie_type"] == "Duplicate bills":
        return v["duplicate"] == "TRUE"
    return t["tie_type"].replace("Companion bills: ", "") in COMP[v["companions"]]


layouts = {}
for v in views:
    nodes = [m["member_code"] for m in net_members if v["chamber"] == "Both" or m["chamber"] == v["chamber"]]
    G = nx.Graph(); G.add_nodes_from(nodes)
    for t in ties:
        if not in_view(t, v):
            continue
        a, b = t["member_a"], t["member_b"]
        d = 3.0 if (t["people_on_bill"] and int(t["people_on_bill"]) >= 10) else 1.0
        if G.has_edge(a, b):
            G[a][b]["dist"] = min(G[a][b]["dist"], d)
        else:
            G.add_edge(a, b, dist=d)
    # the tie selection here must give the same pairs as R's view
    assert G.number_of_edges() == int(summaries[v["view_id"]]["pairs_tied"]), v["view_id"]
    groups = sorted((sorted(c) for c in nx.connected_components(G) if len(c) > 1), key=lambda c: (-len(c), c[0]))
    out, x0, y0, row_h = {}, 0.0, 0.0, 0.0
    for g in groups:
        side = 40 + 62 * math.sqrt(len(g))
        if x0 > 0 and x0 + side > WIDTH:
            x0, y0, row_h = 0.0, y0 + row_h + 30, 0.0
        H = G.subgraph(g)
        pos = nx.kamada_kawai_layout(H, weight="dist") if len(g) > 2 else {n: (i, 0.0) for i, n in enumerate(g)}
        xs = [q[0] for q in pos.values()]; ys = [q[1] for q in pos.values()]
        sx = (max(xs) - min(xs)) or 1; sy = (max(ys) - min(ys)) or 1
        pad = 18
        for n in g:
            out[n] = [round(x0 + pad + (side - 2 * pad) * (pos[n][0] - min(xs)) / sx, 1),
                      round(y0 + pad + (side - 2 * pad) * (pos[n][1] - min(ys)) / sy, 1)]
        x0 += side + 30
        row_h = max(row_h, side)
    loose = sorted([n for n in nodes if n not in out], key=lambda n: (party[n], n))
    top = y0 + row_h + 50
    per_row = 30
    for i, n in enumerate(loose):
        out[n] = [round((i % per_row) * (WIDTH / (per_row - 1)), 1), round(top + (i // per_row) * 30, 1)]
    layouts[v["view_id"]] = out

by_view = defaultdict(list)
for r in measures:
    by_view[r["view_id"]].append({
        "code": r["member_code"], "degree": int(r["degree"]), "strength": num(r["strength"]),
        "betweenness": num(r["betweenness"]), "eigenvector": num(r["eigenvector_largest_group"]),
        "coreness": int(r["coreness"]), "group": int(r["component"]), "groupSize": int(r["component_size"]),
        "inLargestGroup": r["in_largest_group"] == "TRUE", "community": int(r["community"]),
        "crossPartyPartners": int(r["cross_party_partners"]),
    })

bills_in_ties = sorted({t["bill_1"] for t in ties} | {t["bill_2"] for t in ties if t["bill_2"]}
                       | matching | {b for b, r in promise.items() if r["moves_against"]})

data = {
    "meta": {
        "title": "Who files together? 90th Texas Legislature",
        "session": "90th Legislature, Regular Session (convenes Jan. 12, 2027)",
        "asOf": downloaded,
        "billsFiled": {"House": counts["House"], "Senate": counts["Senate"]},
        "reportDate": counts["House_report_date"],
        "sources": [
            {"name": "Texas Legislature Online: House bills filed (90R)", "url": "https://capitol.texas.gov/Reports/Report.aspx?LegSess=90R&ID=housefiled"},
            {"name": "Texas Legislature Online: Senate bills filed (90R)", "url": "https://capitol.texas.gov/Reports/Report.aspx?LegSess=90R&ID=senatefiled"},
            {"name": "Texas Legislature Online: bill history pages (authors, coauthors, companions)", "url": "https://capitol.texas.gov/BillLookup/History.aspx?LegSess=90R&Bill=HB101"},
            {"name": "Texas Legislative Council FTP: bill history files (second source for the double check)", "url": "ftp://ftp.legis.state.tx.us/bills/90R/billhistory/"},
            {"name": "Texas Legislative Council FTP: bills-by-author index (member codes)", "url": "ftp://ftp.legis.state.tx.us/bills/90R/reports/author/index.htm"},
            {"name": "Members and party: Texas Legislative Reference Library, 90th Legislature party list (2026 vote shares from the Texas Secretary of State's election results, compiled Dec. 10, 2026)", "url": "https://lrl.texas.gov/legeLeaders/members/partyListSession.cfm?leg=90"},
        ],
        "doubleCheck": [l.strip() for l in report.splitlines() if l.strip()],
        "excluded": [
            {"seat": "House District 93", "name": "Ericka Lomick", "why": "won in November but was ruled ineligible by the Secretary of State on Dec. 4, 2026, so is not a member of the 90th"},
            {"seat": "Senate District 14", "name": "Sarah Eckhardt", "why": "elected comptroller; Texas Legislature Online does not list her as a 90th member"},
            {"seat": "Senate District 16", "name": "Nathan Johnson", "why": "elected attorney general; Texas Legislature Online does not list him as a 90th member"},
        ],
        "bigBillThreshold": 10,
        "promiseSource": ("Every bill filed through Dec. 16, 2026 whose text was posted was read in full and scored against a codebook of "
                          "76 specific elements drawn from Gov.-elect Gina Hinojosa's published campaign statements on ginafortexas.com "
                          "(2 = does what the promise asks, 1 = a partial step, 0 = not addressed, -1 = moves against it). "
                          "A bill's score in a policy area is the share of that area's available points it earns; a bill "
                          "'aligns' when it scores above 0% in at least one area. Every policy area is scored except agenda framing, "
                          "which is a theme rather than a single policy. The coding was done with AI assistance (Anthropic's Claude). "
                          "For the first 45 elements a sample was coded a second time, independently, by separate AI coders (95% "
                          "agreement before disagreements were resolved); the other 31, added on Dec. 16, were reviewed against the "
                          "codebook's written rules, with every quoted passage checked against the bill text. An independent human "
                          "second coding has not been done yet. Source: the \"What's in a Good Bill?\" scoring workbook (Dec. 16, 2026)."),
        "promiseCounts": {"scored": sum(r["scored"] == "Yes" for r in promise.values()),
                          "notScored": sum(r["scored"] != "Yes" for r in promise.values()),
                          "matching": len(matching),
                          "movingAgainst": sum(bool(r["moves_against"]) for r in promise.values())},
        "permutationDraws": int(float(next(iter(summaries.values()))["permutation_draws"])),
    },
    "members": [{
        "code": m["member_code"], "name": m["name"], "chamber": m["chamber"], "district": int(m["district"]),
        "party": m["party"], "new": m["new"] == "Yes", "hometown": m["hometown"],
        "voteShare": num(m["vote_share"]), "margin": num(m["margin"]), "seatSafety": m["seat_safety"],
        "billsLead": int(m["bills_as_lead_author"]), "billsAny": int(m["bills_as_any_author"]),
        "promiseBillsLead": sum(1 for b in matching if author_codes.get(b) and author_codes[b][0] == m["member_code"]),
        "promiseBillsAny": sum(1 for b in matching if m["member_code"] in author_codes.get(b, [])),
        "url": f"https://capitol.texas.gov/Members/MemberInfo.aspx?Leg=90&Chamber={m['chamber'][0]}&Code={m['member_code']}",
    } for m in net_members],
    "ties": [{
        "a": t["member_a"], "b": t["member_b"], "type": t["tie_type"], "scope": t["chamber_scope"],
        "bill1": t["bill_1"], "bill2": t["bill_2"] or None,
        "peopleOnBill": int(t["people_on_bill"]) if t["people_on_bill"] else None,
    } for t in ties],
    "bills": {b: {
        "caption": bills[b]["caption"], "authors": bills[b]["authors"], "url": bills[b]["link"],
        "authorCodes": author_codes[b],
        "scored": promise[b]["scored"] == "Yes",
        "matchesPromise": promise[b]["matches_promise"] == "Yes",
        "bestArea": promise[b]["best_area"] or None,
        "bestPct": num(promise[b]["best_pct"]),
        "areas": json.loads(promise[b]["areas_json"]),
        "promisesFor": [x for x in promise[b]["promises_for"].split(" | ") if x],
        "promisesAgainst": [x for x in promise[b]["promises_against"].split(" | ") if x],
        "movesAgainst": promise[b]["moves_against_quotes"] or None,
        "trackerTag": promise[b]["tracker_tag"] or None,
        "earlierVersions": promise[b]["earlier_versions"] or None,
    } for b in bills_in_ties},
    "views": [{
        "id": v["view_id"], "chamber": v["chamber"], "promiseOnly": v["promise_only"] == "TRUE", "sameBill": v["same_bill"] == "TRUE",
        "bigBills": v["big_bills"] == "TRUE", "duplicate": v["duplicate"] == "TRUE", "companions": v["companions"],
    } for v in views],
    "measures": by_view,
    "summaries": {k: {
        "members": int(s["members"]), "membersWithTies": int(s["members_with_ties"]), "pairsTied": int(s["pairs_tied"]),
        "sharedFilings": num(s["shared_filings"]), "density": num(s["density"]), "transitivity": num(s["transitivity"]),
        "groups2Plus": int(s["groups_of_2_plus"]), "largestGroup": int(s["largest_group"]),
        "partyAssortativity": num(s["party_assortativity"]), "shareCrossParty": num(s["share_ties_cross_party"]),
        "expectedCrossIfRandom": num(s["expected_cross_share_if_random"]),
        "louvainCommunities": int(s["louvain_communities_2_plus"]), "louvainModularity": num(s["louvain_modularity"]),
        "partyModularity": num(s["party_split_modularity"]), "nmiLouvainParty": num(s["nmi_louvain_vs_party"]),
        "cugP": num(s["cug_p_assortativity"]), "qapR": num(s["qap_correlation_same_party"]), "qapP": num(s["qap_p"]),
    } for k, s in summaries.items()},
    "layouts": layouts,
}
out = os.path.join(PROJECT, "public", "data", "network.json")
os.makedirs(os.path.dirname(out), exist_ok=True)
json.dump(data, open(out, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
shutil.copyfile(out, os.path.join(PROC, "network.json"))
print("wrote", out, os.path.getsize(out), "bytes;", len(data["members"]), "members,", len(data["ties"]), "ties,", len(data["views"]), "views")
