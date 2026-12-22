import { diffArrays } from "diff";
import type { ClauseDiffResult, ContractClause, DiffToken } from "@/lib/types";

const segmenter = new Intl.Segmenter("zh-CN", { granularity: "word" });
const tokenize = (text: string) => Array.from(segmenter.segment(text), part => part.segment);

export function diffText(before: string, after: string): DiffToken[] {
  return diffArrays(tokenize(before), tokenize(after)).map(part => ({
    type: part.added ? "added" : part.removed ? "removed" : "equal",
    value: part.value.join(""),
  }));
}

export function diffClauses(previous: ContractClause[] | undefined, current: ContractClause[]): ClauseDiffResult[] {
  const before = new Map(previous?.map(clause => [clause.clauseUid, clause]));
  const after = new Map(current.map(clause => [clause.clauseUid, clause]));
  const ordered = [...current];
  for (const [index, clause] of (previous ?? []).entries()) {
    if (!after.has(clause.clauseUid)) ordered.splice(Math.min(index, ordered.length), 0, clause);
  }
  return ordered.map(({ clauseUid, clauseNumber, title }) => {
    const oldBody = before.get(clauseUid)?.body ?? "";
    const newBody = after.get(clauseUid)?.body ?? "";
    return { clauseUid, clauseNumber, title, hasChanges: !!previous && oldBody !== newBody,
      tokens: diffText(previous ? oldBody : newBody, newBody) };
  });
}
