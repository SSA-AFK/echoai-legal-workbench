"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Bookmark,
  Copy,
  FileText,
  Mic,
  Plus,
  Share,
  Sparkles,
} from "lucide-react";
import type { ContractDetailBundle, LiveDiffPreview } from "@/components/canvas/types";
import type { ContractRecord, MessageRecord, ReviewFindingRecord } from "@/lib/types";
import { AgentTraceRow } from "./AgentTraceRow";
import { ContractPickerPopover } from "./ContractPickerPopover";
import { ReviewFindingsCard } from "./ReviewFindingsCard";

export interface ChatThreadViewProps {
  title: string;
  messages: MessageRecord[];
  contracts: ContractRecord[];
  activeDetail: ContractDetailBundle | null;
  contractPickerOpen: boolean;
  onToggleContractPicker: () => void;
  onOpenUpload: () => void;
  onSelectContract: (contractId: string) => void;
  composerText: string;
  onComposerTextChange: (val: string) => void;
  busyAi: boolean;
  streamingText: string;
  activeSkillLabel: string | null;
  savedAnswerSet: ReadonlySet<string>;
  actorName: string;
  liveDiffPreview: LiveDiffPreview | null;
  applyingFindingId: string | null;
  onSendMessage: (textOverride?: string) => void;
  onPulseClause: (clauseUid: string) => void;
  onPreviewFinding: (finding: ReviewFindingRecord) => void;
  onApplyFinding: (finding: ReviewFindingRecord) => Promise<void>;
  onIgnoreFinding: (findingId: string) => Promise<void>;
  onBookmarkTurn: (idx: number) => Promise<void>;
  onNotify: (msg: string) => void;
}

export function ChatThreadView({
  title,
  messages,
  contracts,
  activeDetail,
  contractPickerOpen,
  onToggleContractPicker,
  onOpenUpload,
  onSelectContract,
  composerText,
  onComposerTextChange,
  busyAi,
  streamingText,
  activeSkillLabel,
  savedAnswerSet,
  actorName,
  liveDiffPreview,
  applyingFindingId,
  onSendMessage,
  onPulseClause,
  onPreviewFinding,
  onApplyFinding,
  onIgnoreFinding,
  onBookmarkTurn,
  onNotify,
}: ChatThreadViewProps) {
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const [showJumpBtn, setShowJumpBtn] = useState(false);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  const handleChatScroll = () => {
    const el = chatScrollRef.current;
    if (!el) return;
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowJumpBtn(distFromBottom > 120);
  };

  return (
    <>
      <header
        className="h-[52px] pl-4 pr-3 border-b flex items-center justify-between gap-3 shrink-0 bg-white"
        style={{ borderColor: "var(--border)" }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[14px] font-semibold text-[#131a22] truncate">{title}</span>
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
              onClick={onToggleContractPicker}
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
            <ContractPickerPopover
              open={contractPickerOpen}
              contracts={contracts}
              onOpenUpload={onOpenUpload}
              onSelectContract={onSelectContract}
            />
          </div>

          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(window.location.href);
              onNotify("分享链接已复制");
            }}
            className="w-9 h-9 rounded-[10px] text-[#131a22]/70 hover:bg-[#ebeff2] hover:text-[#131a22] active:scale-[0.96] inline-flex items-center justify-center transition cursor-pointer"
            title="分享"
            aria-label="分享"
          >
            <Share className="w-[17px] h-[17px]" strokeWidth={1.6} />
          </button>
        </div>
      </header>

      <div ref={chatScrollRef} onScroll={handleChatScroll} className="flex-1 overflow-y-auto overscroll-contain relative">
        <div className="max-w-[760px] mx-auto px-6 pt-6 pb-8">
          {messages.length === 0 && activeDetail && (
            <div className="p-4 rounded-[14px] bg-[#f3f9f6] border border-[#d2ecdd] text-[13px] text-[#006642] space-y-2 mb-6">
              <div className="font-semibold">已关联本地合同《{activeDetail.contract.title}》</div>
              <p>
                你可以直接发送修改指令（例如：<code>把第 14 条争议解决改成向甲方住所地法院起诉</code>），或主动调用合同审查技能：
              </p>
              <button
                type="button"
                disabled={busyAi}
                onClick={() => onSendMessage("请帮我按 Playbook 红线审查这份合同")}
                className="h-8 px-3 rounded-[6px] bg-[#007d51] hover:bg-[#009d82] text-white text-[12.5px] font-medium inline-flex items-center gap-1.5 transition cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>立即审查当前合同</span>
              </button>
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
                {msg.steps && msg.steps.length > 0 && (
                  <AgentTraceRow steps={msg.steps} durationSec={msg.durationSec} engineMode={msg.engineMode} />
                )}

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

                <div className="text-[14px] leading-[1.75] text-[#131a22] whitespace-pre-wrap">{msg.content}</div>

                {msg.routeIntent === "playbook_review" && activeDetail && (
                  <ReviewFindingsCard
                    findings={
                      msg.reviewFindingIds?.length
                        ? activeDetail.findings.filter(
                            (f) =>
                              msg.reviewFindingIds!.includes(f.id) || (f.riskLevel !== "ok" && f.status === "pending")
                          )
                        : activeDetail.findings.filter((f) => f.riskLevel !== "ok")
                    }
                    actorFallbackName={actorName}
                    liveDiffPreview={liveDiffPreview}
                    applyingFindingId={applyingFindingId}
                    onPulseClause={onPulseClause}
                    onPreviewFinding={onPreviewFinding}
                    onApplyFinding={onApplyFinding}
                    onIgnoreFinding={onIgnoreFinding}
                  />
                )}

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

                <div className="echo-acts">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(msg.content);
                      onNotify("已复制回复");
                    }}
                    className="w-8 h-8 rounded-[6px] text-[#9ca3af] hover:bg-[#ebeff2] hover:text-[#131a22] inline-flex items-center justify-center transition cursor-pointer"
                    title="复制"
                    aria-label="复制"
                  >
                    <Copy className="w-[15px] h-[15px]" strokeWidth={1.8} />
                  </button>
                  <button
                    type="button"
                    onClick={() => void onBookmarkTurn(idx)}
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
            <div className="mb-6 space-y-2">
              <div className="text-[12.5px] text-[#007d51] flex items-center gap-2">
                <Sparkles className="w-3.5 h-3.5 animate-pulse" />
                <span>{activeSkillLabel || "EchoAI 正在分析并调度法务技能…"}</span>
              </div>
              {streamingText ? (
                <div className="text-[14px] leading-[1.75] text-[#131a22] whitespace-pre-wrap">
                  {streamingText}
                  <span className="echo-caret" aria-hidden="true" />
                </div>
              ) : (
                <div className="text-[13.5px] text-[#4e565f] flex items-center gap-1">
                  <span className="echo-caret" aria-hidden="true" />
                </div>
              )}
            </div>
          )}
          <div ref={threadEndRef} />
        </div>
      </div>

      <button
        type="button"
        onClick={() => threadEndRef.current?.scrollIntoView({ behavior: "smooth" })}
        className={`echo-jump ${showJumpBtn ? "show" : ""}`}
        title="回到最新"
        aria-label="回到最新"
      >
        <ArrowDown className="w-[15px] h-[15px]" strokeWidth={2} />
      </button>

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
            onChange={(e) => onComposerTextChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                onSendMessage();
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
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onOpenUpload}
                className="w-[29px] h-[29px] rounded-full bg-[#f4f6f8] border border-[#e5e8ec] text-[#131a22] hover:border-[#007d51] hover:text-[#007d51] hover:bg-[#f3f9f6] inline-flex items-center justify-center transition cursor-pointer"
                title="上传本地合同"
                aria-label="上传本地合同"
              >
                <Plus className="w-[16px] h-[16px]" strokeWidth={2} />
              </button>
              {activeDetail && (
                <button
                  type="button"
                  disabled={busyAi}
                  onClick={() => onSendMessage("请帮我按 Playbook 红线审查这份合同")}
                  className="h-[29px] px-2.5 rounded-full bg-[#f4f6f8] border border-[#e5e8ec] text-[12px] font-medium text-[#4e565f] hover:border-[#007d51] hover:text-[#007d51] hover:bg-[#f3f9f6] inline-flex items-center gap-1 transition cursor-pointer disabled:opacity-45"
                  title="主动调用审查合同技能，在对话中弹出分析卡片"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#007d51]" />
                  <span>审查当前合同</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onNotify("语音输入需在浏览器授权麦克风")}
                className="w-[29px] h-[29px] rounded-full text-[#4e565f] hover:bg-[#ebeff2] hover:text-[#131a22] inline-flex items-center justify-center transition cursor-pointer"
                title="语音输入"
                aria-label="语音输入"
              >
                <Mic className="w-[16px] h-[16px]" strokeWidth={1.8} />
              </button>
              <button
                type="button"
                disabled={busyAi || !composerText.trim()}
                onClick={() => onSendMessage()}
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
  );
}
