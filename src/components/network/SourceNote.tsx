/** The "Note:" / "Source:" line printed under a chart or table, as news graphics do. */
export function SourceNote({ note, source }: { note?: React.ReactNode; source: React.ReactNode }) {
  return (
    <p className="mt-2 max-w-4xl text-xs leading-relaxed text-muted-foreground">
      {note && <><b className="font-semibold text-foreground/80">Note:</b> {note} </>}
      <b className="font-semibold text-foreground/80">Source:</b> {source}
    </p>
  );
}
