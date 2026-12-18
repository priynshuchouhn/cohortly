import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { route } from "@/lib/http";
import { importPeople } from "@/lib/manage";
import { importSchema } from "@/lib/validation";

/** Without `commit`, returns a preview of what would happen to each row and writes nothing. */
export const POST = route(async req => {
  const user = await requireUser(req, ["ADMIN"]);
  const { rows, commit } = importSchema.parse(await req.json());
  return NextResponse.json(await importPeople(user, rows, Boolean(commit)), { status: commit ? 201 : 200 });
});
