import { protect } from "@/lib/auth/guard";
import { listContractSummaries } from "@/lib/domain/contracts";
import { listConversations } from "@/lib/domain/conversations";
import { listKnowledge, listQaEntries } from "@/lib/domain/knowledge";
import { engineMode } from "@/lib/ai/llm";
import { rows, preferences, savedTurns } from "@/lib/db/store";

export const runtime = "nodejs";

const JSON_HEADERS = { "Content-Type": "application/json; charset=utf-8" } as const;

function handleGET(_request: Request): Response {
  const mode = engineMode();
  const body = JSON.stringify({
      contracts: listContractSummaries(),
      conversations: listConversations(),
      kbs: listKnowledge().kbs,
      playbookRules: rows("SELECT data FROM playbook_rules ORDER BY rowid"),
      qaEntries: listQaEntries(),
      savedTurns: savedTurns(),
      preferences: preferences(),
      engineMode: mode,
    });
  return new Response(body, {
    status: 200,
    headers: JSON_HEADERS,
  });
}

export const GET = protect("account", handleGET);
