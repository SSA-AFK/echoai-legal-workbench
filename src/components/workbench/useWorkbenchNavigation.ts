"use client";

import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { apiClient } from "@/lib/client/api-client";
import type { ContractRecord, ConversationRecord, MessageRecord } from "@/lib/types";
import type { ContractDetailBundle, ConflictState } from "@/components/canvas/types";
import type { MainView } from "@/components/layout/Sidebar";
import { readInitialNavState, readUrlNavState, writeNavState, type PersistedNavState } from "./nav-state";

export interface WorkbenchServices {
  contracts: ContractRecord[];
  conversations: ConversationRecord[];
  setConversations: Dispatch<SetStateAction<ConversationRecord[]>>;
  fetchBootstrap: () => Promise<Awaited<ReturnType<typeof apiClient.getBootstrap>> | null>;
  showToast: (message: string) => void;
  confirmLeave?: (actionLabel: string) => boolean;
}

export function useWorkbenchNavigation({ contracts, conversations, setConversations, fetchBootstrap, showToast, confirmLeave }: WorkbenchServices) {
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<MainView>("home");
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<MessageRecord[]>([]);
  const [activeDetail, setActiveDetail] = useState<ContractDetailBundle | null>(null);
  const [canvasVisible, setCanvasVisible] = useState(false);
  const [canvasExpanded, setCanvasExpanded] = useState(false);
  const [conflict, setConflict] = useState<ConflictState | null>(null);
  const [contractPickerOpen, setContractPickerOpen] = useState(false);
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

  useEffect(() => {
    if (activeDetail) {
      const raf = requestAnimationFrame(() => setCanvasVisible(true));
      return () => cancelAnimationFrame(raf);
    } else {
      setCanvasVisible(false);
    }
  }, [activeDetail]);

  const loadContractDetail = useCallback(
    async (contractId: string, versionId?: string, expectedContractId?: string): Promise<boolean> => {
      const seq = navRequestSeqRef.current;
      try {
        const data = await apiClient.getContractDetail(contractId, versionId);
        if (navRequestSeqRef.current !== seq) return false;
        if (expectedContractId && navSnapshotRef.current.contractId !== expectedContractId) return false;
        setActiveDetail(data);
        setConflict(null);
        return true;
      } catch {
        showToast("合同详情加载失败，请重试");
        return false;
      }
    },
    [showToast]
  );

  const loadConversation = useCallback(
    async (convId: string): Promise<string | null> => {
      const seq = ++navRequestSeqRef.current;
      try {
        const data = await apiClient.getConversation(convId);
        if (navRequestSeqRef.current !== seq) return null;
        let detailData: ContractDetailBundle | null = null;
        if (data.conversation?.contractId) {
          try {
            detailData = await apiClient.getContractDetail(data.conversation.contractId);
            if (navRequestSeqRef.current !== seq) return null;
          } catch {
            if (navRequestSeqRef.current !== seq) return null;
            showToast("关联的合同详情加载失败，已清空右侧画布");
          }
        }
        setActiveConvId(convId);
        setMessages(data.messages || []);
        setActiveDetail(detailData);
        navSnapshotRef.current = { view: "chat", convId, contractId: detailData?.contract.id ?? null };
        if (!detailData) setCanvasExpanded(false);
        setConflict(null);
        setView("chat");
        return detailData?.contract.id ?? null;
      } catch {
        if (navRequestSeqRef.current !== seq) return null;
        showToast("加载会话失败");
        return null;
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
        const loadedContractId = await loadConversation(savedNav.convId);
        if (
          !cancelled &&
          savedNav.contractId &&
          savedNav.contractId !== loadedContractId &&
          availableContracts.has(savedNav.contractId)
        ) {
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

  const confirmLeaveRef = useRef(confirmLeave);
  confirmLeaveRef.current = confirmLeave;

  useEffect(() => {
    const onPopState = () => {
      if (!navRestoredRef.current) return;
      const current = navSnapshotRef.current;
      const target = readUrlNavState();
      const desiredContractId = target.view === "home" || target.view === "chat" ? target.contractId : null;
      if (desiredContractId !== current.contractId && confirmLeaveRef.current && !confirmLeaveRef.current("切换页面")) {
        writeNavState(current, "replace");
        return;
      }
      const seq = ++navRequestSeqRef.current;

      void (async () => {
        const needConvFetch = Boolean(target.view === "chat" && target.convId && target.convId !== current.convId);
        const needDetailFetch = Boolean(desiredContractId && current.contractId !== desiredContractId);

        const [convResult, detailResult] = await Promise.all([
          needConvFetch
            ? apiClient.getConversation(target.convId!).then(
                (convData) => ({ ok: true as const, convData }),
                () => ({ ok: false as const, convData: null })
              )
            : Promise.resolve(null),
          needDetailFetch
            ? apiClient.getContractDetail(desiredContractId!).then(
                (detailData) => ({ ok: true as const, detailData }),
                () => ({ ok: false as const, detailData: null })
              )
            : Promise.resolve(null),
        ]);
        if (navRequestSeqRef.current !== seq) return;

        let nextConvId: string | null = null;
        let nextMessages: MessageRecord[] | null = null;
        if (target.view === "chat" && target.convId) {
          if (target.convId === current.convId) {
            nextConvId = target.convId;
          } else if (convResult?.ok && convResult.convData) {
            nextConvId = target.convId;
            nextMessages = convResult.convData.messages || [];
          } else {
            nextConvId = null;
            nextMessages = [];
          }
        }

        let nextDetail: ContractDetailBundle | null | undefined = undefined;
        let resolvedContractId = current.contractId;
        if (desiredContractId) {
          if (current.contractId !== desiredContractId) {
            if (detailResult?.ok && detailResult.detailData) {
              nextDetail = detailResult.detailData;
              resolvedContractId = detailResult.detailData.contract.id;
            } else {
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

  const openContractInPlace = async (contractId: string, switchToChat = false) => {
    setContractPickerOpen(false);
    if (!switchToChat) {
      navRequestSeqRef.current += 1;
      await loadContractDetail(contractId);
      return;
    }

    const seq = ++navRequestSeqRef.current;
    const existing = conversations.find((c) => c.contractId === contractId);

    if (existing) {
      const [detailRes, convRes] = await Promise.all([
        apiClient.getContractDetail(contractId).then(
          (data) => ({ ok: true as const, data }),
          () => ({ ok: false as const, data: null })
        ),
        apiClient.getConversation(existing.id).then(
          (data) => ({ ok: true as const, data }),
          () => ({ ok: false as const, data: null })
        ),
      ]);
      if (navRequestSeqRef.current !== seq) return;
      const detailData = detailRes.ok ? detailRes.data : null;
      if (!detailRes.ok) showToast("加载合同详情失败");

      if (convRes.ok && convRes.data) {
        setActiveDetail(detailData);
        navSnapshotRef.current = { view: "chat", convId: existing.id, contractId: detailData?.contract.id ?? null };
        if (!detailData) setCanvasExpanded(false);
        setConflict(null);
        setActiveConvId(existing.id);
        setMessages(convRes.data.messages || []);
        setView("chat");
      } else if (detailData) {
        setActiveDetail(detailData);
        setConflict(null);
      }
      return;
    }

    let detailData: ContractDetailBundle | null = null;
    try {
      detailData = await apiClient.getContractDetail(contractId);
      if (navRequestSeqRef.current !== seq) return;
    } catch {
      if (navRequestSeqRef.current !== seq) return;
      showToast("加载合同详情失败");
    }

    const c = contracts.find((item) => item.id === contractId);
    try {
      const created = await apiClient.createConversation({
        title: `修订：${c?.title || "本地合同"}`,
        contractId,
      });
      if (navRequestSeqRef.current !== seq) return;
      setConversations((prev) => [created.conversation, ...prev.filter((item) => item.id !== created.conversation.id)]);
      setActiveDetail(detailData);
      navSnapshotRef.current = { view: "chat", convId: created.conversation.id, contractId: detailData?.contract.id ?? null };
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

  return {
    loading, view, setView, activeConvId, setActiveConvId, messages, setMessages,
    activeDetail, setActiveDetail, canvasVisible, setCanvasVisible, canvasExpanded, setCanvasExpanded,
    conflict, setConflict, contractPickerOpen, setContractPickerOpen, navRequestSeqRef, navSnapshotRef,
    loadContractDetail, loadConversation, openContractInPlace,
  };
}
