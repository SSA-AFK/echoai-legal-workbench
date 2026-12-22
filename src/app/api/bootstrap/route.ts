import { cachedByDbVersion } from "@/lib/db/cache";
import { getDb } from "@/lib/db/client";
import { listContractSummaries } from "@/lib/domain/contracts";
import { listConversations } from "@/lib/domain/conversations";
import { listKnowledge, listQaEntries } from "@/lib/domain/knowledge";
import { engineMode } from "@/lib/ai/llm";
import { rows, preferences } from "@/lib/db/store";

export const runtime = "nodejs";

const JSON_HEADERS = { "Content-Type": "application/json; charset=utf-8" } as const;

export function GET(): Response {
  const mode = engineMode();
  const body = cachedByDbVersion(getDb(), `bootstrap_json:${mode}`, () =>
    JSON.stringify({
      contracts: listContractSummaries(),
      conversations: listConversations(),
      kbs: listKnowledge().kbs,
      playbookRules: rows("SELECT data FROM playbook_rules ORDER BY rowid"),
      qaEntries: listQaEntries(),
      savedTurns: rows("SELECT data FROM saved_turns ORDER BY rowid"),
      preferences: preferences(),
      engineMode: mode,
    })
  );
  return new Response(body, {
    status: 200,
    headers: JSON_HEADERS,
  });
}
