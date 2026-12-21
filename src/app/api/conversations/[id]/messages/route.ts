import { z } from "zod";
import { applyChanges, contractById } from "@/lib/contracts";
import { conversationById, insertMessage, messagesFor } from "@/lib/conversations";
import { getDb, transaction } from "@/lib/db";
import { HttpError, nonempty, readJson, respond, type RouteContext } from "@/lib/http";
import { LLMClient } from "@/lib/llm";
import { routeIntent } from "@/lib/retrieval";
import { persistReview, prepareReview } from "@/lib/review";
import { prepareRevision } from "@/lib/revision";
import { encode, id, now } from "@/lib/store";
import type { CitationItem, MessageRecord } from "@/lib/types";

const schema = z.object({
  content: nonempty.max(10000), baseVersionId: nonempty.optional(), clauseUids: z.array(nonempty).min(1).optional(),
});

export function POST(request: Request, context: RouteContext): Promise<Response> {
  return respond(async () => {
    const started = performance.now();
    const { id: conversationId } = await context.params;
    const input = await readJson(request, schema);
    const conversation = conversationById(conversationId);
    const contract = conversation.contractId ? contractById(conversation.contractId) : undefined;
    const routed = routeIntent(input.content, contract);
    const client = new LLMClient();
    const sources: CitationItem[] = [...routed.knowledge, ...routed.rules.map(rule => ({
      sourceType: "playbook" as const, id: rule.id, title: rule.dimension, excerpt: rule.standardPosition, grounded: true,
    }))];

    let revision: Awaited<ReturnType<typeof prepareRevision>> | undefined;
    let review: Awaited<ReturnType<typeof prepareReview>> | undefined;
    let answer: { content: string; citations: CitationItem[] };
    if (routed.intent === "clause_revision" && contract) {
      if (!input.baseVersionId) throw new HttpError(400, "修订请求必须携带 baseVersionId");
      revision = await prepareRevision(contract.id, input.baseVersionId, input.content, input.clauseUids);
      answer = { content: `已校验并提交 ${revision.changes.length} 条修订。`, citations: revision.citations };
    } else if (routed.intent === "playbook_review" && contract) {
      review = await prepareReview(contract);
      const summary = review.findings.map(finding => `- ${finding.clauseTitle} · ${finding.ruleRef}：${finding.reason}`);
      answer = { content: summary.length ? summary.join("\n") : "本轮审查未发现匹配的规则项。", citations: review.citations };
    } else {
      const history = messagesFor(conversationId).slice(-12).map(({ role, content }) => ({ role, content }));
      answer = await client.answer(input.content, sources, history);
    }

    return transaction(getDb(), () => {
      const edited = revision && contract ? applyChanges(contract.id, input.baseVersionId!, revision.changes, "ai_revision", input.content) : undefined;
      const reviewed = review ? persistReview(review) : undefined;
      const timestamp = now();
      const userMessage: MessageRecord = {
        id: id(), conversationId, role: "user", content: input.content, routeIntent: null, engineMode: null, citations: [],
        steps: [], warnings: [], durationSec: null, createdAt: timestamp,
      };
      const message: MessageRecord = {
        ...userMessage, id: id(), role: "assistant", ...answer, routeIntent: routed.intent, engineMode: client.engineMode,
        steps: [routed.intent, "local_retrieval", "schema_validation"], warnings: revision?.warnings ?? [],
        durationSec: (performance.now() - started) / 1000,
      };
      insertMessage(userMessage);
      insertMessage(message);
      const updated = { ...conversationById(conversationId), groupLabel: "今天", updatedAt: timestamp };
      getDb().prepare("UPDATE conversations SET data = ? WHERE id = ?").run(encode(updated), conversationId);
      return Response.json({ conversation: updated, message, userMessage, ...edited, review: reviewed });
    });
  });
}
