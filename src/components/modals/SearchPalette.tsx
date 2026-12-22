"use client";

import React, { useState } from "react";
import { Search } from "lucide-react";
import type { ContractRecord, ConversationRecord } from "@/lib/types";

export interface SearchPaletteProps {
  open: boolean;
  onClose: () => void;
  conversations: ConversationRecord[];
  contracts: ContractRecord[];
  onSelectConversation: (conv: ConversationRecord) => void;
  onSelectContract: (contractId: string) => void;
}

export function SearchPalette({
  open,
  onClose,
  conversations,
  contracts,
  onSelectConversation,
  onSelectContract,
}: SearchPaletteProps) {
  const [q, setQ] = useState("");
  if (!open) return null;

  const lower = q.trim().toLowerCase();
  const matchedConvs = conversations.filter((c) => !lower || c.title.toLowerCase().includes(lower));
  const matchedContracts = contracts.filter(
    (c) => !lower || c.title.toLowerCase().includes(lower) || c.counterparty.toLowerCase().includes(lower)
  );

  return (
    <div
      className="fixed inset-0 z-[80] grid place-items-center p-4"
      style={{ background: "var(--overlay)" }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-pop w-[min(580px,100%)] h-max bg-white rounded-[16px] border border-[#e5e8ec] overflow-hidden"
        style={{ boxShadow: "var(--shadow-lg)" }}
      >
        <div className="p-4 border-b flex items-center gap-3" style={{ borderColor: "var(--border)" }}>
          <Search className="w-[18px] h-[18px] text-[#9ca3af] shrink-0" />
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="搜索对话标题或本地合同…"
            className="flex-1 min-w-0 bg-transparent border-0 outline-none text-[14px] text-[#131a22] placeholder:text-[#9ca3af]"
          />
          <kbd className="text-[11px] text-[#9ca3af] border border-[#e5e8ec] rounded-[6px] px-1 whitespace-nowrap">
            ESC
          </kbd>
        </div>
        <div className="max-h-[320px] overflow-y-auto p-2 text-[13px]">
          {matchedContracts.length > 0 && (
            <div>
              <div className="px-2.5 pt-2.5 pb-1 text-[11px] text-[#9ca3af] tracking-[0.02em]">本地合同</div>
              {matchedContracts.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    onSelectContract(c.id);
                    onClose();
                  }}
                  className="w-full px-3 py-2.5 rounded-[10px] text-[#4e565f] hover:bg-[#ebeff2] hover:text-[#131a22] flex items-center justify-between text-left transition cursor-pointer"
                >
                  <span className="font-medium text-[#131a22]">{c.title}</span>
                  <span className="text-[11.5px] text-[#9ca3af]">
                    {c.currentVersionLabel} · {c.stance}
                  </span>
                </button>
              ))}
            </div>
          )}
          {matchedConvs.length > 0 && (
            <div>
              <div className="px-2.5 pt-2.5 pb-1 text-[11px] text-[#9ca3af] tracking-[0.02em]">历史会话</div>
              {matchedConvs.map((conv) => (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => {
                    onSelectConversation(conv);
                    onClose();
                  }}
                  className="w-full px-3 py-2.5 rounded-[10px] text-[#4e565f] hover:bg-[#ebeff2] hover:text-[#131a22] flex items-center justify-between text-left transition cursor-pointer"
                >
                  <span>{conv.title}</span>
                  <span className="text-[11.5px] text-[#9ca3af]">{conv.groupLabel}</span>
                </button>
              ))}
            </div>
          )}
          {matchedContracts.length === 0 && matchedConvs.length === 0 && (
            <div className="p-6 text-center text-[12px] text-[#9ca3af]">没有匹配的对话或合同</div>
          )}
        </div>
      </div>
    </div>
  );
}
