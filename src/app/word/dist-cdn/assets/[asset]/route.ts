import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { RouteContext } from "@/lib/http";

export async function GET(_request: Request, context: RouteContext<{asset: string}>) {
  const { asset } = await context.params;
  if (!/^(docx-zip-worker|dom-worker-entry|review-index-worker-entry|woff2-decoder-worker-entry)-[\w-]+\.js$/.test(asset)) return new Response(null, { status: 404 });
  const bytes = await readFile(join(process.cwd(), "node_modules/@superdoc/docx-engine/dist-cdn/assets", asset));
  return new Response(new Uint8Array(bytes), { headers: { "Content-Type": "text/javascript" } });
}
