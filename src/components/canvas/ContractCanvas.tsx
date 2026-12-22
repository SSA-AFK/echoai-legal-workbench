"use client";

import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import { AlertTriangle } from "lucide-react";
import { plainTextToRichHtml, sanitizeRichHtml } from "@/lib/documents/rich-text";
import type { ClauseDiffResult, ContractClause, ExportFormat, UserPreferences } from "@/lib/types";
import { CanvasAuditDrawer } from "./CanvasAuditDrawer";
import { CanvasFloatingAiBar } from "./CanvasFloatingAiBar";
import { CanvasFooter } from "./CanvasFooter";
import { CanvasPaperPages } from "./CanvasPaperPages";
import { CanvasToolbar } from "./CanvasToolbar";
import type { ClauseDraft } from "./TiptapClauseEditor";
import type { ConflictState, ContractDetailBundle, LiveDiffPreview } from "./types";

export type { ConflictState, ContractDetailBundle, LiveDiffPreview };

export interface ContractCanvasProps {
  detail: ContractDetailBundle;
  expanded: boolean;
  onToggleExpand: () => void;
  onRequestClose: () => void;
  onRequestFinalize: () => void;
  onSelectVersion: (versionId: string) => void;
  onSaveManualEdits: (
    changes: Array<{ clauseUid: string; body: string; richHtml?: string }>,
    baseVersionId: string
  ) => Promise<boolean>;
  onInsertClause: (title: string, body: string) => Promise<void>;
  onExport: (format: ExportFormat) => Promise<void>;
  onSelectionAiAction: (prompt: string) => Promise<void>;
  onSendFloatingAi: (text: string) => Promise<void>;
  floatingReply: string | null;
  onClearFloatingReply: () => void;
  onRestoreToSplit: () => void;
  busyAi: boolean;
  preferences: UserPreferences;
  conflict: ConflictState | null;
  onResolveConflict: (mode: "reload" | "force_overwrite") => Promise<void>;
  lastPulsedClauseUid: string | null;
  liveDiffPreview?: LiveDiffPreview | null;
}

const CLAUSES_PER_PAGE = 4;

export const ContractCanvas = memo(function ContractCanvas({
  detail,
  expanded,
  onToggleExpand,
  onRequestClose,
  onRequestFinalize,
  onSelectVersion,
  onSaveManualEdits,
  onInsertClause,
  onExport,
  onSelectionAiAction,
  onSendFloatingAi,
  floatingReply,
  onClearFloatingReply,
  onRestoreToSplit,
  busyAi,
  preferences,
  conflict,
  onResolveConflict,
  lastPulsedClauseUid,
  liveDiffPreview = null,
}: ContractCanvasProps) {
  const { contract, version, versions, auditEvents, diffs } = detail;

  const [viewMode, setViewMode] = useState<"diff" | "clean">("diff");
  const [editing, setEditMode] = useState(false);
  const draftsRef = useRef<Record<string, ClauseDraft>>({});
  const [focusUid, setFocusUid] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [activeEditorState, setActiveEditorState] = useState<Editor | null>(null);
  const [auditOpen, setAuditOpen] = useState(false);
  const [zoom, setZoom] = useState(100);
  const [currentPage, setCurrentPage] = useState(1);
  const [diffFocusIdx, setDiffFocusIdx] = useState(0);
  const [pulsedUid, setPulsedUid] = useState<string | null>(null);
  const [customFont, setCustomFont] = useState(preferences.fontFamily || "");
  const [customSize, setCustomSize] = useState(preferences.fontSize || "13.5px");
  const canvasInnerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    setCustomFont(preferences.fontFamily || "");
    setCustomSize(preferences.fontSize || "13.5px");
  }, [preferences.fontFamily, preferences.fontSize]);

  useEffect(() => {
    if (liveDiffPreview?.clauseUid) {
      setViewMode("diff");
      const clauseIdx = version.clauses.findIndex((c) => c.clauseUid === liveDiffPreview.clauseUid);
      if (clauseIdx >= 0) {
        setCurrentPage(Math.floor(clauseIdx / CLAUSES_PER_PAGE) + 1);
      }
      const el = document.querySelector(`[data-clause-uid="${liveDiffPreview.clauseUid}"]`);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [liveDiffPreview?.clauseUid, version.clauses]);

  useEffect(() => {
    if (lastPulsedClauseUid) {
      setPulsedUid(lastPulsedClauseUid);
      const el = document.querySelector(`[data-clause-uid="${lastPulsedClauseUid}"]`);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      const t = setTimeout(() => setPulsedUid(null), 2400);
      return () => clearTimeout(t);
    }
  }, [lastPulsedClauseUid]);

  const isLatestVersion = version.id === contract.currentVersionId;
  const canEdit = isLatestVersion && !contract.submitted;
  const editMode = editing && canEdit;
  const activeEditor = editMode && !saving && activeEditorState && !activeEditorState.isDestroyed ? activeEditorState : null;

  const diffMap = useMemo(() => {
    const m = new Map<string, ClauseDiffResult>();
    for (const d of diffs) m.set(d.clauseUid, d);
    return m;
  }, [diffs]);

  const changedClauseUids = useMemo(() => diffs.filter((d) => d.hasChanges).map((d) => d.clauseUid), [diffs]);

  const pages = useMemo(() => {
    const result: ContractClause[][] = [];
    for (let i = 0; i < version.clauses.length; i += CLAUSES_PER_PAGE) {
      result.push(version.clauses.slice(i, i + CLAUSES_PER_PAGE));
    }
    return result.length > 0 ? result : [[]];
  }, [version.clauses]);

  const prevVersionLabel = useMemo(() => {
    const idx = versions.findIndex((v) => v.id === version.id);
    if (idx >= 0 && idx + 1 < versions.length) {
      return versions[idx + 1].versionLabel;
    }
    return null;
  }, [versions, version.id]);

  const beginEdit = useCallback((uid?: string) => {
    if (!canEdit) return;
    setFocusUid(uid);
    setViewMode("clean");
    setEditMode(true);
  }, [canEdit]);

  const exitEdit = useCallback(() => {
    draftsRef.current = {};
    setActiveEditorState(null);
    setFocusUid(undefined);
    setEditMode(false);
    setViewMode("diff");
  }, []);

  const handleDraftChange = useCallback((uid: string, draft: ClauseDraft) => {
    draftsRef.current[uid] = draft;
  }, []);

  const handleFocusEditor = useCallback((editor: Editor | null) => {
    setActiveEditorState((prev) => (prev === editor ? prev : editor));
  }, []);

  const handleToggleEdit = async () => {
    if (!canEdit || saving) return;
    if (!editMode) return beginEdit();
    const changes: ConflictState["pendingChanges"] = [];
    for (const clause of version.clauses) {
      const draft = draftsRef.current[clause.clauseUid];
      if (!draft) continue;
      const original = sanitizeRichHtml(clause.richHtml || "") || plainTextToRichHtml(clause.body);
      if (draft.body !== clause.body || draft.richHtml !== original) {
        changes.push({ clauseUid: clause.clauseUid, ...draft });
      }
    }
    if (!changes.length) return exitEdit();
    setSaving(true);
    try {
      if (await onSaveManualEdits(changes, version.id)) exitEdit();
    } finally {
      setSaving(false);
    }
  };

  const handleJumpDiff = (delta: number) => {
    if (changedClauseUids.length === 0) return;
    if (!editMode && viewMode !== "diff") setViewMode("diff");
    const nextIdx = (diffFocusIdx + delta + changedClauseUids.length) % changedClauseUids.length;
    setDiffFocusIdx(nextIdx);
    const uid = changedClauseUids[nextIdx];
    const clauseIdx = version.clauses.findIndex((c) => c.clauseUid === uid);
    if (clauseIdx >= 0) {
      setCurrentPage(Math.floor(clauseIdx / CLAUSES_PER_PAGE) + 1);
    }
    const el = document.querySelector(`[data-clause-uid="${uid}"]`);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const handleJumpToClause = (uid: string) => {
    setAuditOpen(false);
    if (!editMode) setViewMode("diff");
    setPulsedUid(uid);
    const clauseIdx = version.clauses.findIndex((c) => c.clauseUid === uid);
    if (clauseIdx >= 0) {
      setCurrentPage(Math.floor(clauseIdx / CLAUSES_PER_PAGE) + 1);
    }
    setTimeout(() => {
      const el = document.querySelector(`[data-clause-uid="${uid}"]`);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 60);
    setTimeout(() => setPulsedUid(null), 2400);
  };

  const handleSelectPage = (page: number) => {
    setCurrentPage(page);
    document.getElementById(`docx-page-${page}`)?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <aside
      ref={canvasInnerRef}
      className="relative flex flex-col h-full bg-[#f4f6f8] min-w-0 select-text overflow-hidden"
    >
      <CanvasToolbar
        contract={contract}
        version={version}
        versions={versions}
        auditCount={auditEvents.length}
        changedCount={changedClauseUids.length}
        prevVersionLabel={prevVersionLabel}
        expanded={expanded}
        canEdit={canEdit}
        editMode={editMode}
        saving={saving}
        viewMode={viewMode}
        auditOpen={auditOpen}
        activeEditor={activeEditor}
        customFont={customFont}
        customSize={customSize}
        onToggleExpand={onToggleExpand}
        onRequestClose={onRequestClose}
        onRequestFinalize={onRequestFinalize}
        onExport={onExport}
        onSelectViewMode={(mode) => {
          if (mode === "diff" && editMode) exitEdit();
          setViewMode(mode);
        }}
        onToggleEdit={() => void handleToggleEdit()}
        onSelectVersion={onSelectVersion}
        onToggleAudit={() => setAuditOpen((v) => !v)}
        onCustomFontChange={setCustomFont}
        onCustomSizeChange={setCustomSize}
      />

      {!isLatestVersion && (
        <div className="px-3 py-[7px] bg-[#f3f9f6] border-b border-[#007d51]/[0.18] flex items-center justify-between gap-2 text-[12px] text-[#007d51] shrink-0">
          <span>正在查看历史快照 {version.versionLabel}（只读预览）</span>
          <button
            type="button"
            onClick={() => onSelectVersion(contract.currentVersionId)}
            className="font-medium underline cursor-pointer"
          >
            返回当前修订稿
          </button>
        </div>
      )}

      {conflict && (
        <div className="px-3 py-2 bg-[#fef2f2] border-b border-[#fecaca] flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#991b1b] shrink-0">
          <div className="flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              <strong>条款版本冲突（409）</strong>：{conflict.message}（冲突条款：
              {conflict.conflictingClauseUids.join(", ")}）
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void onResolveConflict("reload")}
              className="px-2 py-1 rounded bg-white border border-[#fca5a5] text-[#991b1b] hover:bg-[#fee2e2] cursor-pointer"
            >
              采用服务端最新 ({conflict.latestVersion.versionLabel})
            </button>
            <button
              type="button"
              onClick={() => void onResolveConflict("force_overwrite")}
              className="px-2 py-1 rounded bg-[#b91c1c] text-white hover:bg-[#991b1b] cursor-pointer"
            >
              强制应用我的修改
            </button>
          </div>
        </div>
      )}

      <CanvasPaperPages
        contract={contract}
        version={version}
        pages={pages}
        currentPage={currentPage}
        zoom={zoom}
        customFont={customFont}
        customSize={customSize}
        preferences={preferences}
        canEdit={canEdit}
        editMode={editMode}
        saving={saving}
        busyAi={busyAi}
        expanded={expanded}
        viewMode={viewMode}
        diffMap={diffMap}
        changedClauseUids={changedClauseUids}
        diffFocusIdx={diffFocusIdx}
        pulsedUid={pulsedUid}
        liveDiffPreview={liveDiffPreview}
        draftsRef={draftsRef}
        focusUid={focusUid}
        onBeginEdit={beginEdit}
        onDraftChange={handleDraftChange}
        onFocusEditor={handleFocusEditor}
        onSelectionAiAction={expanded ? onSendFloatingAi : onSelectionAiAction}
        onInsertClause={onInsertClause}
      />

      <CanvasFooter
        changedCount={changedClauseUids.length}
        diffFocusIdx={diffFocusIdx}
        currentPage={currentPage}
        totalPages={pages.length}
        zoom={zoom}
        onJumpDiff={handleJumpDiff}
        onSelectPage={handleSelectPage}
        onZoomChange={setZoom}
      />

      <CanvasFloatingAiBar
        containerRef={canvasInnerRef}
        expanded={expanded}
        busyAi={busyAi}
        floatingReply={floatingReply}
        onSend={onSendFloatingAi}
        onClearReply={onClearFloatingReply}
        onRestoreToSplit={onRestoreToSplit}
      />

      <CanvasAuditDrawer
        open={auditOpen}
        currentVersionLabel={contract.currentVersionLabel}
        auditEvents={auditEvents}
        onClose={() => setAuditOpen(false)}
        onJumpToClause={handleJumpToClause}
      />
    </aside>
  );
});
