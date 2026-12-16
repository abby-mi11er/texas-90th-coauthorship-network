"use client";
import type { Measure, Member, NetworkData } from "@/lib/schema";
import type { Pair } from "@/lib/network";
import { fmtBill, tieLabel } from "@/lib/network";
import { areaName, fmtDec, fmtInt } from "./format";

type Props = {
  member: Member;
  measure: Measure | undefined;
  pairs: Pair[];
  byCode: Map<string, Member>;
  data: NetworkData;
  ranks: { betweenness: number; of: number };
  onSelect: (code: string | null) => void;
  research: boolean;
};

export function MemberPanel({ member: m, measure: ms, pairs, byCode, data, ranks, onSelect, research }: Props) {
  const mine = pairs
    .filter((p) => p.a === m.code || p.b === m.code)
    .map((p) => ({ other: byCode.get(p.a === m.code ? p.b : p.a)!, pair: p }))
    .sort((x, y) => y.pair.weight - x.pair.weight || x.other.name.localeCompare(y.other.name));
  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-xl font-semibold leading-tight">{m.name}</h3>
          <p className="text-sm text-muted-foreground">
            <span className="mr-1.5 inline-block size-2.5 rounded-full align-middle" style={{ background: m.party === "Democrat" ? "var(--party-dem)" : "var(--party-rep)" }} />
            {m.party} · {m.chamber} District {m.district}
            {m.hometown ? ` · ${m.hometown}` : ""}
            {m.new ? " · new this session" : ""}
          </p>
        </div>
        <button className="h-9 rounded-md px-3 text-sm text-muted-foreground hover:bg-muted" onClick={() => onSelect(null)}>
          Clear
        </button>
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">
        <div><dt className="text-xs text-muted-foreground">Partners</dt><dd className="text-lg font-semibold">{fmtInt(ms?.degree)}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Shared filings</dt><dd className="text-lg font-semibold">{fmtInt(ms?.strength)}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Other-party partners</dt><dd className="text-lg font-semibold">{fmtInt(ms?.crossPartyPartners)}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Bills filed (lead / any author)</dt><dd className="text-lg font-semibold">{m.billsLead} / {m.billsAny}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Bridge score</dt><dd>{ms && ms.betweenness ? `#${ranks.betweenness} of ${ranks.of} as a go-between` : "not a go-between"}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Size of their group</dt><dd>{ms && ms.degree > 0 ? `${fmtInt(ms.groupSize)} legislators` : "files alone so far"}</dd></div>
        {research && <div><dt className="text-xs text-muted-foreground">Betweenness · eigenvector</dt><dd>{fmtDec(ms?.betweenness, 1)} · {ms?.inLargestGroup ? fmtDec(ms?.eigenvector, 3) : "–"}</dd></div>}
        <div><dt className="text-xs text-muted-foreground">2026 vote share</dt><dd>{m.voteShare != null ? `${m.voteShare.toFixed(1)}% (${m.seatSafety.toLowerCase()})` : "not on the 2026 ballot"}</dd></div>
      </dl>
      {(() => {
        const mine = Object.entries(data.bills)
          .filter(([, b]) => b.matchesPromise && b.authorCodes.includes(m.code))
          .sort(([, a], [, b]) => (b.bestPct ?? 0) - (a.bestPct ?? 0));
        return (
          <div>
            <h4 className="mb-1 text-sm font-medium">Bills aligned with Hinojosa&apos;s campaign promises ({mine.length})</h4>
            {mine.length === 0 ? (
              <p className="text-xs text-muted-foreground">None of their filings aligns with her campaign promises so far.</p>
            ) : (
              <ul className="space-y-1 text-xs">
                {mine.map(([id, b]) => (
                  <li key={id}>
                    <a href={b.url} target="_blank" rel="noreferrer" className="font-medium underline underline-offset-2">{fmtBill(id)}</a>{" "}
                    {b.bestPct}% {areaName(b.bestArea)} <span className="text-muted-foreground">— {b.caption}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })()}
      <div>
        <h4 className="mb-1.5 text-sm font-medium">Who they file with, and the filings behind each tie</h4>
        {mine.length === 0 ? (
          <p className="text-sm text-muted-foreground">No ties under the current switches.</p>
        ) : (
          <div className="max-h-[360px] space-y-3 overflow-y-auto pr-1">
          {(["across", "same"] as const).map((side) => {
            const list = mine.filter(({ other }) => (other.party !== m.party) === (side === "across"));
            return (
              <div key={side}>
                <div className="mb-1 flex items-center gap-2 text-xs font-medium text-muted-foreground">
                  <svg width="18" height="6" aria-hidden><line x1="0" y1="3" x2="18" y2="3" strokeWidth="3" stroke={side === "across" ? "var(--party-cross)" : m.party === "Democrat" ? "var(--party-dem)" : "var(--party-rep)"} /></svg>
                  {side === "across" ? `Across party lines (${list.length})` : `Own party (${list.length})`}
                </div>
                {list.length === 0 ? (
                  <p className="text-xs text-muted-foreground">None.</p>
                ) : (
          <ul className="space-y-2 text-sm">
            {list.map(({ other, pair }) => (
              <li key={other.code} className="rounded-md bg-muted/50 px-3 py-2">
                <button className="font-medium underline-offset-2 hover:underline" onClick={() => onSelect(other.code)}>
                  {other.name}
                </button>{" "}
                <span className="text-muted-foreground">({other.party[0]}-{other.chamber === "House" ? "HD" : "SD"} {other.district}) · {pair.weight} shared</span>
                <ul className="mt-1 space-y-0.5 text-xs">
                  {pair.ties.map((t, i) => (
                    <li key={i}>
                      {tieLabel(t)}
                      {": "}
                      {[t.bill1, t.bill2].filter(Boolean).map((b, j) => (
                        <a key={b!} href={data.bills[b!]?.url} target="_blank" rel="noreferrer" className="text-muted-foreground underline underline-offset-2">
                          {j > 0 ? ", " : ""}{fmtBill(b!)}
                        </a>
                      ))}
                      <span className="text-muted-foreground"> — {data.bills[t.bill1]?.caption}</span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
                )}
              </div>
            );
          })}
          </div>
        )}
      </div>
      <a href={m.url} target="_blank" rel="noreferrer" className="inline-block text-xs text-muted-foreground underline underline-offset-2">
        {m.name} on Texas Legislature Online: {m.url}
      </a>
    </div>
  );
}
