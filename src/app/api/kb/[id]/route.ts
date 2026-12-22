import { getDb, transaction } from "@/lib/db/client";
import { readJson, requireAdmin, respond, type RouteContext } from "@/lib/http";
import { removeChunks } from "@/lib/ai/indexing";
import { documentById, documentInput, libraryName, writeDocument } from "@/lib/domain/knowledge";
import { audit, now } from "@/lib/db/store";

export function PATCH(request: Request, context: RouteContext): Promise<Response> {
  return respond(async () => {
    requireAdmin(request);
    const { id } = await context.params;
    const input = await readJson(request, documentInput.partial());
    return transaction(getDb(), () => {
      const original = documentById(id);
      const document = { ...original, ...input, kbName: libraryName(input.kbId ?? original.kbId), updatedAt: now() };
      writeDocument(document);
      audit(null, "admin_kb_updated", { documentId: id, kbId: document.kbId });
      return Response.json({ document });
    });
  });
}

export function DELETE(request: Request, context: RouteContext): Promise<Response> {
  return respond(async () => {
    requireAdmin(request);
    const { id } = await context.params;
    return transaction(getDb(), () => {
      const document = documentById(id);
      removeChunks(getDb(), id);
      getDb().prepare("DELETE FROM kb_documents WHERE id = ?").run(id);
      audit(null, "admin_kb_deleted", { documentId: id, kbId: document.kbId });
      return new Response(null, { status: 204 });
    });
  });
}
