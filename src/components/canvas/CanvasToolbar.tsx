"use client";

import React, { useEffect, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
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
  MoreHorizontal,
  Redo2,
  SlidersHorizontal,
  Undo2,
  X,
} from "lucide-react";
import type { ContractRecord, ContractVersionRecord, ExportFormat, ReviewFindingRecord } from "@/lib/types";
import { MarkButtons } from "./TiptapClauseEditor";

type MenuId = "export" | "display" | "paragraph" | "more";

export type CanvasSavePhase = "clean" | "dirty_local" | "saving" | "saved" | "save_error" | "readonly";

export interface CanvasToolbarProps {
  contract: ContractRecord;
  version: ContractVersionRecord;
  versions: ContractVersionRecord[];
  auditCount: number;
  changedCount: number;
  prevVersionLabel: string | null;
  expanded: boolean;
  canEdit: boolean;
  isLatestVersion: boolean;
  isViewerOnly: boolean;
  editMode: boolean;
  wordMode: boolean;
  onOpenWord: () => void;
  saving: boolean;
  busyAi: boolean;
  needsReview: boolean;
  risks: ReviewFindingRecord[];
  riskIndex: number;
  viewMode: "diff" | "clean";
  auditOpen: boolean;
  activeEditor: Editor | null;
  customFont: string;
  customSize: string;
  savePhase: CanvasSavePhase;
  statusMessage: string;
  hasUnsavedDraft: boolean;
  analysisTrigger: React.ReactNode;
  onToggleExpand: () => void;
  onRequestClose: () => void;
  onRequestFinalize: () => void;
  onExport: (format: ExportFormat) => Promise<void>;
  onSelectViewMode: (mode: "diff" | "clean") => void;
  onEnterEdit: () => void;
  onSaveEdits: () => void;
  onDiscardEdits: () => void;
  onSelectVersion: (versionId: string) => void;
  onToggleAudit: () => void;
  onCustomFontChange: (val: string) => void;
  onCustomSizeChange: (val: string) => void;
  onTriggerReview: () => void;
  onJumpRisk: (delta: number) => void;
}

const LONG_REASON_THRESHOLD = 56;

export function CanvasToolbar({
  contract,
  version,
  versions,
  auditCount,
  changedCount,
  prevVersionLabel,
  expanded,
  canEdit,
  isLatestVersion,
  isViewerOnly,
  editMode,
  wordMode,
  onOpenWord,
  saving,
  busyAi,
  needsReview,
  risks,
  riskIndex,
  viewMode,
  auditOpen,
  activeEditor,
  customFont,
  customSize,
  savePhase,
  statusMessage,
  hasUnsavedDraft,
  analysisTrigger,
  onToggleExpand,
  onRequestClose,
  onRequestFinalize,
  onExport,
  onSelectViewMode,
  onEnterEdit,
  onSaveEdits,
  onDiscardEdits,
  onSelectVersion,
  onToggleAudit,
  onCustomFontChange,
  onCustomSizeChange,
  onTriggerReview,
  onJumpRisk,
}: CanvasToolbarProps) {
  const [openMenu, setOpenMenu] = useState<MenuId | null>(null);
  const [reasonExpanded, setReasonExpanded] = useState(false);
  const [, setEditorTick] = useState(0);

  const exportTriggerRef = useRef<HTMLButtonElement>(null);
  const displayTriggerRef = useRef<HTMLButtonElement>(null);
  const paragraphTriggerRef = useRef<HTMLButtonElement>(null);
  const moreTriggerRef = useRef<HTMLButtonElement>(null);
  const toolbarRootRef = useRef<HTMLDivElement>(null);

  const triggerMap: Record<MenuId, React.RefObject<HTMLButtonElement | null>> = {
    export: exportTriggerRef,
    display: displayTriggerRef,
    paragraph: paragraphTriggerRef,
    more: moreTriggerRef,
  };

  useEffect(() => {
    setReasonExpanded(false);
  }, [riskIndex, version.id]);

  useEffect(() => {
    if (!editMode && (openMenu === "paragraph" || openMenu === "more")) {
      setOpenMenu(null);
    }
  }, [editMode, openMenu]);

  useEffect(() => {
    if (!activeEditor) return;
    const onTx = () => setEditorTick((n) => n + 1);
    activeEditor.on("transaction", onTx);
    return () => {
      activeEditor.off("transaction", onTx);
    };
  }, [activeEditor]);

  useEffect(() => {
    if (!openMenu) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!toolbarRootRef.current?.contains(event.target as Node)) {
        setOpenMenu(null);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        const trigger = triggerMap[openMenu]?.current;
        setOpenMenu(null);
        trigger?.focus();
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [openMenu]);

  function toggleMenu(id: MenuId) {
    setOpenMenu((prev) => (prev === id ? null : id));
  }

  function closeMenuAndReturnFocus(id: MenuId) {
    setOpenMenu(null);
    triggerMap[id].current?.focus();
  }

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

  const readonlyReason = contract.submitted
    ? "合同已锁定定稿，仅支持浏览与导出"
    : !isLatestVersion
      ? "正在查看历史版本，仅支持浏览与导出"
      : isViewerOnly
        ? "当前为只读协作者权限，仅支持浏览与导出"
        : "";

  const activeRisk = risks[riskIndex];
  const isLongReason = Boolean(activeRisk && activeRisk.reason.length > LONG_REASON_THRESHOLD);

  const phaseBadgeClass =
    savePhase === "save_error"
      ? "text-[#b91c1c] bg-[#fef2f2] border-[#fecaca]"
      : savePhase === "saving"
        ? "text-[#007d51] bg-[#f3f9f6] border-[#007d51]/30"
        : savePhase === "dirty_local"
          ? "text-[#92400e] bg-[#fffbeb] border-[#fde68a]"
          : savePhase === "saved"
            ? "text-[#007d51] bg-[#f3f9f6] border-[#d2ecdd]"
            : "text-[#4e565f] bg-[#f8fafc] border-[#e5e8ec]";

  return (
    <div ref={toolbarRootRef} className="shrink-0 bg-white">
      {/* 1. File & Primary Actions Bar */}
      <div
        className="echo-canvas-tabs min-h-12 px-3 py-1.5 flex items-center justify-between gap-2 border-b bg-white"
        style={{ borderColor: "var(--border)" }}
      >
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          <div className="inline-flex items-center gap-1.5 min-w-0 max-w-full">
            <FileText className="w-[15px] h-[15px] shrink-0 text-[#007d51]" strokeWidth={1.8} />
            <span
              className="truncate text-[13.5px] font-semibold text-[#131a22]"
              title={contract.title}
            >
              {contract.title}
            </span>
          </div>

          <select
            disabled={saving}
            aria-label="切换合同版本"
            value={version.id}
            onChange={(e) => onSelectVersion(e.target.value)}
            className="h-7 max-w-[140px] px-1.5 rounded-[6px] border border-[#e5e8ec] bg-[#fafafa] text-[12px] text-[#131a22] focus:outline-none focus:border-[#007d51] cursor-pointer shrink-0"
          >
            {versions.map((v) => (
              <option key={v.id} value={v.id}>
                {v.versionLabel}
                {v.id === contract.currentVersionId ? "（当前）" : ""} · {v.actor}
              </option>
            ))}
          </select>

          {contract.submitted ? (
            <span className="shrink-0 text-[11px] font-medium px-1.5 py-[1px] rounded-full bg-[#f3f9f6] text-[#007d51]">
              已定稿
            </span>
          ) : isViewerOnly ? (
            <span className="shrink-0 text-[11px] font-medium px-1.5 py-[1px] rounded-full bg-[#f1f5f9] text-[#475569]">
              只读
            </span>
          ) : contract.hasUnconfirmedEdits ? (
            <span className="shrink-0 text-[11px] font-medium px-1.5 py-[1px] rounded-full bg-[#fef3c7] text-[#92400e]">
              待确认
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="relative">
            <button
              ref={exportTriggerRef}
              type="button"
              onClick={() => toggleMenu("export")}
              aria-expanded={openMenu === "export"}
              aria-haspopup="menu"
              className="h-8 px-2.5 rounded-[6px] border border-[#e5e8ec] bg-white hover:border-[#007d51] hover:text-[#007d51] hover:bg-[#f3f9f6] active:scale-[0.97] inline-flex items-center gap-1 text-[12.5px] text-[#131a22] transition cursor-pointer whitespace-nowrap"
            >
              <Download className="w-[13.5px] h-[13.5px]" strokeWidth={1.8} />
              <span>导出</span>
              <ChevronDown className="w-3 h-3 opacity-60" />
            </button>
            {openMenu === "export" && (
              <div
                role="menu"
                aria-label="导出选项"
                className="animate-pop absolute right-0 mt-1.5 w-60 rounded-[12px] bg-white border border-[#e5e8ec] p-1 z-40"
                style={{ boxShadow: "var(--shadow-pop)" }}
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    closeMenuAndReturnFocus("export");
                    void onExport("docx-redline");
                  }}
                  className="w-full px-2.5 py-2 rounded-[6px] text-left text-[12.5px] text-[#4e565f] hover:bg-[#ebeff2] hover:text-[#131a22] flex items-center justify-between transition cursor-pointer"
                >
                  <span>导出修订稿（Word .docx）</span>
                  <span className="text-[10.5px] text-[#007d51] font-medium">可逐处审阅</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    closeMenuAndReturnFocus("export");
                    void onExport("docx-clean");
                  }}
                  className="w-full px-2.5 py-2 rounded-[6px] text-left text-[12.5px] text-[#4e565f] hover:bg-[#ebeff2] hover:text-[#131a22] flex items-center justify-between transition cursor-pointer"
                >
                  <span>导出条款净稿（Word .docx）</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    closeMenuAndReturnFocus("export");
                    void onExport("pdf-report");
                  }}
                  className="w-full px-2.5 py-2 rounded-[6px] text-left text-[12.5px] text-[#4e565f] hover:bg-[#ebeff2] hover:text-[#131a22] flex items-center justify-between transition cursor-pointer"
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
            disabled={!canEdit || hasUnsavedDraft || saving}
            title={
              hasUnsavedDraft || saving
                ? "请先保存或放弃当前编辑，再进行定稿确认"
                : readonlyReason || "核对全部高风险项并锁定为最终定稿"
            }
            className="disabled:opacity-50 disabled:cursor-not-allowed h-8 px-2.5 rounded-[6px] text-[12.5px] font-medium text-[#f9fafc] bg-[#007d51] hover:bg-[#009d82] active:scale-[0.97] inline-flex items-center gap-1 transition cursor-pointer whitespace-nowrap"
          >
            {contract.submitted && <CheckCircle2 className="w-[13.5px] h-[13.5px]" />}
            <span>{contract.submitted ? "已锁定定稿" : "结束修订并确认"}</span>
          </button>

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

          <button
            type="button"
            onClick={onRequestClose}
            className="w-[30px] h-[30px] rounded-[6px] border border-transparent text-[#6b7280] hover:bg-[#ebeff2] hover:text-[#131a22] inline-flex items-center justify-center shrink-0 transition cursor-pointer"
            title="关闭合同面板"
            aria-label="结束并关闭合同"
          >
            <X className="w-[14px] h-[14px]" />
          </button>
        </div>
      </div>

      {/* 2. View Mode & Auxiliary Controls Bar */}
      <div
        className="min-h-[38px] px-3 py-1 flex flex-wrap items-center justify-between gap-2 border-b bg-white"
        style={{ borderColor: "var(--border)" }}
      >
        <div
          className="inline-flex items-center p-[2px] rounded-[6px] bg-[#ebeff2] border border-[#e5e8ec] gap-[2px]"
          role="tablist"
          aria-label="合同视图模式"
        >
          <button type="button" role="tab" aria-selected={wordMode} onClick={onOpenWord} disabled={saving}
            className={`h-6 px-2.5 rounded-[4px] text-[12px] font-medium cursor-pointer whitespace-nowrap ${wordMode ? "bg-[#007d51] text-white" : "hover:bg-white"}`}>
            {canEdit ? "整篇编辑" : "文档预览"}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={!wordMode && !editMode && viewMode === "clean"}
            onClick={() => onSelectViewMode("clean")}
            className={`h-6 px-2.5 rounded-[4px] text-[12px] font-medium transition cursor-pointer whitespace-nowrap ${
              !wordMode && !editMode && viewMode === "clean"
                ? "bg-white text-[#131a22] shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
                : "text-[#4e565f] hover:text-[#131a22]"
            }`}
          >
            条款原文
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={!wordMode && !editMode && viewMode === "diff"}
            onClick={() => onSelectViewMode("diff")}
            className={`h-6 px-2.5 rounded-[4px] text-[12px] font-medium transition cursor-pointer whitespace-nowrap ${
              !wordMode && !editMode && viewMode === "diff"
                ? "bg-white text-[#131a22] shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
                : "text-[#4e565f] hover:text-[#131a22]"
            }`}
          >
            修订对比
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={editMode}
            disabled={!canEdit || saving}
            onClick={() => {
              if (!editMode) onEnterEdit();
            }}
            title={canEdit ? "进入正文编辑模式" : readonlyReason}
            className={`disabled:opacity-45 disabled:cursor-not-allowed h-6 px-2.5 rounded-[4px] text-[12px] font-medium inline-flex items-center gap-1 transition cursor-pointer whitespace-nowrap ${
              editMode
                ? "bg-[#007d51] text-white shadow-[0_1px_2px_rgba(0,0,0,0.05)]"
                : "text-[#4e565f] hover:text-[#131a22]"
            }`}
          >
            <Edit3 className="w-[12px] h-[12px]" strokeWidth={1.8} />
            <span>条款编辑</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="relative">
            <button
              hidden={wordMode}
              ref={displayTriggerRef}
              type="button"
              onClick={() => toggleMenu("display")}
              aria-expanded={openMenu === "display"}
              aria-haspopup="dialog"
              className={`h-7 px-2 rounded-[6px] border text-[12px] inline-flex items-center gap-1 transition cursor-pointer whitespace-nowrap ${
                openMenu === "display"
                  ? "bg-[#f3f9f6] border-[#007d51] text-[#007d51] font-medium"
                  : "border-[#e5e8ec] bg-white text-[#4e565f] hover:border-[#007d51] hover:text-[#007d51] hover:bg-[#f3f9f6]"
              }`}
              title="调整纸张预览字体与字号（仅影响预览）"
            >
              <SlidersHorizontal className="w-[12.5px] h-[12.5px]" strokeWidth={1.8} />
              <span>显示设置</span>
            </button>
            {openMenu === "display" && (
              <div
                role="dialog"
                aria-label="显示设置"
                className="animate-pop absolute right-0 mt-1.5 w-60 rounded-[12px] bg-white border border-[#e5e8ec] p-3 z-40 space-y-2.5"
                style={{ boxShadow: "var(--shadow-pop)" }}
              >
                <div className="text-[11.5px] text-[#4e565f] bg-[#f8fafc] border border-[#e5e8ec] rounded-[6px] px-2 py-1.5 leading-snug">
                  仅影响当前纸张预览，不会修改选区字体或同步至导出 Word，也不会新增合同版本。
                </div>
                <label className="block space-y-1">
                  <span className="text-[11.5px] font-medium text-[#4e565f]">预览字体</span>
                  <select
                    value={customFont}
                    onChange={(e) => onCustomFontChange(e.target.value)}
                    className="w-full h-8 px-2 rounded-[6px] border border-[#e5e8ec] bg-white text-[12.5px] text-[#131a22] focus:outline-none focus:border-[#007d51] cursor-pointer"
                    aria-label="预览字体"
                  >
                    <option value="">默认宋体</option>
                    <option value="FangSong, 'STFangsong', 'Noto Serif SC', serif">仿宋</option>
                    <option value="'SimHei', 'PingFang SC', sans-serif">黑体</option>
                    <option value="KaiTi, 'STKaiti', 'Noto Serif SC', serif">楷体</option>
                    <option value="'Microsoft YaHei', 'PingFang SC', sans-serif">微软雅黑</option>
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="text-[11.5px] font-medium text-[#4e565f]">预览字号</span>
                  <select
                    value={customSize}
                    onChange={(e) => onCustomSizeChange(e.target.value)}
                    className="w-full h-8 px-2 rounded-[6px] border border-[#e5e8ec] bg-white text-[12.5px] text-[#131a22] focus:outline-none focus:border-[#007d51] cursor-pointer"
                    aria-label="预览字号"
                  >
                    <option value="12px">小五</option>
                    <option value="13.5px">五号</option>
                    <option value="15px">小四</option>
                    <option value="16px">四号</option>
                    <option value="18px">三号</option>
                  </select>
                </label>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onToggleAudit}
            aria-expanded={auditOpen}
            className={`h-7 px-2 rounded-[6px] border text-[12px] inline-flex items-center gap-1 transition cursor-pointer whitespace-nowrap ${
              auditOpen
                ? "bg-[#f3f9f6] border-[#007d51] text-[#007d51] font-medium"
                : "border-[#e5e8ec] bg-white text-[#4e565f] hover:border-[#007d51] hover:text-[#007d51] hover:bg-[#f3f9f6]"
            }`}
          >
            <Clock className="w-[12.5px] h-[12.5px]" strokeWidth={1.8} />
            <span>修订记录 ({auditCount})</span>
          </button>
        </div>
      </div>

      {/* 3. Mutually Exclusive Task Bar (Review vs. Edit) */}
      <div
        className="px-3 py-1.5 border-b text-[12px] text-[#4e565f] bg-[#fafafa]"
        style={{ borderColor: "var(--border)" }}
      >
        {editMode && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex flex-wrap items-center gap-[2px]" role="toolbar" aria-label="合同文本格式">
              {formatButton("撤销 (Ctrl+Z)", Undo2, (e) => e.chain().focus().undo().run(), undefined, activeEditor?.can().undo())}
              {formatButton("重做 (Ctrl+Y)", Redo2, (e) => e.chain().focus().redo().run(), undefined, activeEditor?.can().redo())}
              <span className="w-px h-[14px] bg-[#dfe3e9] mx-[4px]" aria-hidden="true" />
              <MarkButtons editor={activeEditor} />
              <span className="w-px h-[14px] bg-[#dfe3e9] mx-[4px]" aria-hidden="true" />

              <div className="relative">
                <button
                  ref={paragraphTriggerRef}
                  type="button"
                  disabled={!activeEditor}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => toggleMenu("paragraph")}
                  aria-expanded={openMenu === "paragraph"}
                  aria-haspopup="menu"
                  className="clause-format gap-0.5 px-1.5 text-[12px] font-medium"
                  title="段落对齐与列表"
                >
                  <span>段落</span>
                  <ChevronDown className="w-3 h-3 opacity-70" />
                </button>
                {openMenu === "paragraph" && (
                  <div
                    role="menu"
                    aria-label="段落格式"
                    className="animate-pop absolute left-0 mt-1 w-44 rounded-[10px] bg-white border border-[#e5e8ec] p-1 z-40"
                    style={{ boxShadow: "var(--shadow-pop)" }}
                  >
                    {(
                      [
                        ["left", "左对齐", AlignLeft],
                        ["center", "居中对齐", AlignCenter],
                        ["right", "右对齐", AlignRight],
                        ["justify", "两端对齐", AlignJustify],
                      ] as const
                    ).map(([align, label, Icon]) => {
                      const active =
                        activeEditor?.isActive({ textAlign: align }) ||
                        (align === "justify" && activeEditor?.isActive("paragraph", { textAlign: null }));
                      return (
                        <button
                          key={align}
                          type="button"
                          role="menuitemradio"
                          aria-checked={Boolean(active)}
                          disabled={!activeEditor}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            activeEditor?.chain().focus().setTextAlign(align).run();
                            closeMenuAndReturnFocus("paragraph");
                          }}
                          className={`w-full px-2 py-1.5 rounded-[6px] text-left text-[12px] flex items-center gap-2 transition cursor-pointer ${
                            active ? "bg-[#f3f9f6] text-[#007d51] font-medium" : "text-[#374151] hover:bg-[#ebeff2]"
                          }`}
                        >
                          <Icon size={13.5} strokeWidth={1.75} />
                          <span>{label}</span>
                        </button>
                      );
                    })}
                    <div className="my-1 border-t border-[#e5e8ec]" />
                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={Boolean(activeEditor?.isActive("bulletList"))}
                      disabled={!activeEditor}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        activeEditor?.chain().focus().toggleBulletList().run();
                        closeMenuAndReturnFocus("paragraph");
                      }}
                      className={`w-full px-2 py-1.5 rounded-[6px] text-left text-[12px] flex items-center gap-2 transition cursor-pointer ${
                        activeEditor?.isActive("bulletList")
                          ? "bg-[#f3f9f6] text-[#007d51] font-medium"
                          : "text-[#374151] hover:bg-[#ebeff2]"
                      }`}
                    >
                      <List size={13.5} strokeWidth={1.75} />
                      <span>项目符号列表</span>
                    </button>
                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={Boolean(activeEditor?.isActive("orderedList"))}
                      disabled={!activeEditor}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        activeEditor?.chain().focus().toggleOrderedList().run();
                        closeMenuAndReturnFocus("paragraph");
                      }}
                      className={`w-full px-2 py-1.5 rounded-[6px] text-left text-[12px] flex items-center gap-2 transition cursor-pointer ${
                        activeEditor?.isActive("orderedList")
                          ? "bg-[#f3f9f6] text-[#007d51] font-medium"
                          : "text-[#374151] hover:bg-[#ebeff2]"
                      }`}
                    >
                      <ListOrdered size={13.5} strokeWidth={1.75} />
                      <span>编号列表</span>
                    </button>
                  </div>
                )}
              </div>

              <div className="relative">
                <button
                  ref={moreTriggerRef}
                  type="button"
                  disabled={!activeEditor}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => toggleMenu("more")}
                  aria-expanded={openMenu === "more"}
                  aria-haspopup="menu"
                  aria-label="更多格式操作"
                  className="clause-format gap-0.5 px-1.5 text-[12px] font-medium"
                  title="缩进与清除格式"
                >
                  <MoreHorizontal size={14} strokeWidth={1.75} />
                  <span>更多</span>
                </button>
                {openMenu === "more" && (
                  <div
                    role="menu"
                    aria-label="更多格式操作"
                    className="animate-pop absolute left-0 mt-1 w-40 rounded-[10px] bg-white border border-[#e5e8ec] p-1 z-40"
                    style={{ boxShadow: "var(--shadow-pop)" }}
                  >
                    <button
                      type="button"
                      role="menuitem"
                      disabled={!activeEditor || !activeEditor.can().liftListItem("listItem")}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        activeEditor?.chain().focus().liftListItem("listItem").run();
                        closeMenuAndReturnFocus("more");
                      }}
                      className="w-full px-2 py-1.5 rounded-[6px] text-left text-[12px] text-[#374151] hover:bg-[#ebeff2] disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-2 transition cursor-pointer"
                    >
                      <IndentDecrease size={13.5} strokeWidth={1.75} />
                      <span>减少缩进</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      disabled={!activeEditor || !activeEditor.can().sinkListItem("listItem")}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        activeEditor?.chain().focus().sinkListItem("listItem").run();
                        closeMenuAndReturnFocus("more");
                      }}
                      className="w-full px-2 py-1.5 rounded-[6px] text-left text-[12px] text-[#374151] hover:bg-[#ebeff2] disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-2 transition cursor-pointer"
                    >
                      <IndentIncrease size={13.5} strokeWidth={1.75} />
                      <span>增加缩进</span>
                    </button>
                    <div className="my-1 border-t border-[#e5e8ec]" />
                    <button
                      type="button"
                      role="menuitem"
                      disabled={!activeEditor}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        activeEditor?.chain().focus().unsetAllMarks().clearNodes().run();
                        closeMenuAndReturnFocus("more");
                      }}
                      className="w-full px-2 py-1.5 rounded-[6px] text-left text-[12px] text-[#374151] hover:bg-[#ebeff2] disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-2 transition cursor-pointer"
                    >
                      <Eraser size={13.5} strokeWidth={1.75} />
                      <span>清除格式</span>
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1.5 ml-auto">
              <span
                role="status"
                aria-live="polite"
                className={`px-2 py-0.5 rounded-[5px] border text-[11.5px] leading-tight max-w-[220px] truncate ${phaseBadgeClass}`}
                title={statusMessage}
              >
                {statusMessage}
              </span>
              <button
                type="button"
                disabled={saving || !hasUnsavedDraft}
                title="保存新版本 (Ctrl+S)"
                onClick={onSaveEdits}
                className="disabled:opacity-50 disabled:cursor-not-allowed h-7 px-2.5 rounded-[6px] bg-[#007d51] hover:bg-[#009d82] text-white text-[12px] font-medium inline-flex items-center gap-1 transition cursor-pointer whitespace-nowrap"
              >
                <Check className="w-[13px] h-[13px]" strokeWidth={2} />
                <span>{saving ? "保存中…" : "保存新版本"}</span>
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={onDiscardEdits}
                className="disabled:opacity-50 disabled:cursor-not-allowed h-7 px-2 rounded-[6px] border border-[#e5e8ec] bg-white text-[#4e565f] hover:border-[#b91c1c]/40 hover:text-[#b91c1c] hover:bg-[#fef2f2] text-[12px] transition cursor-pointer whitespace-nowrap"
                title={hasUnsavedDraft ? "放弃本标签页未保存的修改" : "退出编辑模式"}
              >
                {hasUnsavedDraft ? "放弃" : "退出编辑"}
              </button>
            </div>
          </div>
        )}
        {!hasUnsavedDraft && (
          <div className={editMode ? "mt-1.5 space-y-1.5" : "space-y-1.5"}>
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                {analysisTrigger}
                {needsReview && (
                  <button
                    type="button"
                    disabled={busyAi}
                    className="text-[#007d51] font-medium hover:underline disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    onClick={onTriggerReview}
                  >
                    {contract.reviewedVersionId || contract.hasUnconfirmedEdits ? "待复审 · 重新审查" : "开始审查"}
                  </button>
                )}
                {!wordMode && viewMode === "diff" && prevVersionLabel && (
                  <span className="hidden xl:inline-flex items-center gap-1.5 text-[11.5px] text-[#6b7280]">
                    <span>对比 {prevVersionLabel}：</span>
                    <span className="text-[#b91c1c] bg-[#d03739]/[0.11] px-1 rounded-[3px] line-through">删除</span>
                    <span className="text-[#007d51] bg-[#007d51]/[0.12] px-1 rounded-[3px]">新增</span>
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 ml-auto">
                {risks.length > 0 ? (
                  <div className="inline-flex items-center gap-1.5 whitespace-nowrap">
                    <button
                      type="button"
                      className="h-6 px-1.5 rounded-[5px] border border-[#e5e8ec] bg-white text-[#4e565f] hover:border-[#007d51] hover:text-[#007d51] transition cursor-pointer"
                      onClick={() => onJumpRisk(-1)}
                    >
                      上一风险
                    </button>
                    <span className="tabular-nums text-[12px] font-medium text-[#131a22] px-0.5">
                      {activeRisk ? `${riskIndex + 1} / ${risks.length}` : `待处理 ${risks.length}`}
                    </span>
                    <button
                      type="button"
                      className="h-6 px-1.5 rounded-[5px] border border-[#e5e8ec] bg-white text-[#4e565f] hover:border-[#007d51] hover:text-[#007d51] transition cursor-pointer"
                      onClick={() => onJumpRisk(1)}
                    >
                      下一风险
                    </button>
                  </div>
                ) : !editMode && !wordMode && (
                  <span
                    role="status"
                    aria-live="polite"
                    className={`px-2 py-0.5 rounded-[5px] border text-[11.5px] whitespace-nowrap ${phaseBadgeClass}`}
                  >
                    {statusMessage}
                  </span>
                )}
                <span className="hidden sm:inline text-[#6b7280] tabular-nums whitespace-nowrap">
                  已修订 <strong className="text-[#131a22]">{changedCount}</strong> 处
                </span>
              </div>
            </div>

            {activeRisk && (
              <div className="flex items-start justify-between gap-2 rounded-[6px] bg-[#fffbeb] border border-[#fde68a] px-2.5 py-1.5 text-[12px] text-[#92400e]">
                <span
                  role="status"
                  aria-live="polite"
                  className={reasonExpanded ? "leading-relaxed" : "truncate leading-snug"}
                >
                  {activeRisk.reason}
                </span>
                {isLongReason && (
                  <button
                    type="button"
                    onClick={() => setReasonExpanded((v) => !v)}
                    aria-expanded={reasonExpanded}
                    className="shrink-0 inline-flex items-center gap-0.5 text-[11.5px] font-medium text-[#92400e] hover:underline cursor-pointer whitespace-nowrap"
                  >
                    <span>{reasonExpanded ? "收起" : "展开"}</span>
                    {reasonExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
