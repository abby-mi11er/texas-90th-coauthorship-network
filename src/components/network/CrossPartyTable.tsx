"use client";
import type { Member, NetworkData } from "@/lib/schema";
import type { Pair } from "@/lib/network";
import { fmtBill, tieLabel } from "@/lib/network";

/** Every Democrat-Republican pair in the current view, with the filings behind it. */
export function CrossPartyTable({ pairs, byCode, data, onSelect }: {
  pairs: Pair[]; byCode: Map<string, Member>; data: NetworkData; onSelect: (c: string) => void;
}) {
  const rows = pairs
    .filter((p) => byCode.get(p.a)!.party !== byCode.get(p.b)!.party)
    .map((p) => {
      const a = byCode.get(p.a)!, b = byCode.get(p.b)!;
      const [d, r] = a.party === "Democrat" ? [a, b] : [b, a];
      return { p, d, r };
    })
    .sort((x, y) => y.p.weight - x.p.weight || x.d.name.localeCompare(y.d.name) || x.r.name.localeCompare(y.r.name));
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">No Democrat–Republican pairs under these switches.</p>;
  const seat = (m: Member) => `${m.chamber === "House" ? "HD" : "SD"} ${m.district}`;
  return (
    <div className="max-h-[520px] overflow-auto rounded-lg ring-1 ring-foreground/10">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-background text-left text-xs text-muted-foreground">
          <tr>
            <th className="px-3 py-2 font-medium">Democrat</th>
            <th className="px-3 py-2 font-medium">Republican</th>
            <th className="px-3 py-2 text-right font-medium">Shared filings</th>
            <th className="px-3 py-2 font-medium">Filings behind the tie</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ p, d, r }) => (
            <tr key={`${p.a}|${p.b}`} className="border-t align-top">
              <td className="px-3 py-2">
                <button className="text-left underline-offset-2 hover:underline" onClick={() => onSelect(d.code)}>
                  <span className="mr-1.5 inline-block size-2.5 rounded-full align-middle" style={{ background: "var(--party-dem)" }} />
                  {d.name}
                </button>
                <div className="text-xs text-muted-foreground">{seat(d)}</div>
              </td>
              <td className="px-3 py-2">
                <button className="text-left underline-offset-2 hover:underline" onClick={() => onSelect(r.code)}>
                  <span className="mr-1.5 inline-block size-2.5 rounded-full align-middle" style={{ background: "var(--party-rep)" }} />
                  {r.name}
                </button>
                <div className="text-xs text-muted-foreground">{seat(r)}</div>
              </td>
              <td className="px-3 py-2 text-right tabular-nums">{p.weight}</td>
              <td className="px-3 py-2 text-xs">
                <ul className="space-y-0.5">
                  {p.ties.map((t, i) => (
                    <li key={i}>
                      {tieLabel(t)}:{" "}
                      {[t.bill1, t.bill2].filter(Boolean).map((b, j) => (
                        <a key={b!} href={data.bills[b!]?.url} target="_blank" rel="noreferrer" className="underline underline-offset-2">
                          {j > 0 ? ", " : ""}{fmtBill(b!)}
                        </a>
                      ))}{" "}
                      <span className="text-muted-foreground">— {data.bills[t.bill1]?.caption}</span>
                    </li>
                  ))}
                </ul>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
