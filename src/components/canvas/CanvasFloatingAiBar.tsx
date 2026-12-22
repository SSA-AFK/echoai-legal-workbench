"use client";

import React, { useEffect, useRef, useState } from "react";
import { ArrowUp, GripVertical, X } from "lucide-react";

export interface CanvasFloatingAiBarProps {
  containerRef: React.RefObject<HTMLElement | null>;
  expanded: boolean;
  busyAi: boolean;
  floatingReply: string | null;
  onSend: (text: string) => Promise<void>;
  onClearReply: () => void;
  onRestoreToSplit: () => void;
}

export function CanvasFloatingAiBar({
  containerRef,
  expanded,
  busyAi,
  floatingReply,
  onSend,
  onClearReply,
  onRestoreToSplit,
}: CanvasFloatingAiBarProps) {
  const [floatInput, setFloatInput] = useState("");
  const [isDraggingFloat, setIsDraggingFloat] = useState(false);
  const [floatPos, setFloatPos] = useState<{ x: number; y: number } | null>(null);
  const floatRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  useEffect(() => {
    if (!expanded) {
      setFloatPos(null);
      setIsDraggingFloat(false);
    }
  }, [expanded]);

  if (!expanded) return null;

  const onFloatPointerDown = (e: React.PointerEvent) => {
    if (!containerRef.current || !floatRef.current) return;
    const containerRect = containerRef.current.getBoundingClientRect();
    const boxRect = floatRef.current.getBoundingClientRect();
    const origX = boxRect.left - containerRect.left;
    const origY = boxRect.top - containerRect.top;
    dragStateRef.current = { startX: e.clientX, startY: e.clientY, origX, origY };
    setIsDraggingFloat(true);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const onFloatPointerMove = (e: React.PointerEvent) => {
    if (!dragStateRef.current || !containerRef.current || !floatRef.current) return;
    const cw = containerRef.current.clientWidth;
    const ch = containerRef.current.clientHeight;
    const bw = floatRef.current.offsetWidth;
    const bh = floatRef.current.offsetHeight;
    const nx = Math.min(Math.max(12, dragStateRef.current.origX + (e.clientX - dragStateRef.current.startX)), cw - bw - 12);
    const ny = Math.min(Math.max(56, dragStateRef.current.origY + (e.clientY - dragStateRef.current.startY)), ch - bh - 52);
    setFloatPos({ x: nx, y: ny });
  };

  const onFloatPointerUp = () => {
    dragStateRef.current = null;
    setIsDraggingFloat(false);
  };

  const handleSend = async () => {
    const t = floatInput.trim();
    if (!t || busyAi) return;
    setFloatInput("");
    await onSend(t);
  };

  return (
    <div
      ref={floatRef}
      className={`absolute z-[13] w-[min(540px,calc(100%-40px))] flex flex-col gap-2 ${
        !floatPos && !isDraggingFloat ? "animate-float-in" : ""
      }`}
      style={
        floatPos ? { left: floatPos.x, top: floatPos.y } : { left: "50%", bottom: 60, transform: "translateX(-50%)" }
      }
      aria-label="悬浮 AI 合同助手"
    >
      {floatingReply && (
        <div
          className="rounded-[14px] border border-[#e5e8ec] bg-white/[0.97] backdrop-blur-[10px] px-3 py-2.5 text-[12.5px] leading-[1.65] text-[#131a22] max-h-[170px] overflow-y-auto"
          style={{ boxShadow: "0 8px 26px rgba(15, 23, 42, 0.11)" }}
        >
          <div className="flex items-center justify-between gap-2 mb-1.5 text-[12px] font-semibold text-[#007d51]">
            <span>EchoAI · 实时修订反馈</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onRestoreToSplit}
                className="text-[11.5px] font-medium text-[#4e565f] underline hover:text-[#007d51] cursor-pointer"
              >
                回到分栏会话 ↗
              </button>
              <button
                type="button"
                onClick={onClearReply}
                className="w-[22px] h-[22px] rounded-[6px] text-[#9ca3af] hover:bg-[#ebeff2] hover:text-[#131a22] inline-flex items-center justify-center cursor-pointer"
                aria-label="收起提示"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          </div>
          <div className="whitespace-pre-wrap">{floatingReply}</div>
        </div>
      )}

      <div
        className="flex items-center gap-2 bg-white/[0.96] backdrop-blur-[12px] border border-[#d5dce3] focus-within:border-[#007d51] rounded-full py-1.5 pr-2 pl-2.5 transition"
        style={{
          boxShadow: "0 10px 30px rgba(15, 23, 42, 0.13), 0 2px 6px rgba(15, 23, 42, 0.05)",
        }}
      >
        <div
          onPointerDown={onFloatPointerDown}
          onPointerMove={onFloatPointerMove}
          onPointerUp={onFloatPointerUp}
          className={`w-6 h-7 rounded-[6px] shrink-0 inline-flex items-center justify-center touch-none transition ${
            isDraggingFloat
              ? "cursor-grabbing bg-[#f3f9f6] text-[#007d51]"
              : "cursor-grab text-[#9ca3af] hover:bg-[#ebeff2] hover:text-[#4e565f]"
          }`}
          title="按住拖动位置"
        >
          <GripVertical className="w-[15px] h-[15px]" />
        </div>
        <input
          type="text"
          value={floatInput}
          onChange={(e) => setFloatInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void handleSend();
            }
          }}
          placeholder="让 EchoAI 修订合同，例如：把第 14 条争议解决改成甲方住所地法院…"
          className="flex-1 min-w-0 bg-transparent text-[13.5px] leading-[1.5] text-[#131a22] placeholder:text-[#9ca3af] py-1 px-0.5 focus:outline-none"
        />
        <button
          type="button"
          disabled={busyAi || !floatInput.trim()}
          onClick={() => void handleSend()}
          className="w-[30px] h-[30px] rounded-full inline-flex items-center justify-center shrink-0 transition cursor-pointer disabled:bg-[#e8ebef] disabled:text-[#9ca3af] disabled:cursor-default bg-[#007d51] text-white hover:bg-[#009d82]"
          aria-label="发送修订指令"
        >
          <ArrowUp className="w-[15px] h-[15px]" strokeWidth={2.2} />
        </button>
      </div>
    </div>
  );
}
