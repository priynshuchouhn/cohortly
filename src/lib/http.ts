import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";

/** An error whose message is safe to show to the caller. */
export class HttpError extends Error {
  constructor(public status: number, message: string, public headers?: Record<string, string>) {
    super(message);
  }
}

export const unauthenticated = () => new HttpError(401, "Sign in to continue");
export const forbidden = () => new HttpError(403, "You do not have permission to perform this action");
export const notFound = (what: string) => new HttpError(404, `${what} not found`);

export function apiError(error: unknown) {
  if (error instanceof HttpError) {
    return NextResponse.json({ error: error.message }, { status: error.status, headers: error.headers });
  }
  if (error instanceof ZodError) {
    return NextResponse.json({ error: "Validation failed", fields: error.flatten().fieldErrors }, { status: 400 });
  }
  if (error instanceof SyntaxError) {
    return NextResponse.json({ error: "Request body must be valid JSON" }, { status: 400 });
  }
  const e = error as { code?: number; name?: string };
  if (e?.code === 11000) {
    return NextResponse.json({ error: "A record with these details already exists" }, { status: 409 });
  }
  if (e?.name === "CastError" || e?.name === "ValidationError") {
    return NextResponse.json({ error: "The request contains invalid values" }, { status: 400 });
  }
  // Internal details stay in the server log.
  console.error(error);
  return NextResponse.json({ error: "Unexpected server error" }, { status: 500 });
}

/** Wraps a route handler so every thrown error becomes a well-formed JSON response. */
export function route<C = unknown>(handler: (req: NextRequest, ctx: C) => Promise<Response>) {
  return async (req: NextRequest, ctx: C) => {
    try {
      return await handler(req, ctx);
    } catch (error) {
      return apiError(error);
    }
  };
}

/** Context for routes with a single `[id]` segment. */
export type IdContext = { params: Promise<{ id: string }> };
export async function routeId(ctx: IdContext) {
  const { id } = await ctx.params;
  if (!/^[a-f\d]{24}$/i.test(id)) throw new HttpError(404, "Not found");
  return id;
}
