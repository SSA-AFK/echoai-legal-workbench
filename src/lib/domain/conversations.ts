import { getDb } from "@/lib/db/client";
import { HttpError } from "@/lib/http";
import { encode, rows } from "@/lib/db/store";
import type { ConversationRecord, MessageRecord } from "@/lib/types";

export function listConversations(): ConversationRecord[] {
  return rows("SELECT data FROM conversations ORDER BY json_extract(data, '$.updatedAt') DESC, rowid");
}

export function conversationById(id: string): ConversationRecord {
  const conversation = rows<ConversationRecord>("SELECT data FROM conversations WHERE id = ?", id)[0];
  if (!conversation) throw new HttpError(404, "会话不存在");
  return conversation;
}

export function messagesFor(conversationId: string): MessageRecord[] {
  return rows("SELECT data FROM messages WHERE conversation_id = ? ORDER BY rowid", conversationId);
}

export function insertMessage(message: MessageRecord): void {
  getDb().prepare("INSERT INTO messages VALUES (?, ?, ?)").run(message.id, message.conversationId, encode(message));
}
