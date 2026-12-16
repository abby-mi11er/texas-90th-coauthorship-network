"use client";
import { useMemo, useState } from "react";
import type { Member, NetworkData } from "@/lib/schema";
import { fmtBill } from "@/lib/network";
import { areaName } from "./format";

type Props = { data: NetworkData; byCode: Map<string, Member>; onSelect: (c: string) => void };

function Who({ m, onSelect }: { m: Member | undefined; onSelect: (c: string) => void }) {
  if (!m) return null;
  return (
    <button className="whitespace-nowrap text-left underline-offset-2 hover:underline" onClick={() => onSelect(m.code)}>
      <span className="mr-1 inline-block size-2.5 rounded-full align-middle" style={{ background: m.party === "Democrat" ? "var(--party-dem)" : "var(--party-rep)" }} />
      {m.name} <span className="text-muted-foreground">({m.party[0]}-{m.chamber === "House" ? "HD" : "SD"} {m.district})</span>
    </button>
  );
}

/** Members tied to a bill: its other authors, and the authors of its companion and duplicate bills. */
export function useSupport(data: NetworkData) {
  return useMemo(() => {
    const comp = new Map<string, { bill: string; relation: string }[]>();
    for (const t of data.ties) {
      if (!t.bill2) continue;
      const rel = t.type === "Duplicate bills" ? "Duplicate" : t.type.replace("Companion bills: ", "");
      for (const [x, y] of [[t.bill1, t.bill2], [t.bill2, t.bill1]] as const) {
        const list = comp.get(x) ?? [];
        if (!list.some((c) => c.bill === y)) list.push({ bill: y, relation: rel });
        comp.set(x, list);
      }
    }
    return comp;
  }, [data]);
}

/** One row per promise-aligned bill: lead author, joint authors, companion/duplicate bills and
 *  whether anyone on them is from the other party than the lead author. */
export function promiseRows(data: NetworkData, byCode: Map<string, Member>, comp: Map<string, { bill: string; relation: string }[]>) {
  return Object.entries(data.bills)
        .filter(([, b]) => b.matchesPromise)
        .map(([id, b]) => {
          const lead = byCode.get(b.authorCodes[0]);
          const others = b.authorCodes.slice(1).map((c) => byCode.get(c)).filter(Boolean) as Member[];
          const companions = (comp.get(id) ?? []).map((c) => ({ ...c, authors: (data.bills[c.bill]?.authorCodes ?? []).map((x) => byCode.get(x)).filter(Boolean) as Member[] }));
          const people = [...others, ...companions.flatMap((c) => c.authors)].filter((m) => m.code !== lead?.code);
          const cross = !!lead && people.some((m) => m.party !== lead.party);
          return { id, b, lead, others, companions, cross };
        })
        .sort((x, y) => (y.b.bestPct ?? 0) - (x.b.bestPct ?? 0) || x.id.localeCompare(y.id, "en", { numeric: true }));
}

export function PromiseBills({ data, byCode, onSelect }: Props) {
  const comp = useSupport(data);
  const [area, setArea] = useState("all");
  const all = useMemo(() => promiseRows(data, byCode, comp), [data, byCode, comp]);
  const areas = useMemo(() => [...new Set(all.flatMap((r) => Object.keys(r.b.areas)))].sort((a, b) => Number(a.slice(1).split(" ")[0]) - Number(b.slice(1).split(" ")[0])), [all]);
  const rows = area === "all" ? all : all.filter((r) => r.b.areas[area] != null);
  const n = { D: rows.filter((r) => r.lead?.party === "Democrat").length, R: rows.filter((r) => r.lead?.party === "Republican").length, X: rows.filter((r) => r.cross).length };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label htmlFor="area" className="text-muted-foreground">Policy area</label>
        <select id="area" value={area} onChange={(e) => setArea(e.target.value)} className="h-10 w-full max-w-full rounded-md border bg-background px-2 text-base sm:w-auto sm:text-sm">
          <option value="all">All areas ({all.length} bills)</option>
          {areas.map((a) => (
            <option key={a} value={a}>{areaName(a)} ({all.filter((r) => r.b.areas[a] != null).length})</option>
          ))}
        </select>
        <span className="text-muted-foreground">
          {rows.length} bills · lead author {n.D} D, {n.R} R · {n.X} with support from the other party (a co-author or a companion-bill author)
        </span>
      </div>
      <div className="max-h-[640px] overflow-auto rounded-lg ring-1 ring-foreground/10">
        <table className="w-full min-w-[760px] table-fixed text-sm">
          <colgroup>
            <col className="w-[20%]" />
            <col className="w-[17%]" />
            <col className="w-[11%]" />
            <col className="w-[30%]" />
            <col className="w-[22%]" />
          </colgroup>
          <thead className="sticky top-0 z-10 bg-background text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2 font-medium">Bill</th>
              <th className="px-3 py-2 font-medium">Lead author</th>
              <th className="px-3 py-2 text-right font-medium">Best %</th>
              <th className="px-3 py-2 font-medium">Her promises it serves, in her words</th>
              <th className="px-3 py-2 font-medium">Who else is on it (joint authors, companion and duplicate bills)</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ id, b, lead, others, companions, cross }) => (
              <tr key={id} className="border-t align-top">
                <td className="px-3 py-2">
                  <a href={b.url} target="_blank" rel="noreferrer" className="font-medium underline underline-offset-2">{fmtBill(id)}</a>
                  <div className="text-xs text-muted-foreground">{b.caption}</div>
                  {b.earlierVersions && (() => {
                    const n = b.earlierVersions.split(";").length;
                    const years = (b.earlierVersions.match(/\b(19|20)\d{2}\b/g) ?? []).map(Number);
                    return (
                      <div className="mt-1 text-xs" title={b.earlierVersions}>
                        Filed before: {n} time{n === 1 ? "" : "s"}{years.length ? ` (${Math.min(...years)}${Math.max(...years) !== Math.min(...years) ? `–${Math.max(...years)}` : ""})` : ""}
                      </div>
                    );
                  })()}
                </td>
                <td className="px-3 py-2"><Who m={lead} onSelect={onSelect} /></td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {b.bestPct}%<div className="text-xs text-muted-foreground">{areaName(b.bestArea)}</div>
                </td>
                <td className="px-3 py-2 text-xs">
                  {(() => {
                    // plain words only (the P#/W# codes are internal labels); first three, the rest on request
                    const words = [...new Set(b.promisesFor.map((p) => p.replace(/^[PW]\d+[a-f]?:\s*/, "")))];
                    return (
                      <>
                        <ul className="list-disc space-y-0.5 pl-4">{words.slice(0, 3).map((w) => <li key={w}>{w}</li>)}</ul>
                        {words.length > 3 && (
                          <details className="mt-1">
                            <summary className="cursor-pointer text-muted-foreground">{words.length - 3} more</summary>
                            <ul className="list-disc space-y-0.5 pl-4">{words.slice(3).map((w) => <li key={w}>{w}</li>)}</ul>
                          </details>
                        )}
                      </>
                    );
                  })()}
                  {b.movesAgainst && (
                    <div className="mt-1 text-muted-foreground">
                      Also works against one of her promises. The bill says:{" "}
                      {b.movesAgainst.split(" | ").map((q, i) => <span key={i} className="block">{q}</span>)}
                    </div>
                  )}
                </td>
                <td className="px-3 py-2 text-xs">
                  {others.length === 0 && companions.length === 0 ? (
                    <span className="text-muted-foreground">Only the lead author so far</span>
                  ) : (
                    <ul className="space-y-1">
                      {others.length > 0 && <li>Joint authors: {others.map((m) => <span key={m.code} className="mr-2 inline-block"><Who m={m} onSelect={onSelect} /></span>)}</li>}
                      {companions.map((c) => (
                        <li key={c.bill}>
                          {c.relation === "Duplicate" ? "Duplicate" : `${c.relation} companion`}{" "}
                          <a href={data.bills[c.bill]?.url} target="_blank" rel="noreferrer" className="underline underline-offset-2">{fmtBill(c.bill)}</a>:{" "}
                          {c.authors.map((m) => <span key={m.code} className="mr-2 inline-block"><Who m={m} onSelect={onSelect} /></span>)}
                        </li>
                      ))}
                      {cross && (
                        <li className="flex items-center gap-1.5 font-medium">
                          <svg width="16" height="6" aria-hidden><line x1="0" y1="3" x2="16" y2="3" stroke="var(--party-cross)" strokeWidth="3" /></svg>
                          Support crosses party lines
                        </li>
                      )}
                    </ul>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AgainstBills({ data, byCode, onSelect }: Props) {
  const rows = Object.entries(data.bills)
    .filter(([, b]) => b.movesAgainst)
    .sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true }));
  return (
    <div className="max-h-[480px] overflow-auto rounded-lg ring-1 ring-foreground/10">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-background text-left text-xs text-muted-foreground">
          <tr>
            <th className="px-3 py-2 font-medium">Bill</th>
            <th className="px-3 py-2 font-medium">Lead author</th>
            <th className="px-3 py-2 font-medium">What the bill says</th>
            <th className="px-3 py-2 font-medium">Her promises it works against, in her words</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([id, b]) => (
            <tr key={id} className="border-t align-top">
              <td className="px-3 py-2">
                <a href={b.url} target="_blank" rel="noreferrer" className="font-medium underline underline-offset-2">{fmtBill(id)}</a>
                <div className="max-w-[280px] text-xs text-muted-foreground">{b.caption}</div>
              </td>
              <td className="px-3 py-2"><Who m={byCode.get(b.authorCodes[0])} onSelect={onSelect} /></td>
              <td className="px-3 py-2 text-xs">{b.movesAgainst?.split(" | ").map((q, i) => <span key={i} className="mb-1 block">{q}</span>)}</td>
              <td className="px-3 py-2 text-xs"><ul className="list-disc space-y-0.5 pl-4">{[...new Set(b.promisesAgainst.map((p) => p.replace(/^[PW]\d+[a-f]?:\s*/, "")))].map((p) => <li key={p}>{p}</li>)}</ul></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
