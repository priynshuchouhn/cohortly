import { connectDb } from "./db";
import { Module, Practice } from "./models";
import type { SessionUser } from "./auth";
import { audit } from "./audit";
import { requireCourse } from "./courses";
import { materialSchema, moduleSchema, practiceSchema, youtubeId } from "./validation";

export type BulkKind = "daily" | "modules" | "curriculum";
type Raw = Record<string, string>;
type Line = { row: number; cells: string[]; error?: string; note?: string };
type Issue = { message: string };

const COLUMNS: Record<BulkKind, string[]> = { daily: ["Title", "Difficulty", "Link"], modules: ["Position", "Name", "Status"], curriculum: ["Module", "Type", "Title"] };
const DIFFICULTY = ["EASY", "MEDIUM", "HARD"];
const MATERIAL: Record<string, "NOTE" | "VIDEO" | "PRACTICE"> = { note: "NOTE", notes: "NOTE", video: "VIDEO", youtube: "VIDEO", practice: "PRACTICE", question: "PRACTICE", problem: "PRACTICE" };

/** Reads a cell by any of its accepted header names, ignoring case and spacing. */
function reader(raw: Raw) {
  const cells = new Map(Object.entries(raw).map(([k, v]) => [k.trim().toLowerCase().replace(/[\s_-]+/g, ""), String(v ?? "").trim()]));
  return (...names: string[]) => names.map(n => cells.get(n)).find(Boolean) ?? "";
}
const list = (text: string) => text.split(/[|\n]/).map(s => s.trim()).filter(Boolean);
const problems = (issues: Issue[]) => [...new Set(issues.map(i => i.message))].join("; ");
const key = (s: string) => s.trim().toLowerCase();

/**
 * Validates every row of an uploaded file and, when asked to commit, writes the valid ones.
 * Without `commit` nothing is written, so the same call doubles as a preview.
 */
export async function bulkImport(user: SessionUser, kind: BulkKind, rows: Raw[], commit: boolean, courseId?: string) {
  await connectDb();
  const course = await requireCourse(user.institutionId, courseId);
  const scope = { institutionId: user.institutionId, courseId: course._id };
  const lines = kind === "daily" ? await daily(user, scope, rows, commit) : kind === "modules" ? await modules(user, scope, rows, commit) : await curriculum(user, scope, rows, commit);
  const valid = lines.filter(l => !l.error).length;
  if (commit && valid) {
    const what = { daily: "daily problems", modules: "modules", curriculum: "curriculum rows" }[kind];
    await audit(user, { action: `bulk.${kind}`, targetType: "Course", targetId: course._id, summary: `Imported ${valid} ${what} into "${course.name}" from a file` });
  }
  return { committed: commit, valid, invalid: lines.length - valid, columns: COLUMNS[kind], rows: lines };
}

type Scope = { institutionId: string; courseId: unknown };

async function daily(user: SessionUser, scope: Scope, rows: Raw[], commit: boolean): Promise<Line[]> {
  const taken = new Set<string>((await Practice.find(scope).select("title").lean()).map((p: { title: string }) => key(p.title)));
  const docs: Record<string, unknown>[] = [];
  const lines = rows.map((raw, i) => {
    const get = reader(raw);
    const difficulty = (get("difficulty", "level") || "EASY").toUpperCase();
    const input = { title: get("title", "problem", "name", "question"), url: get("url", "link"), difficulty };
    const line: Line = { row: i + 2, cells: [input.title, difficulty.toLowerCase(), input.url] };
    if (!DIFFICULTY.includes(difficulty)) return { ...line, error: "Difficulty must be easy, medium or hard" };
    const parsed = practiceSchema.safeParse(input);
    if (!parsed.success) return { ...line, error: problems(parsed.error.issues) };
    if (taken.has(key(parsed.data.title))) return { ...line, error: "Already in the daily pool" };
    taken.add(key(parsed.data.title));
    docs.push({ ...scope, title: parsed.data.title, url: parsed.data.url || undefined, difficulty: parsed.data.difficulty, tags: list(get("tags", "topics").replaceAll(",", "|")).slice(0, 5), createdBy: user.id });
    return line;
  });
  // Inserted one after another so the pool keeps the order of the file: the daily problem is drawn in that order.
  if (commit) for (const doc of docs) await Practice.create(doc);
  return lines;
}

type ModuleDoc = { name: string; order: number; notes: { title: string }[]; videos: { title: string }[]; practice: { title: string }[]; save(): Promise<unknown> };

async function modules(user: SessionUser, scope: Scope, rows: Raw[], commit: boolean): Promise<Line[]> {
  const existing: { name: string; order: number }[] = await Module.find(scope).select("name order").lean();
  const names = new Set(existing.map(m => key(m.name)));
  const orders = new Set(existing.map(m => m.order));
  const drafts = rows.map((raw, i) => {
    const get = reader(raw);
    const order = get("order", "position", "no", "number");
    const status = (get("status") || "PUBLISHED").toUpperCase();
    return { row: i + 2, order, status, name: get("name", "module", "title"), description: get("description", "about"), objectives: list(get("objectives", "outcomes")), minimum: get("minimum", "minimumverified", "minimumsolved") };
  });
  // Positions written in the file are reserved first, so rows without one are numbered around them.
  for (const d of drafts) if (/^\d+$/.test(d.order) && !orders.has(Number(d.order))) orders.add(Number(d.order));
  const claimed = new Set(existing.map(m => m.order));
  let next = 1;
  const docs: Record<string, unknown>[] = [];
  const lines = drafts.map(d => {
    const line: Line = { row: d.row, cells: [d.order, d.name, d.status.toLowerCase()] };
    if (d.order && !/^\d+$/.test(d.order)) return { ...line, error: "Position must be a whole number" };
    if (d.minimum && !/^\d+$/.test(d.minimum)) return { ...line, error: "Minimum must be a whole number" };
    if (!["DRAFT", "PUBLISHED"].includes(d.status)) return { ...line, error: "Status must be draft or published" };
    let order = Number(d.order);
    if (d.order && claimed.has(order)) return { ...line, error: `Position ${order} is already used` };
    if (!d.order) { while (orders.has(next) || claimed.has(next)) next++; order = next; }
    const parsed = moduleSchema.safeParse({ name: d.name, description: d.description || undefined, objectives: d.objectives.length ? d.objectives : undefined, order, minimumVerified: d.minimum ? Number(d.minimum) : 3, status: d.status });
    if (!parsed.success) return { ...line, error: problems(parsed.error.issues) };
    if (names.has(key(parsed.data.name))) return { ...line, error: "A module with this name already exists" };
    names.add(key(parsed.data.name));
    claimed.add(order);
    docs.push({ ...parsed.data, ...scope });
    return { ...line, cells: [String(order), parsed.data.name, d.status.toLowerCase()] };
  });
  if (commit) for (const doc of docs) await Module.create(doc);
  return lines;
}

/** One file for a whole course: each row names a module and, optionally, one note, video or practice question to put in it. */
async function curriculum(user: SessionUser, scope: Scope, rows: Raw[], commit: boolean): Promise<Line[]> {
  const existing: ModuleDoc[] = await Module.find(scope).sort({ order: 1 });
  const known = new Map<string, { doc?: ModuleDoc; name: string; description?: string; have: Set<string>; items: Record<string, unknown>[][] }>();
  for (const m of existing) known.set(key(m.name), { doc: m, name: m.name, have: new Set([...m.notes.map(n => `NOTE:${key(n.title)}`), ...m.videos.map(v => `VIDEO:${key(v.title)}`), ...m.practice.map(p => `PRACTICE:${key(p.title)}`)]), items: [[], [], []] });
  const fresh: string[] = [];
  const lines = rows.map((raw, i) => {
    const get = reader(raw);
    const name = get("module", "modulename");
    const typeText = get("type", "kind").toLowerCase();
    const title = get("title", "name");
    const line: Line = { row: i + 2, cells: [name, typeText || "module", title] };
    if (name.length < 2) return { ...line, error: "Module name is missing" };
    const moduleRow = !typeText || typeText === "module";
    const type = MATERIAL[typeText];
    if (!moduleRow && !type) return { ...line, error: "Type must be module, note, video or practice" };
    let input;
    if (type) {
      const difficulty = (get("difficulty", "level") || "EASY").toUpperCase();
      if (type === "PRACTICE" && !DIFFICULTY.includes(difficulty)) return { ...line, error: "Difficulty must be easy, medium or hard" };
      if (type === "NOTE" && !get("url", "link")) return { ...line, error: "A note needs a link" };
      const parsed = materialSchema.safeParse({ type, title, url: get("url", "link") || undefined, difficulty });
      if (!parsed.success) return { ...line, error: problems(parsed.error.issues) };
      input = parsed.data;
    }
    let entry = known.get(key(name));
    const created = !entry;
    if (!entry) { entry = { name, have: new Set(), items: [[], [], []] }; known.set(key(name), entry); fresh.push(key(name)); }
    if (moduleRow) {
      if (entry.doc) return { ...line, error: "This module already exists" };
      if (!created && entry.description !== undefined) return { ...line, error: "This module is described more than once in the file" };
      entry.description = get("description", "about");
      return { ...line, note: "New module" };
    }
    const id = `${input!.type}:${key(input!.title)}`;
    if (entry.have.has(id)) return { ...line, error: "Already in this module" };
    entry.have.add(id);
    if (input!.type === "NOTE") entry.items[0].push({ title: input!.title, url: input!.url, kind: "LINK", addedBy: user.id });
    else if (input!.type === "VIDEO") entry.items[1].push({ title: input!.title, youtubeId: youtubeId(input!.url), addedBy: user.id });
    else entry.items[2].push({ title: input!.title, url: input!.url, difficulty: input!.difficulty });
    return created ? { ...line, note: "Ready, in a new module" } : line;
  });
  if (commit) {
    let order = existing.reduce((max, m) => Math.max(max, m.order), 0);
    for (const k of fresh) {
      const entry = known.get(k)!;
      entry.doc = await Module.create({ ...scope, name: entry.name, description: entry.description || undefined, order: ++order, minimumVerified: 3 }) as ModuleDoc;
    }
    for (const entry of known.values()) {
      if (!entry.doc || !entry.items.some(group => group.length)) continue;
      (entry.doc.notes as unknown[]).push(...entry.items[0]);
      (entry.doc.videos as unknown[]).push(...entry.items[1]);
      (entry.doc.practice as unknown[]).push(...entry.items[2]);
      await entry.doc.save();
    }
  }
  return lines;
}
