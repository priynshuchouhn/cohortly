import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Submission } from "@/lib/models";
import { submissionSchema } from "@/lib/validation";
import { route } from "@/lib/http";
import { createSubmission, submissionScope } from "@/lib/services";

export const GET = route(async req => {
  const user = await requireUser(req);
  await connectDb();
  const query = Submission.find(await submissionScope(user)).populate("studentId", "name email").populate("assignmentId", "title").sort({ updatedAt: -1 });
  // Similarity signals are for reviewers only.
  if (user.role === "STUDENT") query.select("-similarityFlags");
  return NextResponse.json(await query.lean());
});

export const POST = route(async req => {
  const user = await requireUser(req, ["STUDENT"]);
  const input = submissionSchema.parse(await req.json());
  const item = (await createSubmission(user, input)).toObject();
  delete item.similarityFlags;
  return NextResponse.json(item, { status: 201 });
});
