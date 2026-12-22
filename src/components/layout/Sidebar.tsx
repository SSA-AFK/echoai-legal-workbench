"use client";

import React, { memo, useMemo } from "react";
import {
  Bookmark,
  BookOpen,
  ClipboardCheck,
  PanelLeft,
  PenLine,
  Search,
  Settings,
} from "lucide-react";
import type { ConversationRecord, UserPreferences } from "@/lib/types";

export type MainView = "home" | "chat" | "ledger" | "kb" | "saved";

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  view: MainView;
  onSelectView: (v: MainView) => void;
  onNewChat: () => void;
  onOpenSearch: () => void;
  loading: boolean;
  conversations: ConversationRecord[];
  activeConvId: string | null;
  onSelectConversation: (conv: ConversationRecord) => void;
  preferences: UserPreferences;
  onOpenSettings: () => void;
  pendingHighCount: number;
  engineMode: "live_llm" | "offline_demo";
}

const SIDEBAR_GROUPS: Array<"今天" | "昨天" | "前 7 天"> = ["今天", "昨天", "前 7 天"];

export const Sidebar = memo(function Sidebar({
  collapsed,
  onToggleCollapse,
  view,
  onSelectView,
  onNewChat,
  onOpenSearch,
  loading,
  conversations,
  activeConvId,
  onSelectConversation,
  preferences,
  onOpenSettings,
  pendingHighCount,
  engineMode,
}: SidebarProps) {
  const initial = (preferences.name || "O").slice(0, 1).toUpperCase();
  const groupedConversations = useMemo(() => {
    const byGroup: Record<"今天" | "昨天" | "前 7 天", ConversationRecord[]> = {
      今天: [],
      昨天: [],
      "前 7 天": [],
    };
    for (const conv of conversations) {
      byGroup[conv.groupLabel]?.push(conv);
    }
    return byGroup;
  }, [conversations]);

  return (
    <aside
      className={`echo-side flex flex-col shrink-0 select-none overflow-hidden pb-2 ${
        collapsed ? "is-collapsed" : ""
      }`}
    >
      {/* Header (64px) */}
      <div className="relative h-16 pl-6 pr-5 flex items-center justify-between shrink-0">
        <button
          type="button"
          onClick={onNewChat}
          className="echo-side-fade flex items-center gap-2 text-left cursor-pointer whitespace-nowrap"
        >
          <span
            className="text-[18px] font-bold tracking-[-0.02em]"
            style={{ color: "var(--primary)" }}
          >
            EchoAI
          </span>
          {engineMode === "live_llm" && (
            <span
              className="text-[10px] font-medium px-1.5 py-0.5 rounded-full"
              style={{
                background: "var(--brand-soft)",
                color: "var(--primary)",
              }}
              title="已连接真实大模型 API"
            >
              Live
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onToggleCollapse}
          className="w-9 h-9 rounded-[14px] flex items-center justify-center text-[#131a22]/70 hover:bg-[#ebeff2] hover:text-[#131a22] active:scale-[0.96] transition-all duration-[240ms] cursor-pointer shrink-0"
          style={{
            position: "absolute",
            top: 14,
            right: collapsed ? 11.5 : 20,
            transitionTimingFunction: "cubic-bezier(0.25, 0.75, 0.25, 1)",
          }}
          title={collapsed ? "展开侧栏" : "收起侧栏"}
          aria-label={collapsed ? "展开侧栏" : "收起侧栏"}
          aria-expanded={!collapsed}
        >
          <PanelLeft className="w-[18px] h-[18px]" strokeWidth={1.6} />
        </button>
      </div>

      {/* 「新对话」次级按钮（对齐 ToB.html .sbtn.new） */}
      <button
        type="button"
        onClick={onNewChat}
        className={`h-9 rounded-[6px] bg-white border flex items-center gap-2 text-[14px] font-medium text-[#131a22] hover:bg-[#f5f5f5] transition-all duration-[240ms] cursor-pointer whitespace-nowrap overflow-hidden shrink-0 mb-1 ${
          collapsed ? "mx-[11.5px] pl-[9px] pr-2" : "mx-3 px-3"
        }`}
        style={{
          borderColor: "var(--border)",
          boxShadow: "var(--shadow-xs)",
          transitionTimingFunction: "cubic-bezier(0.25, 0.75, 0.25, 1)",
        }}
        title="新对话"
        aria-label="新对话"
      >
        <PenLine className="w-4 h-4 shrink-0 text-[#131a22]/70" strokeWidth={1.6} />
        <span className="echo-side-fade shrink-0">新对话</span>
        <kbd className="echo-side-fade ml-auto text-[10px] font-medium px-2 py-[1px] rounded-full bg-[#ebeff2] text-[#131a22]/60 font-sans tracking-[0.02em] shrink-0">
          ⌘ N
        </kbd>
      </button>

      {/* Primary Nav（对齐 ToB.html .side-nav .sbtn） */}
      <nav
        className={`pt-1 pb-2 flex flex-col gap-1 shrink-0 transition-[padding] duration-[240ms] ${
          collapsed ? "px-[11.5px]" : "px-3"
        }`}
        style={{ transitionTimingFunction: "cubic-bezier(0.25, 0.75, 0.25, 1)" }}
      >
        <button
          type="button"
          onClick={onOpenSearch}
          className={`w-full border border-transparent rounded-[6px] flex items-center gap-2 text-[14px] leading-5 text-[#131a22]/70 hover:bg-[#ebeff2] hover:text-[#131a22] transition-all duration-[160ms] cursor-pointer whitespace-nowrap overflow-hidden group ${
            collapsed ? "h-9 pl-[9px] pr-2" : "h-8 px-3"
          }`}
          title="搜索对话"
          aria-label="搜索对话"
        >
          <Search className="w-4 h-4 shrink-0 text-[#131a22]/70 group-hover:text-[#131a22]" strokeWidth={1.6} />
          <span className="echo-side-fade shrink-0">搜索对话</span>
          <kbd className="echo-side-fade ml-auto text-[10px] font-medium px-2 py-[1px] rounded-full bg-[#ebeff2] group-hover:bg-white text-[#131a22]/60 font-sans tracking-[0.02em] shrink-0">
            ⌘ K
          </kbd>
        </button>

        <button
          type="button"
          onClick={() => onSelectView("kb")}
          className={`w-full border border-transparent rounded-[6px] flex items-center gap-2 text-[14px] leading-5 transition-all duration-[160ms] cursor-pointer whitespace-nowrap overflow-hidden group ${
            collapsed ? "h-9 pl-[9px] pr-2" : "h-8 px-3"
          } ${
            view === "kb"
              ? "bg-[#f3f9f6] text-[#007d51]"
              : "text-[#131a22]/70 hover:bg-[#ebeff2] hover:text-[#131a22]"
          }`}
          title="知识库"
          aria-label="知识库"
        >
          <BookOpen
            className={`w-4 h-4 shrink-0 ${
              view === "kb" ? "text-[#007d51]" : "text-[#131a22]/70 group-hover:text-[#131a22]"
            }`}
            strokeWidth={1.6}
          />
          <span className="echo-side-fade shrink-0">知识库</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectView("ledger")}
          className={`w-full border border-transparent rounded-[6px] flex items-center gap-2 text-[14px] leading-5 transition-all duration-[160ms] cursor-pointer whitespace-nowrap overflow-hidden group ${
            collapsed ? "h-9 pl-[9px] pr-2" : "h-8 px-3"
          } ${
            view === "ledger"
              ? "bg-[#f3f9f6] text-[#007d51]"
              : "text-[#131a22]/70 hover:bg-[#ebeff2] hover:text-[#131a22]"
          }`}
          title="合同审查"
          aria-label="合同审查"
        >
          <ClipboardCheck
            className={`w-4 h-4 shrink-0 ${
              view === "ledger" ? "text-[#007d51]" : "text-[#131a22]/70 group-hover:text-[#131a22]"
            }`}
            strokeWidth={1.6}
          />
          <span className="echo-side-fade shrink-0">合同审查</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectView("saved")}
          className={`w-full border border-transparent rounded-[6px] flex items-center gap-2 text-[14px] leading-5 transition-all duration-[160ms] cursor-pointer whitespace-nowrap overflow-hidden group ${
            collapsed ? "h-9 pl-[9px] pr-2" : "h-8 px-3"
          } ${
            view === "saved"
              ? "bg-[#f3f9f6] text-[#007d51]"
              : "text-[#131a22]/70 hover:bg-[#ebeff2] hover:text-[#131a22]"
          }`}
          title="已保存"
          aria-label="已保存"
        >
          <Bookmark
            className={`w-4 h-4 shrink-0 ${
              view === "saved" ? "text-[#007d51]" : "text-[#131a22]/70 group-hover:text-[#131a22]"
            }`}
            strokeWidth={1.6}
          />
          <span className="echo-side-fade shrink-0">已保存</span>
        </button>
      </nav>

      {/* Conversation History（对齐 ToB.html .side-list：纯文本块级省略，隐藏滚动条） */}
      <div className="echo-side-fade flex-1 overflow-y-auto overflow-x-hidden px-3 pb-2 no-scrollbar w-[223px]">
        {loading ? (
          <div className="space-y-4 px-3 py-4 motion-safe:animate-pulse">
            {["w-12", "w-4/5", "w-full", "w-2/3"].map((width) => (
              <div key={width} className={`h-3 rounded bg-black/5 ${width}`} />
            ))}
          </div>
        ) : SIDEBAR_GROUPS.map((grp) => {
          const items = groupedConversations[grp];
          if (!items.length) return null;
          return (
            <div key={grp} className="py-2">
              <h5 className="text-[12px] font-medium leading-4 text-[#4e565f] px-3 pb-2">
                {grp}
              </h5>
              <div className="space-y-[2px]">
                {items.map((conv) => {
                  const active = view === "chat" && activeConvId === conv.id;
                  return (
                    <button
                      key={conv.id}
                      type="button"
                      onClick={() => onSelectConversation(conv)}
                      className={`block w-full h-8 leading-[30px] text-left text-[14px] px-3 border border-transparent rounded-[6px] truncate transition-colors duration-[160ms] cursor-pointer ${
                        active
                          ? "bg-[#ebeff2] text-[#131a22]"
                          : "text-[#131a22]/70 hover:bg-[#ebeff2] hover:text-[#131a22]"
                      }`}
                      title={conv.title}
                    >
                      {conv.title}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Merged Account & Settings Footer（对齐 ToB.html .side-foot .user） */}
      <div
        className={`pt-1 shrink-0 transition-[padding] duration-[240ms] ${
          collapsed ? "px-[11.5px]" : "px-3"
        }`}
        style={{ transitionTimingFunction: "cubic-bezier(0.25, 0.75, 0.25, 1)" }}
      >
        <button
          type="button"
          onClick={onOpenSettings}
          className={`flex items-center rounded-[10px] text-left hover:bg-[#ebeff2] active:scale-[0.98] transition-all duration-[160ms] cursor-pointer group ${
            collapsed
              ? "w-9 h-9 p-1 justify-center gap-0 overflow-hidden"
              : "w-full px-2.5 py-1.5 gap-2.5 min-w-0"
          }`}
          title="账户与设置"
          aria-label={`${preferences.name}，${preferences.dept}，打开账户与设置`}
        >
          <span
            className="w-7 h-7 rounded-full flex items-center justify-center text-white text-[12.5px] font-semibold shrink-0"
            style={{ background: "var(--primary)" }}
            aria-hidden="true"
          >
            {initial}
          </span>
          {!collapsed && (
            <>
              <span className="echo-side-fade flex-1 min-w-0">
                <span className="block text-[13.5px] font-medium leading-[18px] text-[#131a22]/[0.92] truncate">
                  {preferences.name}
                </span>
                <span className="block text-[11.5px] font-normal leading-[15px] text-[#4e565f] truncate">
                  {preferences.dept}
                </span>
              </span>
              <Settings
                className="echo-side-fade w-[15px] h-[15px] text-[#9ca3af] group-hover:text-[#131a22] shrink-0 ml-auto transition-colors"
                strokeWidth={1.6}
              />
            </>
          )}
        </button>
      </div>
    </aside>
  );
});
