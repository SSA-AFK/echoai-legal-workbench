"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { diffText } from "@/lib/documents/diff";
import { apiClient, ApiError, type KbLibraryItem } from "@/lib/client/api-client";
import type {
  ContractRecord,
  ConversationRecord,
  EngineMode,
  ExportFormat,
  KbQaEntryRecord,
  PlaybookRuleRecord,
  ReviewFindingRecord,
  ReviewExportDraft,
  SavedTurnRecord,
  UserPreferences,
} from "@/lib/types";
import {
  ContractCanvas,
  type ConflictState,
  type ContractDetailBundle,
  type LiveDiffPreview,
  type SaveEditsResult,
} from "@/components/canvas/ContractCanvas";
import { KnowledgeBaseView } from "@/components/knowledge/KnowledgeBaseView";
import { Sidebar, type MainView } from "@/components/layout/Sidebar";
import { ContractLedgerView } from "@/components/ledger/ContractLedgerView";
import { CloseConfirmModal } from "@/components/modals/CloseConfirmModal";
import { SearchPalette } from "@/components/modals/SearchPalette";
import { SettingsModal } from "@/components/modals/SettingsModal";
import { UploadContractModal } from "@/components/modals/UploadContractModal";
import { SavedTurnsView } from "@/components/saved/SavedTurnsView";
import { DEFAULT_PREFS } from "./nav-state";
import { useWorkbenchNavigation } from "./useWorkbenchNavigation";
import { useConversationStream } from "./useConversationStream";
import { ChatThreadView } from "./ChatThreadView";
import { WorkbenchHomeView } from "./WorkbenchHomeView";

type DialogToggle = React.Dispatch<React.SetStateAction<boolean>>;

// Keep dialog visibility local so opening a dialog skips rendering the workspace behind it.
function DialogSlot({ ref, children }: {
  ref: React.Ref<DialogToggle>;
  children: (open: boolean, close: () => void) => React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  React.useImperativeHandle(ref, () => setOpen, []);
  const close = useCallback(() => setOpen(false), []);
  return children(open, close);
}

export function EchoWorkbench({ uid, role }: { uid: string; role: string }) {
  useEffect(() => {
    sessionStorage.setItem("echoai.uid", uid);
    const channel = new BroadcastChannel("echo-auth");
    channel.onmessage = (event) => {
      if (event.data === "logout") location.replace("/login");
      else location.reload();
    };
    const refresh = (event: PageTransitionEvent) => { if (event.persisted) location.reload(); };
    window.addEventListener("pageshow", refresh);
    return () => { channel.close(); window.removeEventListener("pageshow", refresh); };
  }, [uid]);
  const [contracts, setContracts] = useState<ContractRecord[]>([]);
  const [conversations, setConversations] = useState<ConversationRecord[]>([]);
  const [kbs, setKbs] = useState<KbLibraryItem[]>([]);
  const [playbookRules, setPlaybookRules] = useState<PlaybookRuleRecord[]>([]);
  const [qaEntries, setQaEntries] = useState<KbQaEntryRecord[]>([]);
  const [savedTurns, setSavedTurns] = useState<SavedTurnRecord[]>([]);
  const [preferences, setPreferences] = useState<UserPreferences>(DEFAULT_PREFS);
  const [engineMode, setEngineMode] = useState<EngineMode>("offline_demo");

  const [mobileChatId, setMobileChatId] = useState<string | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [reviewRequest, setReviewRequest] = useState<{ id: string; findingId?: string }>();
  const [liveDiffPreview, setLiveDiffPreview] = useState<LiveDiffPreview | null>(null);
  const [applyingFindingId, setApplyingFindingId] = useState<string | null>(null);

  const [canvasWidth, setCanvasWidth] = useState<number | null>(null);
  const [resizing, setResizing] = useState(false);
  const [floatingReply, setFloatingReply] = useState<string | null>(null);
  const [lastPulsedUid, setLastPulsedUid] = useState<string | null>(null);

  const settingsDialog = useRef<DialogToggle>(null);
  const uploadDialog = useRef<DialogToggle>(null);
  const searchDialog = useRef<DialogToggle>(null);
  const closeGateDialog = useRef<DialogToggle>(null);
  const [closeAfterGate, setCloseAfterGate] = useState(false);

  const [toastMsg, setToastMsg] = useState("");
  const [toastShow, setToastShow] = useState(false);
  const [lastSavedVersionId, setLastSavedVersionId] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const canvasDirtyRef = useRef(false);
  const canvasPersistErrorRef = useRef(false);

  const confirmLeaveUnsavedDraft = useCallback((actionLabel: string) => {
    if (!canvasDirtyRef.current) return true;
    return window.confirm(`当前有未保存的编辑草稿，${actionLabel}将离开当前编辑状态，确认继续？`);
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setToastShow(true);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastShow(false), 3000);
  }, []);

  const fetchBootstrap = useCallback(async () => {
    try {
      const data = await apiClient.getBootstrap();
      setContracts(data.contracts || []);
      setConversations(data.conversations || []);
      setKbs(data.kbs || []);
      setPlaybookRules(data.playbookRules || []);
      setQaEntries(data.qaEntries || []);
      setSavedTurns(data.savedTurns || []);
      if (data.preferences) setPreferences(data.preferences);
      if (data.engineMode) setEngineMode(data.engineMode);
      return data;
    } catch {
      return null;
    }
  }, []);

  const services = { contracts, conversations, setConversations, fetchBootstrap, showToast, confirmLeave: confirmLeaveUnsavedDraft };
  const navigation = useWorkbenchNavigation(services);
  const {
    loading, view, setView, activeConvId, setActiveConvId, messages, setMessages,
    activeDetail, setActiveDetail, canvasExpanded, setCanvasExpanded,
    conflict, setConflict, contractPickerOpen, setContractPickerOpen, navRequestSeqRef, navSnapshotRef,
    loadContractDetail, loadConversation, openContractInPlace,
  } = navigation;
  const { sendMessage: sendToConversation, composerText, setComposerText, busyAi, streamingConvId, streamingText, activeSkillLabel } =
    useConversationStream(services, navigation, setFloatingReply, setLastPulsedUid, id => setReviewRequest({ id }));

  const sendMessage = async (text?: string, fromFloating = false) => {
    if (canvasDirtyRef.current) {
      showToast("请先保存文档修改，AI 将基于已保存的版本处理");
      return;
    }
    await sendToConversation(text, fromFloating);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchDialog.current?.((v) => !v);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "n") {
        e.preventDefault();
        if (!confirmLeaveUnsavedDraft("新建对话")) return;
        navRequestSeqRef.current += 1;
        setView("home");
        setActiveConvId(null);
        setMessages([]);
        setCanvasExpanded(false);
      } else if (e.key === "Escape") {
        searchDialog.current?.(false);
        settingsDialog.current?.(false);
        uploadDialog.current?.(false);
        setContractPickerOpen(false);
        closeGateDialog.current?.(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!resizing) return;
    let rafId: number | null = null;
    let pendingX = 0;
    const onMove = (e: MouseEvent) => {
      pendingX = e.clientX;
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        const nextW = window.innerWidth - pendingX;
        setCanvasWidth(Math.min(Math.max(380, nextW), Math.max(420, window.innerWidth - 360)));
      });
    };
    const onUp = () => setResizing(false);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [resizing]);

  const pendingHighInActive = useMemo(
    () => (activeDetail?.findings || []).filter((f) => f.riskLevel === "high" && f.status === "pending").length,
    [activeDetail]
  );
  const { acceptedInActive, ignoredInActive } = useMemo(() => {
    let accepted = 0;
    let ignored = 0;
    for (const f of activeDetail?.findings || []) {
      if (f.status === "accepted") accepted++;
      else if (f.status === "ignored") ignored++;
    }
    return { acceptedInActive: accepted, ignoredInActive: ignored };
  }, [activeDetail]);
  const unsubmittedContractsCount = useMemo(
    () => contracts.filter((c) => !c.submitted).length,
    [contracts]
  );
  const submittedSourceIds = useMemo(
    () =>
      new Set(
        qaEntries
          .filter((q) => q.sourceType === "saved_turn" && q.sourceId && q.status !== "rejected")
          .map((q) => q.sourceId as string)
      ),
    [qaEntries]
  );
  const savedAnswerSet = useMemo(() => new Set(savedTurns.map((s) => s.answer)), [savedTurns]);

  const previewFindingOnCanvas = (finding: ReviewFindingRecord) => {
    if (!activeDetail || !finding.suggestion) return;
    if (canvasDirtyRef.current) return showToast("请先保存当前修改");
    setReviewRequest({ id: activeDetail.contract.id, findingId: finding.id });
    const clause = activeDetail.version.clauses.find((c) => c.clauseUid === finding.clauseUid);
    if (!clause) return;
    const tokens = diffText(clause.body, finding.suggestion);
    setLiveDiffPreview({
      clauseUid: finding.clauseUid,
      tokens,
      revealedCount: tokens.length,
      statusLabel: "修订预览（红删绿增）",
      isAnimating: false,
    });
  };

  const handleDecideFinding = async (
    findingId: string,
    status: "accepted" | "ignored",
    applySuggestion: boolean,
    ignoreReason?: string
  ) => {
    if (!activeDetail) return;
    try {
      const high = activeDetail.findings.some(f => f.id === findingId && f.riskLevel === "high");
      if (status === "ignored" && high && !ignoreReason) return showToast("未填写理由，风险仍待处理");
      if (ignoreReason && ignoreReason.length > 500) return showToast("忽略理由最多 500 字");
      await apiClient.decideFinding(activeDetail.contract.id, findingId, {
        status, ignoreReason,
        applySuggestion,
        baseVersionId: activeDetail.version.id,
      });
      await Promise.all([loadContractDetail(activeDetail.contract.id), fetchBootstrap()]);
      showToast(status === "accepted" ? "已采纳建议并生成新版本" : "已忽略该风险并记录审计");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "处置风险项失败");
    }
  };

  const applyFindingWithLivePreview = async (finding: ReviewFindingRecord) => {
    if (!activeDetail || applyingFindingId) return;
    if (canvasDirtyRef.current) {
      showToast("请先保存文档修改，再应用审查建议");
      return;
    }
    setApplyingFindingId(finding.id);
    try {
      await handleDecideFinding(finding.id, "accepted", true);
      setLastPulsedUid(finding.clauseUid);
    } finally {
      setLiveDiffPreview(null);
      setApplyingFindingId(null);
    }
  };

  const handleSaveManualEdits = async (
    changes: ConflictState["pendingChanges"],
    baseVersionId: string
  ): Promise<SaveEditsResult> => {
    if (!activeDetail) return { ok: false, error: "当前未打开合同" };
    try {
      const data = await apiClient.reviseContract(activeDetail.contract.id, { baseVersionId, changes });
      if (data.version?.id) setLastSavedVersionId(data.version.id);
      await Promise.all([loadContractDetail(activeDetail.contract.id), fetchBootstrap()]);
      if (changes[0] && "clauseUid" in changes[0]) setLastPulsedUid(changes[0].clauseUid);
      showToast(`手动修订已保存为 ${data.version?.versionLabel || "新版本"}`);
      return { ok: true };
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        const rawLatest = (err.data.currentVersion ?? err.data.latestVersion) as
          | ConflictState["latestVersion"]
          | undefined;
        if (rawLatest && typeof rawLatest.id === "string" && typeof rawLatest.versionLabel === "string") {
          setConflict({
            message: err.message || "同条款已被其他修订更新",
            conflictingClauseUids: Array.isArray(err.data.conflictingClauseUids)
              ? (err.data.conflictingClauseUids as string[])
              : [],
            latestVersion: rawLatest,
            pendingChanges: changes,
          });
          return { ok: false, conflict: true, error: err.message || "同条款版本冲突" };
        }
      }
      const message = err instanceof Error ? err.message : "保存修订失败";
      showToast(message);
      return { ok: false, error: message };
    }
  };

  const handleInsertClause = async (title: string, body: string) => {
    if (!activeDetail) return;
    const uid = `cl_custom_${Date.now().toString(36)}`;
    const result = await handleSaveManualEdits([{ clauseUid: uid, body: `${title}\n${body}` }], activeDetail.version.id);
    if (result.ok) showToast("已插入新条款并生成新版本");
  };

  const handleResolveConflict = async (
    mode: "reload" | "force_overwrite",
    latestChanges?: ConflictState["pendingChanges"]
  ): Promise<boolean> => {
    if (!activeDetail || !conflict) return false;
    if (mode === "reload") {
      const loaded = await loadContractDetail(activeDetail.contract.id);
      if (!loaded) return false;
      setConflict(null);
      showToast("已刷新为服务端最新版本");
      return true;
    }
    const changesToApply = latestChanges && latestChanges.length > 0 ? latestChanges : [];
    if (changesToApply.length > 0) {
      const result = await handleSaveManualEdits(changesToApply, conflict.latestVersion.id);
      if (result.ok) {
        setConflict(null);
        return true;
      }
      return false;
    }
    setConflict(null);
    return true;
  };

  const handleExport = async (format: ExportFormat, draft?: ReviewExportDraft) => {
    if (!activeDetail) return;
    try {
      if (format === "docx-redline" && canvasDirtyRef.current && !draft)
        return showToast("请先保存正文修改，再导出修订稿");
      const blob = await apiClient.exportContract(activeDetail.contract.id, format, activeDetail.version.id, draft);
      const ext = format === "pdf-report" ? "html" : "docx";
      const filename = `${activeDetail.contract.title}-${activeDetail.version.versionLabel}-${format}.${ext}`;
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(link.href);
      await loadContractDetail(activeDetail.contract.id, activeDetail.version.id);
      showToast("已导出文件（仅记审计留痕，版本号不变）");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "导出失败");
    }
  };

  const handleFinalizeAction = async (action: "confirm_lock" | "save_draft" | "discard") => {
    if (!activeDetail) return;
    if (action === "save_draft" && canvasDirtyRef.current && canvasPersistErrorRef.current) {
      closeGateDialog.current?.(false);
      setCloseAfterGate(false);
      showToast("本地暂存失败（浏览器存储不可用或已满），请直接点击「保存新版本」");
      return;
    }
    try {
      await apiClient.finalizeContract(activeDetail.contract.id, { action, baseVersionId: activeDetail.version.id });
      closeGateDialog.current?.(false);
      await fetchBootstrap();
      if (closeAfterGate) {
        if (action !== "save_draft") {
          try {
            sessionStorage.removeItem(
              "echoai:draft:" + sessionStorage.getItem("echoai.uid") + ":" + activeDetail.contract.id + ":" + activeDetail.version.id
            );
          } catch {
            // ignore storage errors
          }
        }
        setActiveDetail(null);
        setCanvasExpanded(false);
        setCloseAfterGate(false);
      } else {
        await loadContractDetail(activeDetail.contract.id);
      }
      showToast(
        action === "confirm_lock"
          ? "已锁定定稿并写入审计留痕"
          : action === "save_draft"
            ? "已暂存本地草稿"
            : "已放弃本次未确认修改"
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : "操作被服务端门禁拦截");
    }
  };

  const handleRequestCloseCanvas = () => {
    const canShowCloseGate = Boolean(
      activeDetail &&
        activeDetail.accessLevel !== "viewer" &&
        activeDetail.version.id === activeDetail.contract.currentVersionId &&
        activeDetail.contract.hasUnconfirmedEdits &&
        !activeDetail.contract.submitted
    );
    if (canShowCloseGate) {
      setCloseAfterGate(true);
      closeGateDialog.current?.(true);
      return;
    }
    if (!confirmLeaveUnsavedDraft("关闭合同面板")) return;
    if (activeDetail) {
      try {
        sessionStorage.removeItem(
          "echoai:draft:" + sessionStorage.getItem("echoai.uid") + ":" + activeDetail.contract.id + ":" + activeDetail.version.id
        );
      } catch {
        // ignore storage errors on explicit close
      }
    }
    setActiveDetail(null);
    setCanvasExpanded(false);
  };

  const handleSavePreferences = async (patch: Partial<UserPreferences>) => {
    try {
      const data = await apiClient.updatePreferences(patch);
      setPreferences(data.preferences);
      showToast("个人资料与审查偏好已保存");
    } catch {
      // preserve silent failure behavior
    }
  };

  const handleBookmarkTurn = async (idx: number) => {
    const aiMsg = messages[idx];
    const prevUser = messages[idx - 1];
    if (!aiMsg) return;
    try {
      await apiClient.saveTurn({
        conversationId: activeConvId,
        question: prevUser?.content || "法务问答记录",
        answer: aiMsg.content,
      });
      await fetchBootstrap();
      showToast("已收藏至「已保存」");
    } catch {
      // preserve silent failure behavior
    }
  };

  const handleDeleteContract = async (contractId: string) => {
    const target = contracts.find((item) => item.id === contractId);
    try {
      await apiClient.deleteContract(contractId);
      if (activeDetail?.contract.id === contractId) {
        setActiveDetail(null);
        setCanvasExpanded(false);
      }
      await fetchBootstrap();
      showToast(`已删除合同${target ? `「${target.title}」` : ""}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "删除合同失败");
    }
  };

  const sendMessageRef = useRef(sendMessage);
  sendMessageRef.current = sendMessage;
  const activeDetailRef = useRef(activeDetail);
  activeDetailRef.current = activeDetail;
  const handleSaveManualEditsRef = useRef(handleSaveManualEdits);
  handleSaveManualEditsRef.current = handleSaveManualEdits;
  const handleInsertClauseRef = useRef(handleInsertClause);
  handleInsertClauseRef.current = handleInsertClause;
  const handleExportRef = useRef(handleExport);
  handleExportRef.current = handleExport;
  const handleResolveConflictRef = useRef(handleResolveConflict);
  handleResolveConflictRef.current = handleResolveConflict;
  const handleRequestCloseCanvasRef = useRef(handleRequestCloseCanvas);
  handleRequestCloseCanvasRef.current = handleRequestCloseCanvas;

  const onToggleSidebarCollapse = useCallback(() => setSidebarCollapsed((v) => !v), []);
  const onSidebarSelectView = useCallback((v: MainView) => {
    if (v !== "home" && v !== "chat" && !confirmLeaveUnsavedDraft("切换视图")) return;
    navRequestSeqRef.current += 1;
    setView(v);
    if (v !== "home" && v !== "chat") setCanvasExpanded(false);
  }, [confirmLeaveUnsavedDraft]);
  const onSidebarNewChat = useCallback(() => {
    if (!confirmLeaveUnsavedDraft("新建对话")) return;
    navRequestSeqRef.current += 1;
    setView("home");
    setActiveConvId(null);
    setMessages([]);
    setCanvasExpanded(false);
  }, [confirmLeaveUnsavedDraft]);
  const onOpenSearchModal = useCallback(() => searchDialog.current?.(true), []);
  const onOpenSettingsModal = useCallback(() => settingsDialog.current?.(true), []);
  const onSidebarSelectConversation = useCallback((conv: ConversationRecord) => {
    if (conv.id !== activeConvId && !confirmLeaveUnsavedDraft("切换会话")) return;
    void loadConversation(conv.id, conv.contractId);
  }, [activeConvId, confirmLeaveUnsavedDraft, loadConversation]);
  const onOpenContractGuarded = useCallback(
    (id: string, switchToChat: boolean) => {
      if (activeDetailRef.current?.contract.id !== id && !confirmLeaveUnsavedDraft("切换合同")) return;
      void openContractInPlace(id, switchToChat);
    },
    [confirmLeaveUnsavedDraft, openContractInPlace]
  );
  const onCanvasDirtyChange = useCallback((dirty: boolean, persistFailed = false) => {
    canvasDirtyRef.current = dirty;
    canvasPersistErrorRef.current = persistFailed;
  }, []);

  const onCanvasSelectionAi = useCallback((prompt: string) => {
    if (window.matchMedia("(max-width: 760px)").matches) {
      setMobileChatId(activeDetailRef.current?.contract.id ?? null);
      setView("chat");
    }
    return sendMessageRef.current(prompt);
  }, []);
  const onCanvasToggleExpand = useCallback(() => setCanvasExpanded((v) => !v), []);
  const onCanvasRequestClose = useCallback(() => handleRequestCloseCanvasRef.current(), []);
  const onCanvasRequestFinalize = useCallback(() => {
    setCloseAfterGate(false);
    closeGateDialog.current?.(true);
  }, []);
  const onCanvasSelectVersion = useCallback((vid: string) => {
    const cid = activeDetailRef.current?.contract.id;
    if (cid) void loadContractDetail(cid, vid);
  }, [loadContractDetail]);
  const onCanvasSaveManualEdits = useCallback(
    (changes: ConflictState["pendingChanges"], baseVersionId: string) =>
      handleSaveManualEditsRef.current(changes, baseVersionId),
    []
  );
  const onCanvasInsertClause = useCallback(
    (title: string, body: string) => handleInsertClauseRef.current(title, body),
    []
  );
  const onCanvasExport = useCallback((format: ExportFormat, draft?: ReviewExportDraft) => handleExportRef.current(format, draft), []);
  const onCanvasSendFloatingAi = useCallback((t: string) => sendMessageRef.current(t, true), []);
  const onCanvasClearFloatingReply = useCallback(() => setFloatingReply(null), []);
  const onCanvasRestoreToSplit = useCallback(() => {
    setCanvasExpanded(false);
    setView("chat");
  }, []);
  const onCanvasResolveConflict = useCallback(
    (mode: "reload" | "force_overwrite", latestChanges?: ConflictState["pendingChanges"]) =>
      handleResolveConflictRef.current(mode, latestChanges),
    []
  );

  useEffect(() => {
    if (!activeDetail || (view !== "chat" && view !== "home")) setMobileChatId(null);
  }, [activeDetail, view]);

  const mobileChat = !!activeDetail && mobileChatId === activeDetail.contract.id && !canvasExpanded;
  const showCanvas = Boolean(activeDetail && (view === "home" || view === "chat" || canvasExpanded));

  return (
    <div
      aria-busy={loading}
      inert={loading}
      className={`h-dvh w-screen max-w-full flex overflow-hidden bg-white ${resizing ? "select-none cursor-col-resize" : ""}`}
    >
      <Sidebar
        loading={loading}
        collapsed={sidebarCollapsed}
        onToggleCollapse={onToggleSidebarCollapse}
        view={view}
        onSelectView={onSidebarSelectView}
        onNewChat={onSidebarNewChat}
        onOpenSearch={onOpenSearchModal}
        conversations={conversations}
        activeConvId={activeConvId}
        onSelectConversation={onSidebarSelectConversation}
        preferences={preferences}
        onOpenSettings={onOpenSettingsModal}
        pendingHighCount={unsubmittedContractsCount}
        engineMode={engineMode}
      />

      {!canvasExpanded && (
        <main className="flex-1 min-w-0 flex flex-col relative overflow-hidden bg-white">
          {view === "ledger" && (
            <ContractLedgerView
              contracts={contracts}
              onOpenContract={(id) => void openContractInPlace(id, true)}
              onOpenUpload={() => uploadDialog.current?.(true)}
              onDeleteContract={handleDeleteContract}
            />
          )}

          {view === "kb" && (
            <KnowledgeBaseView canManage={role === "admin" || role === "legal"}
              kbs={kbs}
              playbookRules={playbookRules}
              qaEntries={qaEntries}
              onRefreshBootstrap={async () => {
                await fetchBootstrap();
              }}
              onNotify={showToast}
            />
          )}

          {view === "saved" && (
            <SavedTurnsView
              savedTurns={savedTurns}
              submittedSourceIds={submittedSourceIds}
              onRecommendToKb={async (turn) => {
                try {
                  await apiClient.createKbQa({
                    kbId: kbs[0]?.id || "kb2",
                    category: "general",
                    question: turn.question,
                    answer: turn.answer,
                    sourceType: "saved_turn",
                    sourceId: turn.id,
                  });
                  await fetchBootstrap();
                  showToast("已提交至知识库「待审反哺队列」，等待管理员审核入库");
                } catch (err) {
                  showToast(err instanceof Error ? err.message : "推荐入库失败");
                }
              }}
              onDelete={async (id) => {
                try {
                  await apiClient.deleteSavedTurn(id);
                  await fetchBootstrap();
                  showToast("已移除收藏");
                } catch {
                  // preserve silent failure behavior
                }
              }}
              onNotify={showToast}
            />
          )}

          {view === "home" && (
            <WorkbenchHomeView
              userName={preferences.name}
              contracts={contracts}
              contractPickerOpen={contractPickerOpen}
              onToggleContractPicker={() => setContractPickerOpen((v) => !v)}
              onOpenUpload={() => {
                setContractPickerOpen(false);
                uploadDialog.current?.(true);
              }}
              onSelectContract={(id, switchToChat) => onOpenContractGuarded(id, switchToChat)}
              composerText={composerText}
              onComposerTextChange={setComposerText}
              busyAi={busyAi}
              onSendMessage={(text) => void sendMessage(text)}
            />
          )}

          {view === "chat" && (
            <ChatThreadView
              title={conversations.find((c) => c.id === activeConvId)?.title || "新对话"}
              messages={messages}
              contracts={contracts}
              activeDetail={activeDetail}
              contractPickerOpen={contractPickerOpen}
              onToggleContractPicker={() => setContractPickerOpen((v) => !v)}
              onOpenUpload={() => {
                setContractPickerOpen(false);
                uploadDialog.current?.(true);
              }}
              onSelectContract={(id) => { setMobileChatId(null); onOpenContractGuarded(id, false); }}
              composerText={composerText}
              onComposerTextChange={setComposerText}
              busyAi={busyAi}
              streamingHere={busyAi && streamingConvId === activeConvId}
              streamingText={streamingConvId === activeConvId ? streamingText : ""}
              activeSkillLabel={streamingConvId === activeConvId ? activeSkillLabel : null}
              savedAnswerSet={savedAnswerSet}
              actorName={preferences.name}
              liveDiffPreview={liveDiffPreview}
              applyingFindingId={applyingFindingId}
              onSendMessage={(text) => void sendMessage(text)}
              onPulseClause={uid => { setMobileChatId(null); setLastPulsedUid(uid); }}
              onPreviewFinding={previewFindingOnCanvas}
              onApplyFinding={applyFindingWithLivePreview}
              onIgnoreFinding={(id, reason) => handleDecideFinding(id, "ignored", false, reason)}
              onBookmarkTurn={handleBookmarkTurn}
              onNotify={showToast}
            />
          )}
        </main>
      )}

      {showCanvas && activeDetail && !canvasExpanded && (
        <button type="button" className="echo-mobile-switch" onClick={() => {
          setMobileChatId(mobileChat ? null : activeDetail.contract.id);
          if (!mobileChat) setView("chat");
        }}>{mobileChat ? "查看合同" : "返回会话"}</button>
      )}
      {showCanvas && !canvasExpanded && (
        <div
          onMouseDown={() => setResizing(true)}
          onDoubleClick={() => setCanvasWidth(null)}
          className={`cv-resizer ${resizing ? "is-dragging" : ""}`}
          title="拖拽调节会话与合同窗口宽度（双击恢复半屏）"
        />
      )}

      {showCanvas && activeDetail && (
        <div
          className={`echo-canvas-shell h-full ${mobileChat ? "is-mobile-hidden" : ""} ${
            canvasExpanded ? "is-expanded" : ""
          }`}
          style={
            canvasExpanded
              ? { flex: 1, minWidth: 0 }
              : { width: canvasWidth === null ? "50vw" : `min(${canvasWidth}px, 50vw)` }
          }
        >
          <div className="echo-canvas-inner">
            <ContractCanvas
              key={`${activeDetail.contract.id}:${activeDetail.version.id}:${activeDetail.contract.currentVersionId}:${activeDetail.contract.submitted}`}
              onSelectionAiAction={onCanvasSelectionAi}
              detail={activeDetail}
              expanded={canvasExpanded}
              onToggleExpand={onCanvasToggleExpand}
              onRequestClose={onCanvasRequestClose}
              onRequestFinalize={onCanvasRequestFinalize}
              onSelectVersion={onCanvasSelectVersion}
              reviewRequest={reviewRequest}
              onReviewClosed={() => { setLiveDiffPreview(null); setReviewRequest(undefined); }}
              onWordSaved={async (versionId, message) => {
                const contractId = activeDetail.contract.id;
                const loaded = await loadContractDetail(contractId, versionId, contractId);
                if (loaded) {
                  void fetchBootstrap();
                  showToast(message ?? "Word 文档已保存");
                }
                return loaded;
              }}
              onSaveManualEdits={onCanvasSaveManualEdits}
              onInsertClause={onCanvasInsertClause}
              onExport={onCanvasExport}
              onSendFloatingAi={onCanvasSendFloatingAi}
              floatingReply={floatingReply}
              onClearFloatingReply={onCanvasClearFloatingReply}
              onRestoreToSplit={onCanvasRestoreToSplit}
              busyAi={busyAi}
              preferences={preferences}
              conflict={conflict}
              onResolveConflict={onCanvasResolveConflict}
              lastPulsedClauseUid={lastPulsedUid}
              liveDiffPreview={liveDiffPreview}
              onDirtyChange={onCanvasDirtyChange}
              lastSavedVersionId={lastSavedVersionId}
            />
          </div>
        </div>
      )}

      <DialogSlot ref={settingsDialog}>
        {(open, close) => (
          <SettingsModal
            open={open}
            onClose={close}
            preferences={preferences}
            onSavePreferences={handleSavePreferences}
          />
        )}
      </DialogSlot>

      <DialogSlot ref={closeGateDialog}>
        {(open, close) => (
          <CloseConfirmModal canLock={role !== "staff"}
            open={open}
            onClose={close}
            contract={activeDetail?.contract || null}
            pendingHighCount={pendingHighInActive}
            acceptedCount={acceptedInActive}
            ignoredCount={ignoredInActive}
            actorName={preferences.name}
            onAction={handleFinalizeAction}
            onRunPlaybookReview={async () => {
              close();
              setView("chat");
              await sendMessage("请帮我按 Playbook 红线审查这份合同");
            }}
          />
        )}
      </DialogSlot>

      <DialogSlot ref={uploadDialog}>
        {(open, close) => (
          <UploadContractModal
            open={open}
            onClose={close}
            defaultStance={preferences.stance}
            onCreated={async (contractId, notice) => {
              await fetchBootstrap();
              await openContractInPlace(contractId, true);
              showToast(notice ?? "合同解析成功，已打开 A4 实时画布");
            }}
          />
        )}
      </DialogSlot>

      <DialogSlot ref={searchDialog}>
        {(open, close) => (
          <SearchPalette
            open={open}
            onClose={close}
            conversations={conversations}
            contracts={contracts}
            onSelectConversation={(conv) => {
              if (conv.id !== activeConvId && !confirmLeaveUnsavedDraft("切换会话")) return;
              void loadConversation(conv.id, conv.contractId);
            }}
            onSelectContract={(id) => onOpenContractGuarded(id, true)}
          />
        )}
      </DialogSlot>

      <div className={`echo-toast ${toastShow ? "show" : ""}`} role="status" aria-live="polite">
        {toastMsg}
      </div>
    </div>
  );
}
