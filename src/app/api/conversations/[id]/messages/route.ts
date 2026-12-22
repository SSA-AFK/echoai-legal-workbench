import { checkContract, protect } from "@/lib/auth/guard";
import { z } from "zod";
import { applyChanges, contractById } from "@/lib/domain/contracts";
import { conversationById, insertMessage, recentMessagesFor } from "@/lib/domain/conversations";
import { prepareCached } from "@/lib/db/cache";
import { getDb, transaction } from "@/lib/db/client";
import { HttpError, nonempty, readJson, respond, type RouteContext } from "@/lib/http";
import { persistReview } from "@/lib/domain/review";
import { runLegalAgentTurn, type LegalAgentTurnResult } from "@/lib/application/legal-skills";
import { encode, id, now } from "@/lib/db/store";
import type { ContractRecord, MessageRecord } from "@/lib/types";

export const runtime = "nodejs";

const schema = z.object({
  content: nonempty.max(10000),
  baseVersionId: nonempty.optional(),
  clauseUids: z.array(nonempty).min(1).optional(),
  stream: z.boolean().optional(),
});

function commitTurn(
  conversationId: string,
  userContent: string,
  baseVersionId: string | undefined,
  contract: ContractRecord | undefined,
  turn: LegalAgentTurnResult,
  started: number
) {
  return transaction(getDb(), () => {
    if (contract && (turn.preparedRevision || turn.preparedReview)) {
      checkContract(contract.id, "editor");
    }
    const edited =
      turn.preparedRevision && contract && baseVersionId
        ? applyChanges(contract.id, baseVersionId, turn.preparedRevision.changes, "ai_revision", userContent)
        : undefined;
    const reviewed = turn.preparedReview ? persistReview(turn.preparedReview) : undefined;
    const timestamp = now();
    const userMessage: MessageRecord = {
      id: id(),
      conversationId,
      role: "user",
      content: userContent,
      routeIntent: null,
      engineMode: null,
      citations: [],
      steps: [],
      warnings: [],
      durationSec: null,
      createdAt: timestamp,
    };
    const message: MessageRecord = {
      ...userMessage,
      id: id(),
      role: "assistant",
      content: turn.content,
      citations: turn.citations,
      routeIntent: turn.routeIntent,
      engineMode: turn.engineMode,
      steps: turn.steps,
      warnings: turn.warnings,
      durationSec: (performance.now() - started) / 1000,
      reviewFindingIds: reviewed ? reviewed.findings.map((f) => f.id) : undefined,
    };
    insertMessage(userMessage);
    insertMessage(message);
    const updated = { ...conversationById(conversationId), groupLabel: "今天" as const, updatedAt: timestamp };
    prepareCached(getDb(), "UPDATE conversations SET data = ? WHERE id = ?").run(encode(updated), conversationId);
    return {
      conversation: updated,
      message,
      userMessage,
      ...edited,
      review: reviewed,
      invokedSkills: turn.invokedSkills,
    };
  });
}

function handlePOST(request: Request, context: RouteContext): Promise<Response> {
  return respond(async () => {
    const started = performance.now();
    const { id: conversationId } = await context.params;
    const input = await readJson(request, schema);
    const conversation = conversationById(conversationId);
    const contract = conversation.contractId ? contractById(conversation.contractId) : undefined;
    const history = recentMessagesFor(conversationId, 12)
      .map(({ role, content }) => ({ role, content }));

    const wantsStream =
      input.stream === true || request.headers.get("accept")?.includes("application/x-ndjson") === true;

    if (!wantsStream) {
      const turn = await runLegalAgentTurn({
        content: input.content,
        contract,
        baseVersionId: input.baseVersionId,
        clauseUids: input.clauseUids,
        history,
      });
      const payload = commitTurn(conversationId, input.content, input.baseVersionId, contract, turn, started);
      return Response.json(payload);
    }

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        const write = (obj: unknown) => {
          controller.enqueue(encoder.encode(JSON.stringify(obj) + "\n"));
        };
        try {
          const turn = await runLegalAgentTurn({
            content: input.content,
            contract,
            baseVersionId: input.baseVersionId,
            clauseUids: input.clauseUids,
            history,
            onEvent: (ev) => write(ev),
          });
          const payload = commitTurn(conversationId, input.content, input.baseVersionId, contract, turn, started);
          write({ type: "done", payload });
        } catch (err) {
          if (err instanceof HttpError) {
            write({ type: "error", status: err.status, error: err.message, ...(err.details ?? {}) });
          } else {
            write({ type: "error", status: 500, error: err instanceof Error ? err.message : "服务内部错误" });
          }
        } finally {
          controller.close();
        }
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
      },
    });
  });
}

export const POST = protect("chat", handlePOST);
