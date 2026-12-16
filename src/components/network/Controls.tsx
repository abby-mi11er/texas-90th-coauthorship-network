"use client";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { Settings } from "@/lib/network";

type Props = {
  settings: Settings;
  onChange: (s: Settings) => void;
  showLoose: boolean;
  onShowLoose: (v: boolean) => void;
  bigBillThreshold: number;
  bigBills: string[];
  lineFilter: "all" | "within" | "across";
  onLineFilter: (v: "all" | "within" | "across") => void;
  promiseCount: number;
};

function Row({ id, label, hint, checked, disabled, onChange }: {
  id: string; label: string; hint: string; checked: boolean; disabled?: boolean; onChange: (v: boolean) => void;
}) {
  return (
    <label className={`flex cursor-pointer items-start gap-3 ${disabled ? "cursor-not-allowed opacity-50" : ""}`}>
      <Switch id={id} aria-label={label} checked={checked} disabled={disabled} onCheckedChange={(v) => onChange(v)} className="mt-0.5" />
      <span>
        <span className="block text-sm font-medium">{label}</span>
        <span className="block text-xs text-muted-foreground">{hint}</span>
      </span>
    </label>
  );
}

export function Controls({ settings, onChange, showLoose, onShowLoose, bigBillThreshold, bigBills, lineFilter, onLineFilter, promiseCount }: Props) {
  const set = (patch: Partial<Settings>) => onChange({ ...settings, ...patch });
  return (
    <div className="grid gap-5 md:grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)]">
      <div className="space-y-2">
        <div className="text-xs font-medium text-muted-foreground">Chamber</div>
        <ToggleGroup
          variant="outline"
          spacing={0}
          value={[settings.chamber]}
          onValueChange={(v) => v[0] && set({ chamber: v[0] as Settings["chamber"] })}
          aria-label="Chamber"
        >
          <ToggleGroupItem value="Both" className="h-10 px-4 aria-pressed:bg-foreground aria-pressed:text-background aria-pressed:hover:bg-foreground/90">Both</ToggleGroupItem>
          <ToggleGroupItem value="House" className="h-10 px-4 aria-pressed:bg-foreground aria-pressed:text-background aria-pressed:hover:bg-foreground/90">House</ToggleGroupItem>
          <ToggleGroupItem value="Senate" className="h-10 px-4 aria-pressed:bg-foreground aria-pressed:text-background aria-pressed:hover:bg-foreground/90">Senate</ToggleGroupItem>
        </ToggleGroup>
        <div className="pt-2 text-xs font-medium text-muted-foreground">Lines to draw</div>
        <ToggleGroup
          variant="outline"
          spacing={0}
          value={[lineFilter]}
          onValueChange={(v) => v[0] && onLineFilter(v[0] as "all" | "within" | "across")}
          aria-label="Lines to draw"
          className="flex-wrap"
        >
          <ToggleGroupItem value="all" className="h-10 px-3 aria-pressed:bg-foreground aria-pressed:text-background aria-pressed:hover:bg-foreground/90">All</ToggleGroupItem>
          <ToggleGroupItem value="within" className="h-10 px-3 aria-pressed:bg-foreground aria-pressed:text-background aria-pressed:hover:bg-foreground/90">Within party</ToggleGroupItem>
          <ToggleGroupItem value="across" className="h-10 px-3 aria-pressed:bg-foreground aria-pressed:text-background aria-pressed:hover:bg-foreground/90">Across party</ToggleGroupItem>
        </ToggleGroup>
        <Row id="loose" label="Show members with no ties" hint="Shown in rows under the picture" checked={showLoose} onChange={onShowLoose} />
      </div>
      <div className="space-y-3">
        <div className="rounded-lg bg-muted/50 p-2">
          <Row
            id="promise"
            label="Only bills that align with Hinojosa's campaign promises"
            hint={`Keep ties from the ${promiseCount} bills scored as advancing at least one of her promises`}
            checked={settings.promiseOnly}
            onChange={(v) => set({ promiseOnly: v })}
          />
        </div>
        <div className="text-xs font-medium text-muted-foreground">Ties inside a chamber</div>
        <Row id="same" label="Named on the same bill" hint="Joint authors (and coauthors, once they sign on)" checked={settings.sameBill} onChange={(v) => set({ sameBill: v })} />
        <Row
          id="big"
          label={`Include bills with ${bigBillThreshold}+ authors`}
          hint={`${bigBills.join(", ")}: each ties nearly every author to every other`}
          checked={settings.sameBill ? settings.bigBills : true}
          disabled={!settings.sameBill}
          onChange={(v) => set({ bigBills: v })}
        />
        <Row id="dup" label="Duplicate bills" hint="Two members of one chamber filed the same bill" checked={settings.duplicate} onChange={(v) => set({ duplicate: v })} />
      </div>
      <div className="space-y-2">
        <div className="text-xs font-medium text-muted-foreground">House–Senate companion bills</div>
        <ToggleGroup
          variant="outline"
          spacing={0}
          value={[settings.chamber === "Both" ? settings.companions : "none"]}
          onValueChange={(v) => v[0] && set({ companions: v[0] as Settings["companions"] })}
          disabled={settings.chamber !== "Both"}
          aria-label="Companion bills"
          className="flex-wrap"
        >
          <ToggleGroupItem value="none" className="h-10 px-3 aria-pressed:bg-foreground aria-pressed:text-background aria-pressed:hover:bg-foreground/90">Off</ToggleGroupItem>
          <ToggleGroupItem value="identical" className="h-10 px-3 aria-pressed:bg-foreground aria-pressed:text-background aria-pressed:hover:bg-foreground/90">Identical</ToggleGroupItem>
          <ToggleGroupItem value="identical_very_similar" className="h-10 px-3 aria-pressed:bg-foreground aria-pressed:text-background aria-pressed:hover:bg-foreground/90">+ Very similar</ToggleGroupItem>
          <ToggleGroupItem value="all" className="h-10 px-3 aria-pressed:bg-foreground aria-pressed:text-background aria-pressed:hover:bg-foreground/90">+ Similar</ToggleGroupItem>
        </ToggleGroup>
        <p className="text-xs text-muted-foreground">
          {settings.chamber === "Both"
            ? "The Legislature's own label for how closely a House bill matches a Senate bill. “Similar” can mean two members filed like ideas separately."
            : "Companions link the two chambers, so they appear only in the both-chambers view."}
        </p>
      </div>
    </div>
  );
}
