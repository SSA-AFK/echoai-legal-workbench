import { protect } from "@/lib/auth/guard";
import { extname } from "node:path";
import { getDb, transaction } from "@/lib/db/client";
import { HttpError, readJson, requireKnowledgeMaintainer, respond } from "@/lib/http";
import { documentInput, libraryName, libraryVisibilityInput, listKnowledge, updateLibraryVisibility, writeDocument } from "@/lib/domain/knowledge";
import { extractDocument } from "@/lib/documents/parser";
import { searchKnowledge } from "@/lib/ai/retrieval";
import { audit, id, now } from "@/lib/db/store";

function handleGET(request: Request): Response {
  const query = new URL(request.url).searchParams.get("q");
  return Response.json(query === null ? listKnowledge() : { chunks: searchKnowledge(query) });
}

function handlePOST(request: Request): Promise<Response> {
  return respond(async () => {
    requireKnowledgeMaintainer(request);
    const multipart = request.headers.get("content-type")?.startsWith("multipart/form-data");
    let input;
    if (multipart) {
      const form = await request.formData().catch(() => { throw new HttpError(400, "上传表单无法读取"); });
      const file = form.get("file");
      if (!(file instanceof File)) throw new HttpError(400, "请上传知识库文档");
      input = documentInput.parse({
        kbId: form.get("kbId"), title: form.get("title") ?? file.name, category: form.get("category") ?? undefined,
        content: await extractDocument(file), fileType: extname(file.name).slice(1),
      });
    } else input = await readJson(request, documentInput);
    return transaction(getDb(), () => {
      const document = { ...input, id: id(), kbName: libraryName(input.kbId), updatedAt: now() };
      writeDocument(document);
      audit(null, "admin_kb_created", { documentId: document.id, kbId: document.kbId });
      return Response.json({ document }, { status: 201 });
    });
  });
}

function handlePATCH(request: Request): Promise<Response> {
  return respond(async () => {
    requireKnowledgeMaintainer(request);
    const input = await readJson(request, libraryVisibilityInput);
    return transaction(getDb(), () => {
      const library = updateLibraryVisibility(input.kbId, input.visibleRoles);
      audit(null, "kb_visibility_updated", { kbId: library.id, visibleRoles: library.visibleRoles });
      return Response.json({ library });
    });
  });
}

export const GET = protect("account", handleGET);

export const POST = protect("account", handlePOST);

export const PATCH = protect("account", handlePATCH);
