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
  MessageRecord,
  PlaybookRuleRecord,
  ReviewFindingRecord,
  SavedTurnRecord,
  UserPreferences,
} from "@/lib/types";
import {
  ContractCanvas,
  type ConflictState,
  type ContractDetailBundle,
  type LiveDiffPreview,
} from "@/components/canvas/ContractCanvas";
import { KnowledgeBaseView } from "@/components/knowledge/KnowledgeBaseView";
import { Sidebar, type MainView } from "@/components/layout/Sidebar";
import { ContractLedgerView } from "@/components/ledger/ContractLedgerView";
import { CloseConfirmModal } from "@/components/modals/CloseConfirmModal";
import { SearchPalette } from "@/components/modals/SearchPalette";
import { SettingsModal } from "@/components/modals/SettingsModal";
import { UploadContractModal } from "@/components/modals/UploadContractModal";
import { SavedTurnsView } from "@/components/saved/SavedTurnsView";
import { ChatThreadView } from "./ChatThreadView";
import {
  DEFAULT_PREFS,
  readInitialNavState,
  readUrlNavState,
  writeNavState,
  type PersistedNavState,
} from "./nav-state";
import { WorkbenchHomeView } from "./WorkbenchHomeView";

export function EchoWorkbench() {
  const [loading, setLoading] = useState(true);
  const [contracts, setContracts] = useState<ContractRecord[]>([]);
  const [conversations, setConversations] = useState<ConversationRecord[]>([]);
  const [kbs, setKbs] = useState<KbLibraryItem[]>([]);
  const [playbookRules, setPlaybookRules] = useState<PlaybookRuleRecord[]>([]);
  const [qaEntries, setQaEntries] = useState<KbQaEntryRecord[]>([]);
  const [savedTurns, setSavedTurns] = useState<SavedTurnRecord[]>([]);
  const [preferences, setPreferences] = useState<UserPreferences>(DEFAULT_PREFS);
  const [engineMode, setEngineMode] = useState<EngineMode>("offline_demo");

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [view, setView] = useState<MainView>("home");
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<MessageRecord[]>([]);
  const [composerText, setComposerText] = useState("");
  const [busyAi, setBusyAi] = useState(false);
  const [streamingText, setStreamingText] = useState("");
  const [activeSkillLabel, setActiveSkillLabel] = useState<string | null>(null);
  const [liveDiffPreview, setLiveDiffPreview] = useState<LiveDiffPreview | null>(null);
  const [applyingFindingId, setApplyingFindingId] = useState<string | null>(null);

  const [activeDetail, setActiveDetail] = useState<ContractDetailBundle | null>(null);
  const [canvasVisible, setCanvasVisible] = useState(false);
  const [canvasExpanded, setCanvasExpanded] = useState(false);
  const [canvasWidth, setCanvasWidth] = useState(580);
  const [resizing, setResizing] = useState(false);
  const [floatingReply, setFloatingReply] = useState<string | null>(null);
  const [conflict, setConflict] = useState<ConflictState | null>(null);
  const [lastPulsedUid, setLastPulsedUid] = useState<string | null>(null);

  const [contractPickerOpen, setContractPickerOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [closeGateOpen, setCloseGateOpen] = useState(false);
  const [closeAfterGate, setCloseAfterGate] = useState(false);

  const [toastMsg, setToastMsg] = useState("");
  const [toastShow, setToastShow] = useState(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const navRestoredRef = useRef(false);
  const hasSyncedInitialNavRef = useRef(false);
  const nextNavHistoryModeRef = useRef<"push" | "replace">("replace");
  const navRequestSeqRef = useRef(0);
  const navSnapshotRef = useRef<PersistedNavState>({ view: "home", convId: null, contractId: null });
  navSnapshotRef.current = {
    view,
    convId: activeConvId,
    contractId: activeDetail?.contract.id ?? null,
  };

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setToastShow(true);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastShow(false), 3000);
  }, []);

  useEffect(() => {
    if (activeDetail) {
      const raf = requestAnimationFrame(() => setCanvasVisible(true));
      return () => cancelAnimationFrame(raf);
    } else {
      setCanvasVisible(false);
    }
  }, [activeDetail]);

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

  const loadContractDetail = useCallback(async (contractId: string, versionId?: string) => {
    try {
      const data = await apiClient.getContractDetail(contractId, versionId);
      setActiveDetail(data);
      setConflict(null);
    } catch {
      // ignore failed detail load
    }
  }, []);

  const loadConversation = useCallback(
    async (convId: string) => {
      const seq = ++navRequestSeqRef.current;
      try {
        const data = await apiClient.getConversation(convId);
        if (navRequestSeqRef.current !== seq) return;
        let detailData: ContractDetailBundle | null = null;
        if (data.conversation?.contractId) {
          try {
            detailData = await apiClient.getContractDetail(data.conversation.contractId);
            if (navRequestSeqRef.current !== seq) return;
          } catch {
            if (navRequestSeqRef.current !== seq) return;
            showToast("关联的合同详情加载失败，已清空右侧画布");
          }
        }
        setActiveConvId(convId);
        setMessages(data.messages || []);
        setActiveDetail(detailData);
        if (!detailData) setCanvasExpanded(false);
        setConflict(null);
        setView("chat");
      } catch {
        if (navRequestSeqRef.current !== seq) return;
        showToast("加载会话失败");
      }
    },
    [showToast]
  );

  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      const savedNav = readInitialNavState();
      const data = await fetchBootstrap();
      if (cancelled) return;
      const availableContracts = new Set((data?.contracts || []).map((c) => c.id));
      const availableConvs = new Set((data?.conversations || []).map((c) => c.id));

      if (savedNav.view === "chat" && savedNav.convId && availableConvs.has(savedNav.convId)) {
        await loadConversation(savedNav.convId);
        if (!cancelled && savedNav.contractId && availableContracts.has(savedNav.contractId)) {
          await loadContractDetail(savedNav.contractId);
        }
      } else if (savedNav.view === "ledger" || savedNav.view === "kb" || savedNav.view === "saved") {
        setView(savedNav.view);
      } else {
        setView("home");
        if (savedNav.contractId && availableContracts.has(savedNav.contractId)) {
          await loadContractDetail(savedNav.contractId);
        }
      }
      if (!cancelled) {
        navRestoredRef.current = true;
        setLoading(false);
      }
    };
    init().catch(() => {
      if (!cancelled) {
        navRestoredRef.current = true;
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [fetchBootstrap, loadContractDetail, loadConversation]);

  useEffect(() => {
    if (loading || !navRestoredRef.current) return;
    const mode: "push" | "replace" = !hasSyncedInitialNavRef.current ? "replace" : nextNavHistoryModeRef.current;
    hasSyncedInitialNavRef.current = true;
    nextNavHistoryModeRef.current = "push";
    writeNavState(
      { view, convId: activeConvId, contractId: activeDetail?.contract.id ?? null },
      mode
    );
  }, [loading, view, activeConvId, activeDetail?.contract.id]);

  useEffect(() => {
    const onPopState = () => {
      if (!navRestoredRef.current) return;
      const seq = ++navRequestSeqRef.current;
      const target = readUrlNavState();

      void (async () => {
        const current = navSnapshotRef.current;
        let nextConvId: string | null = null;
        let nextMessages: MessageRecord[] | null = null;

        if (target.view === "chat" && target.convId) {
          if (target.convId === current.convId) {
            nextConvId = target.convId;
          } else {
            try {
              const convData = await apiClient.getConversation(target.convId);
              if (navRequestSeqRef.current !== seq) return;
              nextConvId = target.convId;
              nextMessages = convData.messages || [];
            } catch {
              if (navRequestSeqRef.current !== seq) return;
              nextConvId = null;
              nextMessages = [];
            }
          }
        }

        const desiredContractId = target.view === "home" || target.view === "chat" ? target.contractId : null;
        let nextDetail: ContractDetailBundle | null | undefined = undefined;
        let resolvedContractId = current.contractId;

        if (desiredContractId) {
          if (current.contractId !== desiredContractId) {
            try {
              const detailData = await apiClient.getContractDetail(desiredContractId);
              if (navRequestSeqRef.current !== seq) return;
              nextDetail = detailData;
              resolvedContractId = detailData.contract.id;
            } catch {
              if (navRequestSeqRef.current !== seq) return;
              nextDetail = null;
              resolvedContractId = null;
            }
          }
        } else if (current.contractId !== null) {
          nextDetail = null;
          resolvedContractId = null;
        }

        if (navRequestSeqRef.current !== seq) return;

        const targetView: MainView = target.view === "chat" && !nextConvId ? "home" : target.view;
        const targetConvId = targetView === "chat" ? nextConvId : null;
        const targetContractId = targetView === "home" || targetView === "chat" ? resolvedContractId : null;

        const stateChanged =
          targetView !== current.view ||
          targetConvId !== current.convId ||
          targetContractId !== current.contractId;

        if (stateChanged) {
          nextNavHistoryModeRef.current = "replace";
        }

        setView(targetView);
        if (targetView === "chat") {
          setActiveConvId(targetConvId);
          if (nextMessages !== null) setMessages(nextMessages);
        } else {
          setActiveConvId(null);
          setMessages([]);
        }

        if (nextDetail !== undefined) {
          if (nextDetail === null) {
            setCanvasVisible(false);
            setActiveDetail(null);
            setCanvasExpanded(false);
            setConflict(null);
          } else {
            setActiveDetail(nextDetail);
            setConflict(null);
          }
        }
        if (targetView !== "home" && targetView !== "chat") {
          setCanvasExpanded(false);
        }

        if (!stateChanged) {
          writeNavState({ view: targetView, convId: targetConvId, contractId: targetContractId }, "replace");
        }
      })();
    };

    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((v) => !v);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "n") {
        e.preventDefault();
        navRequestSeqRef.current += 1;
        setView("home");
        setActiveConvId(null);
        setMessages([]);
        setCanvasExpanded(false);
      } else if (e.key === "Escape") {
        setSearchOpen(false);
        setSettingsOpen(false);
        setUploadOpen(false);
        setContractPickerOpen(false);
        setCloseGateOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!resizing) return;
    const onMove = (e: MouseEvent) => {
      const nextW = window.innerWidth - e.clientX;
      setCanvasWidth(Math.min(Math.max(380, nextW), Math.max(420, window.innerWidth - 360)));
    };
    const onUp = () => setResizing(false);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [resizing]);

  const pendingHighInActive = useMemo(
    () => (activeDetail?.findings || []).filter((f) => f.riskLevel === "high" && f.status === "pending").length,
    [activeDetail]
  );
  const savedAnswerSet = useMemo(() => new Set(savedTurns.map((s) => s.answer)), [savedTurns]);

  const openContractInPlace = async (contractId: string, switchToChat = false) => {
    setContractPickerOpen(false);
    if (!switchToChat) {
      await loadContractDetail(contractId);
      return;
    }

    const seq = ++navRequestSeqRef.current;
    let detailData: ContractDetailBundle | null = null;
    try {
      detailData = await apiClient.getContractDetail(contractId);
      if (navRequestSeqRef.current !== seq) return;
    } catch {
      if (navRequestSeqRef.current !== seq) return;
      showToast("加载合同详情失败");
    }

    const existing = conversations.find((c) => c.contractId === contractId);
    if (existing) {
      try {
        const convData = await apiClient.getConversation(existing.id);
        if (navRequestSeqRef.current !== seq) return;
        setActiveDetail(detailData);
        if (!detailData) setCanvasExpanded(false);
        setConflict(null);
        setActiveConvId(existing.id);
        setMessages(convData.messages || []);
        setView("chat");
      } catch {
        if (navRequestSeqRef.current !== seq) return;
        if (detailData) {
          setActiveDetail(detailData);
          setConflict(null);
        }
      }
      return;
    }

    const c = contracts.find((item) => item.id === contractId);
    try {
      const created = await apiClient.createConversation({
        title: `修订：${c?.title || "本地合同"}`,
        contractId,
      });
      if (navRequestSeqRef.current !== seq) return;
      await fetchBootstrap();
      if (navRequestSeqRef.current !== seq) return;
      setActiveDetail(detailData);
      if (!detailData) setCanvasExpanded(false);
      setConflict(null);
      setActiveConvId(created.conversation.id);
      setMessages([]);
      setView("chat");
    } catch {
      if (navRequestSeqRef.current !== seq) return;
      if (detailData) {
        setActiveDetail(detailData);
        setConflict(null);
      }
    }
  };

  const sendMessage = async (textOverride?: string, fromFloating = false) => {
    const content = (textOverride ?? composerText).trim();
    if (!content || busyAi) return;
    if (!textOverride) setComposerText("");
    setBusyAi(true);
    setStreamingText("");
    setActiveSkillLabel(null);

    try {
      let convId = activeConvId;
      if (!convId) {
        const created = await apiClient.createConversation({
          title: content.slice(0, 26),
          contractId: activeDetail?.contract.id ?? null,
        });
        convId = created.conversation.id;
        setActiveConvId(convId);
        if (!fromFloating) setView("chat");
      }

      const { donePayload, abortedByError } = await apiClient.streamConversationMessage(
        convId,
        { content, baseVersionId: activeDetail?.version.id },
        {
          onSkillStart: (label) => setActiveSkillLabel(`正在调用技能：${label}…`),
          onSkillDone: (label, summary) => setActiveSkillLabel(`${label} · ${summary}`),
          onDelta: (text) => setStreamingText((prev) => prev + text),
          onErrorEvent: (ev) => {
            if (ev.status === 409 && ev.latestVersion) {
              setConflict({
                message: ev.error || "条款存在并发修订冲突",
                conflictingClauseUids: ev.conflictingClauseUids || [],
                latestVersion: ev.latestVersion,
                pendingChanges: [],
              });
              showToast("检测到条款并发冲突（409），请在画布顶部处理");
            } else {
              showToast(ev.error || "发送失败");
            }
          },
        }
      );

      if (abortedByError) return;

      try {
        const convData = await apiClient.getConversation(convId);
        setMessages(convData.messages || []);
      } catch {
        // ignore refresh error
      }

      if (fromFloating && donePayload?.message?.content) {
        setFloatingReply(donePayload.message.content);
      }

      if (activeDetail && (donePayload?.version || donePayload?.contract || donePayload?.review)) {
        await loadContractDetail(activeDetail.contract.id);
        const focusUid = donePayload.version?.focusClauseUid;
        if (focusUid) setLastPulsedUid(focusUid);
        if (donePayload.review || donePayload.invokedSkills?.includes("run_playbook_review")) {
          showToast("EchoAI 已完成合同风险分析，请在对话卡片中查看与一键修改");
        } else if (donePayload.version?.versionLabel) {
          showToast(`EchoAI 已生成新版本 ${donePayload.version.versionLabel}`);
        }
      }
      await fetchBootstrap();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "发送失败");
    } finally {
      setBusyAi(false);
      setStreamingText("");
      setActiveSkillLabel(null);
    }
  };

  const previewFindingOnCanvas = (finding: ReviewFindingRecord) => {
    if (!activeDetail || !finding.suggestion) return;
    if (liveDiffPreview?.clauseUid === finding.clauseUid && !liveDiffPreview.isAnimating) {
      setLiveDiffPreview(null);
      return;
    }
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
    applySuggestion: boolean
  ) => {
    if (!activeDetail) return;
    try {
      await apiClient.decideFinding(activeDetail.contract.id, findingId, {
        status,
        applySuggestion,
        baseVersionId: activeDetail.version.id,
      });
      await loadContractDetail(activeDetail.contract.id);
      await fetchBootstrap();
      showToast(status === "accepted" ? "已采纳建议并生成新版本" : "已忽略该风险并记录审计");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "处置风险项失败");
    }
  };

  const applyFindingWithLivePreview = async (finding: ReviewFindingRecord) => {
    if (!activeDetail || applyingFindingId) return;
    setApplyingFindingId(finding.id);
    try {
      const clause = activeDetail.version.clauses.find((c) => c.clauseUid === finding.clauseUid);
      if (clause && finding.suggestion) {
        const tokens = diffText(clause.body, finding.suggestion);
        const total = tokens.length;
        const step = Math.max(1, Math.ceil(total / 12));
        for (let count = step; count <= total; count += step) {
          setLiveDiffPreview({
            clauseUid: finding.clauseUid,
            tokens,
            revealedCount: Math.min(count, total),
            statusLabel: "AI 正在实时修订（红删绿增）…",
            isAnimating: true,
          });
          await new Promise((r) => setTimeout(r, 42));
        }
        setLiveDiffPreview({
          clauseUid: finding.clauseUid,
          tokens,
          revealedCount: total,
          statusLabel: "AI 正在写入新版本…",
          isAnimating: true,
        });
      }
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
  ): Promise<boolean> => {
    if (!activeDetail) return false;
    try {
      const data = await apiClient.reviseContract(activeDetail.contract.id, { baseVersionId, changes });
      await loadContractDetail(activeDetail.contract.id);
      await fetchBootstrap();
      if (changes[0]?.clauseUid) setLastPulsedUid(changes[0].clauseUid);
      showToast(`手动修订已保存为 ${data.version?.versionLabel || "新版本"}`);
      return true;
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setConflict({
          message: err.message || "同条款已被其他修订更新",
          conflictingClauseUids: (err.data.conflictingClauseUids as string[]) || [],
          latestVersion: err.data.latestVersion as ConflictState["latestVersion"],
          pendingChanges: changes,
        });
        return false;
      }
      showToast(err instanceof Error ? err.message : "保存修订失败");
      return false;
    }
  };

  const handleInsertClause = async (title: string, body: string) => {
    if (!activeDetail) return;
    const uid = `cl_custom_${Date.now().toString(36)}`;
    const ok = await handleSaveManualEdits([{ clauseUid: uid, body: `${title}\n${body}` }], activeDetail.version.id);
    if (ok) showToast("已插入新条款并生成新版本");
  };

  const handleResolveConflict = async (mode: "reload" | "force_overwrite") => {
    if (!activeDetail || !conflict) return;
    if (mode === "reload") {
      await loadContractDetail(activeDetail.contract.id);
      setConflict(null);
      showToast("已刷新为服务端最新版本");
      return;
    }
    if (conflict.pendingChanges.length > 0) {
      const ok = await handleSaveManualEdits(conflict.pendingChanges, conflict.latestVersion.id);
      if (ok) setConflict(null);
    } else {
      setConflict(null);
    }
  };

  const handleExport = async (format: ExportFormat) => {
    if (!activeDetail) return;
    try {
      const blob = await apiClient.exportContract(activeDetail.contract.id, format, activeDetail.version.id);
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
    } catch {
      showToast("导出失败");
    }
  };

  const handleFinalizeAction = async (action: "confirm_lock" | "save_draft" | "discard") => {
    if (!activeDetail) return;
    try {
      await apiClient.finalizeContract(activeDetail.contract.id, { action, baseVersionId: activeDetail.version.id });
      setCloseGateOpen(false);
      await fetchBootstrap();
      if (closeAfterGate) {
        setCanvasVisible(false);
        setTimeout(() => {
          setActiveDetail(null);
          setCanvasExpanded(false);
          setCloseAfterGate(false);
        }, 240);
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
    if (activeDetail && activeDetail.contract.hasUnconfirmedEdits && !activeDetail.contract.submitted) {
      setCloseAfterGate(true);
      setCloseGateOpen(true);
    } else {
      setCanvasVisible(false);
      setTimeout(() => {
        setActiveDetail(null);
        setCanvasExpanded(false);
      }, 240);
    }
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
        setCanvasVisible(false);
        setActiveDetail(null);
        setCanvasExpanded(false);
      }
      await fetchBootstrap();
      showToast(`已删除合同${target ? `「${target.title}」` : ""}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "删除合同失败");
    }
  };

  if (loading) {
    return (
      <div className="h-dvh flex items-center justify-center bg-white text-[#4e565f] text-[14px]">
        正在加载 EchoAI 工作台...
      </div>
    );
  }

  const showCanvas = Boolean(activeDetail && (view === "home" || view === "chat" || canvasExpanded));

  return (
    <div
      className={`h-dvh w-screen max-w-full flex overflow-hidden bg-white ${resizing ? "select-none cursor-col-resize" : ""}`}
    >
      <Sidebar
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
        view={view}
        onSelectView={(v) => {
          navRequestSeqRef.current += 1;
          setView(v);
          if (v !== "home" && v !== "chat") setCanvasExpanded(false);
        }}
        onNewChat={() => {
          navRequestSeqRef.current += 1;
          setView("home");
          setActiveConvId(null);
          setMessages([]);
          setCanvasExpanded(false);
        }}
        onOpenSearch={() => setSearchOpen(true)}
        conversations={conversations}
        activeConvId={activeConvId}
        onSelectConversation={(conv) => void loadConversation(conv.id)}
        preferences={preferences}
        onOpenSettings={() => setSettingsOpen(true)}
        pendingHighCount={contracts.filter((c) => !c.submitted).length}
        engineMode={engineMode}
      />

      {!canvasExpanded && (
        <main className="flex-1 min-w-0 flex flex-col relative overflow-hidden bg-white">
          {view === "ledger" && (
            <ContractLedgerView
              contracts={contracts}
              onOpenContract={(id) => void openContractInPlace(id, true)}
              onOpenUpload={() => setUploadOpen(true)}
              onDeleteContract={handleDeleteContract}
            />
          )}

          {view === "kb" && (
            <KnowledgeBaseView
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
              submittedSourceIds={
                new Set(
                  qaEntries
                    .filter((q) => q.sourceType === "saved_turn" && q.sourceId && q.status !== "rejected")
                    .map((q) => q.sourceId as string)
                )
              }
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
                setUploadOpen(true);
              }}
              onSelectContract={(id, switchToChat) => void openContractInPlace(id, switchToChat)}
              composerText={composerText}
              onComposerTextChange={setComposerText}
              busyAi={busyAi}
              onSendMessage={(text) => void sendMessage(text)}
              onNotify={showToast}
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
                setUploadOpen(true);
              }}
              onSelectContract={(id) => void openContractInPlace(id, false)}
              composerText={composerText}
              onComposerTextChange={setComposerText}
              busyAi={busyAi}
              streamingText={streamingText}
              activeSkillLabel={activeSkillLabel}
              savedAnswerSet={savedAnswerSet}
              actorName={preferences.name}
              liveDiffPreview={liveDiffPreview}
              applyingFindingId={applyingFindingId}
              onSendMessage={(text) => void sendMessage(text)}
              onPulseClause={setLastPulsedUid}
              onPreviewFinding={previewFindingOnCanvas}
              onApplyFinding={applyFindingWithLivePreview}
              onIgnoreFinding={(id) => handleDecideFinding(id, "ignored", false)}
              onBookmarkTurn={handleBookmarkTurn}
              onNotify={showToast}
            />
          )}
        </main>
      )}

      {showCanvas && !canvasExpanded && (
        <div
          onMouseDown={() => setResizing(true)}
          onDoubleClick={() => setCanvasWidth(580)}
          className={`cv-resizer ${resizing ? "is-dragging" : ""}`}
          title="拖拽调节会话与合同窗口宽度（双击恢复默认）"
        />
      )}

      {showCanvas && activeDetail && (
        <div
          className={`echo-canvas-shell h-full ${canvasVisible ? "is-open" : ""} ${
            canvasExpanded ? "is-expanded" : ""
          } ${resizing ? "is-resizing" : ""}`}
          style={
            canvasExpanded
              ? { flex: 1, minWidth: 0 }
              : { width: canvasVisible ? `min(${canvasWidth}px, 50vw)` : 0 }
          }
        >
          <div className="echo-canvas-inner">
            <ContractCanvas
              key={`${activeDetail.contract.id}:${activeDetail.version.id}:${activeDetail.contract.currentVersionId}:${activeDetail.contract.submitted}:${canvasVisible}`}
              onSelectionAiAction={(prompt) => sendMessage(prompt)}
              detail={activeDetail}
              expanded={canvasExpanded}
              onToggleExpand={() => setCanvasExpanded((v) => !v)}
              onRequestClose={handleRequestCloseCanvas}
              onRequestFinalize={() => {
                setCloseAfterGate(false);
                setCloseGateOpen(true);
              }}
              onSelectVersion={(vid) => void loadContractDetail(activeDetail.contract.id, vid)}
              onSaveManualEdits={handleSaveManualEdits}
              onInsertClause={handleInsertClause}
              onExport={handleExport}
              onSendFloatingAi={(t) => sendMessage(t, true)}
              floatingReply={floatingReply}
              onClearFloatingReply={() => setFloatingReply(null)}
              onRestoreToSplit={() => {
                setCanvasExpanded(false);
                setView("chat");
              }}
              busyAi={busyAi}
              preferences={preferences}
              conflict={conflict}
              onResolveConflict={handleResolveConflict}
              lastPulsedClauseUid={lastPulsedUid}
              liveDiffPreview={liveDiffPreview}
            />
          </div>
        </div>
      )}

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        preferences={preferences}
        onSavePreferences={handleSavePreferences}
      />

      <CloseConfirmModal
        open={closeGateOpen}
        onClose={() => setCloseGateOpen(false)}
        contract={activeDetail?.contract || null}
        pendingHighCount={pendingHighInActive}
        totalFindingsCount={(activeDetail?.findings || []).length}
        acceptedCount={(activeDetail?.findings || []).filter((f) => f.status === "accepted").length}
        ignoredCount={(activeDetail?.findings || []).filter((f) => f.status === "ignored").length}
        actorName={preferences.name}
        onAction={handleFinalizeAction}
        onRunPlaybookReview={async () => {
          setCloseGateOpen(false);
          setView("chat");
          await sendMessage("请帮我按 Playbook 红线审查这份合同");
        }}
      />

      <UploadContractModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        defaultStance={preferences.stance}
        onCreated={async (contractId, notice) => {
          await fetchBootstrap();
          await openContractInPlace(contractId, true);
          showToast(notice ?? "合同解析成功，已打开 A4 实时画布");
        }}
      />

      <SearchPalette
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        conversations={conversations}
        contracts={contracts}
        onSelectConversation={(conv) => void loadConversation(conv.id)}
        onSelectContract={(id) => void openContractInPlace(id, true)}
      />

      <div className={`echo-toast ${toastShow ? "show" : ""}`} role="status" aria-live="polite">
        {toastMsg}
      </div>
    </div>
  );
}
