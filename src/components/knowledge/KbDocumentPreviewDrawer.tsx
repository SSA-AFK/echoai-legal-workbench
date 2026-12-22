"use client";

import React, { useEffect, useState } from "react";
import { ChevronLeft, FileText, X } from "lucide-react";
import type { KbDocumentRecord } from "@/lib/types";

export interface KbDocumentPreviewDrawerProps {
  doc: KbDocumentRecord | null;
  onClose: () => void;
}

export function KbDocumentPreviewDrawer({ doc, onClose }: KbDocumentPreviewDrawerProps) {
  const [peekZoom, setPeekZoom] = useState(100);

  useEffect(() => {
    setPeekZoom(100);
  }, [doc?.id]);

  return (
    <aside
      className={`echo-peek ${doc ? "open" : ""}`}
      aria-hidden={!doc}
      inert={!doc}
      aria-label="文件预览"
    >
      <header className="h-12 shrink-0 flex items-center justify-between pl-4 pr-3 border-b border-[#f5f5f5]">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1 h-[26px] text-[13px] text-[#9ca3af] hover:text-[#131a22] transition cursor-pointer"
        >
          <ChevronLeft className="w-[14px] h-[14px]" strokeWidth={1.8} />
          <span>返回文档列表</span>
        </button>
        <button
          type="button"
          onClick={onClose}
          className="w-7 h-7 rounded-[6px] text-[#9ca3af] hover:bg-[#ebeff2] hover:text-[#131a22] inline-flex items-center justify-center transition cursor-pointer"
          aria-label="关闭预览"
        >
          <X className="w-[15px] h-[15px]" strokeWidth={1.6} />
        </button>
      </header>

      {doc && (
        <>
          <div className="shrink-0 flex items-center gap-2.5 px-4 py-3 border-b border-[#f5f5f5]">
            <span className="w-7 h-7 shrink-0 rounded-[6px] bg-[#f3f9f6] text-[#007d51] grid place-items-center">
              <FileText className="w-[15px] h-[15px]" strokeWidth={1.6} />
            </span>
            <div className="min-w-0">
              <h3 className="text-[14px] font-medium text-[#131a22] truncate">{doc.title}</h3>
              <p className="mt-0.5 text-[12px] leading-4 text-[#9ca3af]">
                {doc.kbName} · 只读法源原文
              </p>
            </div>
          </div>

          <div className="flex-1 overflow-auto bg-[#f4f6f8] p-4">
            <article
              className="max-w-[460px] mx-auto px-11 py-10 bg-white rounded-[6px] text-[13px] leading-[1.9] text-[#4e565f]"
              style={{
                boxShadow: "var(--shadow-xs)",
                zoom: peekZoom / 100,
              }}
            >
              <h4 className="text-[15px] font-semibold text-center text-[#131a22] mb-5">{doc.title}</h4>
              <div className="whitespace-pre-wrap">{doc.content}</div>
            </article>
          </div>

          <footer className="h-11 shrink-0 flex items-center gap-3 px-4 border-t border-[#f5f5f5] text-[12px] text-[#9ca3af]">
            <span>
              第 <b className="font-medium text-[#131a22]">1</b> / 1 页
            </span>
            <span className="ml-auto tabular-nums">{peekZoom}%</span>
            <button
              type="button"
              onClick={() => setPeekZoom((z) => Math.max(80, z - 10))}
              className="w-6 h-6 rounded-[6px] text-[#9ca3af] hover:bg-[#ebeff2] hover:text-[#131a22] grid place-items-center cursor-pointer"
              aria-label="缩小"
            >
              −
            </button>
            <button
              type="button"
              onClick={() => setPeekZoom((z) => Math.min(140, z + 10))}
              className="w-6 h-6 rounded-[6px] text-[#9ca3af] hover:bg-[#ebeff2] hover:text-[#131a22] grid place-items-center cursor-pointer"
              aria-label="放大"
            >
              +
            </button>
          </footer>
        </>
      )}
    </aside>
  );
}
