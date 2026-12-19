import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowUpRight, BookOpen, CalendarDays, ChevronRight, ClipboardList, Code2, FileSearch, MessageCircleQuestion, Search as SearchIcon, SearchX, Users, type LucideIcon } from "lucide-react";
import { currentUser } from "@/lib/auth";
import { search } from "@/lib/search";

export const dynamic = "force-dynamic";

// Picks an icon from the group's name, so a new kind of result still gets a sensible default.
const ICONS: [RegExp, LucideIcon][] = [[/module/i, BookOpen], [/problem|practice/i, Code2], [/assignment/i, ClipboardList], [/session/i, CalendarDays], [/doubt|discussion/i, MessageCircleQuestion], [/people|student|user/i, Users]];
const iconFor = (label: string) => ICONS.find(([test]) => test.test(label))?.[1] ?? FileSearch;
const TRY = ["two pointers", "sliding window", "binary search", "graphs"];

/** The matched words in bold, so it is clear why a result came up. */
function Marked({ text, q }: { text: string; q: string }) {
  const at = text.toLowerCase().indexOf(q.toLowerCase());
  if (at < 0) return <>{text}</>;
  return <>{text.slice(0, at)}<mark>{text.slice(at, at + q.length)}</mark>{text.slice(at + q.length)}</>;
}

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const me = await currentUser();
  if (!me) redirect("/login");
  const q = ((await searchParams).q ?? "").trim();
  const groups = await search(me, q);
  const total = groups.reduce((n, g) => n + g.hits.length, 0);
  const what = me.role === "STUDENT" ? "modules, practice problems, assignments, sessions and doubts" : "modules, practice problems, assignments, sessions, doubts and people";
  return (
    <div className="search-page">
      <header className="search-hero">
        <div className="dash-glow" aria-hidden="true" />
        <h1>Search</h1>
        <p>Looks through {what}.</p>
        <form action="/search" className="search-page-form" role="search">
          <label className="sr-only" htmlFor="search-q">Search</label>
          <span className="search-field"><SearchIcon aria-hidden="true" /><input id="search-q" name="q" type="search" defaultValue={q} placeholder="Try a topic, a problem or a name" minLength={2} maxLength={80} autoFocus={!q} /></span>
          <button className="button">Search</button>
        </form>
        {q.length < 2 && <p className="search-try">Try {TRY.map(t => <Link key={t} href={`/search?q=${encodeURIComponent(t)}`}>{t}</Link>)}</p>}
      </header>
      {q.length < 2
        ? <p className="metric-note search-note">Type at least two letters.</p>
        : total === 0
          ? <div className="panel empty search-none"><SearchX aria-hidden="true" /><h2>Nothing found for “{q}”</h2><p>Check the spelling, or try a shorter word such as a topic name.</p></div>
          : <>
              <p className="metric-note search-note" role="status"><b>{total}</b> {total === 1 ? "result" : "results"} for “{q}”. Each group shows its first few matches.</p>
              <nav className="search-jump" aria-label="Jump to a group">{groups.filter(g => g.hits.length > 0).map(g => { const Icon = iconFor(g.label); return <a key={g.label} href={`#sr-${g.label.replace(/\s+/g, "-")}`}><Icon aria-hidden="true" />{g.label}<b>{g.hits.length}</b></a>; })}</nav>
              <div className="card-grid">{groups.map(g => { const Icon = iconFor(g.label); return (
                <section className="panel search-group" key={g.label} aria-labelledby={`sr-${g.label.replace(/\s+/g, "-")}`}>
                  <div className="panel-head"><h2 id={`sr-${g.label.replace(/\s+/g, "-")}`}><span className="head-icon"><Icon aria-hidden="true" /></span>{g.label}<b className="count">{g.hits.length}</b></h2></div>
                  <ul className="search-hits">{g.hits.map((h, i) => (
                    <li key={i}>
                      {h.external ? <a href={h.href} target="_blank" rel="noreferrer"><span><Marked text={h.title} q={q} /></span><ArrowUpRight aria-hidden="true" /></a> : <Link href={h.href}><span><Marked text={h.title} q={q} /></span><ChevronRight aria-hidden="true" /></Link>}
                      {h.detail && <span>{h.detail}</span>}
                    </li>
                  ))}</ul>
                </section>
              ); })}</div>
            </>}
    </div>
  );
}
