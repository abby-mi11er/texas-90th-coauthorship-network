export function Legend({ bothChambers }: { bothChambers: boolean }) {
  const line = (colour: string, dash?: string) => (
    <svg width="26" height="6" aria-hidden>
      <line x1="0" y1="3" x2="26" y2="3" stroke={colour} strokeWidth="2.5" strokeDasharray={dash} />
    </svg>
  );
  return (
    <div className="space-y-1.5 text-xs text-muted-foreground" aria-label="Legend">
      <ul className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
        <li className="flex items-center gap-1.5"><span className="inline-block size-3 rounded-full" style={{ background: "var(--party-dem)" }} />Democrat (D)</li>
        <li className="flex items-center gap-1.5"><span className="inline-block size-3 rounded-full" style={{ background: "var(--party-rep)" }} />Republican (R)</li>
        {bothChambers && (
          <>
            <li className="flex items-center gap-1.5"><span className="inline-block size-3 rounded-full border border-foreground/40" />House</li>
            <li className="flex items-center gap-1.5"><span className="inline-block size-3 rotate-45 border border-foreground/40" />Senate</li>
          </>
        )}
        <li className="flex items-center gap-1.5"><span className="inline-block size-3 rounded-full border-2 border-foreground bg-muted" />filed a bill aligned with Hinojosa&apos;s campaign promises</li>
        <li>Dot size = number of partners</li>
      </ul>
      <ul className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
        <li className="flex items-center gap-1.5">{line("var(--party-dem)")}two Democrats</li>
        <li className="flex items-center gap-1.5">{line("var(--party-rep)")}two Republicans</li>
        <li className="flex items-center gap-1.5 font-medium text-foreground">{line("var(--party-cross)")}across party lines (D–R)</li>
        <li className="flex items-center gap-1.5">{line("currentColor")}same bill</li>
        <li className="flex items-center gap-1.5">{line("currentColor", "6 3")}duplicate bills</li>
        <li className="flex items-center gap-1.5">{line("currentColor", "1.5 3")}companions only</li>
        <li>Line width = shared filings</li>
      </ul>
    </div>
  );
}
