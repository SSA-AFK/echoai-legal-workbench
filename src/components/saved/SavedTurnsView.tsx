"use client";

import React from "react";
import { Bookmark, Sparkles } from "lucide-react";
import type { SavedTurnRecord } from "@/lib/types";

interface SavedTurnsViewProps {
  savedTurns: SavedTurnRecord[];
  submittedSourceIds: Set<string>;
  onRecommendToKb: (turn: SavedTurnRecord) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onNotify: (msg: string) => void;
}

export function SavedTurnsView({
  savedTurns,
  submittedSourceIds,
  onRecommendToKb,
  onDelete,
  onNotify,
}: SavedTurnsViewProps) {
  return (
    <div className="flex-1 overflow-y-auto px-6 py-11">
      <div className="max-w-[820px] mx-auto">
        <header className="flex items-start justify-between gap-5 mb-5">
          <div>
            <h1 className="flex items-center gap-[9px] text-[20px] font-semibold tracking-[-0.02em] leading-7 text-[#131a22]">
              <Bookmark className="w-5 h-5 text-[#007d51] shrink-0" strokeWidth={1.6} />
              <span>已保存</span>
            </h1>
            <p className="mt-1 text-[13px] leading-5 text-[#9ca3af]">
              收藏某一轮问答，提问和回答都留着，可随时复制或推荐反哺至企业知识库。
            </p>
          </div>
          <span className="text-[12px] text-[#9ca3af] tabular-nums shrink-0 mt-1">
            共 {savedTurns.length} 条
          </span>
        </header>

        {savedTurns.length === 0 ? (
          <p className="py-6 text-center text-[13px] text-[#9ca3af]">
            还没有收藏。在对话里点回答下方的书签，就能存下这一轮。
          </p>
        ) : (
          <div className="border border-[#e5e8ec] rounded-[14px] bg-white overflow-hidden">
            {savedTurns.map((s, idx) => {
              const alreadySubmitted = submittedSourceIds.has(s.id);
              return (
                <div
                  key={s.id}
                  className={`px-4 pt-[15px] pb-[13px] hover:bg-[#f3f9f6] transition-colors ${
                    idx > 0 ? "border-t border-[#e5e8ec]" : ""
                  }`}
                >
                  <div className="text-[14px] font-medium leading-[22px] text-[#131a22]">
                    {s.question}
                  </div>
                  <div className="mt-1 text-[13px] leading-[1.7] text-[#4e565f] line-clamp-2 whitespace-pre-wrap">
                    {s.answer}
                  </div>
                  <div className="flex items-center gap-1.5 mt-[9px] text-[12px] leading-[18px] text-[#9ca3af]">
                    <span className="text-[#4e565f] tabular-nums shrink-0">
                      {new Date(s.createdAt).toLocaleDateString("zh-CN")}
                    </span>
                    <div className="ml-auto flex items-center gap-1 shrink-0">
                      {alreadySubmitted ? (
                        <span className="h-6 px-2 rounded-[6px] text-[11.5px] text-[#007d51] bg-[#f3f9f6] inline-flex items-center">
                          已推荐入库
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onRecommendToKb(s)}
                          className="h-6 px-2 rounded-[6px] text-[12px] text-[#007d51] hover:bg-[#f3f9f6] inline-flex items-center gap-1 transition cursor-pointer"
                        >
                          <Sparkles className="w-3 h-3" />
                          <span>推荐入知识库</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(s.answer);
                          onNotify("已复制回答正文");
                        }}
                        className="h-6 px-2 rounded-[6px] text-[12px] text-[#4e565f] hover:bg-[#ebeff2] hover:text-[#131a22] transition cursor-pointer"
                      >
                        复制
                      </button>
                      <button
                        type="button"
                        onClick={() => onDelete(s.id)}
                        className="h-6 px-2 rounded-[6px] text-[12px] text-[#4e565f] hover:bg-[#fdf0ee] hover:text-[#b3261e] transition cursor-pointer"
                      >
                        取消收藏
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
