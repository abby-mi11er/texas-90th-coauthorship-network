"use client";
import { useMemo, useState } from "react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { Measure, Member } from "@/lib/schema";
import { fmtDec, fmtInt } from "./format";

type Key = "name" | "seat" | "party" | "promise" | "degree" | "strength" | "same" | "cross" | "crossShare" | "betweenness" | "eigenvector" | "group" | "core";
const cols: { key: Key; label: string; title: string; num?: boolean; research?: boolean }[] = [
  { key: "name", label: "Member", title: "Member" },
  { key: "seat", label: "Seat", title: "Chamber and district" },
  { key: "party", label: "Party", title: "Party" },
  { key: "promise", label: "Promise bills", title: "Bills they filed (lead or joint author) that align with Hinojosa's campaign promises", num: true },
  { key: "degree", label: "Partners", title: "Number of different members they share filings with (degree)", num: true },
  { key: "strength", label: "Shared filings", title: "Total shared filings across all partners (weighted degree)", num: true },
  { key: "same", label: "Same-party partners", title: "Partners from their own party", num: true },
  { key: "cross", label: "Other-party partners", title: "Partners from the other party", num: true },
  { key: "crossShare", label: "% across party", title: "Share of their partners who are from the other party", num: true },
  { key: "betweenness", label: "Bridge score", title: "Betweenness: how often they sit on the shortest path between two other legislators; high = a go-between linking people who don't file together", num: true, research: true },
  { key: "eigenvector", label: "Eigenvector", title: "Tied to well-tied members; computed within the largest connected group, scaled so the top member = 1", num: true, research: true },
  { key: "group", label: "Group size", title: "Size of the connected group they belong to", num: true, research: true },
  { key: "core", label: "k-core", title: "Largest k such that they sit in a group where everyone has at least k partners", num: true, research: true },
];

export function MembersTable({ members, measures, selected, onSelect, research }: {
  members: Member[]; measures: Map<string, Measure>; selected: string | null; onSelect: (c: string) => void; research: boolean;
}) {
  const [sort, setSort] = useState<{ key: Key; desc: boolean }>({ key: "degree", desc: true });
  const [onlyTied, setOnlyTied] = useState(true);
  const rows = useMemo(() => {
    const val = (m: Member, k: Key): number | string => {
      const ms = measures.get(m.code);
      switch (k) {
        case "name": return m.name;
        case "seat": return `${m.chamber === "House" ? "H" : "S"}${String(m.district).padStart(3, "0")}`;
        case "party": return m.party;
        case "promise": return m.promiseBillsAny;
        case "degree": return ms?.degree ?? 0;
        case "strength": return ms?.strength ?? 0;
        case "same": return (ms?.degree ?? 0) - (ms?.crossPartyPartners ?? 0);
        case "cross": return ms?.crossPartyPartners ?? 0;
        case "crossShare": return ms && ms.degree > 0 ? ms.crossPartyPartners / ms.degree : -1;
        case "betweenness": return ms?.betweenness ?? 0;
        case "eigenvector": return ms?.inLargestGroup ? ms.eigenvector ?? 0 : -1;
        case "group": return ms && ms.degree > 0 ? ms.groupSize : 0;
        case "core": return ms?.coreness ?? 0;
      }
    };
    const list = members.filter((m) => !onlyTied || (measures.get(m.code)?.degree ?? 0) > 0);
    return list.sort((a, b) => {
      const x = val(a, sort.key), y = val(b, sort.key);
      const c = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y));
      return (sort.desc ? -c : c) || a.name.localeCompare(b.name);
    });
  }, [members, measures, sort, onlyTied]);

  return (
    <div className="space-y-2">
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" className="size-4" checked={onlyTied} onChange={(e) => setOnlyTied(e.target.checked)} />
        Only legislators who file with someone ({rows.length} shown)
      </label>
      <div className="max-h-[520px] overflow-auto rounded-lg ring-1 ring-foreground/10">
        <Table>
          <TableHeader className="sticky top-0 bg-background">
            <TableRow>
              {cols.filter((c) => research || !c.research).map((c) => (
                <TableHead key={c.key} title={c.title} className={c.num ? "text-right" : ""}
                  aria-sort={sort.key === c.key ? (sort.desc ? "descending" : "ascending") : "none"}>
                  <button
                    className="inline-flex min-h-9 items-center gap-1 font-medium"
                    onClick={() => setSort((s) => ({ key: c.key, desc: s.key === c.key ? !s.desc : !!c.num }))}
                  >
                    {c.label}{sort.key === c.key ? (sort.desc ? " ↓" : " ↑") : ""}
                  </button>
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((m) => {
              const ms = measures.get(m.code);
              return (
                <TableRow key={m.code} data-state={m.code === selected ? "selected" : undefined} className="cursor-pointer" onClick={() => onSelect(m.code)}>
                  <TableCell className="font-medium">{m.name}</TableCell>
                  <TableCell>{m.chamber === "House" ? "HD" : "SD"} {m.district}</TableCell>
                  <TableCell>
                    <span className="mr-1.5 inline-block size-2.5 rounded-full align-middle" style={{ background: m.party === "Democrat" ? "var(--party-dem)" : "var(--party-rep)" }} />
                    {m.party}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{m.promiseBillsAny || "–"}</TableCell>
                  <TableCell className="text-right tabular-nums">{fmtInt(ms?.degree)}</TableCell>
                  <TableCell className="text-right tabular-nums">{fmtInt(ms?.strength)}</TableCell>
                  <TableCell className="text-right tabular-nums">{fmtInt((ms?.degree ?? 0) - (ms?.crossPartyPartners ?? 0))}</TableCell>
                  <TableCell className="text-right tabular-nums">{fmtInt(ms?.crossPartyPartners)}</TableCell>
                  <TableCell className="text-right tabular-nums">{ms && ms.degree > 0 ? `${Math.round((100 * ms.crossPartyPartners) / ms.degree)}%` : "–"}</TableCell>
                  {research && (
                    <>
                      <TableCell className="text-right tabular-nums">{fmtDec(ms?.betweenness, 1)}</TableCell>
                      <TableCell className="text-right tabular-nums">{ms?.inLargestGroup ? fmtDec(ms.eigenvector, 3) : "–"}</TableCell>
                      <TableCell className="text-right tabular-nums">{ms && ms.degree > 0 ? fmtInt(ms.groupSize) : "–"}</TableCell>
                      <TableCell className="text-right tabular-nums">{fmtInt(ms?.coreness)}</TableCell>
                    </>
                  )}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
