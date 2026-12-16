import type { NetworkData, Tie, View } from "./schema";

// The dashboard's switches. They map one-to-one onto the views computed in R
// (scripts/04_network_measures.R), so every measure shown was computed and checked there.
export type Settings = {
  chamber: View["chamber"];
  promiseOnly: boolean;
  sameBill: boolean;
  bigBills: boolean;
  duplicate: boolean;
  companions: View["companions"];
};

export function normalise(s: Settings): Settings {
  return {
    ...s,
    // the sign-on-bill switch only matters when same-bill ties are on
    bigBills: s.sameBill ? s.bigBills : true,
    // companions cross chambers, so they only exist in the both-chambers view
    companions: s.chamber === "Both" ? s.companions : "none",
  };
}

export function findView(data: NetworkData, settings: Settings): View | undefined {
  const s = normalise(settings);
  return data.views.find(
    (v) =>
      v.chamber === s.chamber &&
      v.promiseOnly === s.promiseOnly &&
      v.sameBill === s.sameBill &&
      v.bigBills === s.bigBills &&
      v.duplicate === s.duplicate &&
      v.companions === s.companions,
  );
}

const companionTypes: Record<View["companions"], Tie["type"][]> = {
  none: [],
  identical: ["Companion bills: Identical"],
  identical_very_similar: ["Companion bills: Identical", "Companion bills: Very Similar"],
  all: ["Companion bills: Identical", "Companion bills: Very Similar", "Companion bills: Similar"],
};

/** The ties (one per shared filing) that belong in a view: same rules as the R script. */
export function tiesInView(data: NetworkData, view: View): Tie[] {
  const types = new Set<Tie["type"]>(companionTypes[view.companions]);
  if (view.sameBill) {
    types.add("Joint authors");
    types.add("Coauthors");
  }
  if (view.duplicate) types.add("Duplicate bills");
  const big = data.meta.bigBillThreshold;
  const matches = (b: string | null) => !!b && !!data.bills[b]?.matchesPromise;
  return data.ties.filter((t) => {
    if (!types.has(t.type)) return false;
    // promise-only views keep ties whose bill (or either companion bill) matches a promise
    if (view.promiseOnly && !(matches(t.bill1) || matches(t.bill2))) return false;
    if (view.chamber !== "Both" && t.scope !== view.chamber) return false;
    const sameBillTie = t.type === "Joint authors" || t.type === "Coauthors";
    if (!view.bigBills && sameBillTie && (t.peopleOnBill ?? 0) >= big) return false;
    return true;
  });
}

export type Pair = {
  a: string;
  b: string;
  weight: number; // number of shared filings
  ties: Tie[];
  kinds: Set<"same" | "duplicate" | "companion">;
};

/** Collapse ties to one line per pair of members, weighted by shared filings. */
export function pairsInView(data: NetworkData, view: View): Pair[] {
  const byPair = new Map<string, Pair>();
  for (const t of tiesInView(data, view)) {
    const key = `${t.a}|${t.b}`;
    let p = byPair.get(key);
    if (!p) {
      p = { a: t.a, b: t.b, weight: 0, ties: [], kinds: new Set() };
      byPair.set(key, p);
    }
    p.weight += 1;
    p.ties.push(t);
    p.kinds.add(
      t.type === "Duplicate bills" ? "duplicate" : t.type.startsWith("Companion") ? "companion" : "same",
    );
  }
  return [...byPair.values()];
}

export function tieLabel(t: Tie): string {
  if (t.type === "Joint authors") return `Joint authors of ${fmtBill(t.bill1)}`;
  if (t.type === "Coauthors") return `Named together on ${fmtBill(t.bill1)}`;
  if (t.type === "Duplicate bills") return `Duplicate bills ${fmtBill(t.bill1)} and ${fmtBill(t.bill2!)}`;
  const rel = t.type.replace("Companion bills: ", "").toLowerCase();
  return `Companions (${rel}): ${fmtBill(t.bill1)} and ${fmtBill(t.bill2!)}`;
}

/** "HB101" -> "HB 101" */
export function fmtBill(b: string): string {
  return b.replace(/^([A-Z]+)(\d+)$/, "$1 $2");
}

export function memberLabel(m: { name: string; chamber: string; district: number; party: string }): string {
  return `${m.name} (${m.party[0]}-${m.chamber === "House" ? "HD" : "SD"} ${m.district})`;
}

export type Mix = "DD" | "RR" | "DR";
/** Party mix of a pair: both Democrats, both Republicans, or one of each. */
export function mixOf(pa: string, pb: string): Mix {
  if (pa !== pb) return "DR";
  return pa === "Democrat" ? "DD" : "RR";
}
