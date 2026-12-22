"use client";

import React from "react";
import { ArrowUp, ArrowUpRight, ChevronDown, FileText, Mic, Plus } from "lucide-react";
import type { ContractRecord } from "@/lib/types";
import { AnimatedGreeting } from "./AnimatedGreeting";
import { ContractPickerPopover } from "./ContractPickerPopover";

export interface WorkbenchHomeViewProps {
  userName: string;
  contracts: ContractRecord[];
  contractPickerOpen: boolean;
  onToggleContractPicker: () => void;
  onOpenUpload: () => void;
  onSelectContract: (contractId: string, switchToChat: boolean) => void;
  composerText: string;
  onComposerTextChange: (val: string) => void;
  busyAi: boolean;
  onSendMessage: (textOverride?: string) => void;
  onNotify: (msg: string) => void;
}

export function WorkbenchHomeView({
  userName,
  contracts,
  contractPickerOpen,
  onToggleContractPicker,
  onOpenUpload,
  onSelectContract,
  composerText,
  onComposerTextChange,
  busyAi,
  onSendMessage,
  onNotify,
}: WorkbenchHomeViewProps) {
  return (
    <div className="flex-1 overflow-y-auto overflow-x-hidden relative flex flex-col">
      <div className="absolute top-[14px] right-5 z-25">
        <div className="relative">
          <button
            type="button"
            onClick={onToggleContractPicker}
            aria-expanded={contractPickerOpen}
            className={`h-[34px] px-3 rounded-[10px] border text-[13px] font-medium inline-flex items-center gap-1.5 transition-all duration-[160ms] cursor-pointer ${
              contractPickerOpen
                ? "border-[#007d51] text-[#007d51] bg-[#f3f9f6]"
                : "bg-white border-[#e5e8ec] text-[#131a22] hover:border-[#007d51] hover:text-[#007d51] hover:bg-[#f3f9f6]"
            }`}
            style={{ boxShadow: "var(--shadow-xs)" }}
            title="选择或上传本地合同"
          >
            <FileText className="w-[15px] h-[15px] text-[#007d51]" strokeWidth={1.8} />
            <span>我的合同</span>
            <ChevronDown className="w-[13px] h-[13px] text-[#9ca3af]" />
          </button>
          <ContractPickerPopover
            open={contractPickerOpen}
            contracts={contracts}
            onOpenUpload={onOpenUpload}
            onSelectContract={(id) => onSelectContract(id, false)}
          />
        </div>
      </div>

      <section className="max-w-[720px] w-full m-auto px-5 py-6 relative top-8 isolate text-left">
        <div className="echo-home-glow" />

        <AnimatedGreeting name={userName} />
        <p className="text-[14px] leading-6 text-[#4e565f] mt-1">查法规判例，或打开合同直接审阅修订。</p>

        <div className="echo-composer mt-5 pt-[10px] pr-3 pb-[10px] pl-[14px]">
          <textarea
            rows={2}
            value={composerText}
            onChange={(e) => onComposerTextChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                onSendMessage();
              }
            }}
            placeholder="输入法律问题，或拖入合同、文档开始分析…"
            aria-label="输入法律问题，或拖入合同、文档开始分析"
            className="w-full border-0 outline-none bg-transparent resize-none text-[14px] leading-[1.7] text-[#131a22] placeholder:text-[#4e565f] min-h-[32px] max-h-[200px] p-2"
          />
          <div className="flex items-center justify-between gap-2 mt-2 pr-1 pb-1">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onOpenUpload}
                className="w-[29px] h-[29px] rounded-full bg-[#f4f6f8] border border-[#e5e8ec] text-[#131a22] hover:border-[#007d51] hover:text-[#007d51] hover:bg-[#f3f9f6] inline-flex items-center justify-center transition cursor-pointer"
                title="上传本地合同开始修订"
                aria-label="上传本地合同开始修订"
              >
                <Plus className="w-[16px] h-[16px]" strokeWidth={2} />
              </button>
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
                type="submit"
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
                title="发送"
                aria-label="发送"
              >
                <ArrowUp className="w-[17px] h-[17px]" strokeWidth={2} />
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-col items-start gap-[10px] mt-5" aria-label="快速开始">
          <button type="button" onClick={() => onSelectContract("cr1", true)} className="qchip">
            <span>查看《SaaS 云协同平台服务协议》多版本修订并处理争议管辖</span>
            <ArrowUpRight className="arw w-4 h-4 shrink-0" strokeWidth={1.7} />
          </button>
          <button type="button" onClick={() => onSelectContract("cr2", true)} className="qchip">
            <span>核查《跨境 DPA》的 2 条合规红线并生成修订稿</span>
            <ArrowUpRight className="arw w-4 h-4 shrink-0" strokeWidth={1.7} />
          </button>
          <button
            type="button"
            onClick={() => onSendMessage("最近 30 天，劳动争议领域有哪些值得关注的新判例？")}
            className="qchip"
          >
            <span>最近 30 天，劳动争议有哪些新判例</span>
            <ArrowUpRight className="arw w-4 h-4 shrink-0" strokeWidth={1.7} />
          </button>
        </div>
      </section>
    </div>
  );
}
