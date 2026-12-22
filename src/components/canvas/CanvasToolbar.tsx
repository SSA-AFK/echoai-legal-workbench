"use client";

import React, { useEffect, useState } from "react";
import type { Editor } from "@tiptap/react";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Check,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  Eraser,
  FileText,
  IndentDecrease,
  IndentIncrease,
  List,
  ListOrdered,
  Maximize2,
  Minimize2,
  Redo2,
  Undo2,
  X,
} from "lucide-react";
import type { ContractRecord, ContractVersionRecord, ExportFormat } from "@/lib/types";
import { MarkButtons } from "./TiptapClauseEditor";

export interface CanvasToolbarProps {
  contract: ContractRecord;
  version: ContractVersionRecord;
  versions: ContractVersionRecord[];
  auditCount: number;
  changedCount: number;
  prevVersionLabel: string | null;
  expanded: boolean;
  canEdit: boolean;
  editMode: boolean;
  saving: boolean;
  viewMode: "diff" | "clean";
  auditOpen: boolean;
  activeEditor: Editor | null;
  customFont: string;
  customSize: string;
  onToggleExpand: () => void;
  onRequestClose: () => void;
  onRequestFinalize: () => void;
  onExport: (format: ExportFormat) => Promise<void>;
  onSelectViewMode: (mode: "diff" | "clean") => void;
  onToggleEdit: () => void;
  onSelectVersion: (versionId: string) => void;
  onToggleAudit: () => void;
  onCustomFontChange: (val: string) => void;
  onCustomSizeChange: (val: string) => void;
}

export function CanvasToolbar({
  contract,
  version,
  versions,
  auditCount,
  changedCount,
  prevVersionLabel,
  expanded,
  canEdit,
  editMode,
  saving,
  viewMode,
  auditOpen,
  activeEditor,
  customFont,
  customSize,
  onToggleExpand,
  onRequestClose,
  onRequestFinalize,
  onExport,
  onSelectViewMode,
  onToggleEdit,
  onSelectVersion,
  onToggleAudit,
  onCustomFontChange,
  onCustomSizeChange,
}: CanvasToolbarProps) {
  const [exportOpen, setExportOpen] = useState(false);
  const [, setEditorTick] = useState(0);

  useEffect(() => {
    if (!activeEditor) return;
    const onTx = () => setEditorTick((n) => n + 1);
    activeEditor.on("transaction", onTx);
    return () => {
      activeEditor.off("transaction", onTx);
    };
  }, [activeEditor]);

  function formatButton(
    title: string,
    Icon: typeof Undo2,
    run: (editor: Editor) => void,
    pressed?: boolean,
    enabled = true
  ) {
    return (
      <button
        key={title}
        type="button"
        className="clause-format"
        title={title}
        aria-label={title}
        aria-pressed={pressed}
        disabled={!activeEditor || !enabled}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => activeEditor && run(activeEditor)}
      >
        <Icon size={14} strokeWidth={1.75} />
      </button>
    );
  }

  return (
    <>
      {/* 1. Tab Bar (48px) */}
      <div
        className="echo-canvas-tabs h-12 px-3 flex items-center justify-between gap-2 border-b shrink-0 bg-white"
        style={{ borderColor: "var(--border)" }}
      >
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          <div className="inline-flex items-center gap-[7px] min-w-0 max-w-full h-8 px-2.5 rounded-[6px] bg-[#fafafa] border border-[#e5e8ec] text-[13px] font-medium text-[#131a22]">
            <FileText className="w-[14px] h-[14px] shrink-0 text-[#007d51]" strokeWidth={1.8} />
            <span className="truncate" title={contract.title}>
              {contract.title}
            </span>
            <span className="shrink-0 text-[11px] font-medium px-1.5 py-[1px] rounded-full bg-[#f3f9f6] text-[#007d51]">
              {contract.submitted ? "已定稿" : "本地合同"}
            </span>
            <button
              type="button"
              onClick={onRequestClose}
              className="w-[22px] h-[22px] rounded-[6px] text-[#9ca3af] hover:bg-[#ebeff2] hover:text-[#131a22] inline-flex items-center justify-center shrink-0 transition cursor-pointer"
              title="结束并关闭合同"
              aria-label="结束并关闭合同"
            >
              <X className="w-[13px] h-[13px]" />
            </button>
          </div>
          {contract.hasUnconfirmedEdits && !contract.submitted && (
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#fef3c7] text-[#92400e] font-medium shrink-0">
              待确认
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onToggleExpand}
            aria-pressed={expanded}
            className={`w-[30px] h-[30px] rounded-[6px] border inline-flex items-center justify-center transition cursor-pointer ${
              expanded
                ? "bg-[#f3f9f6] border-[#007d51] text-[#007d51]"
                : "bg-white border-[#e5e8ec] text-[#4e565f] hover:border-[#007d51] hover:text-[#007d51] hover:bg-[#f3f9f6]"
            }`}
            title={expanded ? "还原分栏视图" : "放大合同页（覆盖会话，沉浸审阅）"}
            aria-label={expanded ? "还原分栏视图" : "放大合同页"}
          >
            {expanded ? (
              <Minimize2 className="w-[14px] h-[14px]" strokeWidth={1.8} />
            ) : (
              <Maximize2 className="w-[14px] h-[14px]" strokeWidth={1.8} />
            )}
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setExportOpen((v) => !v)}
              aria-expanded={exportOpen}
              className="h-8 px-3 rounded-[6px] border border-[#e5e8ec] bg-white hover:border-[#007d51] hover:text-[#007d51] hover:bg-[#f3f9f6] active:scale-[0.97] inline-flex items-center gap-1.5 text-[13px] text-[#131a22] transition cursor-pointer"
            >
              <Download className="w-[14px] h-[14px]" strokeWidth={1.8} />
              <span>导出</span>
            </button>
            {exportOpen && (
              <div
                className="animate-pop absolute right-0 mt-1.5 w-60 rounded-[14px] bg-white border border-[#e5e8ec] p-1 z-40"
                style={{ boxShadow: "var(--shadow-pop)" }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setExportOpen(false);
                    void onExport("docx-redline");
                  }}
                  className="w-full px-2.5 py-2 rounded-[6px] text-left text-[13px] text-[#4e565f] hover:bg-[#ebeff2] hover:text-[#131a22] flex items-center justify-between transition cursor-pointer"
                >
                  <span>导出修订稿（Word .docx）</span>
                  <span className="text-[10.5px] text-[#007d51] font-medium">红删绿增</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExportOpen(false);
                    void onExport("docx-clean");
                  }}
                  className="w-full px-2.5 py-2 rounded-[6px] text-left text-[13px] text-[#4e565f] hover:bg-[#ebeff2] hover:text-[#131a22] flex items-center justify-between transition cursor-pointer"
                >
                  <span>导出洁净定稿（Word .docx）</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExportOpen(false);
                    void onExport("pdf-report");
                  }}
                  className="w-full px-2.5 py-2 rounded-[6px] text-left text-[13px] text-[#4e565f] hover:bg-[#ebeff2] hover:text-[#131a22] flex items-center justify-between transition cursor-pointer"
                >
                  <span>导出审查报告（HTML，可打印为 PDF）</span>
                </button>
                <div className="mx-1.5 my-1 border-t border-[#e5e8ec]" />
                <div className="px-2.5 py-1 text-[11px] text-[#9ca3af]">导出仅记审计留痕，不膨胀版本号</div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onRequestFinalize}
            disabled={!canEdit || editMode}
            className="disabled:opacity-50 disabled:cursor-not-allowed h-8 px-3 rounded-[6px] text-[13px] font-medium text-[#f9fafc] bg-[#007d51] hover:bg-[#009d82] active:scale-[0.97] inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
          >
            {contract.submitted && <CheckCircle2 className="w-[14px] h-[14px]" />}
            <span>{contract.submitted ? "已锁定定稿" : "结束修订并确认"}</span>
          </button>
        </div>
      </div>

      {/* 2. Secondary Toolbar */}
      <div
        className="min-h-[42px] px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 border-b shrink-0 bg-white"
        style={{ borderColor: "var(--border)" }}
      >
        <div className="flex items-center gap-2">
          <div className="inline-flex items-center p-[2px] rounded-[6px] bg-[#ebeff2] border border-[#e5e8ec] gap-[2px]">
            <button
              type="button"
              onClick={() => onSelectViewMode("diff")}
              className={`h-6 px-2.5 rounded-[4px] text-[12px] font-medium transition cursor-pointer ${
                viewMode === "diff"
                  ? "bg-white text-[#131a22] shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
                  : "text-[#4e565f] hover:text-[#131a22]"
              }`}
            >
              修订对比
            </button>
            <button
              type="button"
              onClick={() => onSelectViewMode("clean")}
              className={`h-6 px-2.5 rounded-[4px] text-[12px] font-medium transition cursor-pointer ${
                viewMode === "clean"
                  ? "bg-white text-[#131a22] shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
                  : "text-[#4e565f] hover:text-[#131a22]"
              }`}
            >
              合同原文
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={onToggleEdit}
            disabled={!canEdit || saving}
            aria-pressed={editMode}
            className={`disabled:opacity-50 disabled:cursor-not-allowed h-7 px-[9px] rounded-[6px] border text-[12px] font-medium inline-flex items-center gap-[5px] transition cursor-pointer ${
              editMode
                ? "bg-[#007d51] border-[#007d51] text-white hover:bg-[#009d82] hover:border-[#009d82]"
                : "border-[#e5e8ec] bg-white text-[#4e565f] hover:border-[#007d51] hover:text-[#007d51] hover:bg-[#f3f9f6]"
            }`}
            title={canEdit ? "直接在合同正文上手动编辑条款" : "定稿与历史版本只读"}
          >
            {editMode ? (
              <Check className="w-[13px] h-[13px]" strokeWidth={2} />
            ) : (
              <Edit3 className="w-[13px] h-[13px]" strokeWidth={1.8} />
            )}
            <span>{editMode ? "保存新版本" : "编辑"}</span>
          </button>

          <select
            aria-label="切换合同版本"
            value={version.id}
            onChange={(e) => onSelectVersion(e.target.value)}
            className="h-7 px-2 rounded-[6px] border border-[#e5e8ec] bg-white text-[12px] text-[#131a22] focus:outline-none focus:border-[#007d51] cursor-pointer"
          >
            {versions.map((v) => (
              <option key={v.id} value={v.id}>
                {v.versionLabel}
                {v.id === contract.currentVersionId ? "（当前）" : ""} · {v.actor}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={onToggleAudit}
            aria-expanded={auditOpen}
            className={`h-7 px-[9px] rounded-[6px] border text-[12px] inline-flex items-center gap-[5px] transition cursor-pointer ${
              auditOpen
                ? "bg-[#f3f9f6] border-[#007d51] text-[#007d51] font-medium"
                : "border-[#e5e8ec] bg-white text-[#4e565f] hover:border-[#007d51] hover:text-[#007d51] hover:bg-[#f3f9f6]"
            }`}
          >
            <Clock className="w-[13px] h-[13px]" strokeWidth={1.8} />
            <span>修订记录 ({auditCount})</span>
          </button>
        </div>
      </div>

      {/* 3. Status Bar OR Formatting Toolbar */}
      <div
        className="px-3 py-1.5 flex items-center justify-between gap-2 border-b text-[12px] text-[#4e565f] shrink-0 bg-[#fafafa]"
        style={{ borderColor: "var(--border)" }}
      >
        {editMode ? (
          <div className="inline-flex flex-wrap items-center gap-[2px] py-[2px]" role="toolbar" aria-label="合同文本格式">
            {formatButton("撤销 (Ctrl+Z)", Undo2, (e) => e.chain().focus().undo().run(), undefined, activeEditor?.can().undo())}
            {formatButton("重做 (Ctrl+Y)", Redo2, (e) => e.chain().focus().redo().run(), undefined, activeEditor?.can().redo())}
            <span className="w-px h-[14px] bg-[#dfe3e9] mx-[5px]" />
            <select
              value={customFont}
              onChange={(e) => onCustomFontChange(e.target.value)}
              className="h-[26px] px-1.5 rounded-[5px] border border-transparent hover:bg-[#ebeff2] focus:bg-white focus:border-[#007d51] focus:outline-none text-[12px] font-medium text-[#131a22] bg-transparent cursor-pointer"
              aria-label="字体"
            >
              <option value="">默认宋体</option>
              <option value="FangSong, 'STFangsong', 'Noto Serif SC', serif">仿宋</option>
              <option value="'SimHei', 'PingFang SC', sans-serif">黑体</option>
              <option value="KaiTi, 'STKaiti', 'Noto Serif SC', serif">楷体</option>
              <option value="'Microsoft YaHei', 'PingFang SC', sans-serif">微软雅黑</option>
            </select>
            <select
              value={customSize}
              onChange={(e) => onCustomSizeChange(e.target.value)}
              className="h-[26px] px-1.5 rounded-[5px] border border-transparent hover:bg-[#ebeff2] focus:bg-white focus:border-[#007d51] focus:outline-none text-[12px] font-medium text-[#131a22] bg-transparent cursor-pointer"
              aria-label="字号"
            >
              <option value="12px">小五</option>
              <option value="13.5px">五号</option>
              <option value="15px">小四</option>
              <option value="16px">四号</option>
              <option value="18px">三号</option>
            </select>
            <span className="w-px h-[14px] bg-[#dfe3e9] mx-[5px]" />
            <MarkButtons editor={activeEditor} />
            {formatButton("清除格式", Eraser, (e) => e.chain().focus().unsetAllMarks().clearNodes().run())}
            <span className="w-px h-[14px] bg-[#dfe3e9] mx-[5px]" />
            {(
              [
                ["left", "左对齐", AlignLeft],
                ["center", "居中对齐", AlignCenter],
                ["right", "右对齐", AlignRight],
                ["justify", "两端对齐", AlignJustify],
              ] as const
            ).map(([align, title, icon]) =>
              formatButton(
                title,
                icon,
                (e) => e.chain().focus().setTextAlign(align).run(),
                activeEditor?.isActive({ textAlign: align }) ||
                  (align === "justify" && activeEditor?.isActive("paragraph", { textAlign: null }))
              )
            )}
            <span className="w-px h-[14px] bg-[#dfe3e9] mx-[5px]" />
            {formatButton("项目符号列表", List, (e) => e.chain().focus().toggleBulletList().run(), activeEditor?.isActive("bulletList"))}
            {formatButton("编号列表", ListOrdered, (e) => e.chain().focus().toggleOrderedList().run(), activeEditor?.isActive("orderedList"))}
            {formatButton(
              "减少缩进",
              IndentDecrease,
              (e) => e.chain().focus().liftListItem("listItem").run(),
              undefined,
              activeEditor?.can().liftListItem("listItem")
            )}
            {formatButton(
              "增加缩进",
              IndentIncrease,
              (e) => e.chain().focus().sinkListItem("listItem").run(),
              undefined,
              activeEditor?.can().sinkListItem("listItem")
            )}
          </div>
        ) : (
          <span className="inline-flex items-center gap-2.5 text-[12px] text-[#4e565f]">
            {prevVersionLabel ? (
              <>
                <span>与上一版本（{prevVersionLabel}）对比：</span>
                <span className="text-[#b91c1c] bg-[#d03739]/[0.11] px-[5px] rounded-[3px] line-through">
                  删除内容
                </span>
                <span className="text-[#007d51] bg-[#007d51]/[0.12] px-[5px] rounded-[3px]">新增内容</span>
              </>
            ) : (
              <span>初稿版本 {version.versionLabel}（无更早版本可对比）</span>
            )}
          </span>
        )}
        <span className="text-[#4e565f] shrink-0 tabular-nums">
          已修订 <strong className="text-[#131a22]">{changedCount}</strong> 处 · {version.versionLabel}
        </span>
      </div>
    </>
  );
}
