import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { User } from "@/lib/models";
import { personSchema } from "@/lib/validation";
import { route } from "@/lib/http";
import { hashPassword, peopleScope, requireCohort, temporaryPassword } from "@/lib/services";

export const GET = route(async req => {
  const user = await requireUser(req);
  await connectDb();
  return NextResponse.json(await User.find(await peopleScope(user)).select("-passwordHash").sort({ name: 1 }).lean());
});

export const POST = route(async req => {
  const actor = await requireUser(req, ["ADMIN"]);
  const input = personSchema.parse(await req.json());
  if (input.cohortId) await requireCohort(actor.institutionId, input.cohortId);
  await connectDb();
  const password = temporaryPassword();
  const user = await User.create({
    ...input,
    institutionId: actor.institutionId,
    passwordHash: await hashPassword(password),
    mustChangePassword: true,
    status: "ACTIVE",
    enrollmentDate: input.role === "STUDENT" ? new Date() : undefined,
  });
  // Shown once. It is unique to this account and must be replaced at first sign-in.
  return NextResponse.json({ id: user._id, temporaryPassword: password }, { status: 201 });
});
