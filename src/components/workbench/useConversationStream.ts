"use client";

import { useState } from "react";
import { apiClient } from "@/lib/client/api-client";
import type { MessageRecord } from "@/lib/types";
import type { useWorkbenchNavigation, WorkbenchServices } from "./useWorkbenchNavigation";

function mergeMessagesById(prev: MessageRecord[], incoming: MessageRecord[]): MessageRecord[] {
  if (!incoming.length) return prev;
  const byId = new Map<string, number>();
  const next = [...prev];
  for (let i = 0; i < next.length; i++) byId.set(next[i].id, i);
  for (const msg of incoming) {
    const idx = byId.get(msg.id);
    if (idx !== undefined) next[idx] = msg;
    else {
      byId.set(msg.id, next.length);
      next.push(msg);
    }
  }
  return next;
}

export function useConversationStream(
  { conversations, setConversations, fetchBootstrap, showToast }: WorkbenchServices,
  navigation: ReturnType<typeof useWorkbenchNavigation>,
  setFloatingReply: (value: string) => void,
  setLastPulsedUid: (value: string) => void,
  onReviewed: (id: string) => void,
) {
  const { activeDetail, activeConvId, setActiveConvId, setView, navRequestSeqRef, navSnapshotRef,
    setConflict, setMessages, loadContractDetail } = navigation;
  const [composerText, setComposerText] = useState("");
  const [busyAi, setBusyAi] = useState(false);
  const [streamingConvId, setStreamingConvId] = useState<string | null>(null);
  const [streamingText, setStreamingText] = useState("");
  const [activeSkillLabel, setActiveSkillLabel] = useState<string | null>(null);
  const sendMessage = async (textOverride?: string, fromFloating = false) => {
    const content = (textOverride ?? composerText).trim();
    if (!content || busyAi) return;
    if (!textOverride) setComposerText("");
    setBusyAi(true);
    setStreamingText("");
    setActiveSkillLabel(null);

    try {
      const sendNavSeq = navRequestSeqRef.current;
      const targetContractId = activeDetail?.contract.id ?? null;
      const targetBaseVersionId = activeDetail?.version.id;
      // A canvas can be switched independently of chat. Do not send edits to the previous contract.
      const linkedId = conversations.find(c => c.id === activeConvId)?.contractId ?? null;
      let convId = targetContractId === linkedId ? activeConvId : null;
      if (!convId) {
        const created = await apiClient.createConversation({
          title: content.slice(0, 26),
          contractId: targetContractId,
        });
        convId = created.conversation.id;
        setConversations((prev) => [created.conversation, ...prev.filter((item) => item.id !== created.conversation.id)]);
        if (navRequestSeqRef.current === sendNavSeq && navSnapshotRef.current.contractId === targetContractId) {
          setMessages([]);
          setActiveConvId(convId);
          navSnapshotRef.current = { ...navSnapshotRef.current, convId };
          if (!fromFloating) {
            setView("chat");
            navSnapshotRef.current = { ...navSnapshotRef.current, view: "chat" };
          }
        }
      }
      const targetConvId = convId;
      setStreamingConvId(targetConvId);

      const { donePayload, abortedByError } = await apiClient.streamConversationMessage(
        targetConvId,
        { content, baseVersionId: targetBaseVersionId },
        {
          onSkillStart: (label) => setActiveSkillLabel(`正在调用技能：${label}…`),
          onSkillDone: (label, summary) => setActiveSkillLabel(`${label} · ${summary}`),
          onDelta: (text) => setStreamingText((prev) => prev + text),
          onErrorEvent: (ev) => {
            const stillSameContract =
              !targetContractId || navSnapshotRef.current.contractId === targetContractId;
            if (ev.status === 409 && ev.latestVersion && stillSameContract) {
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

      const stillViewingConv = navSnapshotRef.current.convId === targetConvId;
      const stillViewingContract =
        Boolean(targetContractId) && navSnapshotRef.current.contractId === targetContractId;

      if (stillViewingConv) {
        if (donePayload?.userMessage && donePayload?.message) {
          setMessages((prev) => mergeMessagesById(prev, [donePayload.userMessage!, donePayload.message!]));
        } else {
          try {
            const convData = await apiClient.getConversation(targetConvId);
            if (navSnapshotRef.current.convId === targetConvId) {
              setMessages(convData.messages || []);
            }
          } catch {
            showToast("消息已发送，刷新会话失败");
          }
        }
      }

      if (donePayload?.conversation) {
        const updatedConv = donePayload.conversation;
        setConversations((prev) => [updatedConv, ...prev.filter((item) => item.id !== updatedConv.id)]);
      }

      if (fromFloating && stillViewingContract && donePayload?.message?.content) {
        setFloatingReply(donePayload.message.content);
      }

      const contractMutated = Boolean(targetContractId && (donePayload?.version || donePayload?.contract || donePayload?.review));
      if (contractMutated && targetContractId) {
        const detailTask = stillViewingContract
          ? loadContractDetail(targetContractId, undefined, targetContractId)
          : Promise.resolve();
        await Promise.all([detailTask, fetchBootstrap()]);
        if (navSnapshotRef.current.contractId === targetContractId) {
          const focusUid = donePayload?.version?.focusClauseUid;
          if (focusUid) setLastPulsedUid(focusUid);
          if (donePayload?.review || donePayload?.invokedSkills?.includes("run_playbook_review")) {
            onReviewed(targetContractId);
            showToast("审查完成，可在 Word 中逐处核对修订");
          } else if (donePayload?.version?.versionLabel) {
            showToast(`EchoAI 已生成新版本 ${donePayload.version.versionLabel}`);
          }
        }
      } else if (!donePayload?.conversation) {
        await fetchBootstrap();
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "发送失败");
    } finally {
      setBusyAi(false);
      setStreamingConvId(null);
      setStreamingText("");
      setActiveSkillLabel(null);
    }
  };

  return { sendMessage, composerText, setComposerText, busyAi, streamingConvId, streamingText, activeSkillLabel };
}
