# Who files together: 90th Texas Legislature

**Interactive page:** https://abby-mi11er.github.io/texas-90th-coauthorship-network/

**Promise map:** https://abby-mi11er.github.io/texas-90th-coauthorship-network/promise-map/  
Each campaign promise by policy area, its legislative, executive and agency options, and the filed bills that fully address, partly address or work against it (every filing as of Dec. 16, 2026 read in full), each linked to Texas Legislature Online. Built by `build_promise_implementation_tree.py` from the promise outline workbook.

Which Texas House members and senators are filing bills together for the 90th Legislature (the
regular session opens Jan. 12, 2027), whether those partnerships cross party lines, and who is
behind the bills that align with Gov.-elect Gina Hinojosa's campaign promises.

Data: every bill and resolution filed as of **Dec. 16, 2026, 1:27 p.m. CT** (2,040 filings:
1,526 House, 514 Senate), from Texas Legislature Online.

## What the filings show so far
- 22% of the pairs of legislators who file together are a Democrat and a Republican. If the same
  number of partnerships were formed at random among these members, about 50% would be.
- In the Senate, all 76 Democrat-Republican pairs come only from three bills with 10 or more
  authors: SB 293, SB 294 and SB 338.
- 542 filed bills were scored as advancing at least one of Hinojosa's campaign promises.
  Democrats lead 418 of them and Republicans 124; 16 have a co-author or companion-bill author from
  the other party.

These are filings before the session opens. Coauthors usually sign on after it opens, so the
network will fill in; so far no House filing has more than one author.

## How the network is built
Each legislator serving in the 90th is a node (149 House members, 29 senators; House District 93
and Senate Districts 14 and 16 are left out because their 2026 winners will not serve, as
explained on the page). Two legislators are tied once for every filing they share:
- **Named on the same bill:** joint authors (and coauthors, once they sign on).
- **Duplicate bills:** the Legislature marks two bills in the same chamber as duplicates.
- **Companion bills:** the Legislature marks a House bill and a Senate bill as Identical, Very
  Similar or Similar.

The result is an undirected network weighted by shared filings (a one-mode projection of
legislators and filings). Measures, computed in R (igraph, statnet): partners and shared
filings, betweenness, eigenvector centrality, k-cores, connected groups, Louvain clusters
(best of 100 runs) compared with party by normalized mutual information, party assortativity,
and two tests against chance (a CUG test and a QAP test, 1,000 random draws each).

## Campaign-promise scores: how they were made
Every bill filed through Dec. 16, 2026 whose text was posted (2,038 of 2,040) was read in full and scored
against a codebook of 76 specific elements drawn from Hinojosa's published campaign statements on ginafortexas.com
(2 = does what the promise asks, 1 = a partial step, 0 = not addressed, -1 = moves against it).
A bill "aligns" when it scores above 0% in at least one policy area. Every policy area is scored except
agenda framing (a theme, not a single policy). **The coding was done with AI assistance (Anthropic's Claude).
For the first 45 elements a sample was coded a second time, independently, by separate AI coders (95%
agreement before disagreements were resolved); the other 31, added on Dec. 16, were reviewed against the
codebook's written rules, with every quoted passage checked against the bill text. An independent human
second coding has not been done yet.** SB 528 and SB 529 had no text posted on Dec. 16 and are not scored.

On the page, every promise is shown in Hinojosa's exact words from ginafortexas.com, and where a bill
works against a promise the page quotes the bill's own words; no codebook codes are shown. (The
codebook used is the Dec. 16 version, which corrects the quotes for two of her six data-center
priorities to the wording of her July 2026 release.)

## Checks
- An independent script re-reads every downloaded bill page with different code and rebuilds all
  981 ties; compares every bill's authors and coauthors with the Texas Legislative Council's FTP
  bill files; re-reads the promise scores with different code and cross-checks them against a
  second workbook; recomputes every network measure for all 66 views in Python (networkx); and
  plants nine known errors to prove the checks catch them. Result:
  `data/processed/2026-12-16/double_check_report.txt` ("all checks passed").
- 73 unit tests confirm that what the page draws matches the R results for every view.
- Accessibility (axe): no violations at desktop, tablet and phone widths.

## Sources
- Texas Legislature Online: filed-bill lists and bill history pages, https://capitol.texas.gov/
- Texas Legislative Council FTP bill files and author index, ftp://ftp.legis.state.tx.us/bills/90R/
- Party: Texas Legislative Reference Library, https://lrl.texas.gov/legeLeaders/members/partyListSession.cfm?leg=90
- 2026 vote shares: Texas Secretary of State election results (compiled Dec. 10, 2026)

## Repository layout
- `docs/` - the published page (static files served by GitHub Pages)
- `src/` - the page's code (Next.js, React, ECharts)
- `scripts/` - the data pipeline, run in order: `01_download.sh`, `02_parse_bills.py`,
  `03_build_ties.py`, `03b_promise_scores.py`, `04_network_measures.R`, `05_double_check.py`,
  `06_export_dashboard_data.py`, `07_static_site.sh`, `08_artifact_copy.sh`; `scripts/qa/` holds
  the browser QA checks
- `data/processed/2026-12-16/` - bills, ties, promise scores, network measures and the
  double-check report
- `public/data/network.json` - the single data file the page reads

Not included: the raw downloads (re-run `scripts/01_download.sh`) and the input workbooks that
steps 03 and 03b read from `data/inputs/` (the members workbook and the promise-scoring workbooks).
