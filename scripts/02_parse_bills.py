"""
Step 2: read every downloaded bill page for the 90th Legislature and write one
row per bill: who is listed as author, coauthor, sponsor and cosponsor, and
which other bills the Legislature lists as companions.

Input  (from step 1):  data/raw/<date>/tlo_pages/<BILL>.html   (live Texas Legislature Online pages)
                       data/raw/<date>/lists/tlo_housefiled.html, tlo_senatefiled.html
Output:                data/processed/<date>/bills.csv
                       data/processed/<date>/companions.csv

Run:  ~/.venvs/tools/bin/python -I scripts/02_parse_bills.py 2026-12-15
"""
import csv, html, os, re, sys

PROJECT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATE = sys.argv[1]
RAW = os.path.join(PROJECT, "data", "raw", DATE)
OUT = os.path.join(PROJECT, "data", "processed", DATE)
os.makedirs(OUT, exist_ok=True)


def field(page, label):
    """Text of one labelled field on a bill page ('' if the field is absent)."""
    m = re.search(r'id="%s"[^>]*>(.*?)</(?:span|td)>' % label, page, re.S)
    if not m:
        return ""
    return m.group(1)


def names(text):
    """Split 'Buckley | Bernal | Guillen' into a list of names."""
    text = html.unescape(re.sub(r"<[^>]+>", "", text))
    return [n.strip() for n in text.split("|") if n.strip()]


# The filed lists say which bills exist today.
bills = []
for chamber_list in ["tlo_housefiled.html", "tlo_senatefiled.html"]:
    page = open(os.path.join(RAW, "lists", chamber_list), encoding="utf-8", errors="replace").read()
    stated = int(re.search(r"Number of Bills:\s*([\d,]+)", page).group(1).replace(",", ""))
    found = list(dict.fromkeys(re.findall(r"Bill=([A-Z]+\d+)", page)))
    assert len(found) == stated, (chamber_list, len(found), stated)
    bills += found

bill_rows, companion_rows, problems = [], [], []
for bill in bills:
    path = os.path.join(RAW, "tlo_pages", bill + ".html")
    page = open(path, encoding="utf-8", errors="replace").read()
    if 'id="lblAuthor"' not in page:
        problems.append(bill)
        continue
    kind = re.match(r"[A-Z]+", bill).group(0)
    number = int(bill[len(kind):])
    authors = names(field(page, "lblAuthor"))
    coauthors = names(field(page, "lblCoauthor"))
    sponsors = names(field(page, "lblSponsor"))
    cosponsors = names(field(page, "lblCosponsor"))
    caption = html.unescape(re.sub(r"<[^>]+>", "", field(page, "lblCaptionText"))).strip()
    last_action = html.unescape(re.sub(r"<[^>]+>", "", field(page, "lblLastAction"))).strip()
    subjects = [html.unescape(s).strip() for s in re.split(r"<br\s*/?>", field(page, "lblSubjects")) if s.strip()]

    # Companions look like: <a ...Bill=SB31">SB 31</a> by Zaffirini, Identical<br/>
    comp_html = field(page, "lblCompanion")
    for m in re.finditer(r'Bill=([A-Z]+\d+)"[^>]*>[^<]*</a>\s*by\s*(.*?),\s*([A-Za-z ]+?)\s*(?:<br\s*/?>|$)', comp_html):
        companion_rows.append({
            "bill": bill,
            "companion_bill": m.group(1),
            "companion_author_as_listed": html.unescape(m.group(2)).strip(),
            "relation": m.group(3).strip(),
        })
    # Every companion link on the page must have been read.
    n_links = len(re.findall(r"Bill=[A-Z]+\d+", comp_html))
    n_read = sum(1 for r in companion_rows if r["bill"] == bill)
    if n_links != n_read:
        problems.append(bill + " (companion parse)")

    bill_rows.append({
        "bill": bill,
        "type": kind,
        "number": number,
        "chamber": "House" if kind.startswith("H") else "Senate",
        "authors": " | ".join(authors),
        "n_authors": len(authors),
        "coauthors": " | ".join(coauthors),
        "n_coauthors": len(coauthors),
        "sponsors": " | ".join(sponsors),
        "cosponsors": " | ".join(cosponsors),
        "caption": caption,
        "last_action": last_action,
        "subjects": " ; ".join(subjects),
        "link": f"https://capitol.texas.gov/BillLookup/History.aspx?LegSess=90R&Bill={bill}",
    })

if problems:
    print("PROBLEMS:", problems)
    sys.exit(1)

with open(os.path.join(OUT, "bills.csv"), "w", newline="", encoding="utf-8") as f:
    w = csv.DictWriter(f, fieldnames=list(bill_rows[0]))
    w.writeheader(); w.writerows(bill_rows)
with open(os.path.join(OUT, "companions.csv"), "w", newline="", encoding="utf-8") as f:
    w = csv.DictWriter(f, fieldnames=["bill", "companion_bill", "companion_author_as_listed", "relation"])
    w.writeheader(); w.writerows(companion_rows)

print("bills:", len(bill_rows), " companion links:", len(companion_rows))
print("bills with more than one author:", sum(1 for r in bill_rows if r["n_authors"] > 1))
print("bills with coauthors:", sum(1 for r in bill_rows if r["n_coauthors"] > 0))
