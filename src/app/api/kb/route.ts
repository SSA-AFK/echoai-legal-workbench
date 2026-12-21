import { extname } from "node:path";
import { getDb, transaction } from "@/lib/db";
import { HttpError, readJson, requireAdmin, respond } from "@/lib/http";
import { documentInput, libraryName, listKnowledge, writeDocument } from "@/lib/knowledge";
import { extractDocument } from "@/lib/parser";
import { searchKnowledge } from "@/lib/retrieval";
import { audit, id, now } from "@/lib/store";

export function GET(request: Request): Response {
  const query = new URL(request.url).searchParams.get("q");
  return Response.json(query === null ? listKnowledge() : { chunks: searchKnowledge(query) });
}

export function POST(request: Request): Promise<Response> {
  return respond(async () => {
    requireAdmin(request);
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
