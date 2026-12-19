import Link from "next/link";
import { redirect } from "next/navigation";
import { Search as SearchIcon } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { currentUser } from "@/lib/auth";
import { search } from "@/lib/search";

export const dynamic = "force-dynamic";

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const me = await currentUser();
  if (!me) redirect("/login");
  const q = ((await searchParams).q ?? "").trim();
  const groups = await search(me, q);
  const total = groups.reduce((n, g) => n + g.hits.length, 0);
  const what = me.role === "STUDENT" ? "modules, practice problems, assignments, sessions and doubts" : "modules, practice problems, assignments, sessions, doubts and people";
  return (
    <>
      <PageHeader title="Search" subtitle={`Looks through ${what}.`} />
      <form action="/search" className="search-page-form" role="search">
        <label className="sr-only" htmlFor="search-q">Search</label>
        <input id="search-q" name="q" type="search" defaultValue={q} placeholder="Try a topic, a problem or a name" minLength={2} maxLength={80} autoFocus={!q} />
        <button className="button"><SearchIcon size={16} aria-hidden="true" /> Search</button>
      </form>
      {q.length < 2
        ? <p className="metric-note">Type at least two letters.</p>
        : total === 0
          ? <div className="panel empty"><h2>Nothing found for “{q}”</h2><p>Check the spelling, or try a shorter word such as a topic name.</p></div>
          : <>
              <p className="metric-note" role="status">{total} {total === 1 ? "result" : "results"} for “{q}”. Each group shows its first few matches.</p>
              <div className="card-grid">{groups.map(g => (
                <section className="panel" key={g.label} aria-labelledby={`sr-${g.label}`}>
                  <div className="panel-head"><h2 id={`sr-${g.label}`}>{g.label}</h2><span className="muted">{g.hits.length}</span></div>
                  <ul className="search-hits">{g.hits.map((h, i) => (
                    <li key={i}>
                      {h.external ? <a href={h.href} target="_blank" rel="noreferrer">{h.title}</a> : <Link href={h.href}>{h.title}</Link>}
                      {h.detail && <span>{h.detail}</span>}
                    </li>
                  ))}</ul>
                </section>
              ))}</div>
            </>}
    </>
  );
}
