"use client";
import { useMemo } from "react";
import type { Member, NetworkData } from "@/lib/schema";
import { fmtBill, mixOf, pairsInView, findView } from "@/lib/network";
import { promiseRows, useSupport } from "./PromiseBills";
import { fmtInt, fmtPct } from "./format";

// Three findings for a general reader, every number computed from network.json at load time.
export function KeyFindings({ data, byCode }: { data: NetworkData; byCode: Map<string, Member> }) {
  const comp = useSupport(data);
  const f = useMemo(() => {
    const base = { promiseOnly: false, sameBill: true, bigBills: true, duplicate: true } as const;
    const both = data.summaries[findView(data, { ...base, chamber: "Both", companions: "identical_very_similar" })!.id];
    const senV = findView(data, { ...base, chamber: "Senate", companions: "none" })!;
    const senNoBigV = findView(data, { ...base, chamber: "Senate", bigBills: false, companions: "none" })!;
    const crossPairs = (id: string) =>
      pairsInView(data, data.views.find((v) => v.id === id)!).filter((p) => mixOf(byCode.get(p.a)!.party, byCode.get(p.b)!.party) === "DR").length;
    const big = [...new Set(data.ties.filter((t) => t.scope === "Senate" && (t.peopleOnBill ?? 0) >= data.meta.bigBillThreshold).map((t) => t.bill1))]
      .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
    const rows = promiseRows(data, byCode, comp);
    return {
      both,
      sen: { all: crossPairs(senV.id), noBig: crossPairs(senNoBigV.id), share: data.summaries[senV.id].shareCrossParty, big },
      promise: { n: rows.length, d: rows.filter((r) => r.lead?.party === "Democrat").length, r: rows.filter((r) => r.lead?.party === "Republican").length, cross: rows.filter((r) => r.cross).length },
    };
  }, [data, byCode, comp]);
  const senDropped = f.sen.all - f.sen.noBig;
  return (
    <section aria-labelledby="kf" className="mt-6">
      <h2 id="kf" className="text-lg font-semibold">What the filings show so far</h2>
      <ol className="mt-2 grid gap-3 text-base leading-relaxed md:grid-cols-3">
        <li className="rounded-xl bg-background/80 p-4 ring-1 ring-foreground/10">
          <b>Legislators mostly file with their own party.</b> {fmtPct(f.both.shareCrossParty)} of partnerships pair a Democrat with a Republican; if
          partners were picked at random, about {fmtPct(f.both.expectedCrossIfRandom)} would.
        </li>
        <li className="rounded-xl bg-background/80 p-4 ring-1 ring-foreground/10">
          <b>In the Senate, crossing party lines comes from a few bills.</b> {fmtPct(f.sen.share)} of Senate partnerships cross party lines, but{" "}
          {senDropped === f.sen.all ? "all" : fmtInt(senDropped)} of those {fmtInt(f.sen.all)} cross-party pairs come only from{" "}
          {f.sen.big.map(fmtBill).join(", ").replace(/, ([^,]*)$/, " and $1")}, bills with 10 or more authors.
        </li>
        <li className="rounded-xl bg-background/80 p-4 ring-1 ring-foreground/10">
          <b>{fmtInt(f.promise.n)} bills align with Gov.-elect Gina Hinojosa&apos;s campaign promises.</b> Democrats lead {fmtInt(f.promise.d)} of them and
          Republicans {fmtInt(f.promise.r)}; {fmtInt(f.promise.cross)} have a co-author or companion-bill author from the other party.
        </li>
      </ol>
    </section>
  );
}
