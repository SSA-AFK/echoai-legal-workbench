import { useCallback, useEffect, useRef, useState } from "react";
import type { ClauseDraft } from "./TiptapClauseEditor";
import type { ContractVersionRecord } from "@/lib/types";
import { sanitizeRichHtml } from "@/lib/documents/rich-text";

// The canvas is keyed by contract + version. Never replay a draft against another snapshot.
export function useClauseDrafts(version: ContractVersionRecord, editable: boolean, restore: () => void) {
  const key = "echoai:draft:" + sessionStorage.getItem("echoai.uid") + ":" + version.contractId + ":" + version.id;
  const draftsRef = useRef<Record<string, ClauseDraft>>({});
  const [draftNotice, setNotice] = useState("");
  useEffect(() => {
    if (!editable) return;
    try {
      const raw = sessionStorage.getItem(key);
      if (!raw) return;
      const values = JSON.parse(raw);
      const drafts: Record<string, ClauseDraft> = {};
      for (const { clauseUid } of version.clauses) {
        if (!Object.hasOwn(values, clauseUid)) continue;
        const draft = values[clauseUid];
        if (typeof draft?.body !== "string" || typeof draft.richHtml !== "string") throw new Error("草稿格式无效");
        drafts[clauseUid] = { body: draft.body, richHtml: sanitizeRichHtml(draft.richHtml) };
      }
      if (Object.keys(drafts).length) {
        draftsRef.current = drafts;
        restore();
        setNotice("已恢复本标签页草稿");
      }
    } catch {
      setNotice("本地草稿读取失败，请检查浏览器存储");
    }
  }, [editable, key, restore, version.clauses]);

  const handleDraftChange = useCallback((uid: string, draft: ClauseDraft) => {
    draftsRef.current[uid] = draft;
    try {
      sessionStorage.setItem(key, JSON.stringify(draftsRef.current));
      setNotice("草稿已暂存于本标签页");
    } catch {
      setNotice("暂存失败，请勿刷新并尽快保存");
    }
  }, [key]);
  const clearDraft = useCallback(() => {
    draftsRef.current = {};
    try {
      sessionStorage.removeItem(key);
      setNotice("");
    } catch {
      setNotice("无法清理本地草稿");
    }
  }, [key]);
  return { draftsRef, draftNotice, handleDraftChange, clearDraft };
}
