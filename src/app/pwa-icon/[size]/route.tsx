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
        <div style={{ width: "58%", height: "58%", display: "flex", alignItems: "center", justifyContent: "center", borderRadius: size * 0.13, background: "#ffffff", color: "#0b4f4a", fontSize: size * 0.38, fontWeight: 700 }}>C</div>
      </div>
    ),
    { width: size, height: size }
  );
  response.headers.set("cache-control", "public, max-age=86400");
  return response;
}
