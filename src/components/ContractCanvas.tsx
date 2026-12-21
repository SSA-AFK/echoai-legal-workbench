"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  AlignCenter,
  AlignJustify,
  AlignLeft,
  ArrowUp,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Download,
  Edit3,
  Eraser,
  FileText,
  GripVertical,
  IndentDecrease,
  IndentIncrease,
  List,
  ListOrdered,
  Maximize2,
  Minimize2,
  Redo2,
  ShieldAlert,
  Sparkles,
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
const RULER_TICKS = [0, 2, 4, 6, 8, 10, 12, 14, 16];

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
  const [isDraggingFloat, setIsDraggingFloat] = useState(false);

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

  // Reset floating bar position when leaving expanded mode
  useEffect(() => {
    if (!expanded) {
      setFloatPos(null);
      setIsDraggingFloat(false);
    }
  }, [expanded]);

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
    setIsDraggingFloat(true);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const onFloatPointerMove = (e: React.PointerEvent) => {
    if (!dragStateRef.current || !canvasInnerRef.current || !floatRef.current) return;
    const cw = canvasInnerRef.current.clientWidth;
    const ch = canvasInnerRef.current.clientHeight;
    const bw = floatRef.current.offsetWidth;
    const bh = floatRef.current.offsetHeight;
    const nx = Math.min(
      Math.max(12, dragStateRef.current.origX + (e.clientX - dragStateRef.current.startX)),
      cw - bw - 12
    );
    const ny = Math.min(
      Math.max(56, dragStateRef.current.origY + (e.clientY - dragStateRef.current.startY)),
      ch - bh - 52
    );
    setFloatPos({ x: nx, y: ny });
  };

  const onFloatPointerUp = () => {
    dragStateRef.current = null;
    setIsDraggingFloat(false);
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

  const partyAName =
    contract.meta.partyA || (contract.stance === "甲方" ? preferences.company : contract.counterparty || "待补充甲方");
  const partyBName =
    contract.meta.partyB || (contract.stance === "乙方" ? preferences.company : contract.counterparty || "待补充乙方");

  return (
    <aside
      ref={canvasInnerRef}
      className="relative flex flex-col h-full bg-[#f4f6f8] min-w-0 select-text overflow-hidden"
    >
      {/* 1. Tab Bar (48px，对齐 ToB.html .cv-tabbar) */}
      <div
        className="h-12 px-3 flex items-center justify-between gap-2 border-b shrink-0 bg-white"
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
            {expanded ? <Minimize2 className="w-[14px] h-[14px]" strokeWidth={1.8} /> : <Maximize2 className="w-[14px] h-[14px]" strokeWidth={1.8} />}
          </button>

          {/* Export Dropdown */}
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
                    onExport("docx-redline");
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
                    onExport("docx-clean");
                  }}
                  className="w-full px-2.5 py-2 rounded-[6px] text-left text-[13px] text-[#4e565f] hover:bg-[#ebeff2] hover:text-[#131a22] flex items-center justify-between transition cursor-pointer"
                >
                  <span>导出洁净定稿（Word .docx）</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExportOpen(false);
                    onExport("pdf-report");
                  }}
                  className="w-full px-2.5 py-2 rounded-[6px] text-left text-[13px] text-[#4e565f] hover:bg-[#ebeff2] hover:text-[#131a22] flex items-center justify-between transition cursor-pointer"
                >
                  <span>导出风险审查报告（PDF/打印）</span>
                </button>
                <div className="mx-1.5 my-1 border-t border-[#e5e8ec]" />
                <div className="px-2.5 py-1 text-[11px] text-[#9ca3af]">
                  导出仅记审计留痕，不膨胀版本号
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onRequestFinalize}
            className="h-8 px-3 rounded-[6px] text-[13px] font-medium text-[#f9fafc] bg-[#007d51] hover:bg-[#009d82] active:scale-[0.97] inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
          >
            {contract.submitted && <CheckCircle2 className="w-[14px] h-[14px]" />}
            <span>{contract.submitted ? "已锁定定稿" : "结束修订并确认"}</span>
          </button>
        </div>
      </div>

      {/* 2. Secondary Toolbar (.cv-toolbar) */}
      <div
        className="min-h-[42px] px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 border-b shrink-0 bg-white"
        style={{ borderColor: "var(--border)" }}
      >
        <div className="flex items-center gap-2">
          <div className="inline-flex items-center p-[2px] rounded-[6px] bg-[#ebeff2] border border-[#e5e8ec] gap-[2px]">
            <button
              type="button"
              onClick={() => {
                if (editMode) setEditMode(false);
                setViewMode("diff");
              }}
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
              onClick={() => setViewMode("clean")}
              className={`h-6 px-2.5 rounded-[4px] text-[12px] font-medium transition cursor-pointer ${
                viewMode === "clean"
                  ? "bg-white text-[#131a22] shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
                  : "text-[#4e565f] hover:text-[#131a22]"
              }`}
            >
              合同原文
            </button>
          </div>

          <button
            type="button"
            disabled={busyReview}
            onClick={onRunPlaybookReview}
            className="h-7 px-2.5 rounded-[6px] border border-[#007d51]/30 bg-[#f3f9f6] text-[#007d51] text-[12px] font-medium inline-flex items-center gap-1 hover:bg-[#d2ecdd]/60 disabled:opacity-50 transition cursor-pointer"
          >
            <Sparkles className="w-[13px] h-[13px]" />
            <span>{busyReview ? "审查中..." : "Playbook 审查"}</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={handleToggleEdit}
            aria-pressed={editMode}
            className={`h-7 px-[9px] rounded-[6px] border text-[12px] font-medium inline-flex items-center gap-[5px] transition cursor-pointer ${
              editMode
                ? "bg-[#007d51] border-[#007d51] text-white hover:bg-[#009d82] hover:border-[#009d82]"
                : "border-[#e5e8ec] bg-white text-[#4e565f] hover:border-[#007d51] hover:text-[#007d51] hover:bg-[#f3f9f6]"
            }`}
            title="直接在合同正文上手动编辑条款"
          >
            {editMode ? <Check className="w-[13px] h-[13px]" strokeWidth={2} /> : <Edit3 className="w-[13px] h-[13px]" strokeWidth={1.8} />}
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
            onClick={() => setAuditOpen((v) => !v)}
            aria-expanded={auditOpen}
            className={`h-7 px-[9px] rounded-[6px] border text-[12px] inline-flex items-center gap-[5px] transition cursor-pointer ${
              auditOpen
                ? "bg-[#f3f9f6] border-[#007d51] text-[#007d51] font-medium"
                : "border-[#e5e8ec] bg-white text-[#4e565f] hover:border-[#007d51] hover:text-[#007d51] hover:bg-[#f3f9f6]"
            }`}
          >
            <Clock className="w-[13px] h-[13px]" strokeWidth={1.8} />
            <span>修订记录 ({auditEvents.length})</span>
          </button>
        </div>
      </div>

      {/* 3. Status Bar OR Formatting Toolbar (.cv-status-bar) */}
      <div
        className="px-3 py-1.5 flex items-center justify-between gap-2 border-b text-[12px] text-[#4e565f] shrink-0 bg-[#fafafa]"
        style={{ borderColor: "var(--border)" }}
      >
        {editMode ? (
          <div className="inline-flex flex-wrap items-center gap-[2px] py-[2px]" role="toolbar" aria-label="合同文本格式">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execFmt("undo")}
              className="w-[26px] h-[26px] rounded-[5px] text-[#374151] hover:bg-[#ebeff2] hover:text-[#111827] inline-flex items-center justify-center cursor-pointer"
              title="撤销 (Ctrl+Z)"
            >
              <Undo2 className="w-[14px] h-[14px]" strokeWidth={1.75} />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execFmt("redo")}
              className="w-[26px] h-[26px] rounded-[5px] text-[#374151] hover:bg-[#ebeff2] hover:text-[#111827] inline-flex items-center justify-center cursor-pointer"
              title="重做 (Ctrl+Y)"
            >
              <Redo2 className="w-[14px] h-[14px]" strokeWidth={1.75} />
            </button>
            <span className="w-px h-[14px] bg-[#dfe3e9] mx-[5px]" />
            <select
              value={customFont}
              onChange={(e) => setCustomFont(e.target.value)}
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
              onChange={(e) => setCustomSize(e.target.value)}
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
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => execFmt("bold")} className="min-w-[26px] h-[26px] px-1.5 rounded-[5px] text-[13px] font-serif text-[#374151] hover:bg-[#ebeff2] cursor-pointer" title="加粗 (Ctrl+B)"><b>B</b></button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => execFmt("italic")} className="min-w-[26px] h-[26px] px-1.5 rounded-[5px] text-[13px] font-serif text-[#374151] hover:bg-[#ebeff2] cursor-pointer" title="斜体 (Ctrl+I)"><i>I</i></button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => execFmt("underline")} className="min-w-[26px] h-[26px] px-1.5 rounded-[5px] text-[13px] font-serif text-[#374151] hover:bg-[#ebeff2] cursor-pointer" title="下划线 (Ctrl+U)"><u>U</u></button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => execFmt("strikeThrough")} className="min-w-[26px] h-[26px] px-1.5 rounded-[5px] text-[13px] font-serif text-[#374151] hover:bg-[#ebeff2] cursor-pointer" title="删除线"><s>S</s></button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => execFmt("removeFormat")} className="w-[26px] h-[26px] rounded-[5px] text-[#374151] hover:bg-[#ebeff2] inline-flex items-center justify-center cursor-pointer" title="清除格式">
              <Eraser className="w-[14px] h-[14px]" strokeWidth={1.75} />
            </button>
            <span className="w-px h-[14px] bg-[#dfe3e9] mx-[5px]" />
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => execFmt("justifyLeft")} className="w-[26px] h-[26px] rounded-[5px] text-[#374151] hover:bg-[#ebeff2] inline-flex items-center justify-center cursor-pointer" title="左对齐"><AlignLeft className="w-[14px] h-[14px]" strokeWidth={1.75} /></button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => execFmt("justifyCenter")} className="w-[26px] h-[26px] rounded-[5px] text-[#374151] hover:bg-[#ebeff2] inline-flex items-center justify-center cursor-pointer" title="居中对齐"><AlignCenter className="w-[14px] h-[14px]" strokeWidth={1.75} /></button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => execFmt("justifyFull")} className="w-[26px] h-[26px] rounded-[5px] text-[#374151] hover:bg-[#ebeff2] inline-flex items-center justify-center cursor-pointer" title="两端对齐"><AlignJustify className="w-[14px] h-[14px]" strokeWidth={1.75} /></button>
            <span className="w-px h-[14px] bg-[#dfe3e9] mx-[5px]" />
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => execFmt("insertUnorderedList")} className="w-[26px] h-[26px] rounded-[5px] text-[#374151] hover:bg-[#ebeff2] inline-flex items-center justify-center cursor-pointer" title="项目符号列表"><List className="w-[14px] h-[14px]" strokeWidth={1.75} /></button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => execFmt("insertOrderedList")} className="w-[26px] h-[26px] rounded-[5px] text-[#374151] hover:bg-[#ebeff2] inline-flex items-center justify-center cursor-pointer" title="编号列表"><ListOrdered className="w-[14px] h-[14px]" strokeWidth={1.75} /></button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => execFmt("outdent")} className="w-[26px] h-[26px] rounded-[5px] text-[#374151] hover:bg-[#ebeff2] inline-flex items-center justify-center cursor-pointer" title="减少缩进"><IndentDecrease className="w-[14px] h-[14px]" strokeWidth={1.75} /></button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => execFmt("indent")} className="w-[26px] h-[26px] rounded-[5px] text-[#374151] hover:bg-[#ebeff2] inline-flex items-center justify-center cursor-pointer" title="增加缩进"><IndentIncrease className="w-[14px] h-[14px]" strokeWidth={1.75} /></button>
          </div>
        ) : (
          <span className="inline-flex items-center gap-2.5 text-[12px] text-[#4e565f]">
            {prevVersionLabel ? (
              <>
                <span>与上一版本（{prevVersionLabel}）对比：</span>
                <span className="text-[#b91c1c] bg-[#d03739]/[0.11] px-[5px] rounded-[3px] line-through">
                  删除内容
                </span>
                <span className="text-[#007d51] bg-[#007d51]/[0.12] px-[5px] rounded-[3px]">
                  新增内容
                </span>
              </>
            ) : (
              <span>初稿版本 {version.versionLabel}（无更早版本可对比）</span>
            )}
          </span>
        )}
        <span className="text-[#4e565f] shrink-0 tabular-nums">
          已修订 <strong className="text-[#131a22]">{changedClauseUids.length}</strong> 处 · {version.versionLabel}
        </span>
      </div>

      {/* Historical version banner (.cr-ver-banner) */}
      {!isLatestVersion && (
        <div className="px-3 py-[7px] bg-[#f3f9f6] border-b border-[#007d51]/[0.18] flex items-center justify-between gap-2 text-[12px] text-[#007d51] shrink-0">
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
              className={`w-3.5 h-3.5 text-[#6b7280] transition-transform duration-[160ms] ${findingsOpen ? "rotate-180" : ""}`}
            />
          </button>

          {findingsOpen && (
            <div className="px-3 pb-2 max-h-44 overflow-y-auto space-y-1.5">
              {findings
                .filter((f) => f.riskLevel !== "ok")
                .map((f) => (
                  <div
                    key={f.id}
                    className="p-2 rounded-[10px] bg-white border border-[#e5e8ec] flex flex-col gap-1 text-[12px]"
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
                            className="px-2 py-0.5 rounded-[6px] text-[11px] font-medium text-white bg-[#007d51] hover:bg-[#009d82] cursor-pointer"
                          >
                            采纳改写
                          </button>
                          <button
                            type="button"
                            onClick={() => onDecideFinding(f.id, "ignored", false)}
                            className="px-2 py-0.5 rounded-[6px] text-[11px] border border-[#e5e8ec] text-[#4e565f] hover:bg-[#f4f6f8] cursor-pointer"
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

      {/* 4. Word Ruler + A4 Paginated Paper (.cv-paper-wrap) */}
      <div className="flex-1 overflow-auto docx-paper-bg relative px-5 pb-9 flex flex-col items-center gap-[22px]">
        {/* Sticky Word Ruler (.docx-ruler-bar) */}
        <div
          className="sticky top-0 z-[8] w-[calc(100%+40px)] -mx-5 mb-[2px] h-[22px] shrink-0 flex items-center justify-center border-b select-none pointer-events-none"
          style={{ background: "#f4f5f7", borderColor: "#d4d8df" }}
          aria-hidden="true"
        >
          <div
            className="docx-ruler-inner w-full max-w-[650px] h-[14px] relative flex items-end justify-between px-[58px] text-[9px] text-[#7b8492] leading-none border border-[#d0d5dd]"
            style={{
              background:
                "linear-gradient(90deg, #e3e6eb 0 56px, #ffffff 56px calc(100% - 56px), #e3e6eb calc(100% - 56px) 100%)",
            }}
          >
            {RULER_TICKS.map((n) => (
              <span key={n}>{n}</span>
            ))}
          </div>
        </div>

        {/* Paginated A4 Pages */}
        <div
          className="w-full flex flex-col items-center gap-[22px]"
          style={{
            zoom: zoom / 100,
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
                className={`docx-page flex flex-col justify-between ${
                  currentPage === pageNum ? "border-[#bfc8d4]" : ""
                }`}
                style={{
                  fontFamily: customFont || undefined,
                  fontSize: customSize || undefined,
                }}
              >
                <div className="flex-1 text-justify">
                  {/* Page Header (.docx-header) */}
                  {preferences.headerFooter && (
                    <div className="flex items-baseline justify-between gap-3 pb-1.5 mb-5 border-b border-[#8c959f] text-[10.5px] text-[#59636e] tracking-[0.02em]">
                      <span>{contract.title}</span>
                      <span>合同编号：{contract.meta.code || contract.id.toUpperCase()}</span>
                    </div>
                  )}

                  {/* First Page Formal Word Title + Wireframe Parties Table + Preamble */}
                  {isFirst && (
                    <div>
                      <div className="flex justify-end items-baseline gap-1 text-[0.9em] text-[#222] mb-3.5">
                        <span>合同编号：</span>
                        <span className="min-w-[120px] inline-block border-b border-[#333] px-1.5 pb-[1px] text-center font-serif">
                          {contract.meta.code || contract.id.toUpperCase()}
                        </span>
                      </div>
                      <h1 className="text-[1.52em] font-bold text-[#000000] text-center tracking-[0.1em] mt-1 mb-[22px] leading-[1.45]">
                        {contract.title}
                      </h1>
                      <table className="docx-parties-table">
                        <tbody>
                          <tr>
                            <td className="lbl">甲方（客户）</td>
                            <td className="val">{partyAName}</td>
                            <td className="lbl">乙方（服务商）</td>
                            <td className="val">{partyBName}</td>
                          </tr>
                          <tr>
                            <td className="lbl">统一社会信用代码</td>
                            <td className="val">{contract.meta.partyACode || "91310000MA1FL88X20"}</td>
                            <td className="lbl">统一社会信用代码</td>
                            <td className="val">{contract.meta.partyBCode || "91110108MA019K6P8R"}</td>
                          </tr>
                          <tr>
                            <td className="lbl">注册地址</td>
                            <td className="val">{contract.meta.partyAAddr || "上海市浦东新区张江高科技园区"}</td>
                            <td className="lbl">注册地址</td>
                            <td className="val">{contract.meta.partyBAddr || "北京市海淀区中关村软件园"}</td>
                          </tr>
                          <tr>
                            <td className="lbl">法定代表人/代表</td>
                            <td className="val">{contract.meta.partyARep || "陈明远"}</td>
                            <td className="lbl">法定代表人/代表</td>
                            <td className="val">{contract.meta.partyBRep || "林志诚"}</td>
                          </tr>
                          <tr>
                            <td className="lbl">签订地点</td>
                            <td className="val">上海市浦东新区</td>
                            <td className="lbl">签订日期</td>
                            <td className="val">{contract.meta.signDate || "2026年12月"}</td>
                          </tr>
                        </tbody>
                      </table>
                      <p className="text-[1em] leading-[1.92] text-[#111] mb-3.5 indent-[2em]">
                        {contract.meta.preamble ||
                          "鉴于甲方拟采购相关企业服务，乙方具备相应专业资质与履约能力，双方本着平等互利、诚实信用的原则，依据《中华人民共和国民法典》及相关法律法规，经友好协商，达成如下协议条款以资共同遵守："}
                      </p>
                    </div>
                  )}

                  {/* Clauses (.docx-body .cr-clause) */}
                  <div>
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
                            <h4 className="text-[1.03em] font-bold text-[#000000] mt-2 mb-1 flex items-baseline justify-between gap-2 leading-[1.6]">
                              <span>
                                {clause.clauseNumber}{" "}
                                {clause.title !== clause.clauseNumber ? clause.title : ""}
                              </span>
                              {viewMode === "diff" && hasDiff && (
                                <span
                                  className="text-[10.5px] font-normal text-[#8a94a0] whitespace-nowrap shrink-0 select-none"
                                  style={{ fontFamily: "var(--font-sans)" }}
                                >
                                  {version.versionLabel} · {version.actor}
                                </span>
                              )}
                            </h4>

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
                                className="w-full p-2 rounded-[2px] border border-[#007d51]/30 bg-[#007d51]/[0.025] text-[#111111] leading-[1.92] focus:outline-none focus:ring-1 focus:ring-[#007d51]/40"
                              />
                            ) : viewMode === "diff" && diffInfo && diffInfo.hasChanges ? (
                              <div
                                onClick={() => {
                                  if (isLatestVersion) {
                                    setViewMode("clean");
                                    setEditMode(true);
                                  }
                                }}
                                title={isLatestVersion ? "点击即可直接编辑本条款" : undefined}
                                className="whitespace-pre-wrap indent-[2em] leading-[1.92] text-[#111111] cursor-text hover:bg-[#0f172a]/[0.018] transition-colors"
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
                              <div className="whitespace-pre-wrap indent-[2em] leading-[1.92] text-[#111111]">
                                {clause.body}
                              </div>
                            )}
                          </div>

                          {/* Optional Table 4-1 Fee Schedule (.docx-data-table) */}
                          {clause.clauseUid === "c4" && contract.meta.feeRows && contract.meta.feeRows.length > 0 && (
                            <div className="my-2">
                              <div className="text-[0.94em] font-bold text-center text-[#000] mb-1">
                                {contract.meta.feeTableTitle || "服务费用明细表"}
                              </div>
                              <table className="docx-data-table">
                                <thead>
                                  <tr>
                                    <th>服务模块</th>
                                    <th>规格说明</th>
                                    <th>年度费用（元）</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {contract.meta.feeRows.map((row, idx) => (
                                    <tr key={idx}>
                                      <td>{row.item}</td>
                                      <td>{row.spec}</td>
                                      <td className="num">{row.amount}</td>
                                    </tr>
                                  ))}
                                  {contract.meta.feeTotal && (
                                    <tr className="font-bold bg-[#fafafa]">
                                      <td colSpan={2}>年度合计（含税）</td>
                                      <td className="num">{contract.meta.feeTotal}</td>
                                    </tr>
                                  )}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Last page insert clause + signature block (.docx-sign-block) */}
                  {isLast && (
                    <div className="mt-4">
                      {isLatestVersion && (
                        <div className="mt-2.5 flex justify-center">
                          <button
                            type="button"
                            onClick={() =>
                              onInsertClause(
                                `第${version.clauses.length + 1}条 补充约定`,
                                "双方就未尽事宜另行协商并签署书面补充协议，与本协议具有同等法律效力。"
                              )
                            }
                            className="text-[11.5px] text-[#9ca3af] px-3 py-1 border border-dashed border-[#cbd5e1] rounded-[4px] hover:text-[#007d51] hover:border-[#007d51] hover:bg-[#f3f9f6] transition cursor-pointer"
                            style={{ fontFamily: "var(--font-sans)" }}
                          >
                            + 插入新条款
                          </button>
                        </div>
                      )}

                      {contract.meta.attachments && contract.meta.attachments.length > 0 && (
                        <div className="mt-4 pt-2.5 border-t border-dashed border-[#cbd2d9]">
                          <div className="font-bold text-[#000] mb-1">本协议附件（与本协议具有同等法律效力）：</div>
                          <ol className="m-0 pl-[2em] list-decimal leading-[1.9] text-[#111]">
                            {contract.meta.attachments.map((att, ai) => (
                              <li key={ai}>{att}</li>
                            ))}
                          </ol>
                        </div>
                      )}

                      <div className="mt-6 text-[0.98em] text-[#111]">
                        <div className="text-center text-[#333] my-3 mb-7 text-[0.95em]">
                          （以下无正文，为本协议签署页）
                        </div>
                        <div className="grid grid-cols-2 gap-x-8 gap-y-6">
                          <div className="leading-[2.25]">
                            <div>
                              <b className="font-bold text-[#000]">甲方（公章）：</b>
                              {partyAName}
                            </div>
                            <div>
                              <b className="font-bold text-[#000]">授权代表（签字）：</b>
                              <span className="inline-block min-w-[96px] border-b border-[#222] px-1 leading-[1.3]">
                                &nbsp;
                              </span>
                            </div>
                            <div>
                              <b className="font-bold text-[#000]">签署日期：</b>
                              {contract.meta.signDate || "2026 年 __ 月 __ 日"}
                            </div>
                          </div>
                          <div className="leading-[2.25]">
                            <div>
                              <b className="font-bold text-[#000]">乙方（公章）：</b>
                              {partyBName}
                            </div>
                            <div>
                              <b className="font-bold text-[#000]">授权代表（签字）：</b>
                              <span className="inline-block min-w-[96px] border-b border-[#222] px-1 leading-[1.3]">
                                &nbsp;
                              </span>
                            </div>
                            <div>
                              <b className="font-bold text-[#000]">签署日期：</b>
                              {contract.meta.signDate || "2026 年 __ 月 __ 日"}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Page Footer (.docx-footer) */}
                {preferences.headerFooter && (
                  <div className="mt-6 pt-2 border-t border-[#cbd2d9] flex items-center justify-center text-[10.5px] text-[#59636e] tabular-nums tracking-[0.04em]">
                    第 {pageNum} 页 / 共 {pages.length} 页
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* 5. Bottom Footer (44px，对齐 ToB.html .cv-foot) */}
      <footer
        className="h-11 px-3 border-t bg-white flex items-center justify-between gap-2 text-[12px] text-[#4e565f] tabular-nums shrink-0"
        style={{ borderColor: "var(--border)" }}
        aria-label="文档分页与修改定位"
      >
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={changedClauseUids.length === 0}
            onClick={() => handleJumpDiff(-1)}
            className="h-7 px-2 rounded-[6px] border border-[#007d51]/35 bg-[#f3f9f6] text-[#007d51] font-medium hover:bg-[#007d51] hover:text-white hover:border-[#007d51] disabled:opacity-40 disabled:cursor-default disabled:hover:bg-[#f3f9f6] disabled:hover:text-[#007d51] transition cursor-pointer whitespace-nowrap"
          >
            ↑ 上一处
          </button>
          <span
            className={`px-1 font-medium whitespace-nowrap ${
              changedClauseUids.length > 0 ? "text-[#007d51]" : "text-[#9ca3af] font-normal"
            }`}
          >
            {changedClauseUids.length > 0
              ? `${diffFocusIdx + 1} / ${changedClauseUids.length} 处修改`
              : "0 处修改"}
          </span>
          <button
            type="button"
            disabled={changedClauseUids.length === 0}
            onClick={() => handleJumpDiff(1)}
            className="h-7 px-2 rounded-[6px] border border-[#007d51]/35 bg-[#f3f9f6] text-[#007d51] font-medium hover:bg-[#007d51] hover:text-white hover:border-[#007d51] disabled:opacity-40 disabled:cursor-default disabled:hover:bg-[#f3f9f6] disabled:hover:text-[#007d51] transition cursor-pointer whitespace-nowrap"
          >
            下一处 ↓
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={currentPage <= 1}
            onClick={() => {
              const p = Math.max(1, currentPage - 1);
              setCurrentPage(p);
              document.getElementById(`docx-page-${p}`)?.scrollIntoView({ behavior: "smooth" });
            }}
            className="w-7 h-7 rounded-[6px] border border-[#e5e8ec] bg-white text-[#131a22] hover:border-[#007d51] hover:text-[#007d51] hover:bg-[#f3f9f6] disabled:opacity-40 disabled:cursor-default inline-flex items-center justify-center transition cursor-pointer"
            aria-label="上一页"
          >
            ‹
          </button>
          <select
            aria-label="切换页码"
            value={currentPage}
            onChange={(e) => {
              const p = Number(e.target.value);
              setCurrentPage(p);
              document.getElementById(`docx-page-${p}`)?.scrollIntoView({ behavior: "smooth" });
            }}
            className="h-7 px-1.5 rounded-[6px] border border-[#e5e8ec] text-[12px] text-[#131a22] bg-white cursor-pointer"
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
            className="w-7 h-7 rounded-[6px] border border-[#e5e8ec] bg-white text-[#131a22] hover:border-[#007d51] hover:text-[#007d51] hover:bg-[#f3f9f6] disabled:opacity-40 disabled:cursor-default inline-flex items-center justify-center transition cursor-pointer"
            aria-label="下一页"
          >
            ›
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(70, z - 10))}
            className="w-7 h-7 rounded-[6px] border border-[#e5e8ec] bg-white text-[#131a22] hover:border-[#007d51] hover:text-[#007d51] hover:bg-[#f3f9f6] inline-flex items-center justify-center transition cursor-pointer"
            aria-label="缩小"
          >
            −
          </button>
          <span className="min-w-[36px] text-center text-[#4e565f]">{zoom}%</span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(150, z + 10))}
            className="w-7 h-7 rounded-[6px] border border-[#e5e8ec] bg-white text-[#131a22] hover:border-[#007d51] hover:text-[#007d51] hover:bg-[#f3f9f6] inline-flex items-center justify-center transition cursor-pointer"
            aria-label="放大"
          >
            +
          </button>
        </div>
      </footer>

      {/* 6. Expanded Mode Draggable Floating AI Bar (.cv-float-ai) */}
      {expanded && (
        <div
          ref={floatRef}
          className={`absolute z-[13] w-[min(540px,calc(100%-40px))] flex flex-col gap-2 ${
            !floatPos && !isDraggingFloat ? "animate-float-in" : ""
          }`}
          style={
            floatPos
              ? { left: floatPos.x, top: floatPos.y }
              : { left: "50%", bottom: 60, transform: "translateX(-50%)" }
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
                    onClick={onClearFloatingReply}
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
                  handleFloatSend();
                }
              }}
              placeholder="让 EchoAI 修订合同，例如：把第 14 条争议解决改成甲方住所地法院…"
              className="flex-1 min-w-0 bg-transparent text-[13.5px] leading-[1.5] text-[#131a22] placeholder:text-[#9ca3af] py-1 px-0.5 focus:outline-none"
            />
            <button
              type="button"
              disabled={busyAi || !floatInput.trim()}
              onClick={handleFloatSend}
              className="w-[30px] h-[30px] rounded-full inline-flex items-center justify-center shrink-0 transition cursor-pointer disabled:bg-[#e8ebef] disabled:text-[#9ca3af] disabled:cursor-default bg-[#007d51] text-white hover:bg-[#009d82]"
              aria-label="发送修订指令"
            >
              <ArrowUp className="w-[15px] h-[15px]" strokeWidth={2.2} />
            </button>
          </div>
        </div>
      )}

      {/* 7. Full-Height Slide-Over Audit Drawer（常驻 DOM + transform 平滑滑入） */}
      <div
        onClick={() => setAuditOpen(false)}
        className={`cr-log-scrim ${auditOpen ? "open" : ""}`}
      />
      <div
        className={`cr-log-panel ${auditOpen ? "open" : ""}`}
        aria-hidden={!auditOpen}
        aria-label="修订与审计记录"
      >
        <div
          className="px-4 py-3 border-b flex items-center justify-between gap-2 shrink-0"
          style={{ borderColor: "var(--border)" }}
        >
          <div className="text-[13.5px] font-semibold text-[#131a22]">
            修订与审计记录
            <small className="font-normal text-[#9ca3af] text-[12px] ml-1.5">
              {contract.currentVersionLabel} · {auditEvents.length} 条
            </small>
          </div>
          <button
            type="button"
            onClick={() => setAuditOpen(false)}
            className="w-[22px] h-[22px] rounded-[6px] text-[#9ca3af] hover:bg-[#ebeff2] hover:text-[#131a22] inline-flex items-center justify-center cursor-pointer"
            aria-label="收起记录"
          >
            <X className="w-[14px] h-[14px]" />
          </button>
        </div>

        <div
          className="px-3 py-2 border-b flex items-center gap-1 shrink-0 bg-[#fafafa]"
          style={{ borderColor: "var(--side-line)" }}
        >
          {(
            [
              { id: "all", label: `全部` },
              { id: "edit", label: `正文修改` },
              { id: "audit", label: `确认与导出` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setAuditTab(t.id)}
              className={`h-[26px] px-[9px] rounded-full text-[12px] border transition cursor-pointer ${
                auditTab === t.id
                  ? "bg-white border-[#e5e8ec] text-[#131a22] font-medium"
                  : "border-transparent text-[#4e565f] hover:bg-[#ebeff2] hover:text-[#131a22]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-3">
          <ul className="flex flex-col gap-2.5 list-none m-0 p-0">
            {filteredAudit.slice(0, auditLimit).map((ev) => (
              <li
                key={ev.id}
                onClick={() => ev.clauseUid && handleJumpToClause(ev.clauseUid)}
                className={`flex items-start gap-[9px] px-2.5 py-2 rounded-[10px] border border-[#f5f5f5] bg-white text-[12.5px] leading-[1.5] text-[#4e565f] transition ${
                  ev.clauseUid ? "cursor-pointer hover:border-[#007d51] hover:bg-[#f3f9f6]" : ""
                }`}
              >
                <span
                  className="w-[7px] h-[7px] rounded-full mt-[6px] shrink-0"
                  style={{
                    background:
                      ev.actorType === "user"
                        ? "var(--primary)"
                        : ev.actorType === "ai"
                          ? "var(--info)"
                          : "var(--text-3)",
                  }}
                />
                <div className="flex-1 min-w-0">
                  <div>
                    <b className="font-semibold text-[#131a22]">{ev.actor}</b>
                    {ev.versionLabel ? (
                      <span className="inline-block ml-1.5 px-[5px] rounded-[6px] bg-[#f3f9f6] text-[#007d51] text-[11px] font-medium">
                        {ev.versionLabel}
                      </span>
                    ) : (
                      <span className="inline-block ml-1.5 px-[5px] rounded-[6px] bg-[#ebeff2] text-[#4e565f] text-[11px]">
                        审计留痕
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5">{ev.detail}</div>
                  <div className="mt-1 flex items-center justify-between text-[11px] text-[#9ca3af] tabular-nums">
                    <span>{new Date(ev.createdAt).toLocaleString("zh-CN", { hour12: false })}</span>
                    {ev.clauseUid && <span className="text-[#007d51]">定位条款 →</span>}
                  </div>
                </div>
              </li>
            ))}
          </ul>

          {filteredAudit.length > auditLimit && (
            <button
              type="button"
              onClick={() => setAuditLimit((n) => n + 20)}
              className="w-full mt-2.5 h-8 rounded-[6px] border border-[#e5e8ec] bg-[#fafafa] hover:bg-[#ebeff2] text-[#4e565f] hover:text-[#131a22] text-[12px] transition cursor-pointer"
            >
              加载更早记录
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}
