import { NextResponse } from "next/server";
import { sendInvite } from "@/lib/mail";
import { getSettings } from "@/lib/settings";
import { requireUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { User } from "@/lib/models";
import { personSchema } from "@/lib/validation";
import { route } from "@/lib/http";
import { audit } from "@/lib/audit";
import { pageOf, peopleFilter } from "@/lib/listing";
import { hashPassword, peopleScope, requireCohort, temporaryPassword } from "@/lib/services";

export const GET = route(async req => {
  const user = await requireUser(req);
  await connectDb();
  const params = req.nextUrl.searchParams;
  const query = { $and: [await peopleScope(user), peopleFilter(params)] };
  // Everything is returned unless a page is asked for; the total is always in X-Total-Count.
  const find = User.find(query).select("-passwordHash").sort({ name: 1 });
  if (params.has("page")) { const { skip, limit } = pageOf(params); find.skip(skip).limit(limit); }
  const [items, total] = await Promise.all([find.lean(), User.countDocuments(query)]);
  return NextResponse.json(items, { headers: { "x-total-count": String(total) } });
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
  await audit(actor, { action: "person.create", targetType: "User", targetId: user._id, summary: `Created a ${input.role.toLowerCase()} account for ${input.name}` });
  // They also get an emailed link to choose their own password, when a mail server is set up.
  const invited = await sendInvite(user, (await getSettings(actor.institutionId)).name);
  return NextResponse.json({ id: user._id, temporaryPassword: password, invited }, { status: 201 });
});
