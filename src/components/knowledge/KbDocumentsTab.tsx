"use client";

import React, { useMemo, useState } from "react";
import { FileText, Folder, Plus, Trash2 } from "lucide-react";
import { apiClient, type KbLibraryItem } from "@/lib/client/api-client";
import type { KbDocumentRecord } from "@/lib/types";

export interface KbDocumentsTabProps {
  kbs: KbLibraryItem[];
  selectedKbId: string;
  onSelectKb: (kbId: string) => void;
  search: string;
  adminMode: boolean;
  onPreviewDoc: (doc: KbDocumentRecord | null) => void;
  previewDocId: string | null;
  onRefreshBootstrap: () => Promise<void>;
  onNotify: (msg: string) => void;
}

export function KbDocumentsTab({
  kbs,
  selectedKbId,
  onSelectKb,
  search,
  adminMode,
  onPreviewDoc,
  previewDocId,
  onRefreshBootstrap,
  onNotify,
}: KbDocumentsTabProps) {
  const [docTitle, setDocTitle] = useState("");
  const [docContent, setDocContent] = useState("");

  const activeKb = kbs.find((k) => k.id === selectedKbId) || kbs[0];

  const filteredDocs = useMemo(() => {
    const q = search.trim().toLowerCase();
    const docs = activeKb?.documents || [];
    if (!q) return docs;
    return docs.filter((d) => d.title.toLowerCase().includes(q) || d.content.toLowerCase().includes(q));
  }, [activeKb, search]);

  const handleAddDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docTitle.trim() || !docContent.trim() || !activeKb) return;
    try {
      await apiClient.createKbDocument({
        kbId: activeKb.id,
        title: docTitle.trim(),
        content: docContent.trim(),
        category: "general",
        fileType: "md",
      });
      setDocTitle("");
      setDocContent("");
      await onRefreshBootstrap();
      onNotify("知识库文档已热更新并重建 FTS5 索引");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "添加文档失败");
    }
  };

  const handleDeleteDoc = async (id: string) => {
    try {
      await apiClient.deleteKbDocument(id);
      if (previewDocId === id) onPreviewDoc(null);
      await onRefreshBootstrap();
      onNotify("已删除知识库文档并刷新索引");
    } catch {
      // preserve silent failure behavior on delete
    }
  };

  const handleToggleStaffVisible = async (kb: KbLibraryItem) => {
    const staffVisible = kb.visibleRoles?.includes("staff") ?? true;
    const nextRoles: Array<"admin" | "legal" | "staff"> = staffVisible
      ? ["admin", "legal"]
      : ["admin", "legal", "staff"];
    try {
      await apiClient.updateKbVisibility(kb.id, nextRoles);
      await onRefreshBootstrap();
      onNotify(
        staffVisible
          ? `已将「${kb.name}」设为仅管理员与法务可见`
          : `已向普通员工开放「${kb.name}」`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "更新知识库可见范围失败");
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {kbs.map((kb) => {
          const isSelected = activeKb?.id === kb.id;
          return (
            <button
              key={kb.id}
              type="button"
              onClick={() => {
                onSelectKb(kb.id);
                onPreviewDoc(null);
              }}
              className={`block w-full text-left p-4 rounded-[10px] border transition active:scale-[0.995] cursor-pointer ${
                isSelected
                  ? "border-[#007d51] bg-[#f3f9f6]/60 shadow-[0_1px_3px_rgba(0,0,0,0.03),0_1px_2px_-1px_rgba(0,0,0,0.05)]"
                  : "border-[#e5e8ec] bg-white hover:border-[#007d51] hover:shadow-[0_1px_3px_rgba(0,0,0,0.03),0_1px_2px_-1px_rgba(0,0,0,0.05)]"
              }`}
            >
              <div className="flex items-center gap-2">
                <Folder
                  className={`w-4 h-4 shrink-0 ${isSelected ? "text-[#007d51]" : "text-[#4e565f]"}`}
                  strokeWidth={1.6}
                />
                <span className="text-[14px] font-medium text-[#131a22] truncate">{kb.name}</span>
              </div>
              <div className="mt-3 pt-2.5 border-t border-[#f5f5f5] flex items-center justify-between gap-2 text-[12px] text-[#9ca3af]">
                <span>{kb.documents.length} 篇权威文档</span>
                <div className="flex items-center gap-1.5">
                  <span className="px-2 py-[1px] rounded-full bg-[#f3f4f6] text-[#4e565f] text-[11px]">
                    {kb.visibleRoles?.includes("staff") ? "全员可见" : "仅法务/管理员"}
                  </span>
                  <span className="px-2 py-[1px] rounded-full bg-[#ebeff2] text-[#4e565f] text-[11px]">
                    {adminMode ? "可维护" : "只读引用"}
                  </span>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {adminMode && activeKb && (
        <form
          onSubmit={handleAddDoc}
          className="p-4 rounded-[10px] bg-[#fffbeb] border border-[#fde68a] space-y-2.5 text-[13px]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-semibold text-[#92400e] flex items-center gap-1.5">
              <Plus className="w-4 h-4" />
              <span>向「{activeKb.name}」热更新文档（实时重建 FTS5 中文索引）</span>
            </div>
            <label className="inline-flex items-center gap-1.5 text-[12px] text-[#92400e] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={activeKb.visibleRoles?.includes("staff") ?? true}
                onChange={() => void handleToggleStaffVisible(activeKb)}
                className="accent-[#007d51]"
              />
              <span>向普通员工开放查阅与 AI 检索</span>
            </label>
          </div>
          <input
            value={docTitle}
            onChange={(e) => setDocTitle(e.target.value)}
            placeholder="文档标题，如：2026 数据出境合规红线补充指引.md"
            className="w-full h-9 px-3 rounded-[10px] border border-[#fcd34d] bg-white focus:outline-none focus:border-[#007d51]"
          />
          <textarea
            rows={3}
            value={docContent}
            onChange={(e) => setDocContent(e.target.value)}
            placeholder="输入权威条款或合规指引正文..."
            className="w-full p-2.5 rounded-[10px] border border-[#fcd34d] bg-white focus:outline-none focus:border-[#007d51]"
          />
          <button
            type="submit"
            className="h-8 px-3.5 rounded-[6px] text-white text-[13px] font-medium bg-[#007d51] hover:bg-[#009d82] cursor-pointer"
          >
            保存并立即生效
          </button>
        </form>
      )}

      <div className="border border-[#e5e8ec] rounded-[10px] overflow-hidden bg-white">
        <div className="grid grid-cols-[1fr_96px_48px] items-center gap-3 h-10 px-4 bg-[#fafafa] text-[12px] text-[#9ca3af]">
          <span>文档名称</span>
          <span>状态</span>
          <span className="justify-self-end pr-1">操作</span>
        </div>
        {filteredDocs.map((doc) => (
          <div
            key={doc.id}
            onClick={() => onPreviewDoc(doc)}
            className="grid grid-cols-[1fr_96px_48px] items-center gap-3 h-[52px] px-4 border-t border-[#f5f5f5] hover:bg-[#f3f9f6] cursor-pointer transition-colors"
          >
            <div className="flex items-center gap-2 min-w-0 text-[14px] text-[#131a22]">
              <FileText className="w-4 h-4 text-[#9ca3af] shrink-0" strokeWidth={1.5} />
              <span className="truncate">{doc.title}</span>
            </div>
            <span className="text-[13px] text-[#007d51]">已索引</span>
            <div className="justify-self-end">
              {adminMode ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleDeleteDoc(doc.id);
                  }}
                  className="w-[26px] h-[26px] rounded-[6px] text-[#9ca3af] hover:bg-[#fdecea] hover:text-[#b3261e] inline-flex items-center justify-center transition cursor-pointer"
                  title="删除文档"
                >
                  <Trash2 className="w-[14px] h-[14px]" strokeWidth={1.8} />
                </button>
              ) : (
                <span className="text-[12px] text-[#9ca3af]">预览</span>
              )}
            </div>
          </div>
        ))}
        {filteredDocs.length === 0 && (
          <div className="py-6 text-center text-[13px] text-[#9ca3af]">没有匹配的文档</div>
        )}
      </div>
    </div>
  );
}
