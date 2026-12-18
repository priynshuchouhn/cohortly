import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { route } from "@/lib/http";
import { search } from "@/lib/search";

export const GET = route(async req => NextResponse.json(await search(await requireUser(req), new URL(req.url).searchParams.get("q") ?? "")));
