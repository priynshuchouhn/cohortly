import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { User } from "@/lib/models";
import { route } from "@/lib/http";

const schema = z.object({ emailNotifications: z.boolean() });

/** A person's own preferences. */
export const PATCH = route(async req => {
  const user = await requireUser(req);
  const input = schema.parse(await req.json());
  await connectDb();
  await User.updateOne({ _id: user.id }, input);
  return NextResponse.json(input);
});
