export function HowToRead() {
  return (
    <div className="grid gap-3 rounded-xl bg-background/70 p-4 text-sm leading-relaxed ring-1 ring-foreground/10 sm:grid-cols-2 lg:grid-cols-4">
      <div><b>A dot is a legislator.</b> Blue = Democrat, red = Republican. In the both-chambers view, circles are House members and diamonds are senators. Bigger dots have more partners.</div>
      <div><b>A line joins two legislators who file together:</b> named on the same bill, or the Legislature marks their bills as matching (companion or duplicate bills). Thicker = more bills together.</div>
      <div><b>Line colour shows party:</b> blue = two Democrats, red = two Republicans, teal = a Democrat and a Republican working together.</div>
      <div><b>A dark ring</b> marks a legislator who filed a bill that aligns with one of Gov.-elect Gina Hinojosa&apos;s campaign promises. Click any dot for that legislator&apos;s bills and partners.</div>
    </div>
  );
}
