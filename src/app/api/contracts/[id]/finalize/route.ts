import { z } from "zod";
import { contractById, findingsFor, updateContract, versionById } from "@/lib/domain/contracts";
import { getDb, transaction } from "@/lib/db/client";
import { HttpError, nonempty, readJson, respond, type RouteContext } from "@/lib/http";
import { audit, now } from "@/lib/db/store";

const schema = z.object({ action: z.enum(["confirm_lock", "save_draft", "discard"]), baseVersionId: nonempty.optional() });

export function POST(request: Request, context: RouteContext): Promise<Response> {
  return respond(async () => {
    const { id } = await context.params;
    const { action, baseVersionId } = await readJson(request, schema);
    return transaction(getDb(), () => {
      const contract = contractById(id);
      const current = versionById(id, contract.currentVersionId);
      if (baseVersionId && baseVersionId !== current.id) throw new HttpError(409, "合同版本冲突", { currentVersion: current });
      if (contract.submitted) {
        if (action === "confirm_lock") return Response.json({ contract, version: current });
        throw new HttpError(409, "合同已锁定");
      }
      if (action === "confirm_lock") {
        const pending = findingsFor(current.id).filter(finding => finding.riskLevel === "high" && finding.status === "pending");
        if (pending.length) throw new HttpError(422, "仍有高风险项待处置", { findingIds: pending.map(finding => finding.id) });
      }
      const checkpoint = getDb().prepare("SELECT confirmed_version_id FROM contracts WHERE id = ?").get(id);
      const version = action === "discard" ? versionById(id, String(checkpoint!.confirmed_version_id)) : current;
      const updated = { ...contract, submitted: action === "confirm_lock", hasUnconfirmedEdits: false,
        currentVersionId: version.id, currentVersionLabel: version.versionLabel, updatedAt: now() };
      updateContract(updated, version.id);
      const events = { confirm_lock: "finalize_locked", save_draft: "draft_saved", discard: "edits_discarded" };
      audit(id, events[action], { previousVersionId: current.id, versionId: version.id });
      return Response.json({ contract: updated, version });
    });
  });
}
