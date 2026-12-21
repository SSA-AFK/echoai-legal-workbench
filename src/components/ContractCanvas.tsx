"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  AlignCenter,
  AlignJustify,
  AlignLeft,
  ArrowDown,
  ArrowUp,
  Bold,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  FileText,
  GripVertical,
  History,
  Italic,
  List,
  ListOrdered,
  Maximize2,
  Minimize2,
  Plus,
  Redo2,
  Send,
  ShieldAlert,
  Sparkles,
  Strikethrough,
  Underline,
  Undo2,
  X,
} from "lucide-react";
import type {
  AuditEventRecord,
  ClauseDiffResult,
  ContractClause,
  ContractRecord,
  ContractVersionRecord,
  ExportFormat,
  ReviewFindingRecord,
  UserPreferences,
} from "@/lib/types";

export interface ContractDetailBundle {
  contract: ContractRecord;
  version: ContractVersionRecord;
  versions: ContractVersionRecord[];
  findings: ReviewFindingRecord[];
  auditEvents: AuditEventRecord[];
  diffs: ClauseDiffResult[];
}

export interface ConflictState {
  message: string;
  conflictingClauseUids: string[];
  latestVersion: ContractVersionRecord;
  pendingChanges: Array<{ clauseUid: string; body: string }>;
}

interface ContractCanvasProps {
  detail: ContractDetailBundle;
  expanded: boolean;
  onToggleExpand: () => void;
  onRequestClose: () => void;
  onRequestFinalize: () => void;
  onSelectVersion: (versionId: string) => void;
  onRunPlaybookReview: () => Promise<void>;
  onSaveManualEdits: (changes: Array<{ clauseUid: string; body: string }>, baseVersionId: string) => Promise<boolean>;
  onInsertClause: (title: string, body: string) => Promise<void>;
  onExport: (format: ExportFormat) => Promise<void>;
  onDecideFinding: (findingId: string, status: "accepted" | "ignored", applySuggestion: boolean) => Promise<void>;
  onSendFloatingAi: (text: string) => Promise<void>;
  floatingReply: string | null;
  onClearFloatingReply: () => void;
  onRestoreToSplit: () => void;
  busyAi: boolean;
  busyReview: boolean;
  preferences: UserPreferences;
  conflict: ConflictState | null;
  onResolveConflict: (mode: "reload" | "force_overwrite") => Promise<void>;
  lastPulsedClauseUid: string | null;
}

const CLAUSES_PER_PAGE = 4;

export function ContractCanvas({
  detail,
  expanded,
  onToggleExpand,
  onRequestClose,
  onRequestFinalize,
  onSelectVersion,
  onRunPlaybookReview,
  onSaveManualEdits,
  onInsertClause,
  onExport,
  onDecideFinding,
  onSendFloatingAi,
  floatingReply,
  onClearFloatingReply,
  onRestoreToSplit,
  busyAi,
  busyReview,
  preferences,
  conflict,
  onResolveConflict,
  lastPulsedClauseUid,
}: ContractCanvasProps) {
  const { contract, version, versions, findings, auditEvents, diffs } = detail;

  const [viewMode, setViewMode] = useState<"diff" | "clean">("diff");
  const [editMode, setEditMode] = useState(false);
  const [draftBodies, setDraftBodies] = useState<Record<string, string>>({});
  const [exportOpen, setExportOpen] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false);
  const [auditTab, setAuditTab] = useState<"all" | "edit" | "audit">("all");
  const [auditLimit, setAuditLimit] = useState(12);
  const [findingsOpen, setFindingsOpen] = useState(true);
  const [zoom, setZoom] = useState(100);
  const [currentPage, setCurrentPage] = useState(1);
  const [diffFocusIdx, setDiffFocusIdx] = useState(0);
  const [pulsedUid, setPulsedUid] = useState<string | null>(null);
  const [customFont, setCustomFont] = useState(preferences.fontFamily || "");
  const [customSize, setCustomSize] = useState(preferences.fontSize || "13.5px");
  const [floatInput, setFloatInput] = useState("");

  // Draggable floating AI bar position
  const canvasInnerRef = useRef<HTMLDivElement | null>(null);
  const floatRef = useRef<HTMLDivElement | null>(null);
  const [floatPos, setFloatPos] = useState<{ x: number; y: number } | null>(null);
  const dragStateRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  useEffect(() => {
    setCustomFont(preferences.fontFamily || "");
    setCustomSize(preferences.fontSize || "13.5px");
  }, [preferences.fontFamily, preferences.fontSize]);

  useEffect(() => {
    if (lastPulsedClauseUid) {
      setPulsedUid(lastPulsedClauseUid);
      const el = document.querySelector(`[data-clause-uid="${lastPulsedClauseUid}"]`);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      const t = setTimeout(() => setPulsedUid(null), 2400);
      return () => clearTimeout(t);
    }
  }, [lastPulsedClauseUid]);

  // Reset edit drafts when switching contract/version
  useEffect(() => {
    const map: Record<string, string> = {};
    for (const c of version.clauses) {
      map[c.clauseUid] = c.body;
    }
    setDraftBodies(map);
    setEditMode(false);
    setDiffFocusIdx(0);
  }, [contract.id, version.id]);

  const isLatestVersion = version.id === contract.currentVersionId;
  const diffMap = useMemo(() => {
    const m = new Map<string, ClauseDiffResult>();
    for (const d of diffs) m.set(d.clauseUid, d);
    return m;
  }, [diffs]);

  const changedClauseUids = useMemo(
    () => diffs.filter((d) => d.hasChanges).map((d) => d.clauseUid),
    [diffs]
  );

  const pendingHighFindings = useMemo(
    () => findings.filter((f) => f.riskLevel === "high" && f.status === "pending"),
    [findings]
  );
  const pendingMedFindings = useMemo(
    () => findings.filter((f) => f.riskLevel === "med" && f.status === "pending"),
    [findings]
  );

  const pages = useMemo(() => {
    const result: ContractClause[][] = [];
    for (let i = 0; i < version.clauses.length; i += CLAUSES_PER_PAGE) {
      result.push(version.clauses.slice(i, i + CLAUSES_PER_PAGE));
    }
    return result.length > 0 ? result : [[]];
  }, [version.clauses]);

  const filteredAudit = useMemo(() => {
    if (auditTab === "all") return auditEvents;
    return auditEvents.filter((e) => e.kind === auditTab);
  }, [auditEvents, auditTab]);

  const handleToggleEdit = async () => {
    if (!editMode) {
      if (!isLatestVersion) {
        onSelectVersion(contract.currentVersionId);
      }
      setViewMode("clean");
      setEditMode(true);
      return;
    }
    // Commit edits
    const changes: Array<{ clauseUid: string; body: string }> = [];
    for (const c of version.clauses) {
      const next = (draftBodies[c.clauseUid] ?? c.body).trim();
      if (next && next !== c.body.trim()) {
        changes.push({ clauseUid: c.clauseUid, body: next });
      }
    }
    if (changes.length === 0) {
      setEditMode(false);
      setViewMode("diff");
      return;
    }
    const ok = await onSaveManualEdits(changes, version.id);
    if (ok) {
      setEditMode(false);
      setViewMode("diff");
    }
  };

  const handleJumpDiff = (delta: number) => {
    if (changedClauseUids.length === 0) return;
    if (viewMode !== "diff") setViewMode("diff");
    const nextIdx = (diffFocusIdx + delta + changedClauseUids.length) % changedClauseUids.length;
    setDiffFocusIdx(nextIdx);
    const uid = changedClauseUids[nextIdx];
    const clauseIdx = version.clauses.findIndex((c) => c.clauseUid === uid);
    if (clauseIdx >= 0) {
      setCurrentPage(Math.floor(clauseIdx / CLAUSES_PER_PAGE) + 1);
    }
    const el = document.querySelector(`[data-clause-uid="${uid}"]`);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const handleJumpToClause = (uid: string) => {
    setAuditOpen(false);
    setViewMode("diff");
    setPulsedUid(uid);
    const clauseIdx = version.clauses.findIndex((c) => c.clauseUid === uid);
    if (clauseIdx >= 0) {
      setCurrentPage(Math.floor(clauseIdx / CLAUSES_PER_PAGE) + 1);
    }
    setTimeout(() => {
      const el = document.querySelector(`[data-clause-uid="${uid}"]`);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 60);
    setTimeout(() => setPulsedUid(null), 2400);
  };

  const execFmt = (cmd: string) => {
    try {
      document.execCommand(cmd, false);
    } catch {
      // ignore unsupported command
    }
  };

  // Drag handlers for floating AI bar
  const onFloatPointerDown = (e: React.PointerEvent) => {
    if (!canvasInnerRef.current || !floatRef.current) return;
    const containerRect = canvasInnerRef.current.getBoundingClientRect();
    const boxRect = floatRef.current.getBoundingClientRect();
    const origX = boxRect.left - containerRect.left;
    const origY = boxRect.top - containerRect.top;
    dragStateRef.current = { startX: e.clientX, startY: e.clientY, origX, origY };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const onFloatPointerMove = (e: React.PointerEvent) => {
    if (!dragStateRef.current || !canvasInnerRef.current || !floatRef.current) return;
    const cw = canvasInnerRef.current.clientWidth;
    const ch = canvasInnerRef.current.clientHeight;
    const bw = floatRef.current.offsetWidth;
    const bh = floatRef.current.offsetHeight;
    const nx = Math.min(Math.max(12, dragStateRef.current.origX + (e.clientX - dragStateRef.current.startX)), cw - bw - 12);
    const ny = Math.min(Math.max(56, dragStateRef.current.origY + (e.clientY - dragStateRef.current.startY)), ch - bh - 52);
    setFloatPos({ x: nx, y: ny });
  };

  const onFloatPointerUp = () => {
    dragStateRef.current = null;
  };

  const handleFloatSend = async () => {
    const t = floatInput.trim();
    if (!t || busyAi) return;
    setFloatInput("");
    await onSendFloatingAi(t);
  };

  const prevVersionLabel = useMemo(() => {
    const idx = versions.findIndex((v) => v.id === version.id);
    if (idx >= 0 && idx + 1 < versions.length) {
      return versions[idx + 1].versionLabel;
    }
    return null;
  }, [versions, version.id]);

  return (
    <aside
      ref={canvasInnerRef}
      className="relative flex flex-col h-full bg-white border-l min-w-0 select-text"
      style={{ borderColor: "var(--border)" }}
    >
      {/* 1. Tab Bar (48px) */}
      <div
        className="h-12 px-3 flex items-center justify-between gap-2 border-b shrink-0 bg-white"
        style={{ borderColor: "var(--border)" }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex items-center gap-2 px-2.5 py-1 rounded-lg bg-[#f4f6f8] border border-[#e5e8ec] max-w-[260px]">
            <FileText className="w-3.5 h-3.5 shrink-0" style={{ color: "var(--primary)" }} />
            <span className="text-[12.5px] font-medium truncate text-[#131a22]" title={contract.title}>
              {contract.title}
            </span>
            <span className="text-[10px] px-1.5 py-0.2 rounded bg-white text-[#4e565f] border border-[#e5e8ec] shrink-0">
              {contract.submitted ? "已定稿" : "本地合同"}
            </span>
            <button
              type="button"
              onClick={onRequestClose}
              className="p-0.5 rounded hover:bg-[#e5e8ec] text-[#6b7280] cursor-pointer"
              title="关闭合同画布"
              aria-label="关闭合同画布"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {contract.hasUnconfirmedEdits && !contract.submitted && (
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#fef3c7] text-[#92400e] font-medium shrink-0">
              待确认修改
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onToggleExpand}
            className="w-8 h-8 rounded-lg border border-[#e5e8ec] flex items-center justify-center text-[#4e565f] hover:bg-[#f4f6f8] cursor-pointer"
            title={expanded ? "还原分栏视图" : "放大覆盖会话（沉浸审阅）"}
            aria-label={expanded ? "还原分栏视图" : "放大覆盖会话"}
          >
            {expanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>

          {/* Export Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setExportOpen((v) => !v)}
              className="h-8 px-2.5 rounded-lg border border-[#e5e8ec] flex items-center gap-1 text-[12.5px] font-medium text-[#131a22] hover:bg-[#f4f6f8] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>导出</span>
              <ChevronDown className="w-3 h-3 text-[#6b7280]" />
            </button>
            {exportOpen && (
              <div
                className="absolute right-0 mt-1 w-56 rounded-xl bg-white border border-[#e5e8ec] py-1.5 z-40"
                style={{ boxShadow: "var(--shadow-lg)" }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setExportOpen(false);
                    onExport("docx-redline");
                  }}
                  className="w-full px-3 py-2 text-left text-[12.5px] hover:bg-[#f3f9f6] flex items-center justify-between cursor-pointer"
                >
                  <span>导出修订稿（Word .docx）</span>
                  <span className="text-[10px] text-[#007d51]">红删绿增</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExportOpen(false);
                    onExport("docx-clean");
                  }}
                  className="w-full px-3 py-2 text-left text-[12.5px] hover:bg-[#f3f9f6] flex items-center justify-between cursor-pointer"
                >
                  <span>导出洁净定稿（Word .docx）</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExportOpen(false);
                    onExport("pdf-report");
                  }}
                  className="w-full px-3 py-2 text-left text-[12.5px] hover:bg-[#f3f9f6] flex items-center justify-between cursor-pointer"
                >
                  <span>导出风险审查报告（PDF/打印）</span>
                </button>
                <div className="px-3 pt-1.5 mt-1 border-t border-[#f0f2f5] text-[11px] text-[#6b7280]">
                  导出仅记审计留痕，不膨胀版本号
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onRequestFinalize}
            className="h-8 px-3 rounded-lg text-[12.5px] font-medium text-white flex items-center gap-1.5 transition cursor-pointer"
            style={{ background: "var(--primary)" }}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>{contract.submitted ? "已锁定定稿" : "结束修订并确认"}</span>
          </button>
        </div>
      </div>

      {/* 2. Secondary Toolbar */}
      <div
        className="min-h-[42px] px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 border-b shrink-0 bg-[#fbfcfd]"
        style={{ borderColor: "var(--border)" }}
      >
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg p-0.5 bg-[#ebeff2]">
            <button
              type="button"
              onClick={() => {
                if (editMode) setEditMode(false);
                setViewMode("diff");
              }}
              className={`px-2.5 py-1 rounded-md text-[12px] font-medium transition cursor-pointer ${
                viewMode === "diff" ? "bg-white text-[#131a22] shadow-xs" : "text-[#4e565f]"
              }`}
            >
              修订对比
            </button>
            <button
              type="button"
              onClick={() => setViewMode("clean")}
              className={`px-2.5 py-1 rounded-md text-[12px] font-medium transition cursor-pointer ${
                viewMode === "clean" ? "bg-white text-[#131a22] shadow-xs" : "text-[#4e565f]"
              }`}
            >
              合同原文
            </button>
          </div>

          <button
            type="button"
            disabled={busyReview}
            onClick={onRunPlaybookReview}
            className="h-7 px-2.5 rounded-lg border border-[#007d51]/30 bg-[#f3f9f6] text-[#007d51] text-[12px] font-medium flex items-center gap-1 hover:bg-[#e6f4ec] disabled:opacity-50 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{busyReview ? "审查中..." : "Playbook 审查"}</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleToggleEdit}
            className={`h-7 px-2.5 rounded-lg text-[12px] font-medium flex items-center gap-1 transition cursor-pointer ${
              editMode
                ? "text-white"
                : "border border-[#e5e8ec] bg-white text-[#131a22] hover:bg-[#f4f6f8]"
            }`}
            style={editMode ? { background: "var(--primary)" } : undefined}
          >
            {editMode ? <Check className="w-3.5 h-3.5" /> : <Edit3 className="w-3.5 h-3.5" />}
            <span>{editMode ? "保存新版本" : "全局编辑"}</span>
          </button>

          <select
            aria-label="切换合同版本"
            value={version.id}
            onChange={(e) => onSelectVersion(e.target.value)}
            className="h-7 px-2 rounded-lg border border-[#e5e8ec] bg-white text-[12px] text-[#131a22] cursor-pointer"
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
            onClick={() => setAuditOpen((v) => !v)}
            className="h-7 px-2.5 rounded-lg border border-[#e5e8ec] bg-white text-[12px] text-[#4e565f] hover:bg-[#f4f6f8] flex items-center gap-1 cursor-pointer"
          >
            <History className="w-3.5 h-3.5" />
            <span>修订记录 ({auditEvents.length})</span>
          </button>
        </div>
      </div>

      {/* 3. Status Bar OR Formatting Toolbar */}
      <div
        className="px-3 py-1.5 flex items-center justify-between gap-2 border-b text-[12px] shrink-0 bg-white"
        style={{ borderColor: "var(--border)" }}
      >
        {editMode ? (
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execFmt("undo")}
              className="p-1 rounded hover:bg-[#ebeff2] text-[#4e565f]"
              title="撤销 (Ctrl+Z)"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execFmt("redo")}
              className="p-1 rounded hover:bg-[#ebeff2] text-[#4e565f]"
              title="重做 (Ctrl+Y)"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
            <span className="w-px h-4 bg-[#e5e8ec] mx-0.5" />
            <select
              value={customFont}
              onChange={(e) => setCustomFont(e.target.value)}
              className="h-6 px-1.5 rounded border border-[#e5e8ec] text-[11.5px] bg-white"
              aria-label="字体"
            >
              <option value="">默认宋体</option>
              <option value="FangSong, 'Noto Serif SC', serif">仿宋</option>
              <option value="'SimHei', 'Noto Sans SC', sans-serif">黑体</option>
              <option value="KaiTi, 'Noto Serif SC', serif">楷体</option>
              <option value="'Microsoft YaHei', 'Noto Sans SC', sans-serif">微软雅黑</option>
            </select>
            <select
              value={customSize}
              onChange={(e) => setCustomSize(e.target.value)}
              className="h-6 px-1.5 rounded border border-[#e5e8ec] text-[11.5px] bg-white"
              aria-label="字号"
            >
              <option value="12px">小五 12px</option>
              <option value="13.5px">五号 13.5px</option>
              <option value="15px">小四 15px</option>
              <option value="16px">四号 16px</option>
              <option value="18px">三号 18px</option>
            </select>
            <span className="w-px h-4 bg-[#e5e8ec] mx-0.5" />
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => execFmt("bold")} className="p-1 rounded hover:bg-[#ebeff2]" title="加粗"><Bold className="w-3.5 h-3.5" /></button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => execFmt("italic")} className="p-1 rounded hover:bg-[#ebeff2]" title="斜体"><Italic className="w-3.5 h-3.5" /></button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => execFmt("underline")} className="p-1 rounded hover:bg-[#ebeff2]" title="下划线"><Underline className="w-3.5 h-3.5" /></button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => execFmt("strikeThrough")} className="p-1 rounded hover:bg-[#ebeff2]" title="删除线"><Strikethrough className="w-3.5 h-3.5" /></button>
            <span className="w-px h-4 bg-[#e5e8ec] mx-0.5" />
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => execFmt("justifyLeft")} className="p-1 rounded hover:bg-[#ebeff2]" title="左对齐"><AlignLeft className="w-3.5 h-3.5" /></button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => execFmt("justifyCenter")} className="p-1 rounded hover:bg-[#ebeff2]" title="居中"><AlignCenter className="w-3.5 h-3.5" /></button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => execFmt("justifyFull")} className="p-1 rounded hover:bg-[#ebeff2]" title="两端对齐"><AlignJustify className="w-3.5 h-3.5" /></button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => execFmt("insertUnorderedList")} className="p-1 rounded hover:bg-[#ebeff2]" title="无序列表"><List className="w-3.5 h-3.5" /></button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => execFmt("insertOrderedList")} className="p-1 rounded hover:bg-[#ebeff2]" title="有序列表"><ListOrdered className="w-3.5 h-3.5" /></button>
          </div>
        ) : (
          <div className="flex items-center gap-2 text-[#4e565f]">
            {prevVersionLabel ? (
              <>
                <span>
                  对比 {prevVersionLabel} → {version.versionLabel}：
                </span>
                <span className="px-1.5 py-0.5 rounded text-[11px] bg-[#fee2e2] text-[#b91c1c]">
                  红字删除
                </span>
                <span className="px-1.5 py-0.5 rounded text-[11px] bg-[#d2ecdd] text-[#007d51]">
                  绿字新增
                </span>
              </>
            ) : (
              <span>初稿版本 {version.versionLabel}（无更早版本可对比）</span>
            )}
          </div>
        )}
        <div className="text-[#4e565f] shrink-0">
          已修订 <strong>{changedClauseUids.length}</strong> 处条款 · {version.versionLabel}
        </div>
      </div>

      {/* Historical version banner */}
      {!isLatestVersion && (
        <div className="px-3 py-1.5 bg-[#f3f9f6] border-b border-[#d2ecdd] flex items-center justify-between text-[12px] text-[#007d51] shrink-0">
          <span>正在查看历史快照 {version.versionLabel}（只读预览）</span>
          <button
            type="button"
            onClick={() => onSelectVersion(contract.currentVersionId)}
            className="font-medium underline cursor-pointer"
          >
            返回当前修订稿
          </button>
        </div>
      )}

      {/* 409 Conflict Banner */}
      {conflict && (
        <div className="px-3 py-2 bg-[#fef2f2] border-b border-[#fecaca] flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#991b1b] shrink-0">
          <div className="flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              <strong>条款版本冲突（409）</strong>：{conflict.message}（冲突条款：{conflict.conflictingClauseUids.join(", ")}）
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onResolveConflict("reload")}
              className="px-2 py-1 rounded bg-white border border-[#fca5a5] text-[#991b1b] hover:bg-[#fee2e2] cursor-pointer"
            >
              采用服务端最新 ({conflict.latestVersion.versionLabel})
            </button>
            <button
              type="button"
              onClick={() => onResolveConflict("force_overwrite")}
              className="px-2 py-1 rounded bg-[#b91c1c] text-white hover:bg-[#991b1b] cursor-pointer"
            >
              强制应用我的修改
            </button>
          </div>
        </div>
      )}

      {/* Compact Playbook Findings Strip (HITL Gate) */}
      {findings.length > 0 && (
        <div className="border-b shrink-0 bg-[#fffdf7]" style={{ borderColor: "var(--border)" }}>
          <button
            type="button"
            onClick={() => setFindingsOpen((v) => !v)}
            className="w-full px-3 py-1.5 flex items-center justify-between text-[12px] hover:bg-[#faf8f2] cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <ShieldAlert
                className="w-3.5 h-3.5"
                style={{ color: pendingHighFindings.length > 0 ? "#b91c1c" : "#007d51" }}
              />
              <span className="font-medium text-[#131a22]">Playbook 风险把关</span>
              {pendingHighFindings.length > 0 ? (
                <span className="px-1.5 py-0.5 rounded bg-[#fee2e2] text-[#b91c1c] text-[11px] font-semibold">
                  {pendingHighFindings.length} 项高风险待处置（清零后方可定稿）
                </span>
              ) : (
                <span className="px-1.5 py-0.5 rounded bg-[#d2ecdd] text-[#007d51] text-[11px] font-medium">
                  高风险已清零
                </span>
              )}
              {pendingMedFindings.length > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-[#fef3c7] text-[#92400e] text-[11px]">
                  {pendingMedFindings.length} 项中风险
                </span>
              )}
            </div>
            <ChevronDown
              className={`w-3.5 h-3.5 text-[#6b7280] transition-transform ${findingsOpen ? "rotate-180" : ""}`}
            />
          </button>

          {findingsOpen && (
            <div className="px-3 pb-2 max-h-44 overflow-y-auto space-y-1.5">
              {findings
                .filter((f) => f.riskLevel !== "ok")
                .map((f) => (
                  <div
                    key={f.id}
                    className="p-2 rounded-lg bg-white border border-[#e5e8ec] flex flex-col gap-1 text-[12px]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleJumpToClause(f.clauseUid)}
                        className="flex items-center gap-1.5 text-left hover:underline cursor-pointer"
                      >
                        <span
                          className={`px-1.5 py-0.2 rounded text-[10.5px] font-semibold ${
                            f.riskLevel === "high"
                              ? "bg-[#fee2e2] text-[#b91c1c]"
                              : "bg-[#fef3c7] text-[#9a6700]"
                          }`}
                        >
                          {f.riskLevel === "high" ? "高风险" : "中风险"}
                        </span>
                        <span className="font-medium text-[#131a22]">{f.clauseTitle}</span>
                        <span className="text-[11px] text-[#6b7280]">· {f.ruleRef}</span>
                      </button>

                      {f.status === "pending" ? (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => onDecideFinding(f.id, "accepted", true)}
                            className="px-2 py-0.5 rounded text-[11px] font-medium text-white cursor-pointer"
                            style={{ background: "var(--primary)" }}
                          >
                            采纳改写
                          </button>
                          <button
                            type="button"
                            onClick={() => onDecideFinding(f.id, "ignored", false)}
                            className="px-2 py-0.5 rounded text-[11px] border border-[#e5e8ec] text-[#4e565f] hover:bg-[#f4f6f8] cursor-pointer"
                          >
                            忽略风险
                          </button>
                        </div>
                      ) : (
                        <span className="text-[11px] px-1.5 py-0.5 rounded bg-[#f3f9f6] text-[#007d51] shrink-0">
                          {f.status === "accepted" ? "已采纳" : "已忽略"} · {f.decidedBy || preferences.name}
                        </span>
                      )}
                    </div>
                    <div className="text-[#4e565f] text-[11.5px] leading-snug">{f.reason}</div>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      {/* 4. Word Ruler + A4 Paginated Paper */}
      <div className="flex-1 overflow-y-auto docx-paper-bg relative">
        {/* Sticky Word Ruler */}
        <div
          className="sticky top-0 z-10 h-[22px] flex items-center justify-center border-b select-none"
          style={{ background: "#f4f5f7", borderColor: "#d4d8df" }}
        >
          <div
            className="w-[min(650px,100%)] h-full flex items-center justify-between px-[52px] text-[9.5px] text-[#7b8492] relative"
            style={{
              background:
                "linear-gradient(90deg, #e3e6eb 0px, #e3e6eb 52px, #ffffff 52px, #ffffff calc(100% - 52px), #e3e6eb calc(100% - 52px))",
            }}
          >
            {Array.from({ length: 17 }, (_, i) => (
              <span key={i}>{i}</span>
            ))}
          </div>
        </div>

        {/* Paginated A4 Pages */}
        <div
          className="py-6 px-4 flex flex-col items-center gap-6"
          style={{
            transform: `scale(${zoom / 100})`,
            transformOrigin: "top center",
          }}
        >
          {pages.map((pageClauses, pageIdx) => {
            const pageNum = pageIdx + 1;
            const isFirst = pageIdx === 0;
            const isLast = pageIdx === pages.length - 1;
            return (
              <div
                key={pageNum}
                id={`docx-page-${pageNum}`}
                className="docx-page flex flex-col justify-between"
                style={{
                  fontFamily: customFont || undefined,
                  fontSize: customSize || undefined,
                }}
              >
                <div>
                  {/* Page Header */}
                  {preferences.headerFooter && (
                    <div className="flex items-center justify-between pb-2 mb-5 border-b border-[#8c959f] text-[11px] text-[#59636e]">
                      <span>{contract.title}</span>
                      <span>编号：{contract.meta.code || contract.id.toUpperCase()}</span>
                    </div>
                  )}

                  {/* First Page Formal Title & Parties */}
                  {isFirst && (
                    <div className="mb-6">
                      <h1 className="text-center text-[19px] font-bold tracking-wide mb-4 text-[#111111]">
                        {contract.title}
                      </h1>
                      <div className="grid grid-cols-2 gap-3 text-[12.5px] border border-[#cfd5de] p-3 mb-4 bg-[#fafbfc]">
                        <div>
                          <div>
                            <strong>甲方：</strong>
                            {contract.meta.partyA || (contract.stance === "甲方" ? preferences.company : contract.counterparty)}
                          </div>
                          {contract.meta.partyACode && (
                            <div className="text-[11.5px] text-[#4e565f]">信用代码：{contract.meta.partyACode}</div>
                          )}
                        </div>
                        <div>
                          <div>
                            <strong>乙方：</strong>
                            {contract.meta.partyB || (contract.stance === "乙方" ? preferences.company : contract.counterparty || "待补充相对方")}
                          </div>
                          {contract.meta.partyBCode && (
                            <div className="text-[11.5px] text-[#4e565f]">信用代码：{contract.meta.partyBCode}</div>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Clauses */}
                  <div className="space-y-4">
                    {pageClauses.map((clause) => {
                      const diffInfo = diffMap.get(clause.clauseUid);
                      const hasDiff = Boolean(diffInfo?.hasChanges);
                      const isFocused =
                        changedClauseUids[diffFocusIdx] === clause.clauseUid && viewMode === "diff";
                      const isPulsed = pulsedUid === clause.clauseUid;

                      return (
                        <div key={clause.clauseUid}>
                          <div
                            data-clause-uid={clause.clauseUid}
                            className={`cr-clause ${hasDiff && viewMode === "diff" ? "has-diff" : ""} ${
                              isFocused ? "is-focus-diff" : ""
                            } ${isPulsed ? "ai-editing" : ""}`}
                          >
                            <div className="font-bold text-[#111111] mb-1">
                              {clause.clauseNumber} {clause.title !== clause.clauseNumber ? clause.title : ""}
                            </div>

                            {editMode ? (
                              <textarea
                                value={draftBodies[clause.clauseUid] ?? clause.body}
                                onChange={(e) =>
                                  setDraftBodies((prev) => ({
                                    ...prev,
                                    [clause.clauseUid]: e.target.value,
                                  }))
                                }
                                rows={Math.max(3, Math.ceil((draftBodies[clause.clauseUid] ?? clause.body).length / 42))}
                                className="w-full p-2 rounded border border-[#007d51]/40 bg-[#f9fdfb] text-[#111111] leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#007d51]/30"
                              />
                            ) : viewMode === "diff" && diffInfo && diffInfo.hasChanges ? (
                              <div
                                onClick={() => {
                                  if (isLatestVersion) {
                                    setViewMode("clean");
                                    setEditMode(true);
                                  }
                                }}
                                title={isLatestVersion ? "点击进入编辑模式修改此条款" : undefined}
                                className="whitespace-pre-wrap cursor-pointer"
                              >
                                {diffInfo.tokens.map((tok, idx) => {
                                  if (tok.type === "removed") {
                                    return (
                                      <del key={idx} className="diff-del">
                                        {tok.value}
                                      </del>
                                    );
                                  }
                                  if (tok.type === "added") {
                                    return (
                                      <ins key={idx} className="diff-ins">
                                        {tok.value}
                                      </ins>
                                    );
                                  }
                                  return <span key={idx}>{tok.value}</span>;
                                })}
                              </div>
                            ) : (
                              <div className="whitespace-pre-wrap">{clause.body}</div>
                            )}
                          </div>

                          {/* Optional Table 4-1 Fee Schedule after c4 */}
                          {clause.clauseUid === "c4" && contract.meta.feeRows && contract.meta.feeRows.length > 0 && (
                            <table className="w-full border-collapse border border-[#cfd5de] text-[12px] mt-3">
                              <thead>
                                <tr className="bg-[#f4f6f8]">
                                  <th className="border border-[#cfd5de] px-2 py-1 text-left">服务模块</th>
                                  <th className="border border-[#cfd5de] px-2 py-1 text-left">规格说明</th>
                                  <th className="border border-[#cfd5de] px-2 py-1 text-right">年度费用（元）</th>
                                </tr>
                              </thead>
                              <tbody>
                                {contract.meta.feeRows.map((row, idx) => (
                                  <tr key={idx}>
                                    <td className="border border-[#cfd5de] px-2 py-1">{row.item}</td>
                                    <td className="border border-[#cfd5de] px-2 py-1">{row.spec}</td>
                                    <td className="border border-[#cfd5de] px-2 py-1 text-right">{row.amount}</td>
                                  </tr>
                                ))}
                                {contract.meta.feeTotal && (
                                  <tr className="font-bold bg-[#f9fafb]">
                                    <td colSpan={2} className="border border-[#cfd5de] px-2 py-1">
                                      年度合计（含税）
                                    </td>
                                    <td className="border border-[#cfd5de] px-2 py-1 text-right">
                                      {contract.meta.feeTotal}
                                    </td>
                                  </tr>
                                )}
                              </tbody>
                            </table>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Last page insert clause + signature block */}
                  {isLast && (
                    <div className="mt-6">
                      {isLatestVersion && (
                        <button
                          type="button"
                          onClick={() =>
                            onInsertClause(
                              `第${version.clauses.length + 1}条 补充约定`,
                              "双方就未尽事宜另行协商并签署书面补充协议，与本协议具有同等法律效力。"
                            )
                          }
                          className="w-full py-2 border border-dashed border-[#cbd2d9] rounded-lg text-[12px] text-[#4e565f] hover:border-[#007d51] hover:text-[#007d51] flex items-center justify-center gap-1 mb-6 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>插入新条款</span>
                        </button>
                      )}

                      <div className="grid grid-cols-2 gap-8 pt-6 mt-4 border-t border-[#e5e8ec] text-[12.5px]">
                        <div className="space-y-3">
                          <div>
                            <strong>甲方（盖章）：</strong>
                            {contract.meta.partyA || "________________"}
                          </div>
                          <div>授权代表签字：________________</div>
                          <div>日期：{contract.meta.signDate || "2026 年 __ 月 __ 日"}</div>
                        </div>
                        <div className="space-y-3">
                          <div>
                            <strong>乙方（盖章）：</strong>
                            {contract.meta.partyB || contract.counterparty || "________________"}
                          </div>
                          <div>授权代表签字：________________</div>
                          <div>日期：{contract.meta.signDate || "2026 年 __ 月 __ 日"}</div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Page Footer */}
                {preferences.headerFooter && (
                  <div className="pt-3 mt-6 border-t border-[#cbd2d9] text-center text-[11px] text-[#59636e]">
                    — 第 {pageNum} 页，共 {pages.length} 页 —
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* 5. Bottom Footer (44px) */}
      <div
        className="h-11 px-3 border-t bg-white flex items-center justify-between text-[12px] shrink-0"
        style={{ borderColor: "var(--border)" }}
      >
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={changedClauseUids.length === 0}
            onClick={() => handleJumpDiff(-1)}
            className="h-7 px-2 rounded border border-[#e5e8ec] hover:bg-[#f4f6f8] disabled:opacity-40 flex items-center gap-1 cursor-pointer"
          >
            <ArrowUp className="w-3 h-3" />
            <span>上一处</span>
          </button>
          <span className="text-[#4e565f] px-1">
            {changedClauseUids.length > 0
              ? `${diffFocusIdx + 1} / ${changedClauseUids.length} 处本版变更`
              : "本版无变更"}
          </span>
          <button
            type="button"
            disabled={changedClauseUids.length === 0}
            onClick={() => handleJumpDiff(1)}
            className="h-7 px-2 rounded border border-[#e5e8ec] hover:bg-[#f4f6f8] disabled:opacity-40 flex items-center gap-1 cursor-pointer"
          >
            <span>下一处</span>
            <ArrowDown className="w-3 h-3" />
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={currentPage <= 1}
            onClick={() => {
              const p = Math.max(1, currentPage - 1);
              setCurrentPage(p);
              document.getElementById(`docx-page-${p}`)?.scrollIntoView({ behavior: "smooth" });
            }}
            className="w-6 h-6 rounded border border-[#e5e8ec] flex items-center justify-center disabled:opacity-40 cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <select
            aria-label="页码"
            value={currentPage}
            onChange={(e) => {
              const p = Number(e.target.value);
              setCurrentPage(p);
              document.getElementById(`docx-page-${p}`)?.scrollIntoView({ behavior: "smooth" });
            }}
            className="h-6 px-1.5 rounded border border-[#e5e8ec] text-[12px] bg-white"
          >
            {pages.map((_, idx) => (
              <option key={idx + 1} value={idx + 1}>
                第 {idx + 1} / {pages.length} 页
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={currentPage >= pages.length}
            onClick={() => {
              const p = Math.min(pages.length, currentPage + 1);
              setCurrentPage(p);
              document.getElementById(`docx-page-${p}`)?.scrollIntoView({ behavior: "smooth" });
            }}
            className="w-6 h-6 rounded border border-[#e5e8ec] flex items-center justify-center disabled:opacity-40 cursor-pointer"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(70, z - 10))}
            className="w-6 h-6 rounded border border-[#e5e8ec] hover:bg-[#f4f6f8] cursor-pointer"
          >
            −
          </button>
          <span className="w-10 text-center text-[#4e565f]">{zoom}%</span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(150, z + 10))}
            className="w-6 h-6 rounded border border-[#e5e8ec] hover:bg-[#f4f6f8] cursor-pointer"
          >
            +
          </button>
        </div>
      </div>

      {/* 6. Expanded Mode Draggable Floating AI Bar */}
      {expanded && (
        <div
          ref={floatRef}
          className="absolute z-30 w-[min(540px,calc(100%-32px))]"
          style={
            floatPos
              ? { left: floatPos.x, top: floatPos.y }
              : { left: "50%", bottom: 60, transform: "translateX(-50%)" }
          }
        >
          {floatingReply && (
            <div
              className="mb-2 p-3 rounded-2xl border border-[#e5e8ec] bg-white/95 backdrop-blur-md text-[12.5px]"
              style={{ boxShadow: "var(--shadow-lg)" }}
            >
              <div className="flex items-center justify-between mb-1.5">
                <span className="font-semibold text-[#007d51]">EchoAI · 实时修订反馈</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onRestoreToSplit}
                    className="text-[11.5px] text-[#007d51] hover:underline cursor-pointer"
                  >
                    回到分栏会话 ↗
                  </button>
                  <button
                    type="button"
                    onClick={onClearFloatingReply}
                    className="text-[#6b7280] hover:text-[#131a22] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <div className="max-h-36 overflow-y-auto whitespace-pre-wrap text-[#131a22] leading-relaxed">
                {floatingReply}
              </div>
            </div>
          )}

          <div
            className="flex items-center gap-2 px-3 py-2 rounded-full border border-[#dce2e8] bg-white/95 backdrop-blur-md"
            style={{ boxShadow: "var(--shadow-lg)" }}
          >
            <div
              onPointerDown={onFloatPointerDown}
              onPointerMove={onFloatPointerMove}
              onPointerUp={onFloatPointerUp}
              className="p-1 cursor-grab active:cursor-grabbing text-[#9ca3af] hover:text-[#4e565f]"
              title="拖拽移动悬浮 AI 输入框"
            >
              <GripVertical className="w-4 h-4" />
            </div>
            <input
              type="text"
              value={floatInput}
              onChange={(e) => setFloatInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  handleFloatSend();
                }
              }}
              placeholder="输入修订指令，如：把第 14 条争议解决改成向甲方住所地法院起诉"
              className="flex-1 bg-transparent text-[13px] focus:outline-none text-[#131a22]"
            />
            <button
              type="button"
              disabled={busyAi || !floatInput.trim()}
              onClick={handleFloatSend}
              className="w-8 h-8 rounded-full flex items-center justify-center text-white disabled:opacity-40 cursor-pointer shrink-0"
              style={{ background: "var(--primary)", boxShadow: "var(--shadow-brand)" }}
              aria-label="发送修订指令"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* 7. Full-Height Slide-Over Audit Drawer */}
      {auditOpen && (
        <>
          <div
            onClick={() => setAuditOpen(false)}
            className="absolute inset-0 top-12 z-20"
            style={{ background: "rgba(15, 23, 42, 0.14)" }}
          />
          <div
            className="absolute top-12 right-0 bottom-0 w-[min(340px,88%)] bg-white border-l z-30 flex flex-col"
            style={{ borderColor: "var(--border)", boxShadow: "var(--shadow-lg)" }}
          >
            <div className="px-4 py-3 border-b flex items-center justify-between" style={{ borderColor: "var(--border)" }}>
              <div>
                <div className="text-[14px] font-semibold text-[#131a22]">修订与审计记录</div>
                <div className="text-[11.5px] text-[#6b7280]">
                  最新 {contract.currentVersionLabel} · 共 {auditEvents.length} 条
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAuditOpen(false)}
                className="p-1 rounded-lg hover:bg-[#f4f6f8] text-[#6b7280] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-3 py-2 border-b flex items-center gap-1" style={{ borderColor: "var(--border)" }}>
              {(
                [
                  { id: "all", label: `全部 ${auditEvents.length}` },
                  { id: "edit", label: `正文修改 ${auditEvents.filter((e) => e.kind === "edit").length}` },
                  { id: "audit", label: `确认与导出 ${auditEvents.filter((e) => e.kind === "audit").length}` },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setAuditTab(t.id)}
                  className={`px-2 py-1 rounded-md text-[11.5px] font-medium cursor-pointer ${
                    auditTab === t.id
                      ? "bg-[#e8f5ef] text-[#007d51]"
                      : "text-[#4e565f] hover:bg-[#f4f6f8]"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {filteredAudit.slice(0, auditLimit).map((ev) => (
                <div
                  key={ev.id}
                  onClick={() => ev.clauseUid && handleJumpToClause(ev.clauseUid)}
                  className={`p-2.5 rounded-xl border border-[#eef0f3] text-[12px] ${
                    ev.clauseUid ? "hover:border-[#007d51]/40 hover:bg-[#f3f9f6]/60 cursor-pointer" : ""
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{
                          background:
                            ev.actorType === "user"
                              ? "var(--primary)"
                              : ev.actorType === "ai"
                                ? "var(--info)"
                                : "var(--text-3)",
                        }}
                      />
                      <span className="font-semibold text-[#131a22] truncate">{ev.actor}</span>
                    </div>
                    {ev.versionLabel ? (
                      <span className="px-1.5 py-0.2 rounded bg-[#e8f5ef] text-[#007d51] text-[10.5px] font-medium shrink-0">
                        {ev.versionLabel}
                      </span>
                    ) : (
                      <span className="px-1.5 py-0.2 rounded bg-[#f4f6f8] text-[#6b7280] text-[10.5px] shrink-0">
                        审计留痕
                      </span>
                    )}
                  </div>
                  <div className="text-[#4e565f] leading-snug">{ev.detail}</div>
                  <div className="mt-1 flex items-center justify-between text-[10.5px] text-[#9ca3af]">
                    <span>{new Date(ev.createdAt).toLocaleString("zh-CN", { hour12: false })}</span>
                    {ev.clauseUid && <span className="text-[#007d51]">点击定位条款 →</span>}
                  </div>
                </div>
              ))}

              {filteredAudit.length > auditLimit && (
                <button
                  type="button"
                  onClick={() => setAuditLimit((n) => n + 20)}
                  className="w-full py-1.5 rounded-lg border border-[#e5e8ec] text-[12px] text-[#4e565f] hover:bg-[#f4f6f8] cursor-pointer"
                >
                  加载更早记录
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </aside>
  );
}
