import { current } from "@/lib/auth/context";
import { checkContract } from "@/lib/auth/guard";
import { protect } from "@/lib/auth/guard";
import { z } from "zod";
import { getDb, transaction } from "@/lib/db/client";
import { nonempty, readJson, respond } from "@/lib/http";
import { contractById } from "@/lib/domain/contracts";
import { listConversations } from "@/lib/domain/conversations";
import { encode, id, now } from "@/lib/db/store";
import type { ConversationRecord } from "@/lib/types";

const schema = z.object({ title: nonempty.max(200).default("新会话"), contractId: nonempty.nullable().default(null) });

function handleGET(_request: Request): Response {
  return Response.json({ conversations: listConversations() });
}

function handlePOST(request: Request): Promise<Response> {
  return respond(async () => {
    const input = request.body ? await readJson(request, schema) : schema.parse({});
    return transaction(getDb(), () => {
      if (input.contractId) { checkContract(input.contractId); contractById(input.contractId); }
      const timestamp = now();
      const conversation: ConversationRecord = { ...input, id: id(), groupLabel: "今天", createdAt: timestamp, updatedAt: timestamp };
      getDb().prepare("INSERT INTO conversations VALUES (?, ?, ?)").run(conversation.id, conversation.contractId, encode(conversation));
      if (current().role !== "demo") getDb().prepare("INSERT INTO private_chats VALUES(?,?)").run(conversation.id, current().uid);
      return Response.json({ conversation, messages: [] }, { status: 201 });
    });
  });
}

export const GET = protect("account", handleGET);

export const POST = protect("account", handlePOST);
