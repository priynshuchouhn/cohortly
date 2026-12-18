import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { User } from "@/lib/models";
import { route } from "@/lib/http";

/** An optional text field; null or blank clears it. */
const text = (max: number) => z.string().trim().max(max).nullable().optional();
const link = (host: string) => z.string().trim().max(200).nullable().optional()
  .refine(v => !v || new RegExp(`^https://([a-z0-9-]+\\.)?${host}/`, "i").test(v), `Use a full https://${host}/… link`);

const schema = z.object({
  emailNotifications: z.boolean().optional(),
  emailReminders: z.boolean().optional(),
  name: z.string().trim().min(2, "Enter your full name").max(80).optional(),
  bio: text(300), phone: text(20).refine(v => !v || /^[+\d][\d\s-]{6,}$/.test(v), "Enter a valid phone number"),
  leetcodeUsername: text(40).refine(v => !v || /^[\w-]+$/.test(v), "Only the username, not the full link"),
  github: link("github\\.com"), linkedin: link("linkedin\\.com"),
  // Any video service (Meet, Zoom, Teams), as long as it is a secure link.
  meetLink: z.string().trim().max(300).nullable().optional().refine(v => !v || /^https:\/\/[^\s/]+\.[^\s/]+(\/\S*)?$/i.test(v), "Paste the full link, starting with https://"),
});

/** A person's own preferences and profile. Email, role and cohort are managed by staff. */
export const PATCH = route(async req => {
  const user = await requireUser(req);
  const input = schema.parse(await req.json());
  // Only people who run office hours have a meeting room.
  if (user.role === "STUDENT") delete input.meetLink;
  await connectDb();
  const set = Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined).map(([k, v]) => [k, v ?? ""]));
  await User.updateOne({ _id: user.id }, set);
  return NextResponse.json(set);
});
