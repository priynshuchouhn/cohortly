export const PAGE_SIZE = 25;

/** Makes user-typed text safe to use inside a regular expression. */
export const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

type Params = Record<string, string | string[] | undefined> | URLSearchParams;
const read = (params: Params, key: string) => {
  const value = params instanceof URLSearchParams ? params.get(key) : params[key];
  return (Array.isArray(value) ? value[0] : value)?.trim() || undefined;
};

export function pageOf(params: Params) {
  const page = Math.max(1, Math.floor(Number(read(params, "page")) || 1));
  return { page, skip: (page - 1) * PAGE_SIZE, limit: PAGE_SIZE };
}

const ID = /^[a-f\d]{24}$/i;

/** Mongo conditions for the people list, from `q`, `role`, `status` and `cohort`. */
export function peopleFilter(params: Params) {
  const filter: Record<string, unknown> = {};
  const q = read(params, "q"), role = read(params, "role"), status = read(params, "status"), cohort = read(params, "cohort");
  if (q) { const rx = new RegExp(escapeRegex(q.slice(0, 80)), "i"); filter.$and = [{ $or: [{ name: rx }, { email: rx }] }]; }
  if (role && ["ADMIN", "INSTRUCTOR", "STUDENT"].includes(role)) filter.role = role;
  if (status && ["ACTIVE", "INACTIVE"].includes(status)) filter.status = status;
  if (cohort && ID.test(cohort)) filter.cohortId = cohort;
  return filter;
}

const WAITING = ["SUBMITTED", "AWAITING_PEER_REVIEW", "AWAITING_INSTRUCTOR_REVIEW", "RESUBMITTED"];
const STATUSES = [...WAITING, "APPROVED", "CHANGES_REQUESTED", "REJECTED"];

/** Mongo conditions for the submissions list, from `status`, `cohort`, `assignment`, `late` and `flagged`. */
export function submissionFilter(params: Params) {
  const filter: Record<string, unknown> = {};
  const status = read(params, "status"), cohort = read(params, "cohort"), assignment = read(params, "assignment");
  if (status === "waiting") filter.status = { $in: WAITING };
  else if (status && STATUSES.includes(status)) filter.status = status;
  if (cohort && ID.test(cohort)) filter.cohortId = cohort;
  if (assignment && ID.test(assignment)) filter.assignmentId = assignment;
  if (read(params, "late") === "1") filter.late = true;
  if (read(params, "flagged") === "1") filter["similarityFlags.0"] = { $exists: true };
  return filter;
}

/** Builds the query string for another page, keeping the current filters. */
export function withPage(params: Record<string, string | string[] | undefined>, page: number) {
  const next = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) { const v = Array.isArray(value) ? value[0] : value; if (v && key !== "page") next.set(key, v); }
  if (page > 1) next.set("page", String(page));
  const query = next.toString();
  return query ? `?${query}` : "";
}
