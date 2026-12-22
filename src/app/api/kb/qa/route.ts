import { current } from "@/lib/auth/context";
import { protect } from "@/lib/auth/guard";
import { getDb, transaction } from "@/lib/db/client";
import { canMaintainKnowledge, readJson, respond } from "@/lib/http";
import { assertLibraryVisible, listQaEntries, qaSubmitInput, writeQaEntry } from "@/lib/domain/knowledge";
import { audit, id, now, preferences } from "@/lib/db/store";
import type { KbQaEntryRecord } from "@/lib/types";

export const runtime = "nodejs";

function handleGET(_request: Request): Response {
  return Response.json({ qaEntries: listQaEntries() });
}

function handlePOST(request: Request): Promise<Response> {
  return respond(async () => {
    const input = await readJson(request, qaSubmitInput);
    const canApprove = canMaintainKnowledge(current().role) && request.headers.get("x-echoai-admin-mode") === "true";
    const actor = preferences().name;
    const status = canApprove && input.status === "approved" ? "approved" : "pending";
    const timestamp = now();

    return transaction(getDb(), () => {
      const entry: KbQaEntryRecord = {
        id: id(),
        kbId: input.kbId,
        kbName: assertLibraryVisible(input.kbId),
        category: input.category,
        question: input.question,
        answer: input.answer,
        status,
        sourceType: input.sourceType,
        sourceId: input.sourceId ?? null,
        submittedBy: actor,
        reviewedBy: status === "approved" ? actor : null,
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      writeQaEntry(entry);
      audit(null, status === "approved" ? "admin_qa_created" : "qa_feedback_submitted", {
        qaId: entry.id,
        kbId: entry.kbId,
        sourceType: entry.sourceType,
      });
      return Response.json({ qaEntry: entry }, { status: 201 });
    });
  });
}

export const GET = protect("account", handleGET);

export const POST = protect("account", handlePOST);
