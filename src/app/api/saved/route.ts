import { z } from "zod";
import { getDb, transaction } from "@/lib/db/client";
import { HttpError, nonempty, readJson, respond } from "@/lib/http";
import { encode, id, now, rows } from "@/lib/db/store";
import type { SavedTurnRecord } from "@/lib/types";

const schema = z.object({ conversationId: nonempty.nullable().default(null), question: nonempty, answer: nonempty });

export function GET(): Response {
  return Response.json({ savedTurns: rows("SELECT data FROM saved_turns ORDER BY rowid DESC") });
}

export function POST(request: Request): Promise<Response> {
  return respond(async () => {
    const input = await readJson(request, schema);
    return transaction(getDb(), () => {
      if (input.conversationId && !getDb().prepare("SELECT id FROM conversations WHERE id = ?").get(input.conversationId)) {
        throw new HttpError(404, "会话不存在");
      }
      const savedTurn: SavedTurnRecord = { ...input, id: id(), createdAt: now() };
      getDb().prepare("INSERT INTO saved_turns VALUES (?, ?, ?)").run(savedTurn.id, savedTurn.conversationId, encode(savedTurn));
      return Response.json({ savedTurn }, { status: 201 });
    });
  });
}
