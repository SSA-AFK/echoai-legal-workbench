import { protect } from "@/lib/auth/guard";
import { auditFor, contractById, findingsFor, versionById } from "@/lib/domain/contracts";
import { diffClauses } from "@/lib/documents/diff";
import { exportDocument } from "@/lib/documents/exporter";
import { formats, respond, type RouteContext } from "@/lib/http";
import { audit, preferences } from "@/lib/db/store";

function handleGET(request: Request, context: RouteContext): Promise<Response> {
  return respond(async () => {
    const { id } = await context.params;
    const query = new URL(request.url).searchParams;
    const format = formats.parse(query.get("format") ?? preferences().exportFmt);
    const contract = contractById(id);
    const version = versionById(id, query.get("versionId") ?? contract.currentVersionId);
    const parent = format === "docx-redline" && version.parentVersionId ? versionById(id, version.parentVersionId) : undefined;
    const diffs = format === "docx-redline" ? diffClauses(parent?.clauses, version.clauses) : [];
    const exported = await exportDocument(format, contract, version, diffs, findingsFor(version.id), auditFor(id));
    const actions = { "docx-redline": "export_docx_redline", "docx-clean": "export_docx_clean", "pdf-report": "export_pdf" };
    audit(id, actions[format], { versionId: version.id });
    const filename = encodeURIComponent(`${contract.title}-${version.versionLabel}.${exported.extension}`).replace(/['()*]/gu,
      value => "%" + value.charCodeAt(0).toString(16).toUpperCase());
    return new Response(exported.body, { headers: {
      "Content-Type": exported.mime, "Content-Disposition": `attachment; filename*=UTF-8''${filename}`, "Cache-Control": "no-store",
    } });
  });
}

export const GET = protect("contract", handleGET);
