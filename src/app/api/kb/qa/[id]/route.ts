import { getDb, transaction } from "@/lib/db/client";
import { readJson, requireAdmin, respond } from "@/lib/http";
import { deleteQaEntry, libraryName, qaEntryById, qaPatchInput, writeQaEntry } from "@/lib/domain/knowledge";
import { audit, now, preferences } from "@/lib/db/store";
import type { KbQaEntryRecord } from "@/lib/types";

export const runtime = "nodejs";

export function PATCH(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return respond(async () => {
    requireAdmin(request);
    const { id } = await context.params;
    const patch = await readJson(request, qaPatchInput);
    const actor = preferences().name;

    return transaction(getDb(), () => {
      const current = qaEntryById(id);
      const nextKbId = patch.kbId ?? current.kbId;
      const nextStatus = patch.status ?? current.status;
      const updated: KbQaEntryRecord = {
        ...current,
        kbId: nextKbId,
        kbName: libraryName(nextKbId),
        category: patch.category ?? current.category,
        question: patch.question ?? current.question,
        answer: patch.answer ?? current.answer,
        status: nextStatus,
        reviewedBy: nextStatus === "approved" || nextStatus === "rejected" ? actor : current.reviewedBy,
        updatedAt: now(),
      };
      writeQaEntry(updated);
      audit(null, `admin_qa_${nextStatus}`, { qaId: updated.id, kbId: updated.kbId });
      return Response.json({ qaEntry: updated });
    });
  });
}

export function DELETE(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return respond(async () => {
    requireAdmin(request);
    const { id } = await context.params;
    return transaction(getDb(), () => {
      qaEntryById(id);
      deleteQaEntry(id);
      audit(null, "admin_qa_deleted", { qaId: id });
      return Response.json({ deleted: id });
    });
  });
}
