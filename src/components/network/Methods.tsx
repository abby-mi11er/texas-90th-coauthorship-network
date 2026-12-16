import type { NetworkData } from "@/lib/schema";

export function Methods({ data }: { data: NetworkData }) {
  const m = data.meta;
  return (
    <div className="grid gap-8 text-sm leading-relaxed lg:grid-cols-2">
      <section className="space-y-3">
        <h3 className="text-base font-semibold">How the network is built</h3>
        <p>
          Every bill and joint resolution filed for the 90th Legislature is read from its Texas Legislature Online page: authors, coauthors, sponsors,
          cosponsors and the companion bills the Legislature lists. This is a two-mode network (legislators and filings) turned into a one-mode network of
          legislators: two members are tied once for every filing they share. The network is undirected and weighted by the number of shared filings.
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li><b>Named on the same bill:</b> both are authors (joint authors) or one or both are coauthors.</li>
          <li><b>Duplicate bills:</b> the Legislature marks two bills in the same chamber as duplicates.</li>
          <li><b>Companion bills:</b> the Legislature marks a House bill and a Senate bill as Identical, Very Similar or Similar; their authors are tied.</li>
        </ul>
        <p>
          Every member serving in the 90th is a node, including members with no ties yet (an edge list alone would drop them). Left out:
        </p>
        <ul className="list-disc space-y-1 pl-5">
          {m.excluded.map((e) => (
            <li key={e.seat}>{e.seat} ({e.name}): {e.why}</li>
          ))}
        </ul>
        <p>
          The measures are standard social-network measures, computed in R with the igraph and statnet packages: number of partners and of shared
          filings, betweenness (a &ldquo;bridge score&rdquo;: how often a legislator sits on the shortest path between two others), eigenvector centrality
          within the largest connected group, k-cores and connected groups; Louvain clusters (run 100 times, keeping the best split, with a fixed random
          seed) compared with party by normalized mutual information; party assortativity, tested two ways against chance with{" "}
          {m.permutationDraws.toLocaleString("en-US")} random draws each: a conditional uniform graph (CUG) test that keeps the same members and number of
          ties, and a quadratic assignment procedure (QAP) test that shuffles party labels. Every result was recomputed independently in Python.
        </p>
        <p>
          <b>Hinojosa&apos;s campaign promises.</b> {m.promiseSource} The &ldquo;only bills that align&rdquo; switch keeps a tie when its bill, or
          either bill of a companion or duplicate pair, aligns; every measure is recomputed in R for those views too.
        </p>
        <p>
          <b>Early data.</b> These are filings before the session opens on Jan. 12, 2027. Coauthors, sponsors and cosponsors are added as bills move, so
          the network will fill in; re-running the download and build scripts updates every number here.
        </p>
      </section>
      <section className="space-y-3">
        <h3 className="text-base font-semibold">Sources (downloaded {m.asOf})</h3>
        <ol className="list-decimal space-y-1.5 pl-5">
          {m.sources.map((s) => (
            <li key={s.url}>
              {s.name}
              <br />
              <a href={s.url} target="_blank" rel="noreferrer" className="break-all text-muted-foreground underline underline-offset-2">{s.url}</a>
            </li>
          ))}
        </ol>
        <details className="rounded-lg bg-muted/40 p-3">
          <summary className="cursor-pointer font-medium">Double-check report</summary>
          <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap text-xs">{m.doubleCheck.join("\n")}</pre>
        </details>
        <p className="text-xs text-muted-foreground">
          Every step (download, parsing, ties, measures, the independent double check and this page&apos;s data file) is a script that can be re-run;
          every number on this page comes from those files, not typed by hand.
        </p>
      </section>
    </div>
  );
}
