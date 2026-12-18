import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { route } from "@/lib/http";
import { sendMessage, threads } from "@/lib/messages";
import { createLimiter } from "@/lib/rate-limit";
import { messageSchema } from "@/lib/validation";

// Generous for a real conversation, tight enough to stop a script.
const limiter = createLimiter(40, 10 * 60_000);

export const GET = route(async req => NextResponse.json(await threads(await requireUser(req))));

export const POST = route(async req => {
  const user = await requireUser(req);
  const input = messageSchema.parse(await req.json());
  limiter.check(`msg:${user.id}`);
  limiter.fail(`msg:${user.id}`);
  return NextResponse.json(await sendMessage(user, input.to, input.body), { status: 201 });
});
