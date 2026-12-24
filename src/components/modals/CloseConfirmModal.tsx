"use client";

import React, { useState } from "react";
import { AlertTriangle, X } from "lucide-react";
import type { ContractRecord } from "@/lib/types";

export interface CloseConfirmModalProps {
  canLock: boolean;
  open: boolean;
  onClose: () => void;
  contract: ContractRecord | null;
  pendingHighCount: number;
  acceptedCount: number;
  ignoredCount: number;
  actorName: string;
  onAction: (action: "confirm_lock" | "save_draft" | "discard") => Promise<void>;
  onRunPlaybookReview?: () => Promise<void>;
}

export function CloseConfirmModal({
  canLock,
  open,
  onClose,
  contract,
  pendingHighCount,
  acceptedCount,
  ignoredCount,
  actorName,
  onAction,
  onRunPlaybookReview,
}: CloseConfirmModalProps) {
  const [busy, setBusy] = useState(false);
  if (!open || !contract) return null;

  const needsReview = !contract.submitted && contract.reviewedVersionId !== contract.currentVersionId;
  const run = async (act: "confirm_lock" | "save_draft" | "discard") => {
    setBusy(true);
    try {
      await onAction(act);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[90] grid place-items-center p-4"
      style={{ background: "rgba(15, 23, 42, 0.26)" }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-pop w-[min(440px,100%)] bg-white rounded-[14px] p-5"
        style={{ boxShadow: "var(--shadow-lg)" }}
      >
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-[15px] font-semibold text-[#131a22]">确认本地合同修订结果</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="取消关闭确认"
            className="w-[22px] h-[22px] rounded-[6px] text-[#9ca3af] hover:bg-[#ebeff2] hover:text-[#131a22] inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-[14px] h-[14px]" />
          </button>
        </div>

        <div className="mt-3 p-3.5 rounded-[10px] bg-[#fafafa] border border-[#e5e8ec] text-[13px] leading-[1.65] text-[#131a22] space-y-1">
          <div>
            <strong>合同名称：</strong>
            {contract.title}
          </div>
          <div>
            <strong>当前版本：</strong>
            {contract.currentVersionLabel} · 执行人：{actorName}
          </div>
          <div>
            <strong>审查处置：</strong>已采纳 {acceptedCount} 项 · 已忽略 {ignoredCount} 项 · 依据：{contract.kbTitle}
          </div>
        </div>

        {pendingHighCount > 0 && (
          <div className="mt-2 p-2.5 rounded-[6px] bg-[#d03739]/[0.08] text-[#b91c1c] text-[12.5px] leading-[1.55] flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              仍有 <strong>{pendingHighCount} 项红色高风险条款</strong> 未经法务处置。依据合规红线门禁（服务端 422 强制校验），高风险清零前禁止锁定定稿。
            </div>
          </div>
        )}

        {needsReview && onRunPlaybookReview && (
          <div className="mt-2 p-2.5 rounded-[6px] bg-[#fffbeb] border border-[#fde68a] text-[#92400e] text-[12.5px] leading-[1.55] flex items-center justify-between gap-2">
            <span>当前版本尚未完成审查，请先扫描再定稿。</span>
            <button
              type="button"
              onClick={onRunPlaybookReview}
              className="px-2 py-1 rounded-[6px] bg-white border border-[#f59e0b] text-[#92400e] text-[12px] font-medium hover:bg-[#fef3c7] shrink-0 cursor-pointer"
            >
              先执行审查
            </button>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 mt-4 flex-wrap">
          <button
            type="button"
            disabled={busy}
            onClick={() => run("discard")}
            className="mr-auto h-8 px-2.5 rounded-[6px] text-[13px] text-[#b3261e] hover:bg-[#fdf0ee] transition cursor-pointer"
          >
            放弃本次修改
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => run("save_draft")}
            className="h-8 px-3 rounded-[6px] border border-[#e5e8ec] bg-white hover:border-[#007d51] hover:text-[#007d51] hover:bg-[#f3f9f6] text-[13px] text-[#131a22] transition cursor-pointer"
          >
            暂存草稿
          </button>
          <button
            type="button"
            title={canLock ? undefined : "仅法务人员或管理员可定稿"}
            disabled={!canLock || busy || needsReview || pendingHighCount > 0}
            onClick={() => run("confirm_lock")}
            className="h-8 px-3.5 rounded-[6px] text-[13px] font-medium text-white bg-[#007d51] hover:bg-[#009d82] disabled:opacity-45 disabled:cursor-not-allowed transition cursor-pointer"
          >
            确认应用并锁定定稿
          </button>
        </div>
      </div>
    </div>
  );
}
