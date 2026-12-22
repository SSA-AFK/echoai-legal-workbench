import { protect } from "@/lib/auth/guard";
import { getDb, transaction } from "@/lib/db/client";
import { readJson, requireKnowledgeMaintainer, respond, type RouteContext } from "@/lib/http";
import { removeChunks } from "@/lib/ai/indexing";
import { documentById, documentInput, libraryName, writeDocument } from "@/lib/domain/knowledge";
import { audit, now } from "@/lib/db/store";

function handlePATCH(request: Request, context: RouteContext): Promise<Response> {
  return respond(async () => {
    requireKnowledgeMaintainer(request);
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

function handleDELETE(request: Request, context: RouteContext): Promise<Response> {
  return respond(async () => {
    requireKnowledgeMaintainer(request);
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

export const PATCH = protect("account", handlePATCH);

export const DELETE = protect("account", handleDELETE);
