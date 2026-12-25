import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { RouteContext } from "@/lib/http";

// Serve the pinned browser distribution locally, including the engine loaded by SuperDoc.
const assets = new Map([
  ["superdoc.min.js", "superdoc"],
  ["superdoc.min.css", "superdoc"],
  ["docx-engine.es.js", "@superdoc/docx-engine"],
  ["style.css", "@superdoc/docx-engine"],
]);

export async function GET(_request: Request, context: RouteContext<{asset: string}>) {
  const { asset } = await context.params;
  const pkg = assets.get(asset);
  if (!pkg) return new Response(null, { status: 404 });
  const bytes = await readFile(join(process.cwd(), "node_modules", pkg, "dist-cdn", asset));
  return new Response(new Uint8Array(bytes), { headers: {
    "Content-Type": asset.endsWith(".css") ? "text/css" : "text/javascript",
    "Cache-Control": "public, max-age=86400",
  } });
}
