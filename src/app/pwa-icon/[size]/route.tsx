import { ImageResponse } from "next/og";

const SIZES = new Set([180, 192, 512]);

/** The app icon, drawn at the sizes the manifest and iOS ask for. */
export async function GET(_req: Request, ctx: { params: Promise<{ size: string }> }) {
  const size = Number((await ctx.params).size);
  if (!SIZES.has(size)) return new Response("Not found", { status: 404 });
  const response = new ImageResponse(
    (
      // Full-bleed background with the mark inside the maskable safe area.
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#0f766e" }}>
        <svg width={size * 0.72} height={size * 0.72} viewBox="96 96 320 320">
          <path d="M333.1 164.1A120 120 0 1 0 333.1 347.9" fill="none" stroke="#ffffff" strokeWidth="56" strokeLinecap="round" />
          <circle cx="372" cy="256" r="32" fill="#99f6e4" />
        </svg>
      </div>
    ),
    { width: size, height: size }
  );
  response.headers.set("cache-control", "public, max-age=86400");
  return response;
}
