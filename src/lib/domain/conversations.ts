import { identity } from "@/lib/auth/context";
import { prepareCached } from "@/lib/db/cache";
import { getDb } from "@/lib/db/client";
import { HttpError } from "@/lib/http";
import { encode, rows } from "@/lib/db/store";
import type { ConversationRecord, MessageRecord } from "@/lib/types";

const RECENT_MESSAGES_SQL = `
  SELECT data FROM (
    SELECT data, rowid FROM messages WHERE conversation_id = ? ORDER BY rowid DESC LIMIT ?
  ) ORDER BY rowid ASC
`;
const INSERT_MESSAGE_SQL = "INSERT INTO messages VALUES (?, ?, ?)";

export function listConversations(): ConversationRecord[] {
  const user = identity.getStore();
  if (user && user.role !== "demo") return rows(`SELECT data FROM conversations
    WHERE id IN (SELECT item FROM private_chats WHERE uid=?)
    AND (contract_id IS NULL OR contract_id IN (SELECT contract FROM access_rights WHERE uid=?))
    ORDER BY json_extract(data, '$.updatedAt') DESC, rowid`, user.uid, user.uid);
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

export function recentMessagesFor(conversationId: string, limit: number): MessageRecord[] {
  return rows(RECENT_MESSAGES_SQL, conversationId, limit);
}

export function insertMessage(message: MessageRecord): void {
  prepareCached(getDb(), INSERT_MESSAGE_SQL).run(message.id, message.conversationId, encode(message));
}
