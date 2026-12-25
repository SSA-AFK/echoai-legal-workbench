import { useCallback, useEffect, useRef, useState } from "react";
import type { ClauseDraft } from "./TiptapClauseEditor";
import type { ContractVersionRecord } from "@/lib/types";
import { plainTextToRichHtml, sanitizeRichHtml } from "@/lib/documents/rich-text";

// The canvas is keyed by contract + version. Never replay a draft against another snapshot.
export function useClauseDrafts(version: ContractVersionRecord, editable: boolean, restore: () => void) {
  const key = "echoai:draft:" + sessionStorage.getItem("echoai.uid") + ":" + version.contractId + ":" + version.id;
  const draftsRef = useRef<Record<string, ClauseDraft>>({});
  const [fields, setFields] = useState<Record<string, string>>({});
  const [draftNotice, setNotice] = useState("");
  const [hasDraft, setHasDraft] = useState(false);
  const [draftPersistError, setDraftPersistError] = useState(false);

  const computeHasChanges = useCallback(
    (drafts: Record<string, ClauseDraft>) => {
      for (const clause of version.clauses) {
        const draft = drafts[clause.clauseUid];
        if (!draft) continue;
        const original = sanitizeRichHtml(clause.richHtml || "") || plainTextToRichHtml(clause.body);
        if (draft.body !== clause.body || (draft.richHtml ?? "") !== original) {
          return true;
        }
      }
      return false;
    },
    [version.clauses]
  );

  useEffect(() => {
    if (!editable) {
      draftsRef.current = {};
      setFields({});
      setHasDraft(false);
      setDraftPersistError(false);
      setNotice("");
      return;
    }
    try {
      const raw = sessionStorage.getItem(key);
      if (!raw) return;
      const saved = JSON.parse(raw);
      const values = saved.clauseDrafts ?? saved;
      const restoredFields = saved.fieldDrafts ?? {};
      if (Object.values(restoredFields).some(value => typeof value !== "string")) throw new Error("文档草稿格式无效");
      const drafts: Record<string, ClauseDraft> = {};
      for (const { clauseUid } of version.clauses) {
        if (!Object.hasOwn(values, clauseUid)) continue;
        const draft = values[clauseUid];
        if (typeof draft?.body !== "string" || typeof draft.richHtml !== "string") throw new Error("草稿格式无效");
        drafts[clauseUid] = { body: draft.body, richHtml: sanitizeRichHtml(draft.richHtml) };
      }
      if (Object.keys(restoredFields).length || computeHasChanges(drafts)) {
        setFields(restoredFields);
        draftsRef.current = drafts;
        setHasDraft(true);
        restore();
        setNotice("已恢复本标签页草稿");
      }
    } catch {
      setNotice("本地草稿读取失败，请检查浏览器存储");
    }
  }, [computeHasChanges, editable, key, restore, version.clauses]);

  const persistDraft = useCallback(
    (fieldDrafts: Record<string, string>) => {
      const changed = Object.keys(fieldDrafts).length > 0 || computeHasChanges(draftsRef.current);
      setHasDraft(changed);
      if (!changed) {
        try {
          sessionStorage.removeItem(key);
          setDraftPersistError(false);
          setNotice("");
        } catch {
          setNotice("无法清理本地草稿");
        }
        return;
      }
      try {
        sessionStorage.setItem(key, JSON.stringify({ clauseDrafts: draftsRef.current, fieldDrafts }));
        setDraftPersistError(false);
        setNotice("未保存 · 本地草稿已暂存");
      } catch {
        setDraftPersistError(true);
        setNotice("未保存 · 本地暂存失败，请勿刷新并尽快保存");
      }
    },
    [computeHasChanges, key]
  );

  const handleDraftChange = useCallback((uid: string, draft: ClauseDraft) => {
    draftsRef.current[uid] = draft;
    persistDraft(fields);
  }, [fields, persistDraft]);

  const changeField = useCallback((field: string, value: string, original: string) => {
    const next = { ...fields };
    if (value === original) delete next[field];
    else next[field] = value;
    setFields(next);
    persistDraft(next);
  }, [fields, persistDraft]);

  const clearDraft = useCallback(() => {
    setFields({});
    draftsRef.current = {};
    setHasDraft(false);
    setDraftPersistError(false);
    try {
      sessionStorage.removeItem(key);
      setNotice("");
    } catch {
      setNotice("无法清理本地草稿");
    }
  }, [key]);

  return { fields, changeField, draftsRef, draftNotice, hasDraft, draftPersistError, handleDraftChange, clearDraft };
}
