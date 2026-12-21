import { contractInput, createContract } from "@/lib/contracts";
import { HttpError, nonempty, readJson, respond } from "@/lib/http";
import { extractDocument, parseClauses } from "@/lib/parser";
import { rows } from "@/lib/store";
import type { ContractRecord } from "@/lib/types";

export const runtime = "nodejs";

export function GET(request: Request): Response {
  const query = new URL(request.url).searchParams;
  const status = query.get("status");
  const risk = query.get("riskLevel");
  const contracts = rows<ContractRecord>("SELECT data FROM contracts ORDER BY rowid").filter(contract => {
    if (status === "locked" && contract.submitted === false || status === "draft" && contract.submitted) return false;
    return !risk || rows("SELECT data FROM review_findings WHERE version_id = ? AND risk_level = ? LIMIT 1",
      contract.currentVersionId, risk).length > 0;
  });
  return Response.json({ contracts });
}

export function POST(request: Request): Promise<Response> {
  return respond(async () => {
    if (request.headers.get("content-type")?.startsWith("multipart/form-data")) {
      const form = await request.formData().catch(() => { throw new HttpError(400, "上传表单无法读取"); });
      const file = form.get("file");
      if (!(file instanceof File)) throw new HttpError(400, "请上传合同文件");
      const input = contractInput.parse({
        title: form.get("title") ?? file.name.replace(/\.[^.]+$/u, ""), category: form.get("category") ?? undefined,
        stance: form.get("stance") ?? undefined, counterparty: form.get("counterparty") ?? undefined,
      });
      return Response.json(createContract(input, parseClauses(await extractDocument(file)), file.name), { status: 201 });
    }
    const input = await readJson(request, contractInput.extend({ text: nonempty.max(2_000_000) }));
    return Response.json(createContract(input, parseClauses(input.text)), { status: 201 });
  });
}
