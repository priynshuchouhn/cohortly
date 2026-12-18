import Link from "next/link";

/** Links that switch a page between cohorts using the `cohort` query parameter. */
export function CohortChips({ base, cohorts, selected }: { base: string; cohorts: { _id: unknown; name: string }[]; selected?: string }) {
  if (cohorts.length < 2) return null;
  return (
    <nav className="chips" aria-label="Cohort">
      {cohorts.map(c => <Link key={String(c._id)} href={`${base}?cohort=${c._id}`} className={String(c._id) === selected ? "active" : undefined}>{c.name}</Link>)}
    </nav>
  );
}

/** The cohorts a user may look at, and which one the page should show. */
export function pickCohort<T extends { _id: unknown }>(cohorts: T[], requested?: string) {
  return cohorts.find(c => String(c._id) === requested) ?? cohorts[0];
}
