import { protect } from "@/lib/auth/guard";
import { ensureDocumentStorage, getDb, transaction } from "@/lib/db/client";
import { audit, id, insertVersion, now, preferences } from "@/lib/db/store";
import { extractDocument, parseClauses } from "@/lib/documents/parser";
import { exportDocument } from "@/lib/documents/exporter";
import { contractAtVersion, contractById, ensureEditable, updateContract, versionById } from "@/lib/domain/contracts";
import { HttpError, type RouteContext } from "@/lib/http";
import type { ContractVersionRecord } from "@/lib/types";

const mime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export const GET = protect("contract", async (request: Request, context: RouteContext) => {
  const { id } = await context.params;
  const contract = contractById(id);
  const version = versionById(id, new URL(request.url).searchParams.get("versionId") ?? contract.currentVersionId);
  ensureDocumentStorage(getDb());
  const saved = getDb().prepare("SELECT docx FROM contract_documents WHERE version_id=?").get(version.id);
  const body = saved ? new Uint8Array(saved.docx as Uint8Array)
    : (await exportDocument("docx-clean", contractAtVersion(contract, version), version, [], [], [])).body;
  return new Response(body, { headers: { "Content-Type": mime } });
});

export const PATCH = protect("contract", async (request: Request, context: RouteContext) => {
  const { id } = await context.params;
  const versionId = new URL(request.url).searchParams.get("versionId");
  if (!versionId) throw new HttpError(400, "缺少版本号");
  versionById(id, versionId);
  audit(id, "export_docx_original", { versionId });
  return new Response(null, { status: 204 });
});

export const POST = protect("contract-edit", async (request: Request, context: RouteContext) => {
  const { id: contractId } = await context.params;
  const base = new URL(request.url).searchParams.get("versionId");
  if (!base) throw new HttpError(400, "缺少原始版本");
  if (Number(request.headers.get("content-length")) > 20 * 1024 * 1024) throw new HttpError(413, "文件不得超过 20 MB");
  const file = new File([await request.blob()], "document.docx", { type: mime });
  const parsed = parseClauses(await extractDocument(file));
  if (!parsed.some(c => c.body || c.title)) throw new HttpError(422, "合同正文不能为空");
  const bytes = Buffer.from(await file.arrayBuffer());
  const db = getDb();
  return transaction(db, () => {
    const contract = contractById(contractId);
    ensureEditable(contract);
    const current = versionById(contractId, contract.currentVersionId);
    if (current.id !== base) throw new HttpError(409, "合同已更新，请先下载本地修改，再打开最新版本核对");
    ensureDocumentStorage(db);
    const saved = db.prepare("SELECT docx FROM contract_documents WHERE version_id=?").get(base);
    if (saved && bytes.equals(saved.docx as Uint8Array)) return Response.json({ versionId: base });

    // Keep stable review anchors for unchanged or uniquely numbered articles.
    const used = new Set<string>();
    const clauses = parsed.map(clause => {
      const matches = current.clauses.filter(old => old.clauseNumber === clause.clauseNumber);
      const previous = matches.find(old => old.title === clause.title && old.body === clause.body)
        ?? (matches.length === 1 && clause.clauseNumber ? matches[0] : undefined);
      const uid = previous?.clauseUid ?? clause.clauseUid;
      const clauseUid = used.has(uid) ? id() : uid;
      used.add(clauseUid);
      return { ...clause, clauseUid };
    });
    const row = db.prepare("SELECT MAX(version_number) AS n FROM contract_versions WHERE contract_id=?").get(contractId);
    const versionNumber = Number(row!.n) + 1;
    const version: ContractVersionRecord = {
      id: id(), contractId, versionNumber, versionLabel: "v1." + (versionNumber - 1),
      parentVersionId: base, header: current.header, clauses, source: "manual_edit",
      actor: preferences().name, summary: "整篇编辑 Word 文档", focusClauseUid: null, createdAt: now(),
    };
    insertVersion(db, version);
    db.prepare("INSERT INTO contract_documents VALUES (?, ?)").run(version.id, bytes);
    updateContract({ ...contract, currentVersionId: version.id, currentVersionLabel: version.versionLabel,
      hasUnconfirmedEdits: true, reviewedVersionId: undefined, updatedAt: version.createdAt });
    audit(contractId, "manual_edit", { baseVersionId: base, versionId: version.id, summary: version.summary },
      { versionLabel: version.versionLabel, clauseUid: null });
    return Response.json({ versionId: version.id });
  });
});
