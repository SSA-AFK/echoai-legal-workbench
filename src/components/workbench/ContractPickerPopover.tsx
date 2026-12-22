"use client";

import React from "react";
import type { ContractRecord } from "@/lib/types";

export interface ContractPickerPopoverProps {
  open: boolean;
  contracts: ContractRecord[];
  onOpenUpload: () => void;
  onSelectContract: (contractId: string) => void;
}

export function ContractPickerPopover({
  open,
  contracts,
  onOpenUpload,
  onSelectContract,
}: ContractPickerPopoverProps) {
  if (!open) return null;

  return (
    <div
      className="animate-pop absolute right-0 mt-1.5 w-[284px] rounded-[16px] bg-white border border-[#e5e8ec] p-1 z-40"
      style={{ boxShadow: "var(--shadow-pop)" }}
    >
      <div className="px-2.5 py-2 text-[11.5px] font-medium text-[#9ca3af] flex items-center justify-between">
        <span>本地合同</span>
        <button
          type="button"
          onClick={onOpenUpload}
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
            onClick={() => onSelectContract(c.id)}
            className="w-full p-2.5 rounded-[10px] text-left hover:bg-[#ebeff2] flex items-start justify-between gap-2 transition-colors cursor-pointer"
          >
            <div className="min-w-0">
              <span className="block text-[13.5px] font-medium text-[#131a22] truncate">{c.title}</span>
              <span className="block text-[12px] text-[#4e565f] truncate mt-0.5">{c.counterparty || c.kbTitle}</span>
            </div>
            <span className="text-[11px] px-1.5 py-0.5 rounded bg-[#f3f9f6] text-[#007d51] shrink-0 mt-0.5">
              {c.currentVersionLabel}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
