import { contractById, ensureEditable, versionById } from "@/lib/domain/contracts";
import { HttpError } from "@/lib/http";
import { LLMClient } from "@/lib/ai/llm";
import { routeIntent } from "@/lib/ai/retrieval";
import type { CitationItem } from "@/lib/types";

function ordinal(value: string): string {
  const normalized = value.normalize("NFKC").trim();
  if (/^\d+$/u.test(normalized)) return String(Number(normalized));
  const digits = "零一二三四五六七八九";
  let result = 0;
  let pending = 0;
  for (const character of normalized.replaceAll("〇", "零")) {
    if (character === "十" || character === "百") {
      result += (pending || 1) * (character === "十" ? 10 : 100);
      pending = 0;
    } else if (digits.includes(character)) pending = pending * 10 + digits.indexOf(character);
    else return normalized;
  }
  return String(result + pending);
}

export async function prepareRevision(contractId: string, baseVersionId: string, instruction: string, clauseUids?: string[]) {
  const contract = contractById(contractId);
  ensureEditable(contract);
  const base = versionById(contractId, baseVersionId);
  const references = [...instruction.normalize("NFKC").matchAll(/第\s*([一二三四五六七八九十百零〇\d]+)\s*条/gu)].map(match => ordinal(match[1]));
  const targetIds = clauseUids ?? base.clauses.filter(clause =>
    references.includes(ordinal(clause.clauseNumber)) ||
      instruction.includes(clause.clauseUid)).map(clause => clause.clauseUid);
  const explicitTargets = !!clauseUids || references.length > 0;
  if (explicitTargets && (!targetIds.length || targetIds.some(uid => !base.clauses.some(clause => clause.clauseUid === uid)))) {
    throw new HttpError(422, "目标条款不存在");
  }
  const clauses = targetIds.length ? base.clauses.filter(clause => targetIds.includes(clause.clauseUid)) : base.clauses;
  const routed = routeIntent(instruction + "\n" + clauses.map(clause => clause.title).join(" "), contract, "clause_revision");
  const client = new LLMClient();
  const changes = await client.revise(clauses, instruction, routed.rules, routed.knowledge, contract.meta);
  const warnings = [...new Set(changes.flatMap(change => [
    ...change.warnings, ...(!change.excerptGrounded ? ["修订引文未能定位到目标条款"] : []),
  ]))];
  if (warnings.length) throw new HttpError(422, "修订建议需要人工确认", { changes, warnings, engineMode: client.engineMode });
  const citations: CitationItem[] = changes.map(change => ({
    sourceType: "clause", id: change.clauseUid, title: clauses.find(clause => clause.clauseUid === change.clauseUid)!.title,
    excerpt: change.originalExcerpt, grounded: change.excerptGrounded,
  }));
  return { changes, citations: [...citations, ...routed.knowledge], warnings, engineMode: client.engineMode };
}
