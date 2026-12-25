import { protect } from "@/lib/auth/guard";
import { contractInput, createContract, listContractSummaries } from "@/lib/domain/contracts";
import { HttpError, nonempty, readJson, respond } from "@/lib/http";
import { extractDocument, parseClauses } from "@/lib/documents/parser";

export const runtime = "nodejs";

function handleGET(request: Request): Response {
  const query = new URL(request.url).searchParams;
  const status = query.get("status");
  const riskLevel = query.get("riskLevel");
  const contracts = listContractSummaries({ status, riskLevel });
  return Response.json({ contracts });
}

function handlePOST(request: Request): Promise<Response> {
  return respond(async () => {
    if (request.headers.get("content-type")?.startsWith("multipart/form-data")) {
      const form = await request.formData().catch(() => { throw new HttpError(400, "上传表单无法读取"); });
      const file = form.get("file");
      if (!(file instanceof File)) throw new HttpError(400, "请上传合同文件");
      const input = contractInput.parse({
        title: form.get("title") ?? file.name.replace(/\.[^.]+$/u, ""), category: form.get("category") ?? undefined,
        stance: form.get("stance") ?? undefined, counterparty: form.get("counterparty") ?? undefined,
      });
      const clauses = parseClauses(await extractDocument(file));
      const docx = /\.docx$/i.test(file.name) ? new Uint8Array(await file.arrayBuffer()) : undefined;
      return Response.json(createContract(input, clauses, file.name, docx), { status: 201 });
    }
    const input = await readJson(request, contractInput.extend({ text: nonempty.max(2_000_000) }));
    return Response.json(createContract(input, parseClauses(input.text)), { status: 201 });
  });
}

export const GET = protect("account", handleGET);

export const POST = protect("account", handlePOST);
