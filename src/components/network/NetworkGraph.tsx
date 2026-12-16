"use client";
import { useEffect, useMemo, useRef } from "react";
// Only the parts of ECharts this chart uses (network chart, tooltip, canvas), not the whole library.
import * as echarts from "echarts/core";
import { GraphChart } from "echarts/charts";
import { TooltipComponent } from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";

echarts.use([GraphChart, TooltipComponent, CanvasRenderer]);
import type { Measure, Member } from "@/lib/schema";
import type { Pair } from "@/lib/network";
import { memberLabel, mixOf } from "@/lib/network";
import { PARTY_COLOURS, useIsDark } from "./theme";

type Props = {
  members: Member[];
  measures: Map<string, Measure>;
  pairs: Pair[];
  layout: Record<string, [number, number]>;
  showLoose: boolean;
  bothChambers: boolean;
  selected: string | null;
  onSelect: (code: string | null) => void;
  /** which lines to draw: every tie, only same-party ties, or only Democrat-Republican ties */
  lineFilter: "all" | "within" | "across";
};

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/**
 * The network picture: one dot per member (colour = party; in the both-chambers view,
 * circle = House, diamond = Senate), one line per pair of members who share filings.
 * Line colour = party mix (blue: two Democrats, red: two Republicans, teal: one of each);
 * line width grows with the number of shared filings; solid = named on the same bill,
 * dashed = duplicate bills, dotted = House-Senate companions only.
 */
export function NetworkGraph({ members, measures, pairs, layout, showLoose, bothChambers, selected, onSelect, lineFilter }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const chart = useRef<echarts.ECharts | null>(null);
  const dark = useIsDark();
  const col = dark ? PARTY_COLOURS.dark : PARTY_COLOURS.light;
  const byCode = useMemo(() => new Map(members.map((m) => [m.code, m])), [members]);

  useEffect(() => {
    if (!ref.current) return;
    const c = echarts.init(ref.current, undefined, { renderer: "canvas" });
    chart.current = c;
    // skip redraws while the container has no size (e.g. printing, a hidden tab, page capture);
    // ECharts' view setup fails on a zero-size box
    const ro = new ResizeObserver(() => {
      const el = ref.current;
      if (!el || el.clientWidth === 0 || el.clientHeight === 0) return;
      c.resize();
    });
    ro.observe(ref.current);
    return () => {
      ro.disconnect();
      c.dispose();
      chart.current = null;
    };
  }, []);

  useEffect(() => {
    const c = chart.current;
    if (!c) return;
    // smaller dots on narrow screens (phones), full size from about 800px wide
    const k = Math.max(0.5, Math.min(1, (ref.current?.clientWidth ?? 800) / 800));
    const neighbours = new Set<string>();
    if (selected) for (const p of pairs) if (p.a === selected) neighbours.add(p.b); else if (p.b === selected) neighbours.add(p.a);

    const nodes = members
      .filter((m) => showLoose || (measures.get(m.code)?.degree ?? 0) > 0)
      .map((m) => {
        const deg = measures.get(m.code)?.degree ?? 0;
        const [x, y] = layout[m.code] ?? [0, 0];
        const dim = selected && m.code !== selected && !neighbours.has(m.code);
        return {
          id: m.code,
          name: memberLabel(m),
          x,
          y,
          value: deg,
          symbol: bothChambers && m.chamber === "Senate" ? "diamond" : "circle",
          symbolSize: (6 + 2 * Math.sqrt(deg)) * k,
          itemStyle: {
            color: col[m.party],
            opacity: dim ? 0.18 : 1,
            // dark ring = filed (lead or joint author) at least one bill that matches a Gina promise
            borderColor: m.code === selected || m.promiseBillsAny > 0 ? col.edgeStrong : col.surface,
            borderWidth: m.code === selected ? 3 : m.promiseBillsAny > 0 ? 1.8 : 1,
          },
          label: { show: m.code === selected, formatter: m.name, color: col.ink, fontSize: 12, position: "right" as const },
        };
      });
    const shown = new Set(nodes.map((n) => n.id));
    const links = pairs
      .filter((p) => shown.has(p.a) && shown.has(p.b))
      .map((p) => ({ p, mix: mixOf(byCode.get(p.a)!.party, byCode.get(p.b)!.party) }))
      .filter(({ mix }) => lineFilter === "all" || (lineFilter === "across" ? mix === "DR" : mix !== "DR"))
      // cross-party lines last, so they are drawn on top
      .sort((x, y) => Number(x.mix === "DR") - Number(y.mix === "DR"))
      .map(({ p, mix }) => {
        const touches = selected != null && (p.a === selected || p.b === selected);
        const type = p.kinds.has("same") ? "solid" : p.kinds.has("duplicate") ? "dashed" : "dotted";
        const colour = mix === "DR" ? col.cross : mix === "DD" ? col.Democrat : col.Republican;
        const base = Math.min(1 + Math.log2(p.weight) * 1.2, 5);
        return {
          source: p.a,
          target: p.b,
          value: p.weight,
          mix,
          lineStyle: {
            width: mix === "DR" ? base + 0.6 : base,
            type,
            color: colour,
            opacity: selected ? (touches ? 0.95 : 0.06) : mix === "DR" ? 0.8 : 0.35,
          },
        };
      });

    c.setOption(
      {
        animation: false,
        backgroundColor: "transparent",
        tooltip: {
          trigger: "item",
          confine: true,
          formatter: (params: unknown) => {
            const p = params as { dataType: string; data: { id?: string; source?: string; target?: string; value?: number } };
            if (p.dataType === "node" && p.data.id) {
              const m = byCode.get(p.data.id)!;
              const ms = measures.get(m.code);
              const cross = ms?.crossPartyPartners ?? 0;
              return `<b>${esc(m.name)}</b><br/>${esc(m.party)}, ${m.chamber} District ${m.district}<br/>` +
                `${m.promiseBillsAny} bill${m.promiseBillsAny === 1 ? "" : "s"} aligned with Hinojosa's campaign promises<br/>` +
                `${ms?.degree ?? 0} partner${ms?.degree === 1 ? "" : "s"}: ${(ms?.degree ?? 0) - cross} same party, ${cross} other party<br/>` +
                `${ms?.strength ?? 0} shared filing${ms?.strength === 1 ? "" : "s"}`;
            }
            if (p.dataType === "edge" && p.data.source && p.data.target) {
              const a = byCode.get(p.data.source)!, b = byCode.get(p.data.target)!;
              const kind = a.party !== b.party ? "Across party lines" : a.party === "Democrat" ? "Both Democrats" : "Both Republicans";
              return `<b>${esc(a.name)}</b> (${a.party[0]}) & <b>${esc(b.name)}</b> (${b.party[0]})<br/>${kind} · ${p.data.value} shared filing${p.data.value === 1 ? "" : "s"}<br/>(click a member for the bills)`;
            }
            return "";
          },
        },
        series: [
          {
            type: "graph",
            layout: "none",
            roam: true,
            scaleLimit: { min: 0.5, max: 6 },
            data: nodes,
            links,
            emphasis: { focus: "adjacency", lineStyle: { width: 3 } },
            lineStyle: { curveness: 0 },
          },
        ],
      },
      { notMerge: true },
    );
  }, [members, measures, pairs, layout, showLoose, bothChambers, selected, col, byCode, lineFilter]);

  useEffect(() => {
    const c = chart.current;
    if (!c) return;
    const onClick = (params: { dataType?: string; data?: { id?: string } }) => {
      if (params.dataType === "node" && params.data?.id) onSelect(params.data.id);
    };
    c.off("click");
    c.on("click", onClick as never);
    const zr = c.getZr();
    const onBlank = (e: { target?: unknown }) => {
      if (!e.target) onSelect(null);
    };
    zr.on("click", onBlank);
    return () => {
      c.off("click");
      zr.off("click", onBlank);
    };
  }, [onSelect]);

  return (
    <div
      ref={ref}
      role="img"
      aria-label="Network of 90th Legislature members linked by shared filings. The table below lists every member and measure."
      className="h-[560px] w-full max-sm:h-[440px]"
    />
  );
}
