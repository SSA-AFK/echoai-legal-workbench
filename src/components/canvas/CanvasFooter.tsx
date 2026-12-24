"use client";

import React from "react";

export interface CanvasFooterProps {
  changedCount: number;
  diffFocusIdx: number;
  currentPage: number;
  totalPages: number;
  zoom: number;
  zoomMode: "fit" | "manual";
  canZoomOut: boolean;
  canZoomIn: boolean;
  onJumpDiff: (delta: number) => void;
  onSelectPage: (page: number) => void;
  onZoomStep: (delta: -10 | 10) => void;
  onSelectFitWidth: () => void;
}

export function CanvasFooter({
  changedCount,
  diffFocusIdx,
  currentPage,
  totalPages,
  zoom,
  zoomMode,
  canZoomOut,
  canZoomIn,
  onJumpDiff,
  onSelectPage,
  onZoomStep,
  onSelectFitWidth,
}: CanvasFooterProps) {
  return (
    <footer
      className="min-h-11 px-3 py-1 border-t bg-white flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#4e565f] tabular-nums shrink-0"
      style={{ borderColor: "var(--border)" }}
      aria-label="文档预览分页、修改定位与缩放"
    >
      {/* Left: Preview Page Selector */}
      <div className="flex items-center gap-1">
        <button
          type="button"
          disabled={currentPage <= 1}
          onClick={() => onSelectPage(Math.max(1, currentPage - 1))}
          className="w-7 h-7 rounded-[6px] border border-[#e5e8ec] bg-white text-[#131a22] hover:border-[#007d51] hover:text-[#007d51] hover:bg-[#f3f9f6] disabled:opacity-40 disabled:cursor-default inline-flex items-center justify-center transition cursor-pointer"
          aria-label="上一预览页"
        >
          ‹
        </button>
        <select
          aria-label="切换预览页码"
          value={currentPage}
          onChange={(e) => onSelectPage(Number(e.target.value))}
          className="h-7 px-1.5 rounded-[6px] border border-[#e5e8ec] text-[12px] text-[#131a22] bg-white cursor-pointer"
        >
          {Array.from({ length: totalPages }, (_, idx) => (
            <option key={idx + 1} value={idx + 1}>
              预览第 {idx + 1} / {totalPages} 页
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={currentPage >= totalPages}
          onClick={() => onSelectPage(Math.min(totalPages, currentPage + 1))}
          className="w-7 h-7 rounded-[6px] border border-[#e5e8ec] bg-white text-[#131a22] hover:border-[#007d51] hover:text-[#007d51] hover:bg-[#f3f9f6] disabled:opacity-40 disabled:cursor-default inline-flex items-center justify-center transition cursor-pointer"
          aria-label="下一预览页"
        >
          ›
        </button>
      </div>

      {/* Middle: Diff Navigation */}
      <div className="flex items-center gap-1">
        <button
          type="button"
          disabled={changedCount === 0}
          onClick={() => onJumpDiff(-1)}
          className="h-7 px-2 rounded-[6px] border border-[#007d51]/35 bg-[#f3f9f6] text-[#007d51] font-medium hover:bg-[#007d51] hover:text-white hover:border-[#007d51] disabled:opacity-40 disabled:cursor-default disabled:hover:bg-[#f3f9f6] disabled:hover:text-[#007d51] transition cursor-pointer whitespace-nowrap"
        >
          ↑ 上一处修改
        </button>
        <span
          className={`px-1 font-medium whitespace-nowrap ${
            changedCount > 0 ? "text-[#007d51]" : "text-[#9ca3af] font-normal"
          }`}
        >
          {changedCount > 0 ? `${diffFocusIdx + 1} / ${changedCount}` : "0 处"}
        </span>
        <button
          type="button"
          disabled={changedCount === 0}
          onClick={() => onJumpDiff(1)}
          className="h-7 px-2 rounded-[6px] border border-[#007d51]/35 bg-[#f3f9f6] text-[#007d51] font-medium hover:bg-[#007d51] hover:text-white hover:border-[#007d51] disabled:opacity-40 disabled:cursor-default disabled:hover:bg-[#f3f9f6] disabled:hover:text-[#007d51] transition cursor-pointer whitespace-nowrap"
        >
          下一处修改 ↓
        </button>
      </div>

      {/* Right: Fit Width & Manual Zoom */}
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={onSelectFitWidth}
          aria-pressed={zoomMode === "fit"}
          className={`h-7 px-2 rounded-[6px] border text-[12px] transition cursor-pointer whitespace-nowrap ${
            zoomMode === "fit"
              ? "border-[#007d51] bg-[#f3f9f6] text-[#007d51] font-medium"
              : "border-[#e5e8ec] bg-white text-[#4e565f] hover:border-[#007d51] hover:text-[#007d51] hover:bg-[#f3f9f6]"
          }`}
          title="按当前右栏宽度自动适配纸张比例"
        >
          适应宽度
        </button>
        <button
          type="button"
          onClick={() => onZoomStep(-10)}
          disabled={!canZoomOut}
          className="w-7 h-7 rounded-[6px] border border-[#e5e8ec] bg-white text-[#131a22] hover:border-[#007d51] hover:text-[#007d51] hover:bg-[#f3f9f6] disabled:opacity-40 disabled:cursor-default inline-flex items-center justify-center transition cursor-pointer"
          aria-label="缩小"
          title="缩小 10%"
        >
          −
        </button>
        <span
          className="min-w-[38px] text-center text-[#131a22] font-medium"
          data-testid="canvas-zoom-value"
        >
          {zoom}%
        </span>
        <button
          type="button"
          onClick={() => onZoomStep(10)}
          disabled={!canZoomIn}
          className="w-7 h-7 rounded-[6px] border border-[#e5e8ec] bg-white text-[#131a22] hover:border-[#007d51] hover:text-[#007d51] hover:bg-[#f3f9f6] disabled:opacity-40 disabled:cursor-default inline-flex items-center justify-center transition cursor-pointer"
          aria-label="放大"
          title="放大 10%"
        >
          +
        </button>
      </div>
    </footer>
  );
}
