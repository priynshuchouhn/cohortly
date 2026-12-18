import Link from "next/link";
import { PAGE_SIZE, withPage } from "@/lib/listing";

type Params = Record<string, string | string[] | undefined>;

/** "Showing 26–50 of 112" with previous and next links that keep the current filters. */
export function Pager({ path, params, page, total, noun }: { path: string; params: Params; page: number; total: number; noun: string }) {
  if (total === 0) return null;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const first = (page - 1) * PAGE_SIZE + 1, last = Math.min(total, page * PAGE_SIZE);
  return (
    <nav className="pager" aria-label="Pages">
      <span>{first > total ? `No ${noun} on this page` : `Showing ${first}–${last} of ${total} ${noun}`}</span>
      {pages > 1 && (
        <span className="actions">
          <Link className="button secondary small" aria-disabled={page <= 1} href={`${path}${withPage(params, page - 1)}`}>Previous</Link>
          <span>Page {page} of {pages}</span>
          <Link className="button secondary small" aria-disabled={page >= pages} href={`${path}${withPage(params, page + 1)}`}>Next</Link>
        </span>
      )}
    </nav>
  );
}

/** A plain GET form: choosing filters reloads the page with them in the address, so results can be bookmarked. */
export function Filters({ path, children, active }: { path: string; children: React.ReactNode; active: boolean }) {
  return (
    <form className="filters" action={path} method="get" role="search">
      {children}
      <button className="button secondary" type="submit">Apply</button>
      {active && <Link className="link" href={path}>Clear</Link>}
    </form>
  );
}
