"use client";

import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import { AlertTriangle } from "lucide-react";
import { plainTextToRichHtml, sanitizeRichHtml } from "@/lib/documents/rich-text";
import type { ClauseDiffResult, ContractClause, ExportFormat, ReviewExportDraft, UserPreferences } from "@/lib/types";
import { ContractAnalysisDrawer } from "./ContractAnalysisDrawer";
import { WordEditor } from "./WordEditor";
import { CanvasAuditDrawer } from "./CanvasAuditDrawer";
import { CanvasFloatingAiBar } from "./CanvasFloatingAiBar";
import { CanvasFooter } from "./CanvasFooter";
import { CanvasPaperPages } from "./CanvasPaperPages";
import { CanvasToolbar, type CanvasSavePhase } from "./CanvasToolbar";
import { useClauseDrafts } from "./useClauseDrafts";
import type { ConflictState, ContractDetailBundle, LiveDiffPreview } from "./types";

export type { ConflictState, ContractDetailBundle, LiveDiffPreview };

export interface SaveEditsResult {
  ok: boolean;
  error?: string;
  conflict?: boolean;
}

export interface ContractCanvasProps {
  detail: ContractDetailBundle;
  expanded: boolean;
  onToggleExpand: () => void;
  onRequestClose: () => void;
  onRequestFinalize: () => void;
  onSelectVersion: (versionId: string) => void;
  onSaveManualEdits: (
    changes: import("@/lib/types").ManualChange[],
    baseVersionId: string
  ) => Promise<SaveEditsResult>;
  reviewRequest?: { id: string; findingId?: string };
  onReviewClosed: () => void;
  onWordSaved: (versionId: string, message?: string) => Promise<boolean>;
  onInsertClause: (title: string, body: string) => Promise<void>;
  onExport: (format: ExportFormat, draft?: ReviewExportDraft) => Promise<void>;
  onSelectionAiAction: (prompt: string) => Promise<void>;
  onSendFloatingAi: (text: string) => Promise<void>;
  floatingReply: string | null;
  onClearFloatingReply: () => void;
  onRestoreToSplit: () => void;
  busyAi: boolean;
  preferences: UserPreferences;
  conflict: ConflictState | null;
  onResolveConflict: (
    mode: "reload" | "force_overwrite",
    latestChanges?: ConflictState["pendingChanges"]
  ) => Promise<boolean>;
  lastPulsedClauseUid: string | null;
  liveDiffPreview?: LiveDiffPreview | null;
  onDirtyChange?: (dirty: boolean, persistFailed?: boolean) => void;
  lastSavedVersionId?: string | null;
}

const CLAUSES_PER_PAGE = 4;
const MANUAL_ZOOM_MIN = 70;
const NARROW_ZOOM_MIN = 30;
const MANUAL_ZOOM_MAX = 150;

function computeNextZoom(
  mode: "fit" | "manual",
  fitZoom: number,
  manualZoom: number,
  delta: -10 | 10
): number {
  if (mode === "fit") {
    if (delta < 0) {
      const floor = fitZoom <= MANUAL_ZOOM_MIN ? NARROW_ZOOM_MIN : MANUAL_ZOOM_MIN;
      if (fitZoom <= floor) return fitZoom;
      const stepped = Math.floor((fitZoom - 1) / 10) * 10;
      return Math.min(fitZoom, Math.max(floor, stepped));
    }
    const stepped = Math.ceil((fitZoom + 1) / 10) * 10;
    return Math.min(MANUAL_ZOOM_MAX, Math.max(fitZoom, stepped));
  }
  if (delta < 0) {
    const floor = manualZoom < MANUAL_ZOOM_MIN ? NARROW_ZOOM_MIN : MANUAL_ZOOM_MIN;
    return Math.min(manualZoom, Math.max(floor, manualZoom - 10));
  }
  return Math.min(MANUAL_ZOOM_MAX, manualZoom + 10);
}

export const ContractCanvas = memo(function ContractCanvas({
  detail,
  expanded,
  onToggleExpand,
  onRequestClose,
  onRequestFinalize,
  onSelectVersion,
  onSaveManualEdits,
  onWordSaved, reviewRequest, onReviewClosed,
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
  onDirtyChange,
  lastSavedVersionId = null,
}: ContractCanvasProps) {
  const { contract, version, versions, auditEvents, diffs } = detail;

  const [viewMode, setViewMode] = useState<"diff" | "clean">("diff");
  const [wordMode, setWordMode] = useState(true);
  const reviewDraft = useRef<ReviewExportDraft | undefined>(undefined);
  const [wordDirty, setWordDirty] = useState(false);
  const [editing, setEditMode] = useState(false);
  const [riskIndex, setRiskIndex] = useState(-1);
  const [focusUid, setFocusUid] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [resolvingConflict, setResolvingConflict] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [justSavedLabel, setJustSavedLabel] = useState<string | null>(
    lastSavedVersionId && lastSavedVersionId === version.id ? version.versionLabel : null
  );
  const [activeEditorState, setActiveEditorState] = useState<Editor | null>(null);
  const [auditOpen, setAuditOpen] = useState(false);
  const [zoomMode, setZoomMode] = useState<"fit" | "manual">("fit");
  const [fitZoom, setFitZoom] = useState(100);
  const [manualZoom, setManualZoom] = useState(100);
  const [currentPage, setCurrentPage] = useState(1);
  const [diffFocusIdx, setDiffFocusIdx] = useState(0);
  const [pulsedUid, setPulsedUid] = useState<string | null>(null);
  const [customFont, setCustomFont] = useState(preferences.fontFamily || "");
  const [customSize, setCustomSize] = useState(preferences.fontSize || "13.5px");
  const canvasInnerRef = useRef<HTMLElement | null>(null);

  const effectiveZoom = zoomMode === "fit" ? fitZoom : manualZoom;

  useEffect(() => {
    setCustomFont(preferences.fontFamily || "");
    setCustomSize(preferences.fontSize || "13.5px");
  }, [preferences.fontFamily, preferences.fontSize]);

  useEffect(() => {
    if (lastPulsedClauseUid) {
      setPulsedUid(lastPulsedClauseUid);
      const clauseIdx = version.clauses.findIndex((c) => c.clauseUid === lastPulsedClauseUid);
      if (clauseIdx >= 0) {
        setCurrentPage(Math.floor(clauseIdx / CLAUSES_PER_PAGE) + 1);
      }
      const el = document.querySelector(`[data-clause-uid="${lastPulsedClauseUid}"]`);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      const t = setTimeout(() => setPulsedUid(null), 2400);
      return () => clearTimeout(t);
    }
  }, [lastPulsedClauseUid, version.clauses]);

  const isLatestVersion = version.id === contract.currentVersionId;
  const isViewerOnly = detail.accessLevel === "viewer";
  const canEdit = isLatestVersion && !contract.submitted && !isViewerOnly;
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

  const beginEdit = useCallback(
    (uid?: string) => {
      if (!canEdit) return;
      setSaveError(null);
      setJustSavedLabel(null);
      setWordMode(false);
      setFocusUid(uid);
      setViewMode("clean");
      setEditMode(true);
    },
    [canEdit]
  );

  const { fields, changeField, draftsRef, draftNotice, hasDraft, draftPersistError, handleDraftChange, clearDraft } = useClauseDrafts(version, canEdit, beginEdit);

  useEffect(() => {
    if (reviewRequest?.id !== contract.id || wordDirty || hasDraft) return;
    setEditMode(false);
    setWordMode(true);
  }, [reviewRequest, contract.id, wordDirty, hasDraft]);

  const hasUnsavedDraft = wordDirty || (editMode && hasDraft);
  const leaveWord = () => {
    if (wordDirty && !window.confirm("放弃尚未保存的整篇修改并切换视图？")) return false;
    setWordDirty(false);
    onReviewClosed();
    setWordMode(false);
    return true;
  };
  const openWord = () => {
    if (saving || wordMode) return;
    if (hasDraft && !window.confirm("放弃尚未保存的条款草稿并打开整篇文档？")) return;
    if (editMode) exitEdit();
    setWordMode(true);
  };

  useEffect(() => {
    onDirtyChange?.(hasUnsavedDraft, wordDirty || (hasUnsavedDraft && draftPersistError));
    return () => {
      onDirtyChange?.(false, false);
    };
  }, [draftPersistError, hasUnsavedDraft, onDirtyChange, wordDirty]);

  useEffect(() => {
    if (!hasUnsavedDraft) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [hasUnsavedDraft]);

  const exitEdit = useCallback(
    (savedLabel?: string) => {
      clearDraft();
      setSaveError(null);
      setJustSavedLabel(savedLabel ?? null);
      setActiveEditorState(null);
      setFocusUid(undefined);
      setEditMode(false);
      setViewMode("diff");
    },
    [clearDraft]
  );

  const handleDraftChangeWithReset = useCallback(
    (uid: string, draft: { body: string; richHtml?: string }) => {
      setSaveError(null);
      setJustSavedLabel(null);
      handleDraftChange(uid, draft);
    },
    [handleDraftChange]
  );

  const handleFocusEditor = useCallback((editor: Editor | null) => {
    setActiveEditorState((prev) => (prev === editor ? prev : editor));
  }, []);

  const collectCurrentChanges = useCallback((): ConflictState["pendingChanges"] => {
    const changes: ConflictState["pendingChanges"] = [];
    for (const clause of version.clauses) {
      const draft = draftsRef.current[clause.clauseUid];
      if (!draft) continue;
      const original = sanitizeRichHtml(clause.richHtml || "") || plainTextToRichHtml(clause.body);
      if (draft.body !== clause.body || (draft.richHtml ?? "") !== original) {
        changes.push({ clauseUid: clause.clauseUid, ...draft });
      }
    }
    for (const [field, body] of Object.entries(fields)) changes.push({ field, body });
    return changes;
  }, [draftsRef, fields, version.clauses]);

  const handleSaveEdits = async () => {
    if (!canEdit || saving || !editMode) return;
    const changes = collectCurrentChanges();
    if (!changes.length) return;
    setSaving(true);
    setSaveError(null);
    try {
      const result = await onSaveManualEdits(changes, version.id);
      if (result.ok) {
        exitEdit(version.versionLabel);
      } else if (result.conflict) {
        setSaveError("同条款版本冲突，草稿已保留，请先核对");
      } else {
        setSaveError(result.error || "保存失败，草稿已保留，可重试");
      }
    } finally {
      setSaving(false);
    }
  };

  const handleConflictAction = async (mode: "reload" | "force_overwrite") => {
    if (resolvingConflict || saving) return;
    if (mode === "reload" && hasUnsavedDraft) {
      if (!window.confirm("采用服务端最新版本将放弃当前未保存草稿，确认继续？")) return;
    }
    setResolvingConflict(true);
    try {
      if (mode === "reload") {
        const ok = await onResolveConflict("reload");
        if (ok) {
          clearDraft();
          exitEdit();
        }
      } else {
        const latestChanges = collectCurrentChanges();
        if (!latestChanges.length) {
          const ok = await onResolveConflict("reload");
          if (ok) {
            clearDraft();
            exitEdit();
          }
          return;
        }
        const ok = await onResolveConflict("force_overwrite", latestChanges);
        if (ok) {
          clearDraft();
          setEditMode(false);
          setViewMode("diff");
        }
      }
    } finally {
      setResolvingConflict(false);
    }
  };

  const handleDiscardEdits = () => {
    if (saving) return;
    if (hasUnsavedDraft && !window.confirm("放弃本标签页未保存的条款修改？")) return;
    exitEdit();
  };

  const handleSelectViewMode = (mode: "diff" | "clean") => {
    if (wordMode && !leaveWord()) return;
    if (editMode) {
      if (hasUnsavedDraft && !window.confirm("放弃本标签页未保存的条款修改并切换视图？")) return;
      exitEdit();
    }
    setViewMode(mode);
  };

  const handleSelectVersionGuarded = (versionId: string) => {
    if (versionId === version.id) return;
    if (hasUnsavedDraft && !window.confirm("当前有未保存的编辑草稿，切换版本将离开编辑状态，确认继续？")) return;
    if (editMode) exitEdit();
    onSelectVersion(versionId);
  };

  const handleRequestCloseGuarded = () => {
    if (wordDirty && contract.hasUnconfirmedEdits) {
      if (!window.confirm("整篇修改尚未保存，确定放弃并继续关闭？")) return;
      setWordDirty(false);
      setWordMode(false);
    }
    onRequestClose();
  };

  const nextZoomOut = computeNextZoom(zoomMode, fitZoom, manualZoom, -10);
  const nextZoomIn = computeNextZoom(zoomMode, fitZoom, manualZoom, 10);
  const canZoomOut = nextZoomOut < effectiveZoom;
  const canZoomIn = nextZoomIn > effectiveZoom;

  const handleZoomStep = useCallback(
    (delta: -10 | 10) => {
      const next = computeNextZoom(zoomMode, fitZoom, manualZoom, delta);
      if (next === effectiveZoom) return;
      setManualZoom(next);
      setZoomMode("manual");
    },
    [effectiveZoom, fitZoom, manualZoom, zoomMode]
  );

  const handleSelectFitWidth = useCallback(() => {
    setZoomMode("fit");
  }, []);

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
    if (wordMode && !leaveWord()) return;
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

  const risks = detail.findings.filter((f) => f.status === "pending" && f.riskLevel !== "ok");
  const jumpRisk = (direction: number) => {
    const start = riskIndex < 0 && direction < 0 ? 0 : riskIndex;
    const index = (start + direction + risks.length) % risks.length;
    setRiskIndex(index);
    handleJumpToClause(risks[index].clauseUid);
  };
  const needsReview = canEdit && contract.reviewedVersionId !== version.id;

  const handleSelectPage = (page: number) => {
    setCurrentPage(page);
    document.getElementById(`docx-page-${page}`)?.scrollIntoView({ behavior: "smooth" });
  };

  const { savePhase, statusMessage } = useMemo<{ savePhase: CanvasSavePhase; statusMessage: string }>(() => {
    if (!canEdit) {
      if (contract.submitted) return { savePhase: "readonly", statusMessage: "已定稿 · 只读" };
      if (!isLatestVersion) return { savePhase: "readonly", statusMessage: "历史版本 · 只读" };
      return { savePhase: "readonly", statusMessage: "只读权限 · 仅浏览与导出" };
    }
    if (saving) return { savePhase: "saving", statusMessage: "正在保存新版本…" };
    if (saveError) return { savePhase: "save_error", statusMessage: `保存失败：${saveError}（可重试）` };
    if (editMode) {
      if (draftNotice) return { savePhase: "dirty_local", statusMessage: draftNotice };
      return { savePhase: "clean", statusMessage: "编辑中 · 尚未修改" };
    }
    if (justSavedLabel) return { savePhase: "saved", statusMessage: `已保存版本 ${version.versionLabel}` };
    if (needsReview) return { savePhase: "clean", statusMessage: `当前 ${version.versionLabel} · 待复审` };
    return { savePhase: "clean", statusMessage: "无待处理风险" };
  }, [canEdit, contract.submitted, draftNotice, editMode, isLatestVersion, justSavedLabel, needsReview, saveError, saving, version.versionLabel]);

  return (
    <aside
      ref={canvasInnerRef}
      onKeyDown={(event) => {
        if (editMode && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
          event.preventDefault();
          if (!event.repeat && hasUnsavedDraft && !conflict) void handleSaveEdits();
        }
      }}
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
        isLatestVersion={isLatestVersion}
        isViewerOnly={isViewerOnly}
        editMode={editMode}
        saving={saving}
        busyAi={busyAi}
        needsReview={needsReview}
        risks={risks}
        riskIndex={riskIndex}
        viewMode={viewMode}
        auditOpen={auditOpen}
        activeEditor={activeEditor}
        customFont={customFont}
        customSize={customSize}
        savePhase={savePhase}
        statusMessage={statusMessage}
        hasUnsavedDraft={hasUnsavedDraft}
        analysisTrigger={<ContractAnalysisDrawer version={version} onJump={handleJumpToClause} />}
        onToggleExpand={onToggleExpand}
        onRequestClose={handleRequestCloseGuarded}
        onRequestFinalize={onRequestFinalize}
        onExport={format => onExport(format, wordMode && format === "docx-redline" ? reviewDraft.current : undefined)}
        onSelectViewMode={handleSelectViewMode}
        wordMode={wordMode}
        onOpenWord={openWord}
        onEnterEdit={() => { if (!wordMode || leaveWord()) beginEdit(); }}
        onSaveEdits={() => void handleSaveEdits()}
        onDiscardEdits={handleDiscardEdits}
        onSelectVersion={handleSelectVersionGuarded}
        onToggleAudit={() => setAuditOpen((v) => !v)}
        onCustomFontChange={setCustomFont}
        onCustomSizeChange={setCustomSize}
        onTriggerReview={() => void onSelectionAiAction("请帮我按 Playbook 红线审查这份合同")}
        onJumpRisk={jumpRisk}
      />

      {!isLatestVersion && (
        <div className="px-3 py-[7px] bg-[#f3f9f6] border-b border-[#007d51]/[0.18] flex items-center justify-between gap-2 text-[12px] text-[#007d51] shrink-0">
          <span>正在查看历史快照 {version.versionLabel}（只读预览）</span>
          <button
            type="button"
            onClick={() => handleSelectVersionGuarded(contract.currentVersionId)}
            className="font-medium underline cursor-pointer"
          >
            返回当前修订稿
          </button>
        </div>
      )}

      {isLatestVersion && isViewerOnly && !contract.submitted && (
        <div
          role="status"
          aria-live="polite"
          className="px-3 py-[7px] bg-[#f8fafc] border-b border-[#e2e8f0] flex items-center justify-between gap-2 text-[12px] text-[#475569] shrink-0"
        >
          <span>只读权限 · 仅浏览与导出</span>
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
              disabled={resolvingConflict || saving}
              onClick={() => void handleConflictAction("reload")}
              className="disabled:opacity-50 disabled:cursor-not-allowed px-2 py-1 rounded bg-white border border-[#fca5a5] text-[#991b1b] hover:bg-[#fee2e2] cursor-pointer"
            >
              采用服务端最新 ({conflict.latestVersion.versionLabel})
            </button>
            <button
              type="button"
              disabled={resolvingConflict || saving}
              onClick={() => void handleConflictAction("force_overwrite")}
              className="disabled:opacity-50 disabled:cursor-not-allowed px-2 py-1 rounded bg-[#b91c1c] text-white hover:bg-[#991b1b] cursor-pointer"
            >
              {resolvingConflict ? "处理中…" : "强制应用我的修改"}
            </button>
          </div>
        </div>
      )}

      {wordMode ? (
        <WordEditor reviewDraft={reviewDraft} onExport={() => onExport("docx-redline", reviewDraft.current)} contractId={contract.id} versionId={version.id} title={contract.title}
          detail={detail} request={reviewRequest?.id === contract.id ? reviewRequest : undefined}
          onReviewClosed={onReviewClosed} name={preferences.name} editable={canEdit} onDirty={setWordDirty} onSaved={onWordSaved} />
      ) : <>
      <CanvasPaperPages
        contract={contract}
        version={version}
        pages={pages}
        hasUnsavedDraft={hasUnsavedDraft}
        fitWidth={zoomMode === "fit"}
        zoom={effectiveZoom}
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
        fields={fields}
        onFieldChange={(field, value, original) => {
          setSaveError(null);
          changeField(field, value, original);
        }}
        draftsRef={draftsRef}
        focusUid={focusUid}
        onBeginEdit={beginEdit}
        onDraftChange={handleDraftChangeWithReset}
        onFocusEditor={handleFocusEditor}
        onSelectionAiAction={expanded ? onSendFloatingAi : onSelectionAiAction}
        onInsertClause={onInsertClause}
        onFitZoomChange={setFitZoom}
        onVisiblePageChange={setCurrentPage}
      />

      <CanvasFooter
        changedCount={changedClauseUids.length}
        diffFocusIdx={diffFocusIdx}
        currentPage={currentPage}
        totalPages={pages.length}
        zoom={effectiveZoom}
        zoomMode={zoomMode}
        canZoomOut={canZoomOut}
        canZoomIn={canZoomIn}
        onJumpDiff={handleJumpDiff}
        onSelectPage={handleSelectPage}
        onZoomStep={handleZoomStep}
        onSelectFitWidth={handleSelectFitWidth}
      />

      </>}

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
