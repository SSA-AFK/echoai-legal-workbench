"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Bookmark,
  Check,
  ChevronDown,
  Copy,
  FileText,
  Mic,
  Plus,
  Share,
  Sparkles,
} from "lucide-react";
import type {
  ContractRecord,
  ConversationRecord,
  EngineMode,
  ExportFormat,
  KbQaEntryRecord,
  MessageRecord,
  PlaybookRuleRecord,
  SavedTurnRecord,
  UserPreferences,
} from "@/lib/types";
import { Sidebar, type MainView } from "./Sidebar";
import { ContractCanvas, type ConflictState, type ContractDetailBundle } from "./ContractCanvas";
import { ContractLedgerView, KnowledgeBaseView, SavedTurnsView, type KbLibraryItem } from "./LedgerAndKbViews";
import { CloseConfirmModal, SearchPalette, SettingsModal, UploadContractModal } from "./WorkbenchModals";

const DEFAULT_PREFS: UserPreferences = {
  name: "Olivia",
  dept: "法务部",
  role: "企业法务 · 合同审查人（知识库只读）",
  email: "olivia.chen@xingchen.com",
  company: "星辰智联科技有限公司",
  stance: "甲方",
  exportFmt: "docx-redline",
  fontFamily: "",
  fontSize: "13.5px",
  headerFooter: true,
  lang: "zh-CN",
  notify: true,
};

/** 对齐 ToB.html 问候语逐字呈现 + 循环重播动效 */
function AnimatedGreeting({ name }: { name: string }) {
  const [phase, setPhase] = useState<"init" | "in" | "out">("init");

  const text = useMemo(() => {
    const h = new Date().getHours();
    const prefix =
      h < 6 ? "凌晨了，" : h < 11 ? "早上好，" : h < 14 ? "中午好，" : h < 18 ? "下午好，" : "晚上好，";
    return `${prefix}${name}`;
  }, [name]);

  const chars = useMemo(() => Array.from(text), [text]);

  useEffect(() => {
    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setPhase("in");
      return;
    }

    const IN_STEP = 62;
    const IN_DUR = 340;
    const HOLD = 3000;
    const OUT_STEP = 26;
    const OUT_DUR = 260;
    const GAP = 640;

    let timer: ReturnType<typeof setTimeout>;
    const show = () => {
      setPhase("in");
      timer = setTimeout(hide, IN_STEP * Math.max(0, chars.length - 1) + IN_DUR + HOLD);
    };
    const hide = () => {
      setPhase("out");
      timer = setTimeout(show, OUT_STEP * Math.max(0, chars.length - 1) + OUT_DUR + GAP);
    };

    timer = setTimeout(show, 200);
    return () => clearTimeout(timer);
  }, [chars.length, text]);

  return (
    <h1
      className="text-[24px] font-semibold tracking-[-0.025em] leading-[1.4] text-[#131a22]"
      aria-label={text}
    >
      {chars.map((ch, idx) => {
        const isIn = phase === "in";
        const delay = isIn ? idx * 62 : idx * 26;
        const duration = isIn ? 340 : 260;
        return (
          <span
            key={`${idx}-${ch}`}
            aria-hidden="true"
            className={`greeting-ch ${isIn ? "in" : ""}`}
            style={{
              transitionDelay: `${delay}ms`,
              transitionDuration: `${duration}ms`,
            }}
          >
            {ch === " " ? "\u00a0" : ch}
          </span>
        );
      })}
    </h1>
  );
}

/** 对齐 ToB.html Agent 工作记录行（绿勾 + 标题 + 步骤·耗时 + 折叠箭头） */
function AgentTraceRow({
  steps,
  durationSec,
  engineMode,
}: {
  steps: string[];
  durationSec?: number | null;
  engineMode?: EngineMode | null;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="mb-1">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex items-center gap-3 w-full py-1.5 px-2 -mx-2 rounded-[6px] text-left hover:bg-[#ebeff2] active:scale-[0.996] transition cursor-pointer"
      >
        <span className="w-[17px] h-[17px] shrink-0 text-[#007d51] flex items-center justify-center">
          <Check className="w-[17px] h-[17px]" strokeWidth={2.4} />
        </span>
        <span className="text-[14px] font-medium leading-5 text-[#131a22]">
          已完成 {steps.length} 步自动路由
        </span>
        <span className="text-[14px] leading-5 text-[#4e565f]">
          {durationSec ? `${durationSec.toFixed(1)}s` : ""}
          {engineMode === "live_llm" ? " · 实时模型" : ""}
        </span>
        <ChevronDown
          className={`ml-auto w-4 h-4 shrink-0 text-[#9ca3af] transition-transform duration-[160ms] ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>
      {open && (
        <div className="pt-1 pb-2 pl-[29px] flex flex-col gap-2">
          {steps.map((s, si) => (
            <div key={si} className="flex items-start gap-2 text-[13px] leading-5 text-[#4e565f]">
              <span className="w-[5px] h-[5px] rounded-full bg-[#9ca3af] mt-[8px] shrink-0" />
              <span>{s}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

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
  const [busyReview, setBusyReview] = useState(false);

  // Live Canvas state + smooth slide-in open state
  const [activeDetail, setActiveDetail] = useState<ContractDetailBundle | null>(null);
  const [canvasVisible, setCanvasVisible] = useState(false);
  const [canvasExpanded, setCanvasExpanded] = useState(false);
  const [canvasWidth, setCanvasWidth] = useState(580);
  const [resizing, setResizing] = useState(false);
  const [floatingReply, setFloatingReply] = useState<string | null>(null);
  const [conflict, setConflict] = useState<ConflictState | null>(null);
  const [lastPulsedUid, setLastPulsedUid] = useState<string | null>(null);

  // Popovers & Modals
  const [contractPickerOpen, setContractPickerOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [closeGateOpen, setCloseGateOpen] = useState(false);
  const [closeAfterGate, setCloseAfterGate] = useState(false);

  // Toast with smooth fade in/out
  const [toastMsg, setToastMsg] = useState("");
  const [toastShow, setToastShow] = useState(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Chat scroll & jump-to-bottom button
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const [showJumpBtn, setShowJumpBtn] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setToastShow(true);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastShow(false), 3000);
  }, []);

  // Trigger slide-in animation when activeDetail changes from null -> non-null
  useEffect(() => {
    if (activeDetail) {
      const raf = requestAnimationFrame(() => setCanvasVisible(true));
      return () => cancelAnimationFrame(raf);
    } else {
      setCanvasVisible(false);
    }
  }, [activeDetail]);

  const fetchBootstrap = useCallback(async () => {
    const res = await fetch("/api/bootstrap");
    if (!res.ok) return;
    const data = await res.json();
    setContracts(data.contracts || []);
    setConversations(data.conversations || []);
    setKbs(data.kbs || []);
    setPlaybookRules(data.playbookRules || []);
    setQaEntries(data.qaEntries || []);
    setSavedTurns(data.savedTurns || []);
    if (data.preferences) setPreferences(data.preferences);
    if (data.engineMode) setEngineMode(data.engineMode);
  }, []);

  const loadContractDetail = useCallback(async (contractId: string, versionId?: string) => {
    const qs = versionId ? `?versionId=${encodeURIComponent(versionId)}` : "";
    const res = await fetch(`/api/contracts/${contractId}${qs}`);
    if (!res.ok) return;
    const data = (await res.json()) as ContractDetailBundle;
    setActiveDetail(data);
    setConflict(null);
  }, []);

  const loadConversation = useCallback(
    async (convId: string) => {
      const res = await fetch(`/api/conversations/${convId}`);
      if (!res.ok) return;
      const data = await res.json();
      setActiveConvId(convId);
      setMessages(data.messages || []);
      setView("chat");
      if (data.conversation?.contractId) {
        await loadContractDetail(data.conversation.contractId);
      }
    },
    [loadContractDetail]
  );

  useEffect(() => {
    fetchBootstrap().finally(() => setLoading(false));
  }, [fetchBootstrap]);

  // Global keyboard shortcuts (Ctrl/Cmd+N, Ctrl/Cmd+K, Esc)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((v) => !v);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "n") {
        e.preventDefault();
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

  // Resizable split pane drag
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

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  const handleChatScroll = () => {
    const el = chatScrollRef.current;
    if (!el) return;
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowJumpBtn(distFromBottom > 120);
  };

  const pendingHighInActive = useMemo(
    () => (activeDetail?.findings || []).filter((f) => f.riskLevel === "high" && f.status === "pending").length,
    [activeDetail]
  );

  const savedAnswerSet = useMemo(() => new Set(savedTurns.map((s) => s.answer)), [savedTurns]);

  const openContractInPlace = async (contractId: string, switchToChat = false) => {
    await loadContractDetail(contractId);
    setContractPickerOpen(false);
    if (switchToChat) {
      const existing = conversations.find((c) => c.contractId === contractId);
      if (existing) {
        await loadConversation(existing.id);
      } else {
        const c = contracts.find((item) => item.id === contractId);
        const res = await fetch("/api/conversations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: `修订：${c?.title || "本地合同"}`,
            contractId,
          }),
        });
        if (res.ok) {
          const created = await res.json();
          await fetchBootstrap();
          setActiveConvId(created.conversation.id);
          setMessages([]);
          setView("chat");
        }
      }
    }
  };

  const sendMessage = async (textOverride?: string, fromFloating = false) => {
    const content = (textOverride ?? composerText).trim();
    if (!content || busyAi) return;
    if (!textOverride) setComposerText("");
    setBusyAi(true);

    try {
      let convId = activeConvId;
      if (!convId) {
        const createRes = await fetch("/api/conversations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: content.slice(0, 26),
            contractId: activeDetail?.contract.id ?? null,
          }),
        });
        const created = await createRes.json();
        convId = created.conversation.id;
        setActiveConvId(convId);
        if (!fromFloating) setView("chat");
      }

      const payload: Record<string, unknown> = { content };
      if (activeDetail) {
        payload.baseVersionId = activeDetail.version.id;
      }

      const res = await fetch(`/api/conversations/${convId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();

      if (res.status === 409 && data.latestVersion) {
        setConflict({
          message: data.error || "条款存在并发修订冲突",
          conflictingClauseUids: data.conflictingClauseUids || [],
          latestVersion: data.latestVersion,
          pendingChanges: [],
        });
        showToast("检测到条款并发冲突（409），请在画布顶部处理");
        return;
      }

      if (!res.ok) {
        showToast(data.error || "发送失败");
        return;
      }

      const convRes = await fetch(`/api/conversations/${convId}`);
      if (convRes.ok) {
        const convData = await convRes.json();
        setMessages(convData.messages || []);
      }

      if (fromFloating && data.message?.content) {
        setFloatingReply(data.message.content);
      }

      if (activeDetail && (data.version || data.contract)) {
        await loadContractDetail(activeDetail.contract.id);
        const focusUid = data.version?.focusClauseUid;
        if (focusUid) setLastPulsedUid(focusUid);
        showToast(`EchoAI 已生成新版本 ${data.version?.versionLabel || ""}`);
      }
      await fetchBootstrap();
    } finally {
      setBusyAi(false);
    }
  };

  const handleRunPlaybookReview = async () => {
    if (!activeDetail) return;
    setBusyReview(true);
    try {
      const res = await fetch(`/api/contracts/${activeDetail.contract.id}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category: activeDetail.contract.category,
          stance: activeDetail.contract.stance,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Playbook 审查失败");
        return;
      }
      await loadContractDetail(activeDetail.contract.id);
      await fetchBootstrap();
      const highCnt = (data.currentFindings || []).filter(
        (f: { riskLevel: string; status: string }) => f.riskLevel === "high" && f.status === "pending"
      ).length;
      showToast(`Playbook 审查完成：检出 ${highCnt} 项待处置高风险`);
    } finally {
      setBusyReview(false);
    }
  };

  const handleSaveManualEdits = async (
    changes: Array<{ clauseUid: string; body: string }>,
    baseVersionId: string
  ): Promise<boolean> => {
    if (!activeDetail) return false;
    const res = await fetch(`/api/contracts/${activeDetail.contract.id}/revise`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ baseVersionId, changes }),
    });
    const data = await res.json();
    if (res.status === 409) {
      setConflict({
        message: data.error || "同条款已被其他修订更新",
        conflictingClauseUids: data.conflictingClauseUids || [],
        latestVersion: data.latestVersion,
        pendingChanges: changes,
      });
      return false;
    }
    if (!res.ok) {
      showToast(data.error || "保存修订失败");
      return false;
    }
    await loadContractDetail(activeDetail.contract.id);
    await fetchBootstrap();
    if (changes[0]?.clauseUid) setLastPulsedUid(changes[0].clauseUid);
    showToast(`手动修订已保存为 ${data.version?.versionLabel || "新版本"}`);
    return true;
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

  const handleDecideFinding = async (
    findingId: string,
    status: "accepted" | "ignored",
    applySuggestion: boolean
  ) => {
    if (!activeDetail) return;
    const res = await fetch(`/api/contracts/${activeDetail.contract.id}/findings/${findingId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        status,
        applySuggestion,
        baseVersionId: activeDetail.version.id,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || "处置风险项失败");
      return;
    }
    await loadContractDetail(activeDetail.contract.id);
    await fetchBootstrap();
    showToast(status === "accepted" ? "已采纳建议并生成新版本" : "已忽略该风险并记录审计");
  };

  const handleExport = async (format: ExportFormat) => {
    if (!activeDetail) return;
    const url = `/api/contracts/${activeDetail.contract.id}/export?format=${encodeURIComponent(
      format
    )}&versionId=${encodeURIComponent(activeDetail.version.id)}`;
    const res = await fetch(url);
    if (!res.ok) {
      showToast("导出失败");
      return;
    }
    const blob = await res.blob();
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
  };

  const handleFinalizeAction = async (action: "confirm_lock" | "save_draft" | "discard") => {
    if (!activeDetail) return;
    const res = await fetch(`/api/contracts/${activeDetail.contract.id}/finalize`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, baseVersionId: activeDetail.version.id }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || "操作被服务端门禁拦截");
      return;
    }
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
    const res = await fetch("/api/preferences", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      const data = await res.json();
      setPreferences(data.preferences);
      showToast("个人资料与审查偏好已保存");
    }
  };

  const handleBookmarkTurn = async (idx: number) => {
    const aiMsg = messages[idx];
    const prevUser = messages[idx - 1];
    if (!aiMsg) return;
    const res = await fetch("/api/saved", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        conversationId: activeConvId,
        question: prevUser?.content || "法务问答记录",
        answer: aiMsg.content,
      }),
    });
    if (res.ok) {
      await fetchBootstrap();
      showToast("已收藏至「已保存」");
    }
  };

  const renderContractPickerPopover = () =>
    contractPickerOpen && (
      <div
        className="animate-pop absolute right-0 mt-1.5 w-[284px] rounded-[16px] bg-white border border-[#e5e8ec] p-1 z-40"
        style={{ boxShadow: "var(--shadow-pop)" }}
      >
        <div className="px-2.5 py-2 text-[11.5px] font-medium text-[#9ca3af] flex items-center justify-between">
          <span>本地合同</span>
          <button
            type="button"
            onClick={() => {
              setContractPickerOpen(false);
              setUploadOpen(true);
            }}
            className="text-[#007d51] hover:underline cursor-pointer font-medium"
          >
            + 上传新合同
          </button>
        </div>
        <div className="max-h-64 overflow-y-auto">
          {contracts.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => openContractInPlace(c.id, false)}
              className="w-full p-2.5 rounded-[10px] text-left hover:bg-[#ebeff2] flex items-start justify-between gap-2 transition-colors cursor-pointer"
            >
              <div className="min-w-0">
                <span className="block text-[13.5px] font-medium text-[#131a22] truncate">{c.title}</span>
                <span className="block text-[12px] text-[#4e565f] truncate mt-0.5">
                  {c.counterparty || c.kbTitle}
                </span>
              </div>
              <span className="text-[11px] px-1.5 py-0.5 rounded bg-[#f3f9f6] text-[#007d51] shrink-0 mt-0.5">
                {c.currentVersionLabel}
              </span>
            </button>
          ))}
        </div>
      </div>
    );

  if (loading) {
    return (
      <div className="h-dvh flex items-center justify-center bg-white text-[#4e565f] text-[14px]">
        正在加载 EchoAI 工作台...
      </div>
    );
  }

  const showCanvas = Boolean(activeDetail && (view === "home" || view === "chat" || canvasExpanded));

  return (
    <div className={`h-dvh w-screen max-w-full flex overflow-hidden bg-white ${resizing ? "select-none cursor-col-resize" : ""}`}>
      {/* Left Sidebar */}
      <Sidebar
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
        view={view}
        onSelectView={(v) => {
          setView(v);
          if (v !== "home" && v !== "chat") {
            setCanvasExpanded(false);
          }
        }}
        onNewChat={() => {
          setView("home");
          setActiveConvId(null);
          setMessages([]);
          setCanvasExpanded(false);
        }}
        onOpenSearch={() => setSearchOpen(true)}
        conversations={conversations}
        activeConvId={activeConvId}
        onSelectConversation={(conv) => loadConversation(conv.id)}
        preferences={preferences}
        onOpenSettings={() => setSettingsOpen(true)}
        pendingHighCount={contracts.filter((c) => !c.submitted).length}
        engineMode={engineMode}
      />

      {/* Main Content Area (hidden when canvas is expanded) */}
      {!canvasExpanded && (
        <main className="flex-1 min-w-0 flex flex-col relative overflow-hidden bg-white">
          {view === "ledger" && (
            <ContractLedgerView
              contracts={contracts}
              onOpenContract={(id) => openContractInPlace(id, true)}
              onOpenUpload={() => setUploadOpen(true)}
            />
          )}

          {view === "kb" && (
            <KnowledgeBaseView
              kbs={kbs}
              playbookRules={playbookRules}
              qaEntries={qaEntries}
              onRefreshBootstrap={fetchBootstrap}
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
                const res = await fetch("/api/kb/qa", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    kbId: kbs[0]?.id || "kb2",
                    category: "general",
                    question: turn.question,
                    answer: turn.answer,
                    sourceType: "saved_turn",
                    sourceId: turn.id,
                  }),
                });
                if (res.ok) {
                  await fetchBootstrap();
                  showToast("已提交至知识库「待审反哺队列」，等待管理员审核入库");
                } else {
                  const err = await res.json();
                  showToast(err.error || "推荐入库失败");
                }
              }}
              onDelete={async (id) => {
                await fetch(`/api/saved/${id}`, { method: "DELETE" });
                await fetchBootstrap();
                showToast("已移除收藏");
              }}
              onNotify={showToast}
            />
          )}

          {/* Home Empty State（对齐 ToB.html .empty：左对齐 + 品牌绿呼吸光晕 + 逐字问候 + 变宽胶囊） */}
          {view === "home" && (
            <div className="flex-1 overflow-y-auto overflow-x-hidden relative flex flex-col">
              {/* Top-Right My Contracts Button (.empty-top-act) */}
              <div className="absolute top-[14px] right-5 z-25">
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setContractPickerOpen((v) => !v)}
                    aria-expanded={contractPickerOpen}
                    className={`h-[34px] px-3 rounded-[10px] border text-[13px] font-medium inline-flex items-center gap-1.5 transition-all duration-[160ms] cursor-pointer ${
                      contractPickerOpen
                        ? "border-[#007d51] text-[#007d51] bg-[#f3f9f6]"
                        : "bg-white border-[#e5e8ec] text-[#131a22] hover:border-[#007d51] hover:text-[#007d51] hover:bg-[#f3f9f6]"
                    }`}
                    style={{ boxShadow: "var(--shadow-xs)" }}
                    title="选择或上传本地合同"
                  >
                    <FileText className="w-[15px] h-[15px] text-[#007d51]" strokeWidth={1.8} />
                    <span>我的合同</span>
                    <ChevronDown className="w-[13px] h-[13px] text-[#9ca3af]" />
                  </button>
                  {renderContractPickerPopover()}
                </div>
              </div>

              {/* Optical-centered left-aligned empty container */}
              <section className="max-w-[720px] w-full m-auto px-5 py-6 relative top-8 isolate text-left">
                <div className="echo-home-glow" />

                <AnimatedGreeting name={preferences.name} />
                <p className="text-[14px] leading-6 text-[#4e565f] mt-1">
                  查法规判例，或打开合同直接审阅修订。
                </p>

                {/* Home Composer (.composer) */}
                <div className="echo-composer mt-5 pt-[10px] pr-3 pb-[10px] pl-[14px]">
                  <textarea
                    rows={2}
                    value={composerText}
                    onChange={(e) => setComposerText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        sendMessage();
                      }
                    }}
                    placeholder="输入法律问题，或拖入合同、文档开始分析…"
                    aria-label="输入法律问题，或拖入合同、文档开始分析"
                    className="w-full border-0 outline-none bg-transparent resize-none text-[14px] leading-[1.7] text-[#131a22] placeholder:text-[#4e565f] min-h-[32px] max-h-[200px] p-2"
                  />
                  <div className="flex items-center justify-between gap-2 mt-2 pr-1 pb-1">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setUploadOpen(true)}
                        className="w-[29px] h-[29px] rounded-full bg-[#f4f6f8] border border-[#e5e8ec] text-[#131a22] hover:border-[#007d51] hover:text-[#007d51] hover:bg-[#f3f9f6] inline-flex items-center justify-center transition cursor-pointer"
                        title="上传本地合同开始修订"
                        aria-label="上传本地合同开始修订"
                      >
                        <Plus className="w-[16px] h-[16px]" strokeWidth={2} />
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => showToast("语音输入需在浏览器授权麦克风")}
                        className="w-[29px] h-[29px] rounded-full text-[#4e565f] hover:bg-[#ebeff2] hover:text-[#131a22] inline-flex items-center justify-center transition cursor-pointer"
                        title="语音输入"
                        aria-label="语音输入"
                      >
                        <Mic className="w-[16px] h-[16px]" strokeWidth={1.8} />
                      </button>
                      <button
                        type="submit"
                        disabled={busyAi || !composerText.trim()}
                        onClick={() => sendMessage()}
                        className="w-8 h-8 rounded-full inline-flex items-center justify-center transition-all duration-[160ms] cursor-pointer active:scale-[0.96] disabled:bg-[#e8ebef] disabled:text-[#9ca3af] disabled:shadow-none disabled:cursor-default"
                        style={
                          !busyAi && composerText.trim()
                            ? {
                                background: "var(--primary)",
                                color: "var(--primary-foreground)",
                                boxShadow: "var(--shadow-brand)",
                              }
                            : undefined
                        }
                        title="发送"
                        aria-label="发送"
                      >
                        <ArrowUp className="w-[17px] h-[17px]" strokeWidth={2} />
                      </button>
                    </div>
                  </div>
                </div>

                {/* 3 Quick Chips (.quick-chips / .qchip：竖排变宽胶囊 + hover 位移) */}
                <div className="flex flex-col items-start gap-[10px] mt-5" aria-label="快速开始">
                  <button
                    type="button"
                    onClick={() => openContractInPlace("cr1", true)}
                    className="qchip"
                  >
                    <span>查看《SaaS 云协同平台服务协议》多版本修订并处理争议管辖</span>
                    <ArrowUpRight className="arw w-4 h-4 shrink-0" strokeWidth={1.7} />
                  </button>
                  <button
                    type="button"
                    onClick={() => openContractInPlace("cr2", true)}
                    className="qchip"
                  >
                    <span>核查《跨境 DPA》的 2 条合规红线并生成修订稿</span>
                    <ArrowUpRight className="arw w-4 h-4 shrink-0" strokeWidth={1.7} />
                  </button>
                  <button
                    type="button"
                    onClick={() => sendMessage("最近 30 天，劳动争议领域有哪些值得关注的新判例？")}
                    className="qchip"
                  >
                    <span>最近 30 天，劳动争议有哪些新判例</span>
                    <ArrowUpRight className="arw w-4 h-4 shrink-0" strokeWidth={1.7} />
                  </button>
                </div>
              </section>
            </div>
          )}

          {/* Chat Thread View */}
          {view === "chat" && (
            <>
              <header
                className="h-[52px] pl-4 pr-3 border-b flex items-center justify-between gap-3 shrink-0 bg-white"
                style={{ borderColor: "var(--border)" }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[14px] font-semibold text-[#131a22] truncate">
                    {conversations.find((c) => c.id === activeConvId)?.title || "新对话"}
                  </span>
                  {activeDetail && (
                    <span className="text-[11px] font-medium px-[7px] py-[1px] rounded-full bg-[#f3f9f6] text-[#007d51] shrink-0">
                      本地合同修订中
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setContractPickerOpen((v) => !v)}
                      aria-pressed={Boolean(activeDetail)}
                      className={`h-[30px] px-2.5 rounded-[6px] border text-[12.5px] font-medium inline-flex items-center gap-[5px] transition cursor-pointer ${
                        activeDetail
                          ? "bg-[#f3f9f6] border-[#007d51] text-[#007d51]"
                          : "bg-white border-[#e5e8ec] text-[#4e565f] hover:border-[#007d51] hover:text-[#007d51] hover:bg-[#f3f9f6]"
                      }`}
                      title="打开或切换右侧合同画布"
                    >
                      <FileText className="w-[14px] h-[14px]" strokeWidth={1.8} />
                      <span>我的合同</span>
                    </button>
                    {renderContractPickerPopover()}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(window.location.href);
                      showToast("分享链接已复制");
                    }}
                    className="w-9 h-9 rounded-[10px] text-[#131a22]/70 hover:bg-[#ebeff2] hover:text-[#131a22] active:scale-[0.96] inline-flex items-center justify-center transition cursor-pointer"
                    title="分享"
                    aria-label="分享"
                  >
                    <Share className="w-[17px] h-[17px]" strokeWidth={1.6} />
                  </button>
                </div>
              </header>

              <div
                ref={chatScrollRef}
                onScroll={handleChatScroll}
                className="flex-1 overflow-y-auto overscroll-contain relative"
              >
                <div className="max-w-[760px] mx-auto px-6 pt-6 pb-8">
                  {messages.length === 0 && activeDetail && (
                    <div className="p-4 rounded-[14px] bg-[#f3f9f6] border border-[#d2ecdd] text-[13px] text-[#006642] space-y-1.5 mb-6">
                      <div className="font-semibold">已关联本地合同《{activeDetail.contract.title}》</div>
                      <p>
                        你可以直接发送修改指令（例如：<code>把第 14 条争议解决改成向甲方住所地法院起诉</code>），或点击右侧画布顶部的「Playbook 审查」执行全量红线扫描。
                      </p>
                    </div>
                  )}

                  {messages.map((msg, idx) =>
                    msg.role === "user" ? (
                      <div key={msg.id} className="flex justify-end mb-6">
                        <div
                          className="max-w-[min(74%,480px)] px-[14px] py-2 rounded-[12px] text-[14px] leading-[1.75] whitespace-pre-wrap"
                          style={{
                            background: "var(--primary)",
                            color: "var(--primary-foreground)",
                            boxShadow: "var(--shadow-xs)",
                          }}
                        >
                          {msg.content}
                        </div>
                      </div>
                    ) : (
                      <div key={msg.id} className="echo-msg-ai mb-6">
                        {/* Collapsible Agent Trace Row */}
                        {msg.steps && msg.steps.length > 0 && (
                          <AgentTraceRow
                            steps={msg.steps}
                            durationSec={msg.durationSec}
                            engineMode={msg.engineMode}
                          />
                        )}

                        {/* Warnings (entity guard / grounding) */}
                        {msg.warnings && msg.warnings.length > 0 && (
                          <div className="p-2.5 mb-2 rounded-[10px] bg-[#fffbeb] border border-[#fde68a] text-[#92400e] text-[12px] flex items-start gap-2">
                            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                            <div className="space-y-0.5">
                              {msg.warnings.map((w, wi) => (
                                <div key={wi}>{w}</div>
                              ))}
                            </div>
                          </div>
                        )}

                        <div className="text-[14px] leading-[1.75] text-[#131a22] whitespace-pre-wrap">
                          {msg.content}
                        </div>

                        {/* Citations */}
                        {msg.citations && msg.citations.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-2">
                            {msg.citations.map((cit, ci) => (
                              <span
                                key={ci}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] bg-[#f3f9f6] border border-[#d2ecdd] text-[11.5px] text-[#006642]"
                              >
                                <Sparkles className="w-3 h-3" />
                                <span>{cit.title}</span>
                              </span>
                            ))}
                          </div>
                        )}

                        {/* Hover Actions (.echo-acts) */}
                        <div className="echo-acts">
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(msg.content);
                              showToast("已复制回复");
                            }}
                            className="w-8 h-8 rounded-[6px] text-[#9ca3af] hover:bg-[#ebeff2] hover:text-[#131a22] inline-flex items-center justify-center transition cursor-pointer"
                            title="复制"
                            aria-label="复制"
                          >
                            <Copy className="w-[15px] h-[15px]" strokeWidth={1.8} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleBookmarkTurn(idx)}
                            aria-pressed={savedAnswerSet.has(msg.content)}
                            className={`w-8 h-8 rounded-[6px] inline-flex items-center justify-center transition cursor-pointer group ${
                              savedAnswerSet.has(msg.content)
                                ? "text-[#007d51] hover:bg-[#f3f9f6]"
                                : "text-[#9ca3af] hover:bg-[#ebeff2] hover:text-[#131a22]"
                            }`}
                            title={savedAnswerSet.has(msg.content) ? "已收藏" : "收藏到已保存"}
                            aria-label="收藏到已保存"
                          >
                            <Bookmark
                              className="w-[15px] h-[15px] transition-transform duration-[160ms] group-hover:-translate-y-[1px]"
                              strokeWidth={1.8}
                              fill={savedAnswerSet.has(msg.content) ? "currentColor" : "none"}
                            />
                          </button>
                        </div>
                      </div>
                    )
                  )}

                  {busyAi && (
                    <div className="text-[13.5px] text-[#4e565f] flex items-center gap-1 mb-4">
                      <span>EchoAI 正在检索知识库与 Playbook 规则</span>
                      <span className="echo-caret" aria-hidden="true" />
                    </div>
                  )}
                  <div ref={threadEndRef} />
                </div>
              </div>

              {/* 回到最新浮动按钮 (.echo-jump) */}
              <button
                type="button"
                onClick={() => threadEndRef.current?.scrollIntoView({ behavior: "smooth" })}
                className={`echo-jump ${showJumpBtn ? "show" : ""}`}
                title="回到最新"
                aria-label="回到最新"
              >
                <ArrowDown className="w-[15px] h-[15px]" strokeWidth={2} />
              </button>

              {/* Bottom Chat Composer (.composer-wrap) */}
              <div
                className="px-6 pt-3 pb-5 shrink-0"
                style={{
                  background: "linear-gradient(180deg, rgba(255,255,255,0) 0%, #ffffff 26%)",
                }}
              >
                <div className="max-w-[760px] mx-auto echo-composer pt-[10px] pr-3 pb-[10px] pl-[14px]">
                  <textarea
                    rows={1}
                    value={composerText}
                    onChange={(e) => setComposerText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        sendMessage();
                      }
                    }}
                    placeholder={
                      activeDetail
                        ? "向 EchoAI 下达修订指令（如：把第 14 条争议解决改成向甲方住所地法院起诉）…"
                        : "输入法律问题，或拖入合同、文档开始分析…"
                    }
                    className="w-full border-0 outline-none bg-transparent resize-none text-[14px] leading-[1.7] text-[#131a22] placeholder:text-[#4e565f] min-h-[32px] max-h-[160px] p-1.5"
                  />
                  <div className="flex items-center justify-between gap-2 mt-1.5 pr-1 pb-0.5">
                    <button
                      type="button"
                      onClick={() => setUploadOpen(true)}
                      className="w-[29px] h-[29px] rounded-full bg-[#f4f6f8] border border-[#e5e8ec] text-[#131a22] hover:border-[#007d51] hover:text-[#007d51] hover:bg-[#f3f9f6] inline-flex items-center justify-center transition cursor-pointer"
                      title="上传本地合同"
                      aria-label="上传本地合同"
                    >
                      <Plus className="w-[16px] h-[16px]" strokeWidth={2} />
                    </button>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => showToast("语音输入需在浏览器授权麦克风")}
                        className="w-[29px] h-[29px] rounded-full text-[#4e565f] hover:bg-[#ebeff2] hover:text-[#131a22] inline-flex items-center justify-center transition cursor-pointer"
                        title="语音输入"
                        aria-label="语音输入"
                      >
                        <Mic className="w-[16px] h-[16px]" strokeWidth={1.8} />
                      </button>
                      <button
                        type="button"
                        disabled={busyAi || !composerText.trim()}
                        onClick={() => sendMessage()}
                        className="w-8 h-8 rounded-full inline-flex items-center justify-center transition-all duration-[160ms] cursor-pointer active:scale-[0.96] disabled:bg-[#e8ebef] disabled:text-[#9ca3af] disabled:shadow-none disabled:cursor-default"
                        style={
                          !busyAi && composerText.trim()
                            ? {
                                background: "var(--primary)",
                                color: "var(--primary-foreground)",
                                boxShadow: "var(--shadow-brand)",
                              }
                            : undefined
                        }
                        aria-label="发送"
                      >
                        <ArrowUp className="w-[17px] h-[17px]" strokeWidth={2} />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
        </main>
      )}

      {/* Resizable Divider */}
      {showCanvas && !canvasExpanded && (
        <div
          onMouseDown={() => setResizing(true)}
          onDoubleClick={() => setCanvasWidth(580)}
          className={`cv-resizer ${resizing ? "is-dragging" : ""}`}
          title="拖拽调节会话与合同窗口宽度（双击恢复默认）"
        />
      )}

      {/* Right Live DOCX Canvas with smooth slide-in transition */}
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
              detail={activeDetail}
              expanded={canvasExpanded}
              onToggleExpand={() => setCanvasExpanded((v) => !v)}
              onRequestClose={handleRequestCloseCanvas}
              onRequestFinalize={() => {
                setCloseAfterGate(false);
                setCloseGateOpen(true);
              }}
              onSelectVersion={(vid) => loadContractDetail(activeDetail.contract.id, vid)}
              onRunPlaybookReview={handleRunPlaybookReview}
              onSaveManualEdits={handleSaveManualEdits}
              onInsertClause={handleInsertClause}
              onExport={handleExport}
              onDecideFinding={handleDecideFinding}
              onSendFloatingAi={(t) => sendMessage(t, true)}
              floatingReply={floatingReply}
              onClearFloatingReply={() => setFloatingReply(null)}
              onRestoreToSplit={() => {
                setCanvasExpanded(false);
                setView("chat");
              }}
              busyAi={busyAi}
              busyReview={busyReview}
              preferences={preferences}
              conflict={conflict}
              onResolveConflict={handleResolveConflict}
              lastPulsedClauseUid={lastPulsedUid}
            />
          </div>
        </div>
      )}

      {/* Modals */}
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
        acceptedCount={(activeDetail?.findings || []).filter((f) => f.status === "accepted").length}
        ignoredCount={(activeDetail?.findings || []).filter((f) => f.status === "ignored").length}
        actorName={preferences.name}
        onAction={handleFinalizeAction}
      />

      <UploadContractModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        defaultStance={preferences.stance}
        onCreated={async (contractId) => {
          await fetchBootstrap();
          await openContractInPlace(contractId, true);
          showToast("合同解析成功，已打开 A4 实时画布");
        }}
      />

      <SearchPalette
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        conversations={conversations}
        contracts={contracts}
        onSelectConversation={(conv) => loadConversation(conv.id)}
        onSelectContract={(id) => openContractInPlace(id, true)}
      />

      {/* Toast (.echo-toast) */}
      <div className={`echo-toast ${toastShow ? "show" : ""}`} role="status" aria-live="polite">
        {toastMsg}
      </div>
    </div>
  );
}
