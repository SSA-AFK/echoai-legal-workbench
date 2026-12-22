import { listContractSummaries } from "@/lib/domain/contracts";
import { listConversations } from "@/lib/domain/conversations";
import { listKnowledge, listQaEntries } from "@/lib/domain/knowledge";
import { engineMode } from "@/lib/ai/llm";
import { rows, preferences } from "@/lib/db/store";

export const runtime = "nodejs";

export function GET(): Response {
  return Response.json({
    contracts: listContractSummaries(),
    conversations: listConversations(),
    kbs: listKnowledge().kbs,
    playbookRules: rows("SELECT data FROM playbook_rules ORDER BY rowid"),
    qaEntries: listQaEntries(),
    savedTurns: rows("SELECT data FROM saved_turns ORDER BY rowid"),
    preferences: preferences(),
    engineMode: engineMode(),
  });
}
