import { NextResponse } from "next/server";
import { revokeApiKey } from "@/lib/api-keys";
import { requireUser } from "@/lib/auth";
import { route, routeId, type IdContext } from "@/lib/http";

export const DELETE = route<IdContext>(async (req, ctx) => NextResponse.json(await revokeApiKey(await requireUser(req, ["ADMIN"]), await routeId(ctx))));
