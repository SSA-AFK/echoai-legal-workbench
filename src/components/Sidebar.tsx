"use client";

import React from "react";
import {
  Bookmark,
  BookOpen,
  FileCheck2,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Settings,
  MessageSquare,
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
  conversations: ConversationRecord[];
  activeConvId: string | null;
  onSelectConversation: (conv: ConversationRecord) => void;
  preferences: UserPreferences;
  onOpenSettings: () => void;
  pendingHighCount: number;
  engineMode: "live_llm" | "offline_demo";
}

export function Sidebar({
  collapsed,
  onToggleCollapse,
  view,
  onSelectView,
  onNewChat,
  onOpenSearch,
  conversations,
  activeConvId,
  onSelectConversation,
  preferences,
  onOpenSettings,
  pendingHighCount,
  engineMode,
}: SidebarProps) {
  const groups: Array<"今天" | "昨天" | "前 7 天"> = ["今天", "昨天", "前 7 天"];
  const initial = (preferences.name || "O").slice(0, 1).toUpperCase();

  return (
    <aside
      className="flex flex-col shrink-0 border-r select-none transition-all duration-200"
      style={{
        width: collapsed ? 60 : 224,
        background: "var(--side-bg)",
        borderColor: "var(--border)",
      }}
    >
      {/* Header */}
      <div className="h-16 px-3 flex items-center justify-between shrink-0">
        {!collapsed && (
          <button
            type="button"
            onClick={onNewChat}
            className="flex items-center gap-2 text-left cursor-pointer"
          >
            <span
              className="text-[18px] font-bold tracking-tight"
              style={{ color: "var(--primary)" }}
            >
              EchoAI
            </span>
            <span
              className="text-[10px] font-medium px-1.5 py-0.5 rounded-full"
              style={{
                background: engineMode === "live_llm" ? "var(--brand-soft)" : "#eef1f4",
                color: engineMode === "live_llm" ? "var(--primary)" : "var(--text-2)",
              }}
              title={
                engineMode === "live_llm"
                  ? "已连接真实大模型 API"
                  : "未配置 API Key，当前为离线演示引擎"
              }
            >
              {engineMode === "live_llm" ? "Live" : "离线演示"}
            </span>
          </button>
        )}
        <button
          type="button"
          onClick={onToggleCollapse}
          className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-[#ebeff2] text-[#4e565f] cursor-pointer"
          title={collapsed ? "展开侧栏" : "收起侧栏"}
          aria-label={collapsed ? "展开侧栏" : "收起侧栏"}
        >
          {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
        </button>
      </div>

      {/* New Chat Button (aligned x=12px) */}
      <div className="px-3 mb-2">
        <button
          type="button"
          onClick={onNewChat}
          className="w-full h-9 rounded-[10px] bg-white border flex items-center justify-between px-2.5 text-[13px] font-medium hover:bg-[#f3f9f6] hover:border-[#007d51]/40 transition cursor-pointer"
          style={{ borderColor: "var(--border)", boxShadow: "var(--shadow-xs)" }}
          title="新对话 (Ctrl+N)"
        >
          <span className="flex items-center gap-2 truncate">
            <Plus className="w-4 h-4 shrink-0" style={{ color: "var(--primary)" }} />
            {!collapsed && <span>新对话</span>}
          </span>
          {!collapsed && (
            <kbd className="text-[11px] px-1.5 py-0.5 rounded bg-[#f4f6f8] text-[#6b7280] font-sans">
              Ctrl N
            </kbd>
          )}
        </button>
      </div>

      {/* Primary Nav */}
      <nav className="px-3 space-y-0.5 shrink-0">
        <button
          type="button"
          onClick={onOpenSearch}
          className="w-full h-8 px-2 rounded-lg flex items-center justify-between text-[13px] text-[#4e565f] hover:bg-[#ebeff2] transition cursor-pointer"
          title="搜索对话 (Ctrl+K)"
        >
          <span className="flex items-center gap-2 truncate">
            <Search className="w-4 h-4 shrink-0" />
            {!collapsed && <span>搜索对话</span>}
          </span>
          {!collapsed && (
            <kbd className="text-[11px] px-1.5 py-0.5 rounded bg-[#ebeff2] text-[#6b7280] font-sans">
              Ctrl K
            </kbd>
          )}
        </button>

        <button
          type="button"
          onClick={() => onSelectView("kb")}
          className={`w-full h-8 px-2 rounded-lg flex items-center gap-2 text-[13px] transition cursor-pointer ${
            view === "kb"
              ? "bg-[#e8f5ef] text-[#007d51] font-medium"
              : "text-[#4e565f] hover:bg-[#ebeff2]"
          }`}
          title="知识库"
        >
          <BookOpen className="w-4 h-4 shrink-0" />
          {!collapsed && <span className="truncate">知识库</span>}
        </button>

        <button
          type="button"
          onClick={() => onSelectView("ledger")}
          className={`w-full h-8 px-2 rounded-lg flex items-center justify-between text-[13px] transition cursor-pointer ${
            view === "ledger"
              ? "bg-[#e8f5ef] text-[#007d51] font-medium"
              : "text-[#4e565f] hover:bg-[#ebeff2]"
          }`}
          title="合同审查"
        >
          <span className="flex items-center gap-2 truncate">
            <FileCheck2 className="w-4 h-4 shrink-0" />
            {!collapsed && <span className="truncate">合同审查</span>}
          </span>
          {!collapsed && pendingHighCount > 0 && (
            <span className="text-[11px] font-semibold px-1.5 py-0.2 rounded-full bg-[#fee2e2] text-[#b91c1c]">
              {pendingHighCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => onSelectView("saved")}
          className={`w-full h-8 px-2 rounded-lg flex items-center gap-2 text-[13px] transition cursor-pointer ${
            view === "saved"
              ? "bg-[#e8f5ef] text-[#007d51] font-medium"
              : "text-[#4e565f] hover:bg-[#ebeff2]"
          }`}
          title="已保存"
        >
          <Bookmark className="w-4 h-4 shrink-0" />
          {!collapsed && <span className="truncate">已保存</span>}
        </button>
      </nav>

      {/* Conversation History */}
      <div className="flex-1 overflow-y-auto px-3 mt-4 pb-2">
        {!collapsed &&
          groups.map((grp) => {
            const items = conversations.filter((c) => c.groupLabel === grp);
            if (!items.length) return null;
            return (
              <div key={grp} className="mb-3">
                <div className="px-2 mb-1 text-[11px] font-medium text-[#9ca3af]">{grp}</div>
                <div className="space-y-0.5">
                  {items.map((conv) => {
                    const active = view === "chat" && activeConvId === conv.id;
                    return (
                      <button
                        key={conv.id}
                        type="button"
                        onClick={() => onSelectConversation(conv)}
                        className={`w-full h-8 px-2 rounded-lg flex items-center gap-2 text-[13px] text-left transition cursor-pointer ${
                          active
                            ? "bg-[#ebeff2] text-[#131a22] font-medium"
                            : "text-[#4e565f] hover:bg-[#ebeff2]/70"
                        }`}
                        title={conv.title}
                      >
                        <MessageSquare className="w-3.5 h-3.5 shrink-0 text-[#9ca3af]" />
                        <span className="truncate">{conv.title}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
      </div>

      {/* Merged Account & Settings Footer */}
      <div className="p-2.5 border-t shrink-0" style={{ borderColor: "var(--border)" }}>
        <button
          type="button"
          onClick={onOpenSettings}
          className="w-full p-1.5 rounded-xl flex items-center justify-between hover:bg-[#ebeff2] transition cursor-pointer"
          title="账户与设置"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-7 h-7 rounded-full flex items-center justify-center text-white text-[12px] font-semibold shrink-0"
              style={{ background: "var(--primary)" }}
            >
              {initial}
            </div>
            {!collapsed && (
              <div className="min-w-0 text-left">
                <div className="text-[13px] font-medium text-[#131a22] truncate leading-tight">
                  {preferences.name}
                </div>
                <div className="text-[11px] text-[#6b7280] truncate leading-tight">
                  {preferences.dept}
                </div>
              </div>
            )}
          </div>
          {!collapsed && <Settings className="w-4 h-4 text-[#6b7280] shrink-0" />}
        </button>
      </div>
    </aside>
  );
}
