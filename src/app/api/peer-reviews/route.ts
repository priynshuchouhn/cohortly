import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { PeerReview } from "@/lib/models";
import { route } from "@/lib/http";

/** The reviews assigned to the signed-in student. */
export const GET = route(async req => {
  const user = await requireUser(req, ["STUDENT"]);
  await connectDb();
  return NextResponse.json(await PeerReview.find({ reviewerId: user.id }).populate("assignmentId", "title").sort({ status: -1, createdAt: -1 }).lean());
});
