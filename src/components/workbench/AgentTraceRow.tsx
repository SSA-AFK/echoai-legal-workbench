"use client";

import React, { useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import type { EngineMode } from "@/lib/types";

export interface AgentTraceRowProps {
  steps: string[];
  durationSec?: number | null;
  engineMode?: EngineMode | null;
}

export function AgentTraceRow({ steps, durationSec, engineMode }: AgentTraceRowProps) {
  const [open, setOpen] = useState(false);
  const engineLabel =
    engineMode === "live_llm" ? "实时模型" : engineMode === "offline_demo" ? "离线规则引擎" : null;
  const metaText = [durationSec ? `${durationSec.toFixed(1)}s` : null, engineLabel].filter(Boolean).join(" · ");

  return (
    <div className="mb-1">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex items-center gap-3 w-full py-1.5 px-2 -mx-2 rounded-[6px] text-left hover:bg-[#ebeff2] active:scale-[0.996] transition cursor-pointer"
      >
        <span className="w-[17px] h-[17px] shrink-0 text-[#007d51] flex items-center justify-center">
          <Check className="w-[17px] h-[17px]" strokeWidth={2.4} />
        </span>
        <span className="text-[14px] font-medium leading-5 text-[#131a22]">已完成 {steps.length} 步自动路由</span>
        <span className="text-[14px] leading-5 text-[#4e565f]">{metaText}</span>
        <ChevronDown
          className={`ml-auto w-4 h-4 shrink-0 text-[#9ca3af] transition-transform duration-[160ms] ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>
      {open && (
        <div className="pt-1 pb-2 pl-[29px] flex flex-col gap-2">
          {steps.map((s, si) => (
            <div key={si} className="flex items-start gap-2 text-[13px] leading-5 text-[#4e565f]">
              <span className="w-[5px] h-[5px] rounded-full bg-[#9ca3af] mt-[8px] shrink-0" />
              <span>{s}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
