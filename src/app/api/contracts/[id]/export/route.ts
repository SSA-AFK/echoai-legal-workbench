import { z } from "zod";
import { ensureDocumentStorage, getDb } from "@/lib/db/client";
import { exportWordReview } from "@/lib/documents/review-docx";
import { protect } from "@/lib/auth/guard";
import { auditFor, contractAtVersion, contractById, findingsFor, versionById } from "@/lib/domain/contracts";
import { diffClauses } from "@/lib/documents/diff";
import { exportDocument } from "@/lib/documents/exporter";
import { formats, HttpError, readJson, respond, type RouteContext } from "@/lib/http";
import { audit, preferences } from "@/lib/db/store";

const draftSchema = z.object({
  findingId: z.string().min(1),
  expectedSuggestion: z.string().min(1),
  choices: z.string().regex(/^[arp]+$/),
});

function handleExport(request: Request, context: RouteContext): Promise<Response> {
  return respond(async () => {
    const { id } = await context.params;
    const query = new URL(request.url).searchParams;
    const format = formats.parse(query.get("format") ?? preferences().exportFmt);
    let contract = contractById(id);
    const version = versionById(id, query.get("versionId") ?? contract.currentVersionId);
    contract = contractAtVersion(contract, version);
    const findings = findingsFor(version.id);
    const redline = format === "docx-redline";
    const draft = request.method === "POST" ? await readJson(request, draftSchema) : undefined;
    if (draft && (!redline || version.id !== contract.currentVersionId))
      throw new HttpError(409, "合同版本已变化，请先重新打开最新版本");
    let exported;
    if (redline) {
      ensureDocumentStorage(getDb());
      const original = getDb().prepare("SELECT docx FROM contract_documents WHERE version_id=?").get(version.id);
      let bytes = original?.docx as Uint8Array | undefined;
      if (!bytes) {
        // Legacy clause-only contracts have no stored Word package. Keep their historical
        // formatting outside review targets and anchor new proposals to the current text.
        const parent = version.parentVersionId ? versionById(id, version.parentVersionId) : undefined;
        const targets = new Set(findings.filter(f => f.status === "accepted" ||
          (f.status === "pending" && f.suggestion && f.excerptGrounded)).map(f => f.clauseUid));
        const current = new Map(diffClauses(undefined, version.clauses).map(diff => [diff.clauseUid, diff]));
        const diffs = diffClauses(parent?.clauses, version.clauses).map(diff =>
          targets.has(diff.clauseUid) ? current.get(diff.clauseUid) ?? diff : diff);
        const source = await exportDocument(format, contract, version, diffs, [], []);
        if (typeof source.body === "string") throw new HttpError(422, "无法生成 Word 文档");
        bytes = source.body;
      }
      const body = await exportWordReview(bytes, !!original, version.clauses, findings, draft);
      exported = { body: new Uint8Array(body), extension: "docx",
        mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };
    } else {
      exported = await exportDocument(format, contract, version, [], findings, auditFor(id));
    }
    const actions = { "docx-redline": "export_docx_redline", "docx-clean": "export_docx_clean", "pdf-report": "export_pdf" };
    audit(id, actions[format], { versionId: version.id });
    const filename = encodeURIComponent(`${contract.title}-${version.versionLabel}.${exported.extension}`).replace(/['()*]/gu,
      value => "%" + value.charCodeAt(0).toString(16).toUpperCase());
    return new Response(exported.body, { headers: {
      "Content-Type": exported.mime, "Content-Disposition": `attachment; filename*=UTF-8''${filename}`, "Cache-Control": "no-store",
    } });
  });
}

export const GET = protect("contract", handleExport);
export const POST = protect("contract-edit", handleExport);
