import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { NetworkDataSchema } from "./schema";
import { findView, mixOf, pairsInView, tiesInView } from "./network";

// The dashboard rebuilds each view's lines from the tie list in the browser. These tests
// check that, for every one of the views, its rebuild gives exactly the numbers R computed
// (scripts/04_network_measures.R), so the picture and the figures always agree.
const data = NetworkDataSchema.parse(
  JSON.parse(readFileSync(path.join(__dirname, "../../public/data/network.json"), "utf-8")),
);

describe("network.json", () => {
  it("has a summary and member measures for every view", () => {
    for (const v of data.views) {
      expect(data.summaries[v.id]).toBeDefined();
      const n = data.members.filter((m) => v.chamber === "Both" || m.chamber === v.chamber).length;
      expect(data.measures[v.id]).toHaveLength(n);
    }
  });

  it.each(data.views.map((v) => [v.id, v] as const))("view %s: lines and weights match R", (_id, v) => {
    const pairs = pairsInView(data, v);
    const s = data.summaries[v.id];
    expect(pairs.length).toBe(s.pairsTied);
    expect(pairs.reduce((a, p) => a + p.weight, 0)).toBe(s.sharedFilings);
    // the D-R share the page shows equals R's share of cross-party ties
    const party = new Map(data.members.map((m) => [m.code, m.party]));
    const dr = pairs.filter((p) => mixOf(party.get(p.a)!, party.get(p.b)!) === "DR").length;
    if (pairs.length) expect(dr / pairs.length).toBeCloseTo(s.shareCrossParty!, 9);
    // each member's partners and shared filings match R's degree and strength
    const deg = new Map<string, number>(), str = new Map<string, number>();
    for (const p of pairs) {
      for (const c of [p.a, p.b]) {
        deg.set(c, (deg.get(c) ?? 0) + 1);
        str.set(c, (str.get(c) ?? 0) + p.weight);
      }
    }
    for (const m of data.measures[v.id]) {
      expect(deg.get(m.code) ?? 0).toBe(m.degree);
      expect(str.get(m.code) ?? 0).toBe(m.strength);
    }
  });

  it("every view has a position for each of its members", () => {
    for (const v of data.views) {
      const lay = data.layouts[v.id];
      expect(lay).toBeDefined();
      for (const m of data.measures[v.id]) expect(lay[m.code]).toBeDefined();
    }
  });

  it("every switch setting finds its view", () => {
    for (const v of data.views) {
      expect(findView(data, { chamber: v.chamber, promiseOnly: v.promiseOnly, sameBill: v.sameBill, bigBills: v.bigBills, duplicate: v.duplicate, companions: v.companions })?.id).toBe(v.id);
    }
  });

  it("leaving out the big sign-on bills removes only their same-bill ties", () => {
    const on = findView(data, { chamber: "Senate", promiseOnly: false, sameBill: true, bigBills: true, duplicate: false, companions: "none" })!;
    const off = findView(data, { chamber: "Senate", promiseOnly: false, sameBill: true, bigBills: false, duplicate: false, companions: "none" })!;
    const dropped = tiesInView(data, on).length - tiesInView(data, off).length;
    const big = data.ties.filter((t) => t.scope === "Senate" && t.type === "Joint authors" && (t.peopleOnBill ?? 0) >= data.meta.bigBillThreshold).length;
    expect(dropped).toBe(big);
  });

  it("promise-only views keep exactly the ties from promise-matching bills", () => {
    for (const v of data.views.filter((x) => x.promiseOnly)) {
      const all = findView(data, { ...v, promiseOnly: false })!;
      const kept = tiesInView(data, v);
      const expected = tiesInView(data, all).filter((t) => data.bills[t.bill1]?.matchesPromise || (t.bill2 && data.bills[t.bill2]?.matchesPromise));
      expect(kept.length).toBe(expected.length);
    }
  });

  it("member promise-bill counts match the bill list", () => {
    for (const m of data.members) {
      const lead = Object.values(data.bills).filter((b) => b.matchesPromise && b.authorCodes[0] === m.code).length;
      const any = Object.values(data.bills).filter((b) => b.matchesPromise && b.authorCodes.includes(m.code)).length;
      expect(lead).toBe(m.promiseBillsLead);
      expect(any).toBe(m.promiseBillsAny);
    }
    expect(Object.values(data.bills).filter((b) => b.matchesPromise).length).toBe(data.meta.promiseCounts.matching);
  });

  it("every member in a tie is a network member, and every tie's bills are listed", () => {
    const codes = new Set(data.members.map((m) => m.code));
    for (const t of data.ties) {
      expect(codes.has(t.a) && codes.has(t.b)).toBe(true);
      expect(data.bills[t.bill1]).toBeDefined();
      if (t.bill2) expect(data.bills[t.bill2]).toBeDefined();
    }
  });
});
