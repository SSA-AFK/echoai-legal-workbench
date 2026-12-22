import { current } from "@/lib/auth/context";
import { checkPrivate } from "@/lib/auth/guard";
import { protect } from "@/lib/auth/guard";
import { z } from "zod";
import { getDb, transaction } from "@/lib/db/client";
import { HttpError, nonempty, readJson, respond } from "@/lib/http";
import { encode, id, now, savedTurns } from "@/lib/db/store";
import type { SavedTurnRecord } from "@/lib/types";

const schema = z.object({ conversationId: nonempty.nullable().default(null), question: nonempty, answer: nonempty });

function handleGET(_request: Request): Response {
  return Response.json({ savedTurns: savedTurns() });
}

function handlePOST(request: Request): Promise<Response> {
  return respond(async () => {
    const input = await readJson(request, schema);
    return transaction(getDb(), () => {
      if (input.conversationId) checkPrivate("private_chats", input.conversationId);
      if (input.conversationId && !getDb().prepare("SELECT id FROM conversations WHERE id = ?").get(input.conversationId)) {
        throw new HttpError(404, "会话不存在");
      }
      const savedTurn: SavedTurnRecord = { ...input, id: id(), createdAt: now() };
      getDb().prepare("INSERT INTO saved_turns VALUES (?, ?, ?)").run(savedTurn.id, savedTurn.conversationId, encode(savedTurn));
      if (current().role !== "demo") getDb().prepare("INSERT INTO private_saves VALUES(?,?)").run(savedTurn.id, current().uid);
      return Response.json({ savedTurn }, { status: 201 });
    });
  });
}

export const GET = protect("account", handleGET);

export const POST = protect("account", handlePOST);
