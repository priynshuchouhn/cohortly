import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Audit } from "@/lib/models";
import { route } from "@/lib/http";
import { escapeRegex, pageOf } from "@/lib/listing";

export const GET = route(async req => {
  const user = await requireUser(req, ["ADMIN"]);
  await connectDb();
  const params = req.nextUrl.searchParams;
  const query: Record<string, unknown> = { institutionId: user.institutionId };
  const action = params.get("action"), q = params.get("q");
  if (action) query.action = new RegExp(`^${escapeRegex(action.slice(0, 40))}`);
  if (q) query.$or = [{ summary: new RegExp(escapeRegex(q.slice(0, 80)), "i") }, { actorName: new RegExp(escapeRegex(q.slice(0, 80)), "i") }];
  const { skip, limit, page } = pageOf(params);
  const [items, total] = await Promise.all([Audit.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(), Audit.countDocuments(query)]);
  return NextResponse.json({ items, total, page });
});
