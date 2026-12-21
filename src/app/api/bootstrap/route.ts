import { listConversations } from "@/lib/conversations";
import { listKnowledge } from "@/lib/knowledge";
import { engineMode } from "@/lib/llm";
import { rows, preferences } from "@/lib/store";

export const runtime = "nodejs";

export function GET(): Response {
  return Response.json({
    contracts: rows("SELECT data FROM contracts ORDER BY rowid"),
    conversations: listConversations(),
    kbs: listKnowledge().kbs,
    playbookRules: rows("SELECT data FROM playbook_rules ORDER BY rowid"),
    savedTurns: rows("SELECT data FROM saved_turns ORDER BY rowid"),
    preferences: preferences(),
    engineMode: engineMode(),
  });
}
