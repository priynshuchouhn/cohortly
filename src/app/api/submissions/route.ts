import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Submission } from "@/lib/models";
import { submissionSchema } from "@/lib/validation";
import { route } from "@/lib/http";
import { pageOf, submissionFilter } from "@/lib/listing";
import { createSubmission, submissionScope } from "@/lib/services";

export const GET = route(async req => {
  const user = await requireUser(req);
  await connectDb();
  const params = req.nextUrl.searchParams;
  const conditions = { $and: [await submissionScope(user), submissionFilter(params)] };
  const query = Submission.find(conditions).populate("studentId", "name email").populate("assignmentId", "title").sort({ updatedAt: -1 });
  if (params.has("page")) { const { skip, limit } = pageOf(params); query.skip(skip).limit(limit); }
  // Similarity signals are for reviewers only.
  if (user.role === "STUDENT") query.select("-similarityFlags");
  const [items, total] = await Promise.all([query.lean(), Submission.countDocuments(conditions)]);
  return NextResponse.json(items, { headers: { "x-total-count": String(total) } });
});

export const POST = route(async req => {
  const user = await requireUser(req, ["STUDENT"]);
  const input = submissionSchema.parse(await req.json());
  const item = (await createSubmission(user, input)).toObject();
  delete item.similarityFlags;
  return NextResponse.json(item, { status: 201 });
});
