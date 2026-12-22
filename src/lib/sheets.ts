import { z } from "zod";
import { Types } from "mongoose";
import { audit } from "./audit";
import { connectDb } from "./db";
import { HttpError, forbidden, notFound } from "./http";
import { Sheet, SheetDone, User } from "./models";
import type { SessionUser } from "./auth";
import { PRESETS, PRESET_KEYS, presetProblems, type PresetKey } from "./sheet-presets";

export type Level = "EASY" | "MEDIUM" | "HARD";
export type SheetProblem = { id: string; title: string; url?: string; topic?: string; difficulty: Level; done?: boolean; solvedBy?: number };
export type SheetCard = { id: string; title: string; tag?: string; description?: string; status: "DRAFT" | "PUBLISHED"; total: number; easy: number; medium: number; hard: number; done: number; started: number };

const text = (max: number) => z.string().trim().max(max).nullable().optional();
export const sheetSchema = z.object({
  title: z.string().trim().min(2, "Give the sheet a title").max(80),
  tag: text(30), description: text(300),
  status: z.enum(["DRAFT", "PUBLISHED"]).default("PUBLISHED"),
  problems: z.string().max(40_000).optional(),
});
export const sheetPatchSchema = z.object({
  title: z.string().trim().min(2).max(80).optional(),
  tag: text(30), description: text(300),
  status: z.enum(["DRAFT", "PUBLISHED"]).optional(),
  problems: z.string().max(40_000).optional(),
  removeProblem: z.string().regex(/^[a-f\d]{24}$/i).optional(),
});

const MAX_PROBLEMS = 300;
const LEVELS: Record<string, Level> = { easy: "EASY", e: "EASY", medium: "MEDIUM", med: "MEDIUM", m: "MEDIUM", hard: "HARD", h: "HARD" };
const isUrl = (v: string) => /^https?:\/\/\S+$/i.test(v);
/** "two-sum" from a LeetCode-style link becomes "Two Sum". */
function titleFromUrl(url: string) {
  const slug = url.replace(/[?#].*$/, "").split("/").filter(Boolean).filter(p => !/^(description|problems?|practice|https?:)$/i.test(p)).pop() ?? "";
  return slug.replace(/[-_]+/g, " ").replace(/\b\w/g, c => c.toUpperCase()).slice(0, 120);
}

/**
 * Reads pasted lines into problems. Each line is "Title | link | difficulty" in any order,
 * separated by | or a tab or a comma; a bare link is enough. Lines that make no sense are skipped.
 */
export function parseProblems(input: string): { problems: { title: string; url?: string; difficulty: Level }[]; skipped: number } {
  const problems: { title: string; url?: string; difficulty: Level }[] = [];
  let skipped = 0;
  for (const raw of input.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const parts = line.split(/\s*[|\t]\s*|\s*,\s*(?=https?:|easy\b|medium\b|hard\b)/i).map(p => p.trim()).filter(Boolean);
    const url = parts.find(isUrl);
    const level = parts.map(p => LEVELS[p.toLowerCase()]).find(Boolean);
    const title = (parts.find(p => !isUrl(p) && !LEVELS[p.toLowerCase()]) ?? (url ? titleFromUrl(url) : "")).replace(/^\d+[.)]\s*/, "").slice(0, 120);
    if (title.length < 2) { skipped += 1; continue; }
    problems.push({ title, url, difficulty: level ?? "MEDIUM" });
  }
  return { problems, skipped };
}

const staff = (user: SessionUser) => user.role !== "STUDENT";
type Doc = { _id: unknown; title: string; tag?: string; description?: string; status: "DRAFT" | "PUBLISHED"; problems: { _id: unknown; title: string; url?: string; topic?: string; difficulty?: Level }[] };

/** Sheets this person can open, newest first: students see published ones with their own progress. */
export async function listSheets(user: SessionUser): Promise<SheetCard[]> {
  await connectDb();
  const sheets = await Sheet.find({ institutionId: user.institutionId, ...(staff(user) ? {} : { status: "PUBLISHED" }) }).sort({ createdAt: -1 }).limit(200).lean() as Doc[];
  const ids = sheets.map(s => s._id);
  const ticks: { sheetId: unknown; userId: unknown; problemId: unknown }[] = await SheetDone.find(staff(user) ? { sheetId: { $in: ids } } : { sheetId: { $in: ids }, userId: user.id }).select("sheetId userId problemId").lean();
  return sheets.map(s => {
    const live = new Set(s.problems.map(p => String(p._id)));
    const mine = ticks.filter(t => String(t.sheetId) === String(s._id) && live.has(String(t.problemId)));
    const count = (level: Level) => s.problems.filter(p => (p.difficulty ?? "MEDIUM") === level).length;
    return {
      id: String(s._id), title: s.title, tag: s.tag || undefined, description: s.description || undefined, status: s.status,
      total: s.problems.length, easy: count("EASY"), medium: count("MEDIUM"), hard: count("HARD"),
      done: staff(user) ? 0 : mine.length, started: staff(user) ? new Set(mine.map(t => String(t.userId))).size : 0,
    };
  });
}

/** One sheet with its problems. A student gets their own ticks; staff get how many students solved each. */
export async function getSheet(user: SessionUser, id: string) {
  if (!Types.ObjectId.isValid(id)) throw notFound("Sheet");
  await connectDb();
  const sheet = await Sheet.findOne({ _id: id, institutionId: user.institutionId, ...(staff(user) ? {} : { status: "PUBLISHED" }) }).lean() as Doc | null;
  if (!sheet) throw notFound("Sheet");
  const ticks: { userId: unknown; problemId: unknown }[] = await SheetDone.find(staff(user) ? { sheetId: id } : { sheetId: id, userId: user.id }).select("userId problemId").lean();
  const by = new Map<string, number>();
  for (const t of ticks) by.set(String(t.problemId), (by.get(String(t.problemId)) ?? 0) + 1);
  const problems: SheetProblem[] = sheet.problems.map(p => ({ id: String(p._id), title: p.title, url: p.url || undefined, topic: p.topic || undefined, difficulty: p.difficulty ?? "MEDIUM", ...(staff(user) ? { solvedBy: by.get(String(p._id)) ?? 0 } : { done: by.has(String(p._id)) }) }));
  const students = staff(user) ? await User.countDocuments({ institutionId: user.institutionId, role: "STUDENT", status: "ACTIVE", cohortId: { $ne: null } }) : 0;
  return { id: String(sheet._id), title: sheet.title, tag: sheet.tag || undefined, description: sheet.description || undefined, status: sheet.status, problems, students, started: new Set(ticks.map(t => String(t.userId))).size };
}

export async function createSheet(user: SessionUser, input: z.infer<typeof sheetSchema>) {
  if (!staff(user)) throw forbidden();
  await connectDb();
  const { problems, skipped } = parseProblems(input.problems ?? "");
  if (problems.length > MAX_PROBLEMS) throw new HttpError(400, `A sheet can hold up to ${MAX_PROBLEMS} problems`);
  const sheet = await Sheet.create({ institutionId: user.institutionId, createdBy: user.id, title: input.title, tag: input.tag || undefined, description: input.description || undefined, status: input.status, problems });
  await audit(user, { action: "sheet.create", targetType: "Sheet", summary: `Created problem sheet "${input.title}" with ${problems.length} problems` });
  return { id: String(sheet._id), added: problems.length, skipped };
}

export const presetSchema = z.object({ preset: z.enum(PRESET_KEYS as [PresetKey, ...PresetKey[]]) });

/** Adds a ready-made sheet (Blind 75, NeetCode 150 or DSA Patterns) with its problems grouped by topic. */
export async function createPresetSheet(user: SessionUser, key: PresetKey) {
  if (!staff(user)) throw forbidden();
  await connectDb();
  const preset = PRESETS[key];
  if (await Sheet.exists({ institutionId: user.institutionId, title: preset.title })) throw new HttpError(409, `You already have a sheet called "${preset.title}"`);
  const problems = presetProblems(key);
  const sheet = await Sheet.create({ institutionId: user.institutionId, createdBy: user.id, ...preset, status: "PUBLISHED", problems });
  await audit(user, { action: "sheet.create", targetType: "Sheet", summary: `Added the ready-made sheet "${preset.title}" with ${problems.length} problems` });
  return { id: String(sheet._id), added: problems.length, skipped: 0 };
}

export async function updateSheet(user: SessionUser, id: string, input: z.infer<typeof sheetPatchSchema>) {
  if (!staff(user)) throw forbidden();
  await connectDb();
  const sheet = await Sheet.findOne({ _id: id, institutionId: user.institutionId });
  if (!sheet) throw notFound("Sheet");
  if (input.title !== undefined) sheet.title = input.title;
  if (input.tag !== undefined) sheet.tag = input.tag || undefined;
  if (input.description !== undefined) sheet.description = input.description || undefined;
  if (input.status !== undefined) sheet.status = input.status;
  let added = 0, skipped = 0;
  if (input.problems) {
    const parsed = parseProblems(input.problems);
    if (sheet.problems.length + parsed.problems.length > MAX_PROBLEMS) throw new HttpError(400, `A sheet can hold up to ${MAX_PROBLEMS} problems`);
    if (!parsed.problems.length) throw new HttpError(400, "No problems found in that text. Put one on each line.");
    sheet.problems.push(...parsed.problems);
    added = parsed.problems.length; skipped = parsed.skipped;
  }
  if (input.removeProblem) {
    sheet.problems.pull({ _id: input.removeProblem });
    await SheetDone.deleteMany({ sheetId: id, problemId: input.removeProblem });
  }
  await sheet.save();
  return { id, added, skipped };
}

export async function deleteSheet(user: SessionUser, id: string) {
  if (!staff(user)) throw forbidden();
  await connectDb();
  const sheet = await Sheet.findOneAndDelete({ _id: id, institutionId: user.institutionId });
  if (!sheet) throw notFound("Sheet");
  await SheetDone.deleteMany({ sheetId: id });
  await audit(user, { action: "sheet.delete", targetType: "Sheet", summary: `Deleted problem sheet "${sheet.title}"` });
  return { deleted: true };
}

/** A student ticks a problem as solved, or unticks it. It is their own record and affects no marks. */
export async function tickSheet(user: SessionUser, id: string, problemId: string, done: boolean) {
  if (user.role !== "STUDENT") throw forbidden();
  await connectDb();
  const sheet = await Sheet.exists({ _id: id, institutionId: user.institutionId, status: "PUBLISHED", "problems._id": problemId });
  if (!sheet) throw notFound("Problem");
  if (done) await SheetDone.updateOne({ userId: user.id, sheetId: id, problemId }, { $setOnInsert: { institutionId: user.institutionId } }, { upsert: true });
  else await SheetDone.deleteOne({ userId: user.id, sheetId: id, problemId });
  return { done };
}
