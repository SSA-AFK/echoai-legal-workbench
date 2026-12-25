import { diffArrays } from "diff";
import type { ClauseDiffResult, ContractClause, DiffToken } from "@/lib/types";

const segmenter = new Intl.Segmenter("zh-CN", { granularity: "word" });

function tokenizeWords(text: string): string[] {
  const out: string[] = [];
  for (const part of segmenter.segment(text)) out.push(part.segment);
  return out;
}

export function diffText(before: string, after: string): DiffToken[] {
  if (before === after) return before ? [{ type: "equal", value: before }] : [];
  if (!before) return [{ type: "added", value: after }];
  if (!after) return [{ type: "removed", value: before }];
  return diffArrays(tokenizeWords(before), tokenizeWords(after)).map(part => ({
    type: part.added ? "added" : part.removed ? "removed" : "equal",
    value: part.value.join(""),
  }));
}

export function diffClauses(previous: ContractClause[] | undefined, current: ContractClause[]): ClauseDiffResult[] {
  if (!previous) {
    return current.map(({ clauseUid, clauseNumber, title, body }) => ({
      clauseUid,
      clauseNumber,
      title,
      hasChanges: false,
      tokens: body ? [{ type: "equal", value: body }] : [],
    }));
  }
  const before = new Map<string, ContractClause>();
  for (const clause of previous) before.set(clause.clauseUid, clause);
  const after = new Map<string, ContractClause>();
  for (const clause of current) after.set(clause.clauseUid, clause);
  const ordered = [...current];
  for (let index = 0; index < previous.length; index++) {
    const clause = previous[index];
    if (!after.has(clause.clauseUid)) ordered.splice(Math.min(index, ordered.length), 0, clause);
  }
  return ordered.map(({ clauseUid, clauseNumber, title }) => {
    const oldBody = before.get(clauseUid)?.body ?? "";
    const newBody = after.get(clauseUid)?.body ?? "";
    if (oldBody === newBody) {
      return {
        clauseUid,
        clauseNumber,
        title,
        hasChanges: false,
        tokens: newBody ? [{ type: "equal", value: newBody }] : [],
      };
    }
    return { clauseUid, clauseNumber, title, hasChanges: true, tokens: diffText(oldBody, newBody) };
  });
}

export function reviewEdits(before: string, after: string) {
  const edits: { start: number; removed: string; added: string }[] = [];
  let offset = 0;
  for (const token of diffText(before, after)) {
    if (token.type !== "equal") {
      let edit = edits.at(-1);
      if (!edit || edit.start + edit.removed.length !== offset) {
        edit = { start: offset, removed: "", added: "" };
        edits.push(edit);
      }
      edit[token.type] += token.value;
    }
    if (token.type !== "added") offset += token.value.length;
  }
  return edits;
}
