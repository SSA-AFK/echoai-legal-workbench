"use client";

import React from "react";

export interface CanvasFooterProps {
  changedCount: number;
  diffFocusIdx: number;
  currentPage: number;
  totalPages: number;
  zoom: number;
  onJumpDiff: (delta: number) => void;
  onSelectPage: (page: number) => void;
  onZoomChange: (nextZoom: number) => void;
}

export function CanvasFooter({
  changedCount,
  diffFocusIdx,
  currentPage,
  totalPages,
  zoom,
  onJumpDiff,
  onSelectPage,
  onZoomChange,
}: CanvasFooterProps) {
  return (
    <footer
      className="h-11 px-3 border-t bg-white flex items-center justify-between gap-2 text-[12px] text-[#4e565f] tabular-nums shrink-0"
      style={{ borderColor: "var(--border)" }}
      aria-label="文档分页与修改定位"
    >
      <div className="flex items-center gap-1">
        <button
          type="button"
          disabled={changedCount === 0}
          onClick={() => onJumpDiff(-1)}
          className="h-7 px-2 rounded-[6px] border border-[#007d51]/35 bg-[#f3f9f6] text-[#007d51] font-medium hover:bg-[#007d51] hover:text-white hover:border-[#007d51] disabled:opacity-40 disabled:cursor-default disabled:hover:bg-[#f3f9f6] disabled:hover:text-[#007d51] transition cursor-pointer whitespace-nowrap"
        >
          ↑ 上一处
        </button>
        <span
          className={`px-1 font-medium whitespace-nowrap ${
            changedCount > 0 ? "text-[#007d51]" : "text-[#9ca3af] font-normal"
          }`}
        >
          {changedCount > 0 ? `${diffFocusIdx + 1} / ${changedCount} 处修改` : "0 处修改"}
        </span>
        <button
          type="button"
          disabled={changedCount === 0}
          onClick={() => onJumpDiff(1)}
          className="h-7 px-2 rounded-[6px] border border-[#007d51]/35 bg-[#f3f9f6] text-[#007d51] font-medium hover:bg-[#007d51] hover:text-white hover:border-[#007d51] disabled:opacity-40 disabled:cursor-default disabled:hover:bg-[#f3f9f6] disabled:hover:text-[#007d51] transition cursor-pointer whitespace-nowrap"
        >
          下一处 ↓
        </button>
      </div>

      <div className="flex items-center gap-1">
        <button
          type="button"
          disabled={currentPage <= 1}
          onClick={() => onSelectPage(Math.max(1, currentPage - 1))}
          className="w-7 h-7 rounded-[6px] border border-[#e5e8ec] bg-white text-[#131a22] hover:border-[#007d51] hover:text-[#007d51] hover:bg-[#f3f9f6] disabled:opacity-40 disabled:cursor-default inline-flex items-center justify-center transition cursor-pointer"
          aria-label="上一页"
        >
          ‹
        </button>
        <select
          aria-label="切换页码"
          value={currentPage}
          onChange={(e) => onSelectPage(Number(e.target.value))}
          className="h-7 px-1.5 rounded-[6px] border border-[#e5e8ec] text-[12px] text-[#131a22] bg-white cursor-pointer"
        >
          {Array.from({ length: totalPages }, (_, idx) => (
            <option key={idx + 1} value={idx + 1}>
              第 {idx + 1} / {totalPages} 页
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={currentPage >= totalPages}
          onClick={() => onSelectPage(Math.min(totalPages, currentPage + 1))}
          className="w-7 h-7 rounded-[6px] border border-[#e5e8ec] bg-white text-[#131a22] hover:border-[#007d51] hover:text-[#007d51] hover:bg-[#f3f9f6] disabled:opacity-40 disabled:cursor-default inline-flex items-center justify-center transition cursor-pointer"
          aria-label="下一页"
        >
          ›
        </button>
      </div>

      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => onZoomChange(Math.max(70, zoom - 10))}
          className="w-7 h-7 rounded-[6px] border border-[#e5e8ec] bg-white text-[#131a22] hover:border-[#007d51] hover:text-[#007d51] hover:bg-[#f3f9f6] inline-flex items-center justify-center transition cursor-pointer"
          aria-label="缩小"
        >
          −
        </button>
        <span className="min-w-[36px] text-center text-[#4e565f]">{zoom}%</span>
        <button
          type="button"
          onClick={() => onZoomChange(Math.min(150, zoom + 10))}
          className="w-7 h-7 rounded-[6px] border border-[#e5e8ec] bg-white text-[#131a22] hover:border-[#007d51] hover:text-[#007d51] hover:bg-[#f3f9f6] inline-flex items-center justify-center transition cursor-pointer"
          aria-label="放大"
        >
          +
        </button>
      </div>
    </footer>
  );
}
