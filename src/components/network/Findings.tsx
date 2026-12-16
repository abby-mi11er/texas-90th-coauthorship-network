import type { Summary } from "@/lib/schema";
import { fmtDec, fmtInt, fmtP, fmtPct } from "./format";

// Network-level results for the current view: one plain sentence first, then (when research
// measures are switched on) the technical result. Every number comes from summary_by_view.csv
// (R, scripts/04_network_measures.R), checked in Python (scripts/05_double_check.py).
export function Findings({ s, draws, research }: { s: Summary; draws: number; research: boolean }) {
  if (s.pairsTied === 0) {
    return <p className="text-sm text-muted-foreground">No partnerships under these switches, so there is nothing to measure.</p>;
  }
  const cross = s.shareCrossParty, exp = s.expectedCrossIfRandom;
  const items: { head: string; plain: React.ReactNode; tech: React.ReactNode }[] = [
    {
      head: "How many file together",
      plain: (
        <>
          {fmtInt(s.membersWithTies)} of {fmtInt(s.members)} members file with at least one colleague so far. Together they form {fmtInt(s.pairsTied)}{" "}
          partnerships (pairs of members), covering {fmtInt(s.sharedFilings)} shared filings. That is {fmtPct(s.density, 1)} of all the pairs that could exist.
        </>
      ),
      tech: <>Density {fmtDec(s.density, 3)}.</>,
    },
    {
      head: "Separate groups",
      plain: (
        <>
          The partnerships form {fmtInt(s.groups2Plus)} separate group{s.groups2Plus === 1 ? "" : "s"} with no links between them. The biggest has{" "}
          {fmtInt(s.largestGroup)} members. {s.transitivity != null && <>When a member files with two colleagues, those two also file with each other {fmtPct(s.transitivity)} of the time.</>}
        </>
      ),
      tech: <>Connected components; transitivity {fmtDec(s.transitivity)}.</>,
    },
    {
      head: "Across party lines",
      plain: (
        <>
          {fmtPct(cross)} of partnerships are a Democrat with a Republican.{" "}
          {exp != null && <>If the same number of partnerships were formed at random among these members, about {fmtPct(exp)} would be. </>}
          {cross != null && exp != null && (cross < exp ? "Members mostly file with their own party." : "Members file across party lines at least as often as chance.")}
        </>
      ),
      tech: (
        <>
          Party assortativity {s.partyAssortativity == null ? "not defined (all tied members in one party)" : fmtDec(s.partyAssortativity)} (−1 = only across
          party, 0 = no pattern, +1 = only within party).
        </>
      ),
    },
    {
      head: "Could this be chance?",
      plain:
        s.cugP == null ? (
          <>Too few partnerships, or only one party among them, to test.</>
        ) : (
          <>
            {s.cugP === 0
              ? `No. In ${fmtInt(draws)} random versions of this network with the same members and the same number of partnerships, not one had this much same-party filing.`
              : s.cugP < 0.05
                ? `Unlikely. Only ${fmtPct(s.cugP, 1)} of ${fmtInt(draws)} random versions of this network had this much same-party filing.`
                : `It could be: ${fmtPct(s.cugP, 1)} of ${fmtInt(draws)} random versions of this network had this much same-party filing.`}
          </>
        ),
      tech: (
        <>
          CUG test conditioned on ties, p {fmtP(s.cugP, draws)}; QAP correlation of ties with same party {fmtDec(s.qapR)}, p {fmtP(s.qapP, draws)} (statnet).
        </>
      ),
    },
    {
      head: "Natural clusters",
      plain:
        s.louvainModularity == null ? (
          <>Not computed.</>
        ) : (
          <>
            A standard method for finding tightly knit clusters splits the members who file together into {fmtInt(s.louvainCommunities)} clusters. Compared with
            party, the clusters score {fmtDec(s.nmiLouvainParty)} on a 0-to-1 scale, where 0 means the clusters have nothing to do with party and 1 means they are
            exactly the two parties.
          </>
        ),
      tech: (
        <>
          Louvain (best of 100 runs), modularity {fmtDec(s.louvainModularity)}; party split alone {fmtDec(s.partyModularity)}; NMI {fmtDec(s.nmiLouvainParty)}.
        </>
      ),
    },
  ];
  return (
    <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {items.map((it) => (
        <div key={it.head} className="rounded-xl bg-muted/40 p-4">
          <dt className="text-base font-semibold">{it.head}</dt>
          <dd className="mt-1 text-sm leading-relaxed">{it.plain}</dd>
          {research && <dd className="mt-2 text-xs text-muted-foreground">For researchers: {it.tech}</dd>}
        </div>
      ))}
    </dl>
  );
}
