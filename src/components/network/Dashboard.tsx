"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { NetworkDataSchema, type NetworkData } from "@/lib/schema";
import { type Settings, findView, mixOf, normalise, pairsInView } from "@/lib/network";
import { Controls } from "./Controls";
import { CrossPartyTable } from "./CrossPartyTable";
import { AgainstBills, PromiseBills } from "./PromiseBills";
import { Findings } from "./Findings";
import { HowToRead } from "./HowToRead";
import { KeyFindings } from "./KeyFindings";
import { Legend } from "./Legend";
import { MemberPanel } from "./MemberPanel";
import { MembersTable } from "./MembersTable";
import { Methods } from "./Methods";
import { SourceNote } from "./SourceNote";
import { NetworkGraph } from "./NetworkGraph";
import { fmtInt, fmtPct } from "./format";

const DEFAULT: Settings = { chamber: "Both", promiseOnly: false, sameBill: true, bigBills: true, duplicate: true, companions: "identical_very_similar" };

type Load = { state: "loading" } | { state: "error"; message: string } | { state: "ready"; data: NetworkData };

export function Dashboard({ src = "data/network.json" }: { src?: string }) {
  const [load, setLoad] = useState<Load>({ state: "loading" });
  useEffect(() => {
    let live = true;
    fetch(src)
      .then((r) => {
        if (!r.ok) throw new Error(`could not load ${src} (${r.status})`);
        return r.json();
      })
      .then((j) => {
        const parsed = NetworkDataSchema.safeParse(j);
        if (!parsed.success) throw new Error("the data file does not have the expected shape: " + parsed.error.issues[0]?.message);
        if (live) setLoad({ state: "ready", data: parsed.data });
      })
      .catch((e: Error) => live && setLoad({ state: "error", message: e.message }));
    return () => {
      live = false;
    };
  }, [src]);

  if (load.state === "loading")
    return (
      <div className="mx-auto max-w-[1240px] space-y-4 p-6" aria-busy="true">
        <div className="h-10 w-2/3 animate-pulse rounded bg-muted" />
        <div className="h-[560px] animate-pulse rounded-xl bg-muted" />
      </div>
    );
  if (load.state === "error")
    return (
      <div className="mx-auto max-w-[1240px] p-6">
        <h1 className="text-2xl font-semibold">The network data did not load</h1>
        <p className="mt-2 text-muted-foreground">{load.message}</p>
      </div>
    );
  return <Loaded data={load.data} />;
}

function Figure({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="min-w-0">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-3xl font-semibold tracking-tight tabular-nums">{value}</div>
      {note && <div className="text-xs text-muted-foreground">{note}</div>}
    </div>
  );
}

function Loaded({ data }: { data: NetworkData }) {
  const [settings, setSettings] = useState<Settings>(DEFAULT);
  const [showLoose, setShowLoose] = useState(false);
  const [lineFilter, setLineFilter] = useState<"all" | "within" | "across">("all");
  const [research, setResearch] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const onSelect = useCallback((c: string | null) => setSelected(c), []);

  const s = normalise(settings);
  const noTies = !s.sameBill && !s.duplicate && s.companions === "none";
  const view = findView(data, s);
  const byCode = useMemo(() => new Map(data.members.map((m) => [m.code, m])), [data]);
  const members = useMemo(() => data.members.filter((m) => s.chamber === "Both" || m.chamber === s.chamber), [data, s.chamber]);
  const measures = useMemo(() => new Map((view ? data.measures[view.id] : []).map((x) => [x.code, x])), [data, view]);
  const pairs = useMemo(() => (view ? pairsInView(data, view) : []), [data, view]);
  const summary = view ? data.summaries[view.id] : undefined;
  // pairs by party mix: two Democrats, two Republicans, one of each
  const mix = useMemo(() => {
    const n = { DD: 0, RR: 0, DR: 0 };
    for (const p of pairs) n[mixOf(byCode.get(p.a)!.party, byCode.get(p.b)!.party)] += 1;
    return n;
  }, [pairs, byCode]);
  const pct = (k: number) => (pairs.length ? `${Math.round((100 * k) / pairs.length)}%` : "–");
  const draws = data.meta.permutationDraws;

  // a selected member who is not in the current chamber view is cleared
  const sel = selected && members.some((m) => m.code === selected) ? selected : null;
  const selMember = sel ? byCode.get(sel) : undefined;
  const betweennessRank = useMemo(() => {
    if (!sel) return { betweenness: 0, of: 0 };
    const vals = [...measures.values()].map((x) => x.betweenness ?? 0).sort((a, b) => b - a);
    const mine = measures.get(sel)?.betweenness ?? 0;
    return { betweenness: vals.indexOf(mine) + 1, of: vals.length };
  }, [measures, sel]);

  // facts about how far filings have got (computed from the data, not typed in)
  const coauthorTies = data.ties.filter((t) => t.type === "Coauthors").length;
  const houseSameBill = data.ties.filter((t) => t.scope === "House" && (t.type === "Joint authors" || t.type === "Coauthors")).length;
  const bigBills = [...new Set(data.ties.filter((t) => (t.peopleOnBill ?? 0) >= data.meta.bigBillThreshold).map((t) => t.bill1))]
    .sort((a, b) => (data.ties.find((t) => t.bill1 === b)?.peopleOnBill ?? 0) - (data.ties.find((t) => t.bill1 === a)?.peopleOnBill ?? 0))
    .map((b) => `${b.replace(/^([A-Z]+)(\d+)$/, "$1 $2")} (${data.ties.find((t) => t.bill1 === b)?.peopleOnBill} authors)`);


  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-[color-mix(in_oklch,var(--party-dem)_8%,var(--background))]">
        <div className="mx-auto max-w-[1240px] px-4 py-8 sm:px-6">
          <p className="text-sm text-foreground/75">{data.meta.session} · bills filed as of {data.meta.asOf}</p>
          <h1 className="mt-2 max-w-4xl text-3xl font-semibold leading-[1.1] tracking-tight sm:text-5xl">Who files together in the 90th Texas Legislature</h1>
          <p className="mt-3 max-w-3xl text-base text-foreground/80 sm:text-lg">
            Which Texas House members and senators are filing bills together for the session that opens in January, whether they work across party
            lines, and who is behind the {fmtInt(data.meta.promiseCounts.matching)} bills that align with Gov.-elect Gina Hinojosa&apos;s campaign promises.
            Based on all {fmtInt(data.meta.billsFiled.House + data.meta.billsFiled.Senate)} bills and resolutions filed so far ({fmtInt(data.meta.billsFiled.House)} House,{" "}
            {fmtInt(data.meta.billsFiled.Senate)} Senate).{" "}
            <a className="font-medium underline underline-offset-2" href="promise-map/">See each promise and the bills for it in the promise map</a>.
          </p>
          <KeyFindings data={data} byCode={byCode} />
          <div className="mt-5"><HowToRead /></div>
          <ul className="mt-4 space-y-1 text-sm">
            {coauthorTies === 0 && <li>• No coauthors have signed on to any 90th filing yet; they usually do after the session opens on Jan. 12, 2027.</li>}
            {houseSameBill === 0 && <li>• No House filing has more than one author yet, so House ties so far come from duplicate and companion bills.</li>}
          </ul>
        </div>
      </header>

      <main className="mx-auto max-w-[1240px] space-y-8 px-4 py-6 sm:px-6">
        <Card>
          <CardContent className="space-y-5">
            <Controls
              settings={settings}
              onChange={setSettings}
              showLoose={showLoose}
              onShowLoose={setShowLoose}
              bigBillThreshold={data.meta.bigBillThreshold}
              bigBills={bigBills}
              lineFilter={lineFilter}
              onLineFilter={setLineFilter}
              promiseCount={data.meta.promiseCounts.matching}
            />
            {summary && !noTies && (
              <div className="grid grid-cols-2 gap-4 border-t pt-4 sm:grid-cols-3 lg:grid-cols-5">
                <Figure label="Legislators who file with someone" value={`${fmtInt(summary.membersWithTies)} of ${fmtInt(summary.members)}`} />
                <Figure label="Pairs who file together" value={fmtInt(summary.pairsTied)} note={`${fmtInt(summary.sharedFilings)} shared filings`} />
                <div className="min-w-0">
                  <div className="text-xs text-muted-foreground">Pairs that cross party lines</div>
                  <div className="flex items-center gap-2 text-3xl font-semibold tracking-tight tabular-nums">
                    <svg width="22" height="8" aria-hidden><line x1="0" y1="4" x2="22" y2="4" stroke="var(--party-cross)" strokeWidth="4" strokeLinecap="round" /></svg>
                    {fmtPct(summary.shareCrossParty)} <span className="text-base font-medium">D–R</span>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {summary.expectedCrossIfRandom != null && <>about {fmtPct(summary.expectedCrossIfRandom)} if partners were random<br /></>}
                    D–D {fmtInt(mix.DD)} · R–R {fmtInt(mix.RR)} · D–R {fmtInt(mix.DR)}
                  </div>
                </div>
                <Figure label="Same-party pairs" value={pairs.length ? pct(mix.DD + mix.RR) : "–"} note={`${fmtInt(mix.DD)} both Democrats · ${fmtInt(mix.RR)} both Republicans`} />
                <Figure label="Separate groups" value={fmtInt(summary.groups2Plus)} note={`largest: ${fmtInt(summary.largestGroup)} members`} />
              </div>
            )}
          </CardContent>
        </Card>

        {noTies || !view || !summary ? (
          <Card><CardContent><p className="py-10 text-center text-muted-foreground">Turn on at least one kind of tie to draw the network.</p></CardContent></Card>
        ) : (
          <>
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
              <Card>
                <CardHeader>
                  <CardTitle>The network</CardTitle>
                  <CardDescription>Drag to move, scroll or pinch to zoom, click a member to see who they file with.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <Legend bothChambers={s.chamber === "Both"} />
                  {summary.pairsTied === 0 ? (
                    <p className="py-16 text-center text-muted-foreground">No ties of these kinds in this chamber yet.</p>
                  ) : (
                    <NetworkGraph
                      members={members}
                      measures={measures}
                      pairs={pairs}
                      layout={data.layouts[view.id]}
                      showLoose={showLoose}
                      bothChambers={s.chamber === "Both"}
                      selected={sel}
                      onSelect={onSelect}
                      lineFilter={lineFilter}
                    />
                  )}
                  <SourceNote
                    note={<>Ties are between members who serve in the 90th Legislature; HD 93, SD 14 and SD 16 are left out (see Method and sources). Party from the Texas Legislative Reference Library.</>}
                    source={<>Texas Legislature Online bill pages and filed-bill lists, downloaded {data.meta.asOf}.</>}
                  />
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle>{selMember ? "Member" : "Pick a member"}</CardTitle>
                  {!selMember && <CardDescription>Click a dot, or a row in the table below.</CardDescription>}
                </CardHeader>
                <CardContent>
                  {selMember ? (
                    <MemberPanel member={selMember} measure={measures.get(selMember.code)} pairs={pairs} byCode={byCode} data={data} ranks={betweennessRank} onSelect={onSelect} research={research} />
                  ) : (
                    <ol className="space-y-1.5 text-sm">
                      {[...measures.values()]
                        .filter((x) => x.degree > 0)
                        .sort((a, b) => b.degree - a.degree || (b.strength ?? 0) - (a.strength ?? 0))
                        .slice(0, 10)
                        .map((x) => {
                          const m = byCode.get(x.code)!;
                          return (
                            <li key={x.code}>
                              <button className="flex w-full items-center justify-between gap-2 rounded px-1 py-1 text-left hover:bg-muted" onClick={() => onSelect(x.code)}>
                                <span>
                                  <span className="mr-1.5 inline-block size-2.5 rounded-full align-middle" style={{ background: m.party === "Democrat" ? "var(--party-dem)" : "var(--party-rep)" }} />
                                  {m.name} <span className="text-muted-foreground">({m.chamber === "House" ? "HD" : "SD"} {m.district})</span>
                                </span>
                                <span className="tabular-nums text-muted-foreground">{x.degree} partners</span>
                              </button>
                            </li>
                          );
                        })}
                    </ol>
                  )}
                </CardContent>
              </Card>
            </div>

            <section className="space-y-3">
              <h2 className="text-2xl font-semibold tracking-tight">What the network says</h2>
              <label className="flex w-fit items-center gap-2 text-sm">
                <input type="checkbox" className="size-4" checked={research} onChange={(e) => setResearch(e.target.checked)} />
                Show research measures (for readers who know network analysis)
              </label>
              <Findings s={summary} draws={draws} research={research} />
            </section>

            <section className="space-y-3">
              <h2 className="text-2xl font-semibold tracking-tight">Bills that align with Hinojosa&apos;s campaign promises</h2>
              <p className="max-w-4xl text-sm text-muted-foreground">
                The {fmtInt(data.meta.promiseCounts.matching)} filed bills that were scored as advancing at least one of her campaign promises, highest score first, with
                who is on each bill and whether support crosses party lines. Scored: {fmtInt(data.meta.promiseCounts.scored)} filings
                {data.meta.promiseCounts.notScored > 0 ? <>; {fmtInt(data.meta.promiseCounts.notScored)} not scored yet because no bill text was posted</> : null}.
                {" "}For every promise and its options, see the <a className="underline" href="promise-map/">promise map</a>.
              </p>
              <details className="max-w-4xl rounded-lg bg-muted/40 p-3 text-sm">
                <summary className="cursor-pointer font-medium">How these scores were made</summary>
                <p className="mt-2 leading-relaxed">{data.meta.promiseSource}</p>
              </details>
              <PromiseBills data={data} byCode={byCode} onSelect={onSelect} />
              <SourceNote
                note={<>Scores were coded with AI assistance; the first 45 elements were checked by a second, independent AI coding of a sample and the 31 added on Dec. 16 against the codebook&apos;s written rules, with every quote checked against the bill text. A human second coding has not been done yet.</>}
                source={<>&ldquo;What&apos;s in a Good Bill?&rdquo; scoring workbook (Dec. 16, 2026), built from Hinojosa&apos;s campaign statements on ginafortexas.com; Texas Legislature Online bill pages and filed-bill lists, downloaded {data.meta.asOf}.</>}
              />
            </section>

            <section className="space-y-3">
              <h2 className="text-2xl font-semibold tracking-tight">Bills that move against her campaign promises</h2>
              <p className="text-sm text-muted-foreground">The {fmtInt(data.meta.promiseCounts.movingAgainst)} bills that score −1 on at least one promise element.</p>
              <AgainstBills data={data} byCode={byCode} onSelect={onSelect} />
              <SourceNote source={<>&ldquo;What&apos;s in a Good Bill?&rdquo; scoring workbook (Dec. 16, 2026); Texas Legislature Online bill pages and filed-bill lists, downloaded {data.meta.asOf}.</>} />
            </section>

            <section className="space-y-3">
              <h2 className="text-2xl font-semibold tracking-tight">Who files across party lines</h2>
              <p className="text-sm text-muted-foreground">
                Every Democrat–Republican pair under the current switches ({fmtInt(mix.DR)} of {fmtInt(pairs.length)} pairs), most shared filings first.
                Click a name to see that member in the network.
              </p>
              <CrossPartyTable pairs={pairs} byCode={byCode} data={data} onSelect={onSelect} />
              <SourceNote note={<>Follows the switches above.</>} source={<>Texas Legislature Online bill pages and filed-bill lists, downloaded {data.meta.asOf}; party from the Texas Legislative Reference Library.</>} />
            </section>

            <section className="space-y-3">
              <h2 className="text-2xl font-semibold tracking-tight">Every member</h2>
              <p className="text-sm text-muted-foreground">Click a column to sort, a row to see the legislator. Hover a column name for what it means.</p>
              <MembersTable members={members} measures={measures} selected={sel} onSelect={onSelect} research={research} />
              <SourceNote note={<>Measures follow the switches above.</>} source={<>Texas Legislature Online bill pages and filed-bill lists, downloaded {data.meta.asOf}; party from the Texas Legislative Reference Library.</>} />
            </section>
          </>
        )}

        <section className="space-y-3 border-t pt-6">
          <h2 className="text-2xl font-semibold tracking-tight">Method and sources</h2>
          <Methods data={data} />
        </section>
      </main>
    </div>
  );
}
