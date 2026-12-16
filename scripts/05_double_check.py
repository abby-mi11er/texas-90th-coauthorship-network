"""
Step 5: double-check steps 2-4 with separately written code.

  A. Re-read every raw bill page with an HTML parser (lxml, not the regular
     expressions used in step 2) and rebuild every tie from scratch; the result must
     match ties.csv exactly.
  B. Compare every bill's authors, coauthors and companions with the Legislative
     Council's FTP bill files (a second official source, refreshed overnight).
  C. Recompute every network measure with Python's networkx and compare it with the
     R results from step 4.
  D. Plant known errors in copies of the outputs and confirm the checks catch them.
  E. Re-read the promise-scoring workbook with pandas (not openpyxl, as step 3b does) and
     compare every bill's promise match, best area, best % and moves-against with bill_promise.csv;
     the promise-only network views in C use this independent reading.

Inputs:  data/raw/<date>/...  and  data/processed/<date>/...
Output:  data/processed/<date>/double_check_report.txt   (also printed)

Run:  ~/.venvs/tools/bin/python -I scripts/05_double_check.py 2026-12-15
"""
import csv, copy, glob, html, itertools, os, random, re, sys
from collections import Counter, defaultdict
import lxml.html
import networkx as nx
import numpy as np
from lxml import etree
from sklearn.metrics import normalized_mutual_info_score
import openpyxl
import pandas as pd

PROJECT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATE = sys.argv[1]
RAW = os.path.join(PROJECT, "data", "raw", DATE)
PROC = os.path.join(PROJECT, "data", "processed", DATE)
report, failures = [], []


def parse_html(path):
    """Read a downloaded page as UTF-8 text first, so lxml cannot guess the encoding wrong."""
    return lxml.html.fromstring(open(path, encoding="utf-8", errors="strict").read())


def say(line):
    report.append(line); print(line)


def fail(line):
    failures.append(line); say("  PROBLEM: " + line)


def read_csv(name):
    return list(csv.DictReader(open(os.path.join(PROC, name), encoding="utf-8")))


# ============ A. independent re-read of the raw pages =========================
say("A. Raw bill pages re-read with lxml")
lists = {}
for ch, f in [("House", "tlo_housefiled.html"), ("Senate", "tlo_senatefiled.html")]:
    doc = parse_html(os.path.join(RAW, "lists", f))
    bills = []
    for a in doc.iter("a"):
        href = a.get("href") or ""
        if "History.aspx" in href and "Bill=" in href:
            b = href.split("Bill=")[1]
            if b not in bills:
                bills.append(b)
    stated = int(re.search(r"Number of Bills:\s*([\d,]+)", doc.text_content()).group(1).replace(",", ""))
    say(f"  {ch} filed list: {len(bills)} bills listed, page says {stated}")
    if len(bills) != stated:
        fail(f"{ch} list count mismatch")
    lists[ch] = bills
all_bills = lists["House"] + lists["Senate"]
low = [b for b in all_bills if (b.startswith("HB") and int(b[2:]) < 101) or (b.startswith("SB") and int(b[2:]) < 31)]
say(f"  bills numbered below HB 101 / SB 31 (should be none): {low}")
if low:
    fail("unexpected low bill numbers")

# author index -> codes (parsed with lxml)
idx = parse_html(os.path.join(RAW, "lists", "ftp_author_index.htm"))
code_of = {}
for a in idx.iter("a"):
    m = re.match(r"(.+?)\s*\(([HS])-(A\d+)\)$", (a.text_content() or "").strip())
    if m:
        code_of[("House" if m.group(2) == "H" else "Senate", m.group(1).strip())] = m.group(3)


def el_text(doc, id_):
    found = doc.xpath(f'//*[@id="{id_}"]')
    return found[0] if found else None


def split_names(el):
    if el is None:
        return []
    return [n.strip() for n in el.text_content().split("|") if n.strip()]


page_authors, page_coauthors, page_comp = {}, {}, {}
for b in all_bills:
    doc = parse_html(os.path.join(RAW, "tlo_pages", b + ".html"))
    page_authors[b] = split_names(el_text(doc, "lblAuthor"))
    page_coauthors[b] = split_names(el_text(doc, "lblCoauthor"))
    comp = el_text(doc, "lblCompanion")
    items = []
    if comp is not None:
        for a in comp.iter("a"):
            tail = (a.tail or "").strip()               # " by Zaffirini, Identical"
            m = re.match(r"by\s+(.*),\s*([A-Za-z ]+)$", tail)
            items.append((a.get("href").split("Bill=")[1], m.group(1).strip(), m.group(2).strip()))
    page_comp[b] = items
chamber_of = {b: ("House" if b.startswith("H") else "Senate") for b in all_bills}
unmapped = sorted({(chamber_of[b], n) for b in all_bills for n in page_authors[b] + page_coauthors[b]} - set(code_of))
say(f"  names on bill pages not in the author index: {unmapped}")
if unmapped:
    fail("unmapped names")
# companion author names must match the companion bill's own author list
for b, items in page_comp.items():
    for cb, name, rel in items:
        if cb in page_authors and name not in page_authors[cb] and name != " | ".join(page_authors[cb]):
            # bill pages show "by Smith | Jones" for joint-authored companions
            if not all(n.strip() in page_authors[cb] for n in name.split("|")):
                fail(f"{b} lists {cb} by {name}, but {cb}'s page says {page_authors[cb]}")


def rebuild_ties(authors, coauthors, comp):
    out = Counter()
    for b in all_bills:
        ppl = [(code_of[(chamber_of[b], n)], "a") for n in authors[b]] + \
              [(code_of[(chamber_of[b], n)], "c") for n in coauthors[b]]
        for (p1, r1), (p2, r2) in itertools.combinations(ppl, 2):
            if p1 != p2:
                t = "Joint authors" if r1 == r2 == "a" else "Coauthors"
                out[(t, chamber_of[b], min(p1, p2), max(p1, p2), b, "")] += 1
    pairs = {}
    for b, items in comp.items():
        for cb, _, rel in items:
            pairs[tuple(sorted([b, cb]))] = rel
    for (b1, b2), rel in pairs.items():
        same = chamber_of[b1] == chamber_of[b2]
        t = "Duplicate bills" if rel == "Duplicate" else "Companion bills: " + rel
        for n1 in authors[b1]:
            for n2 in authors[b2]:
                p1, p2 = code_of[(chamber_of[b1], n1)], code_of[(chamber_of[b2], n2)]
                if p1 != p2:
                    out[(t, chamber_of[b1] if same else "Both chambers", min(p1, p2), max(p1, p2), b1, b2)] += 1
    return out


def compare_ties(mine, ties_rows):
    theirs = Counter((r["tie_type"], r["chamber_scope"], r["member_a"], r["member_b"], r["bill_1"], r["bill_2"]) for r in ties_rows)
    return sorted((mine - theirs).items()), sorted((theirs - mine).items())


mine = rebuild_ties(page_authors, page_coauthors, page_comp)
ties_rows = read_csv("ties.csv")
only_mine, only_theirs = compare_ties(mine, ties_rows)
say(f"  ties rebuilt: {sum(mine.values())}; in ties.csv: {len(ties_rows)}; "
    f"only in rebuild: {len(only_mine)}; only in ties.csv: {len(only_theirs)}")
if only_mine or only_theirs:
    fail(f"tie mismatch {only_mine[:5]} {only_theirs[:5]}")
say("  ties by type: " + str(dict(Counter(k[0] for k in mine.elements()))))

# members.csv filing counts
members = read_csv("members.csv")
lead = Counter(code_of[(chamber_of[b], page_authors[b][0])] for b in all_bills if page_authors[b])
anyc = Counter(code_of[(chamber_of[b], n)] for b in all_bills for n in page_authors[b])
bad = [m["member_code"] for m in members if m["member_code"] and
       (int(m["bills_as_lead_author"]) != lead.get(m["member_code"], 0) or int(m["bills_as_any_author"]) != anyc.get(m["member_code"], 0))]
say(f"  members.csv rows: {len(members)}; filing counts that disagree: {bad}")
if bad:
    fail("filing counts")
wb = openpyxl.load_workbook(os.path.join(PROJECT, "data", "inputs", "Texas_90th_Legislature_Members_and_Party_2026-12-10.xlsx"), data_only=True)
ws = wb["Members"]; hdr = [c.value for c in ws[1]]
sheet = {(r[hdr.index("Chamber")], r[hdr.index("District")]): r for r in ws.iter_rows(min_row=2, values_only=True)}
bad = [m for m in members if sheet[(m["chamber"], int(m["district"]))][hdr.index("Party")] != m["party"]
       or sheet[(m["chamber"], int(m["district"]))][hdr.index("Member")] != m["name"]]
say(f"  members.csv name/party rows that disagree with the members workbook: {len(bad)}")
if bad:
    fail("member names/parties")

# ============ B. FTP bill files ================================================
say("B. Comparison with the Legislative Council FTP bill files")
ftp = {}
for f in glob.glob(os.path.join(RAW, "ftp_xml", "*.xml")):
    if os.path.basename(f).startswith("._"):
        continue
    root = etree.parse(f).getroot()
    bill = root.get("bill").split(") ")[1].replace(" ", "")
    comp_txt = (root.findtext("companions") or "").strip()
    comps = []
    for part in [p.strip() for p in comp_txt.split("|") if p.strip()]:
        # FTP joins companions with " | " and also joins joint authors with " | ",
        # so rebuild items that start with a bill number
        if re.match(r"^[A-Z]+ \d+ by ", part):
            comps.append(part)
        elif comps:
            comps[-1] += " | " + part
    ftp[bill] = {
        "authors": [n.strip() for n in (root.findtext("authors") or "").split("|") if n.strip()],
        "coauthors": [n.strip() for n in (root.findtext("coauthors") or "").split("|") if n.strip()],
        "companions": sorted(re.match(r"^([A-Z]+) (\d+) by .*,\s*([A-Za-z ]+)$", c).group(1, 2, 3) for c in comps),
        "updated": root.get("lastUpdate"),
    }
say(f"  FTP files: {len(ftp)}; live bills without an FTP file: {sorted(set(all_bills) - set(ftp))[:20]}"
    f"{' ...' if len(set(all_bills) - set(ftp)) > 20 else ''} ({len(set(all_bills) - set(ftp))})")
say(f"  FTP files for bills not on today's live lists: {sorted(set(ftp) - set(all_bills))}")
diff_auth = [b for b in all_bills if b in ftp and ftp[b]["authors"] != page_authors[b]]
diff_co = [b for b in all_bills if b in ftp and ftp[b]["coauthors"] != page_coauthors[b]]
live_comp = {b: sorted((re.match(r"[A-Z]+", cb).group(0), cb[len(re.match(r"[A-Z]+", cb).group(0)):], rel)
                       for cb, _, rel in page_comp[b]) for b in all_bills}
diff_comp = [b for b in all_bills if b in ftp and ftp[b]["companions"] != live_comp[b]]
say(f"  author lists that differ (live vs FTP): {len(diff_auth)} {diff_auth[:10]}")
say(f"  coauthor lists that differ: {len(diff_co)} {diff_co[:10]}")
say(f"  companion lists that differ: {len(diff_comp)}")
# Is the FTP file just older? Every companion it lists must also be on the live page with the
# same relation; the live page may list more (companions found after the FTP file was written).
ftp_not_live = [(b, c) for b in diff_comp for c in ftp[b]["companions"] if c not in live_comp[b]]
from datetime import datetime
when = sorted(datetime.strptime(ftp[b]["updated"], "%m/%d/%Y %I:%M:%S %p") for b in diff_comp)
say(f"  of those, FTP companions missing from (or labelled differently on) the live page: {len(ftp_not_live)} {ftp_not_live[:10]}")
say(f"  so the live page only ADDS companions to the FTP file in all {len(diff_comp) - len({b for b, _ in ftp_not_live})} of {len(diff_comp)} cases"
    f" (these FTP files were last written between {when[0]:%d %b %Y} and {when[-1]:%d %b %Y})")
# A companion the FTP file lists but the live page does not is explained only if the
# Legislature dropped it later: the companion bill's own FTP file is NEWER and omits the link,
# and neither live page lists it. Anything else is a real disagreement.
def ftp_time(b):
    return datetime.strptime(ftp[b]["updated"], "%m/%d/%Y %I:%M:%S %p")
unexplained = []
for b, (typ, num, rel) in ftp_not_live:
    cb = typ + num
    back = (re.match(r"[A-Z]+", b).group(0), b[len(re.match(r"[A-Z]+", b).group(0)):])
    dropped_later = (
        cb in ftp and ftp_time(cb) > ftp_time(b)
        and not any((c[0], c[1]) == back for c in ftp[cb]["companions"])
        and cb in live_comp and not any((c[0], c[1]) == back for c in live_comp[cb])
        and not any((c[0], c[1]) == (typ, num) for c in live_comp[b])
    )
    say(f"    {b} -> {cb} ({rel}) in {b}'s FTP file of {ftp_time(b):%d %b %Y}: "
        + (f"dropped later ({cb}'s own FTP file of {ftp_time(cb):%d %b %Y} and both live pages omit it)" if dropped_later else "NOT EXPLAINED"))
    if not dropped_later:
        unexplained.append((b, cb))
if unexplained:
    fail(f"FTP lists companions that the live pages do not, unexplained: {unexplained}")
for b in diff_comp[:15]:
    say(f"    {b}: live {live_comp[b]} | FTP {ftp[b]['companions']} (FTP updated {ftp[b]['updated']})")
if diff_auth or diff_co:
    fail("author/coauthor differences between live pages and FTP (see above)")

# ============ E. promise scores, read again with pandas ===========================
say("E. Promise-alignment scores re-read with pandas")
BOOK = os.path.join(PROJECT, "data", "inputs", "What's in a Good Bill? - by topic (16 Dec 2026, all elements).xlsx")
pdf = pd.read_excel(BOOK, sheet_name="Percent by policy area", header=2)
pdf = pdf[pdf["Bill"].notna()]
_area_cols = [c for c in pdf.columns if re.match(r"^T\d+ ", str(c))]
pdf = pdf[pdf[_area_cols].notna().any(axis=1)]          # rows with no percent at all were not read (no text posted)
pdf["key"] = pdf["Bill"].str.replace(" ", "", regex=False)
my_match = set(pdf.loc[pdf["Best %"].fillna(0) > 0, "key"])
my_against = {k: v for k, v in zip(pdf["key"], pdf["Moves against (elements scored -1)"]) if isinstance(v, str) and v.strip()}
bp = {r["bill"]: r for r in read_csv("bill_promise.csv")}
say(f"  scored bills in workbook: {len(pdf)}; promise-matching: {len(my_match)}; moving against: {len(my_against)}")
best_of = {k: int(v) for k, v in zip(pdf["key"], pdf["Best %"].fillna(0))}


def compare_promise(rows):
    out = [b for b in all_bills if (b in my_match) != (rows[b]["matches_promise"] == "Yes")]
    out += [b for b in all_bills if b in best_of and str(best_of[b]) != str(rows[b]["best_pct"]).split(".")[0]]
    out += [b for b in all_bills if (my_against.get(b, "") or "") != rows[b]["moves_against"]]
    return out


bad = compare_promise(bp)
say(f"  bills whose promise match / best % / moves-against disagree with bill_promise.csv: {len(bad)} {bad[:10]}")
if bad:
    fail("promise scores")
unscored = [b for b in all_bills if b not in set(pdf["key"])]
say(f"  filed bills not scored (no bill text posted yet): {len(unscored)} {unscored}")
if any(bp[b]["scored"] == "Yes" for b in unscored):
    fail("unscored bills marked as scored")
TRACKER = os.path.join(PROJECT, "data", "inputs", "Priority Bills - updated (16 Dec 2026, all elements).xlsx")
tdf = pd.read_excel(TRACKER, sheet_name="All Bills", header=2)
tdf = tdf[tdf["Bill"].notna()]
tbest = {b.replace(" ", ""): int(v) for b, v in zip(tdf["Bill"], tdf["Best % (0-100, see 'Promise % by policy area' tab)"].fillna(0))}
disagree = [b for b in best_of if tbest.get(b) != best_of[b]]
say(f"  Priority Bills tracker vs scoring workbook: {len(tbest)} bills in tracker; Best % disagrees for {len(disagree)} {disagree[:10]}")
if disagree or set(tbest) != set(best_of) | set(unscored):
    fail("tracker and scoring workbook disagree")
ttag = {b.replace(" ", ""): (t if isinstance(t, str) else "").strip() for b, t in zip(tdf["Bill"], tdf["Tag "])}
badtag = [b for b in all_bills if ttag.get(b, "") != bp[b]["tracker_tag"]]
say(f"  tracker topic tags that disagree with bill_promise.csv: {len(badtag)} {badtag[:10]}")
if badtag:
    fail("tracker tags")
pxb = pd.read_excel(BOOK, sheet_name="Promise x bill", header=2)
pxb = pxb[pxb["Bill"].notna()]
# promises: her exact words from the Promises / Website promises tabs; "P28" (the six-point
# data-center plan) is the priority whose element the bill matched (P28a-P28f)
ptab = pd.read_excel(BOOK, sheet_name="Promises", header=2)
wtab = pd.read_excel(BOOK, sheet_name="Website promises", header=2)
exact_of = {**dict(zip(ptab["Promise"], ptab["Exact words"])), **dict(zip(wtab["W#"], wtab["Exact words"]))}
p28_of = {e: p for p, els in zip(ptab["Promise"], ptab["Elements"]) if str(p).startswith("P28") and len(str(p)) == 4
          for e in re.findall(r"T\d+\.\d+", str(els))}
want_for = defaultdict(set)
want_against = defaultdict(set)
quote_of = {}
for _, r in pxb.iterrows():
    code = p28_of[r["Element"]] if r["Promise"] == "P28" else r["Promise"]
    (want_for if r["Score"] > 0 else want_against)[r["Bill"].replace(" ", "")].add(code)
    quote_of[(r["Bill"].replace(" ", ""), r["Element"])] = re.sub(r"^T\d+\.\d+\s*\(-?\d\)\s*", "", r["Evidence"])


def listed(text):
    return {x.split(":")[0]: x.split(": ", 1)[1] for x in text.split(" | ") if x}


badp = [b for b in all_bills if set(listed(bp[b]["promises_for"])) != want_for.get(b, set())
        or set(listed(bp[b]["promises_against"])) != (want_against.get(b, set()) - want_for.get(b, set()))]
badq = [b for b in all_bills for c, t in {**listed(bp[b]["promises_for"]), **listed(bp[b]["promises_against"])}.items() if t != exact_of[c]]
say(f"  bills whose promises served disagree with the Promise x bill tab: {len(badp)} {badp[:10]}")
say(f"  promise quotes that differ from her exact words in the codebook: {len(badq)} {badq[:10]}")
mq = [b for b in all_bills if bp[b]["moves_against"] and
      bp[b]["moves_against_quotes"] != " | ".join(quote_of[(b, e)] for e in re.findall(r"T\d+\.\d+", bp[b]["moves_against"]))]
say(f"  bills whose moves-against quotes differ from the recorded evidence: {len(mq)} {mq[:10]}")
if badp or badq or mq:
    fail("promises served / quotes")


def tie_matches(t_bill1, t_bill2):
    return t_bill1 in my_match or (bool(t_bill2) and t_bill2 in my_match)


# ============ C. network measures recomputed with networkx =====================
say("C. Network measures recomputed with networkx")
views = read_csv("views.csv")
meas = read_csv("measures_by_member.csv")
summ = {r["view_id"]: r for r in read_csv("summary_by_view.csv")}
meas_by = defaultdict(dict)
for r in meas:
    meas_by[r["view_id"]][r["member_code"]] = r
seated = [m for m in members if m["seated"] == "Yes"]
assert all(m["in_network"] == ("Yes" if m in seated else "No") for m in members)
party = {m["member_code"]: m["party"] for m in seated}
group_of = {"Joint authors": "same_bill", "Coauthors": "same_bill", "Duplicate bills": "duplicate",
            "Companion bills: Identical": "comp_identical", "Companion bills: Very Similar": "comp_very_similar",
            "Companion bills: Similar": "comp_similar"}
comp_levels = {"none": set(), "identical": {"comp_identical"},
               "identical_very_similar": {"comp_identical", "comp_very_similar"},
               "all": {"comp_identical", "comp_very_similar", "comp_similar"}}


def close(a, b, tol=1e-6):
    if a in ("NA", "", None) or (isinstance(a, float) and np.isnan(a)):
        return b is None or (isinstance(b, float) and np.isnan(b))
    if b is None or (isinstance(b, float) and np.isnan(b)):
        return False
    return abs(float(a) - float(b)) <= tol * max(1.0, abs(float(b)))


def check_view(v, meas_v, summ_v, rng):
    probs = []
    groups = set()
    if v["same_bill"] == "TRUE": groups.add("same_bill")
    if v["duplicate"] == "TRUE": groups.add("duplicate")
    groups |= comp_levels[v["companions"]]
    nodes = [m["member_code"] for m in seated if v["chamber"] == "Both" or m["chamber"] == v["chamber"]]
    G = nx.Graph(); G.add_nodes_from(nodes)
    for (t, scope, a, b, b1, b2), n in mine.items():
        if v["big_bills"] == "FALSE" and group_of[t] == "same_bill" and \
                len(page_authors[b1]) + len(page_coauthors[b1]) >= 10:
            continue
        if v["promise_only"] == "TRUE" and not tie_matches(b1, b2):
            continue
        if group_of[t] in groups and (v["chamber"] == "Both" or scope == v["chamber"]):
            w = G[a][b]["weight"] if G.has_edge(a, b) else 0
            G.add_edge(a, b, weight=w + n)
    if set(meas_v) != set(nodes):
        probs.append("node sets differ")
    deg = dict(G.degree()); strength = dict(G.degree(weight="weight"))
    btw = nx.betweenness_centrality(G, normalized=False)
    core = nx.core_number(G)
    comps = sorted(nx.connected_components(G), key=len, reverse=True)
    comp_size = {n: len(c) for c in comps for n in c}
    unique_largest = len(comps) < 2 or len(comps[0]) > len(comps[1])
    eig = {n: 0.0 for n in nodes}
    if G.number_of_edges() and unique_largest:
        H = G.subgraph(comps[0])
        e = nx.eigenvector_centrality_numpy(H, weight="weight")
        mx = max(abs(x) for x in e.values())
        eig.update({n: abs(x) / mx for n, x in e.items()})
    cross = {n: sum(party[x] != party[n] for x in G[n]) for n in nodes}
    for n in nodes:
        r = meas_v[n]
        if int(r["degree"]) != deg[n]: probs.append(f"degree {n}")
        if not close(r["strength"], strength[n]): probs.append(f"strength {n}")
        if not close(r["betweenness"], btw[n]): probs.append(f"betweenness {n} {r['betweenness']} vs {btw[n]}")
        if int(r["coreness"]) != core[n]: probs.append(f"coreness {n}")
        if int(r["component_size"]) != comp_size[n]: probs.append(f"component size {n}")
        if unique_largest and not close(r["eigenvector_largest_group"], eig[n], 1e-4): probs.append(f"eigenvector {n} {r['eigenvector_largest_group']} vs {eig[n]}")
        if int(r["cross_party_partners"]) != cross[n]: probs.append(f"cross-party partners {n}")
    E = G.number_of_edges()
    if int(summ_v["pairs_tied"]) != E: probs.append("pairs tied")
    if not close(summ_v["shared_filings"], sum(d["weight"] for *_, d in G.edges(data=True))): probs.append("shared filings")
    if not close(summ_v["density"], nx.density(G)): probs.append("density")
    if E:
        if not close(summ_v["transitivity"], nx.transitivity(G)): probs.append("transitivity")
        nx.set_node_attributes(G, party, "party")
        assort = nx.attribute_assortativity_coefficient(G, "party")
        if not close(summ_v["party_assortativity"], assort): probs.append(f"assortativity {summ_v['party_assortativity']} vs {assort}")
        cross_share = np.mean([party[a] != party[b] for a, b in G.edges()])
        if not close(summ_v["share_ties_cross_party"], cross_share): probs.append("cross-party share")
        # the "if partners were random" yardstick: share of all member pairs that are one D and one R
        pairs_all = list(itertools.combinations(nodes, 2))
        exp_cross = sum(party[a] != party[b] for a, b in pairs_all) / len(pairs_all)
        if not close(summ_v["expected_cross_share_if_random"], exp_cross): probs.append("expected cross share")
        # modularity of R's Louvain partition and of the party split, recomputed here
        comm = defaultdict(set)
        for n in nodes: comm[meas_v[n]["community"]].add(n)
        if not close(summ_v["louvain_modularity"], nx.community.modularity(G, comm.values(), weight="weight"), 1e-6): probs.append("Louvain modularity")
        psplit = [{n for n in nodes if party[n] == p} for p in ("Democrat", "Republican")]
        psplit = [s for s in psplit if s]
        if not close(summ_v["party_split_modularity"], nx.community.modularity(G, psplit, weight="weight"), 1e-6): probs.append("party modularity")
        tied = [n for n in nodes if deg[n] > 0]
        nmi = normalized_mutual_info_score([party[n] for n in tied], [meas_v[n]["community"] for n in tied])
        if not close(summ_v["nmi_louvain_vs_party"], nmi, 1e-6): probs.append(f"NMI {summ_v['nmi_louvain_vs_party']} vs {nmi}")
        # Python's own Louvain, best of 20 runs: R's best-of-100 should be at least as good
        # (within 0.01; the method is random)
        own_q = max(nx.community.modularity(G, nx.community.louvain_communities(G, weight="weight", seed=sd), weight="weight")
                    for sd in range(20))
        if float(summ_v["louvain_modularity"]) < own_q - 0.01:
            probs.append(f"Louvain modularity below Python's best run ({summ_v['louvain_modularity']} vs {own_q:.4f})")
        # CUG and QAP p-values from a separate random run (expected to agree within ~0.03)
        if E > 1 and len({party[n] for n in nodes if deg[n] > 0}) > 1:
            idx = {n: i for i, n in enumerate(nodes)}
            pv = np.array([1 if party[n] == "Democrat" else 2 for n in nodes])
            null = []
            for _ in range(1000):
                R = nx.gnm_random_graph(len(nodes), E, seed=int(rng.integers(1e9)))
                nx.set_node_attributes(R, {i: pv[i] for i in range(len(nodes))}, "p")
                null.append(nx.attribute_assortativity_coefficient(R, "p"))
            cug = np.nanmean(np.array(null) >= assort - 1e-9)
            A = nx.to_numpy_array(G, nodelist=nodes, weight=None) > 0
            iu = np.triu_indices(len(nodes), 1)
            same = (pv[:, None] == pv[None, :])
            r_obs = np.corrcoef(A[iu], same[iu])[0, 1]
            nullr = []
            for _ in range(1000):
                p = rng.permutation(pv)
                nullr.append(np.corrcoef(A[iu], (p[:, None] == p[None, :])[iu])[0, 1])
            qap = np.mean(np.array(nullr) >= r_obs - 1e-9)
            if not close(summ_v["qap_correlation_same_party"], r_obs, 1e-6): probs.append("QAP correlation")
            # statnet's p-values (main), R's hand-written p-values and this separate Python run
            # are independent random runs of the same test (1,000 draws each). They should agree
            # within 4 standard errors of the difference between two such runs (at least 0.01).
            for col, mine_p in [("cug_p_assortativity", cug), ("hand_cug_p", cug), ("qap_p", qap), ("hand_qap_p", qap)]:
                if summ_v[col] in ("NA", ""):
                    probs.append(f"{col} missing")
                    continue
                theirs = float(summ_v[col])
                pbar = (theirs + mine_p) / 2
                tol = max(0.01, 4 * (2 * pbar * (1 - pbar) / 1000) ** 0.5)
                if abs(mine_p - theirs) > tol:
                    probs.append(f"{col} {summ_v[col]} vs Python {mine_p:.3f} (allowed {tol:.3f})")
    return probs


rng = np.random.default_rng(99)
for v in views:
    probs = check_view(v, meas_by[v["view_id"]], summ[v["view_id"]], rng)
    label = f"{v['view_id']} {v['chamber']:6s} promise-only={v['promise_only'][0]} same-bill={v['same_bill'][0]} big={v['big_bills'][0]} dup={v['duplicate'][0]} companions={v['companions']}"
    say(f"  {label}: {'OK' if not probs else 'PROBLEMS ' + str(probs[:6])}")
    if probs:
        failures.append(label)

# ============ D. plant errors and make sure the checks catch them ================
say("D. Planted errors (each must be caught)")
caught = []
t2 = copy.deepcopy(ties_rows); t2.pop(5)
caught.append(("dropped one tie", bool(sum(map(len, compare_ties(mine, t2))))))
t3 = copy.deepcopy(ties_rows); t3[10]["member_b"] = "A9999"
caught.append(("changed a member code", bool(sum(map(len, compare_ties(mine, t3))))))
t4 = copy.deepcopy(ties_rows)
k = next(i for i, r in enumerate(t4) if r["tie_type"] == "Companion bills: Identical"); t4[k]["tie_type"] = "Companion bills: Similar"
caught.append(("changed a companion relation", bool(sum(map(len, compare_ties(mine, t4))))))
v = next(v for v in views if v["chamber"] == "Both" and v["companions"] == "all" and v["same_bill"] == "TRUE" and v["duplicate"] == "TRUE" and v["big_bills"] == "TRUE" and v["promise_only"] == "FALSE")
vp = next(v for v in views if v["chamber"] == "Both" and v["companions"] == "all" and v["same_bill"] == "TRUE" and v["duplicate"] == "TRUE" and v["big_bills"] == "TRUE" and v["promise_only"] == "TRUE")
m2 = copy.deepcopy(meas_by[v["view_id"]])
some = next(n for n in m2 if int(m2[n]["degree"]) > 1)
m2[some]["degree"] = str(int(m2[some]["degree"]) + 1)
caught.append(("raised one member's degree", bool(check_view(v, m2, summ[v["view_id"]], np.random.default_rng(1)))))
m3 = copy.deepcopy(meas_by[v["view_id"]])
some = max(m3, key=lambda n: float(m3[n]["betweenness"])); m3[some]["betweenness"] = str(float(m3[some]["betweenness"]) * 1.01)
caught.append(("changed a betweenness score by 1%", bool(check_view(v, m3, summ[v["view_id"]], np.random.default_rng(2)))))
s2 = dict(summ[v["view_id"]]); s2["party_assortativity"] = str(float(s2["party_assortativity"]) + 0.001)
caught.append(("changed assortativity by 0.001", bool(check_view(v, meas_by[v["view_id"]], s2, np.random.default_rng(3)))))
# a promise-only view built with one extra (non-matching) bill's ties must be caught
saved = set(my_match)
extra = next(b for b in all_bills if b not in my_match and any(k[4] == b for k in mine))
my_match.add(extra)
caught.append(("counted ties from a bill that does not match a promise", bool(check_view(vp, meas_by[vp["view_id"]], summ[vp["view_id"]], np.random.default_rng(4)))))
my_match.clear(); my_match.update(saved)
bp2 = copy.deepcopy(bp); flip = next(iter(sorted(my_match))); bp2[flip]["matches_promise"] = "No"
caught.append(("marked a promise-matching bill as not matching", bool(compare_promise(bp2))))
bp3 = copy.deepcopy(bp); bp3[flip]["best_pct"] = str(int(float(bp3[flip]["best_pct"])) + 1)
caught.append(("changed one bill's best % by 1 point", bool(compare_promise(bp3))))
for what, ok in caught:
    say(f"  {what}: {'caught' if ok else 'NOT CAUGHT'}")
    if not ok:
        failures.append("planted error not caught: " + what)

say("")
say("RESULT: " + ("all checks passed" if not failures else f"{len(failures)} problem(s): {failures}"))
open(os.path.join(PROC, "double_check_report.txt"), "w").write("\n".join(report) + "\n")
