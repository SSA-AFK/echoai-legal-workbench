"use client";

import React, { useMemo, useState } from "react";
import {
  Bookmark,
  BookOpen,
  Check,
  ChevronLeft,
  ClipboardCheck,
  Download,
  FileText,
  FlaskConical,
  Folder,
  Lock,
  MessageSquareText,
  Plus,
  Search,
  Shield,
  ShieldAlert,
  Sparkles,
  Trash2,
  Unlock,
  X,
} from "lucide-react";
import type {
  ContractCategory,
  ContractRecord,
  HitTestResponse,
  KbDocumentRecord,
  KbQaEntryRecord,
  PlaybookRuleRecord,
  RiskLevel,
  SavedTurnRecord,
  Stance,
} from "@/lib/types";

export interface KbLibraryItem {
  id: string;
  name: string;
  documents: KbDocumentRecord[];
}

interface ContractLedgerViewProps {
  contracts: ContractRecord[];
  onOpenContract: (contractId: string) => void;
  onOpenUpload: () => void;
}

const CAT_LABELS: Record<ContractCategory | "general", string> = {
  saas: "SaaS 协议",
  dpa: "数据合规 DPA",
  procurement: "采购框架",
  labor: "劳动与竞业",
  other: "其他合同",
  general: "通用法务",
};

export function ContractLedgerView({ contracts, onOpenContract, onOpenUpload }: ContractLedgerViewProps) {
  const [queue, setQueue] = useState<"all" | "draft" | "locked">("all");
  const [cat, setCat] = useState<string>("all");
  const [search, setSearch] = useState("");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return contracts.filter((c) => {
      if (queue === "draft" && c.submitted) return false;
      if (queue === "locked" && !c.submitted) return false;
      if (cat !== "all" && c.category !== cat) return false;
      if (q && !c.title.toLowerCase().includes(q) && !c.counterparty.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [contracts, queue, cat, search]);

  return (
    <div className="flex-1 overflow-y-auto px-6 py-8">
      <div className="max-w-[1180px] mx-auto">
        <header className="flex flex-wrap items-start justify-between gap-5 mb-4">
          <div>
            <h1 className="flex items-center gap-[9px] text-[20px] font-semibold tracking-[-0.02em] leading-7 text-[#131a22]">
              <ClipboardCheck className="w-5 h-5 text-[#007d51] shrink-0" strokeWidth={1.6} />
              <span>合同审查</span>
            </h1>
            <p className="mt-1 text-[13px] leading-5 text-[#4e565f]">
              对照企业红线规则自动初审，点击任意合同在会话助手中开启「左聊右改」实时修订。
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-[13px] text-[#4e565f] tabular-nums">
              共 {contracts.length} 份合同
            </span>
            <button
              type="button"
              onClick={onOpenUpload}
              className="h-8 px-3 rounded-[6px] bg-[#007d51] hover:bg-[#009d82] active:scale-[0.97] text-[13px] font-medium text-[#f9fafc] inline-flex items-center gap-1.5 transition cursor-pointer"
            >
              <Plus className="w-[14px] h-[14px]" strokeWidth={1.8} />
              <span>发起审查</span>
            </button>
          </div>
        </header>

        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-1 flex-wrap">
            {(
              [
                { id: "all", label: "全部", count: contracts.length, high: false },
                {
                  id: "draft",
                  label: "审查修订中",
                  count: contracts.filter((c) => !c.submitted).length,
                  high: true,
                },
                {
                  id: "locked",
                  label: "已出具意见",
                  count: contracts.filter((c) => c.submitted).length,
                  high: false,
                },
              ] as const
            ).map((p) => {
              const active = queue === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setQueue(p.id)}
                  aria-pressed={active}
                  className={`inline-flex items-center gap-1.5 min-h-[34px] px-2.5 rounded-[6px] border text-[13px] transition cursor-pointer ${
                    active
                      ? "border-[#e5e8ec] bg-white text-[#131a22] font-semibold"
                      : "border-transparent bg-transparent text-[#4e565f] hover:bg-[#ebeff2]"
                  }`}
                >
                  <span>{p.label}</span>
                  <b
                    className={`px-1.5 rounded-full text-[12px] font-medium tabular-nums ${
                      p.high ? "bg-[#d03739]/10 text-[#d03739]" : "bg-[#ebeff2] text-[#4e565f]"
                    }`}
                  >
                    {p.count}
                  </b>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <select
              value={cat}
              onChange={(e) => setCat(e.target.value)}
              className="h-[34px] px-2.5 rounded-[10px] border border-[#e5e8ec] text-[13px] bg-white text-[#131a22] focus:outline-none focus:border-[#007d51]"
            >
              <option value="all">全部类型</option>
              <option value="saas">SaaS 协议</option>
              <option value="dpa">数据合规 DPA</option>
              <option value="procurement">采购框架</option>
              <option value="labor">劳动与竞业</option>
            </select>
            <div className="relative w-[220px]">
              <Search className="w-[14px] h-[14px] text-[#9ca3af] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="搜合同名称、相对方"
                className="w-full h-[34px] pl-[30px] pr-2.5 rounded-[6px] border border-[#e5e8ec] bg-white text-[13px] text-[#131a22] placeholder:text-[#9ca3af] focus:outline-none focus:border-[#007d51] focus:ring-2 focus:ring-[#007d51]/15 transition"
              />
            </div>
          </div>
        </div>

        <div className="bg-white rounded-[10px] border border-[#e5e8ec] overflow-hidden">
          <table className="w-full text-left border-collapse text-[13px]">
            <thead>
              <tr className="h-10 bg-[#fafafa] text-[12px] text-[#4e565f]">
                <th className="py-2.5 px-3 font-medium">合同与相对方</th>
                <th className="py-2.5 px-3 font-medium w-[84px]">我方立场</th>
                <th className="py-2.5 px-3 font-medium w-[168px]">审查标准</th>
                <th className="py-2.5 px-3 font-medium w-[100px]">最新版本</th>
                <th className="py-2.5 px-3 font-medium w-[96px]">截止</th>
                <th className="py-2.5 px-3 font-medium w-[118px]">状态</th>
                <th className="py-2.5 px-3 font-medium w-[124px] text-right">操作</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => (
                <tr
                  key={c.id}
                  onClick={() => onOpenContract(c.id)}
                  className="border-t border-[#e5e8ec] hover:bg-[#f3f9f6] cursor-pointer transition-colors"
                >
                  <td className="py-[11px] px-3">
                    <div className="text-[14px] font-semibold text-[#131a22] leading-[1.45] truncate">
                      {c.title}
                    </div>
                    <div className="text-[12px] text-[#4e565f] mt-0.5 truncate">
                      {c.counterparty || "内部合同"} · {CAT_LABELS[c.category]}
                    </div>
                  </td>
                  <td className="py-[11px] px-3">
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#ebeff2] text-[#4e565f] text-[12px] font-medium">
                      {c.stance}
                    </span>
                  </td>
                  <td className="py-[11px] px-3 text-[#4e565f] text-[12.5px] truncate">{c.kbTitle}</td>
                  <td className="py-[11px] px-3">
                    <span className="inline-flex items-center px-2 py-0.5 rounded-[6px] bg-[#f3f9f6] text-[#007d51] text-[12px] font-medium tabular-nums">
                      {c.currentVersionLabel}
                    </span>
                  </td>
                  <td className="py-[11px] px-3 text-[12.5px] text-[#4e565f] tabular-nums whitespace-nowrap">
                    {c.dueLabel}
                  </td>
                  <td className="py-[11px] px-3">
                    {c.submitted ? (
                      <span className="inline-flex items-center px-[9px] py-[2px] rounded-full bg-[#f3f9f6] text-[#007d51] text-[12px] font-medium whitespace-nowrap">
                        已出具意见
                      </span>
                    ) : c.hasUnconfirmedEdits ? (
                      <span className="inline-flex items-center px-[9px] py-[2px] rounded-full bg-[#da950b]/[0.13] text-[#9a6700] text-[12px] font-medium whitespace-nowrap">
                        待确认修订
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-[9px] py-[2px] rounded-full bg-[#d03739]/10 text-[#b91c1c] text-[12px] font-medium whitespace-nowrap">
                        高风险待确认
                      </span>
                    )}
                  </td>
                  <td className="py-[11px] px-3 text-right">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenContract(c.id);
                      }}
                      className="h-7 px-2.5 rounded-[6px] border border-[#e5e8ec] bg-white hover:border-[#007d51] hover:text-[#007d51] hover:bg-[#f3f9f6] text-[#131a22] text-[12px] font-medium transition cursor-pointer whitespace-nowrap"
                    >
                      {c.submitted ? "查看定稿" : "进入修订"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {filtered.length === 0 && (
            <div className="p-6 text-center text-[14px] text-[#4e565f]">
              <p className="mb-2">没有符合条件的合同审查记录</p>
              <button
                type="button"
                onClick={() => {
                  setQueue("all");
                  setCat("all");
                  setSearch("");
                }}
                className="h-8 px-3 rounded-[6px] border border-[#e5e8ec] bg-white hover:border-[#007d51] hover:text-[#007d51] text-[13px] cursor-pointer"
              >
                查看全部合同
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface PendingQaReviewCardProps {
  entry: KbQaEntryRecord;
  kbs: KbLibraryItem[];
  onApprove: (id: string, patch: { kbId: string; category: ContractCategory | "general"; question: string; answer: string }) => Promise<void>;
  onReject: (id: string) => Promise<void>;
}

function PendingQaReviewCard({ entry, kbs, onApprove, onReject }: PendingQaReviewCardProps) {
  const [question, setQuestion] = useState(entry.question);
  const [answer, setAnswer] = useState(entry.answer);
  const [kbId, setKbId] = useState(entry.kbId);
  const [cat, setCat] = useState<ContractCategory | "general">(entry.category);
  const [busy, setBusy] = useState(false);

  return (
    <div className="p-3.5 rounded-[10px] bg-white border border-[#fcd34d] space-y-2.5 text-[13px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[12px] text-[#92400e]">
          <span className="px-2 py-0.5 rounded-full bg-[#fef3c7] font-semibold">待审核</span>
          <span>提交人：{entry.submittedBy}</span>
          <span>· 来源：{entry.sourceType === "saved_turn" ? "已保存问答反哺" : entry.sourceType === "hit_test" ? "命中测试补录" : "手动提交"}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <select
            value={kbId}
            onChange={(e) => setKbId(e.target.value)}
            className="h-7 px-2 rounded-[6px] border border-[#e5e8ec] text-[12px] bg-white"
            aria-label="归属知识库"
          >
            {kbs.map((k) => (
              <option key={k.id} value={k.id}>
                {k.name}
              </option>
            ))}
          </select>
          <select
            value={cat}
            onChange={(e) => setCat(e.target.value as ContractCategory | "general")}
            className="h-7 px-2 rounded-[6px] border border-[#e5e8ec] text-[12px] bg-white"
            aria-label="适用分类"
          >
            <option value="general">通用法务</option>
            <option value="saas">SaaS 协议</option>
            <option value="dpa">数据合规 DPA</option>
            <option value="procurement">采购框架</option>
            <option value="labor">劳动与竞业</option>
          </select>
        </div>
      </div>

      <input
        value={question}
        onChange={(e) => setQuestion(e.target.value)}
        className="w-full h-8 px-2.5 rounded-[6px] border border-[#e5e8ec] text-[13px] font-medium text-[#131a22] focus:outline-none focus:border-[#007d51]"
        placeholder="标准问题"
      />
      <textarea
        rows={3}
        value={answer}
        onChange={(e) => setAnswer(e.target.value)}
        className="w-full p-2.5 rounded-[6px] border border-[#e5e8ec] text-[12.5px] leading-relaxed text-[#4e565f] focus:outline-none focus:border-[#007d51]"
        placeholder="润色后的标准法务口径"
      />

      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await onReject(entry.id);
            } finally {
              setBusy(false);
            }
          }}
          className="h-7 px-2.5 rounded-[6px] border border-[#e5e8ec] text-[12px] text-[#b3261e] hover:bg-[#fdf0ee] cursor-pointer"
        >
          驳回
        </button>
        <button
          type="button"
          disabled={busy || !question.trim() || !answer.trim()}
          onClick={async () => {
            setBusy(true);
            try {
              await onApprove(entry.id, {
                kbId,
                category: cat,
                question: question.trim(),
                answer: answer.trim(),
              });
            } finally {
              setBusy(false);
            }
          }}
          className="h-7 px-3 rounded-[6px] bg-[#007d51] hover:bg-[#009d82] text-white text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-45"
        >
          <Check className="w-3.5 h-3.5" />
          <span>审核入库并建索引</span>
        </button>
      </div>
    </div>
  );
}

interface KnowledgeBaseViewProps {
  kbs: KbLibraryItem[];
  playbookRules: PlaybookRuleRecord[];
  qaEntries: KbQaEntryRecord[];
  onRefreshBootstrap: () => Promise<void>;
  onNotify: (msg: string) => void;
}

export function KnowledgeBaseView({
  kbs,
  playbookRules,
  qaEntries,
  onRefreshBootstrap,
  onNotify,
}: KnowledgeBaseViewProps) {
  const [adminMode, setAdminMode] = useState(false);
  const [subTab, setSubTab] = useState<"kb" | "playbook" | "qa" | "hittest">("kb");
  const [selectedKbId, setSelectedKbId] = useState<string>(kbs[0]?.id || "kb2");
  const [search, setSearch] = useState("");
  const [previewDoc, setPreviewDoc] = useState<KbDocumentRecord | null>(null);
  const [peekZoom, setPeekZoom] = useState(100);

  // Admin KB form
  const [docTitle, setDocTitle] = useState("");
  const [docContent, setDocContent] = useState("");
  // Admin Playbook form
  const [ruleDim, setRuleDim] = useState("");
  const [ruleCat, setRuleCat] = useState<ContractCategory>("saas");
  const [ruleStance, setRuleStance] = useState<Stance>("甲方");
  const [ruleRisk, setRuleRisk] = useState<RiskLevel>("high");
  const [ruleKeywords, setRuleKeywords] = useState("");
  const [ruleHardStop, setRuleHardStop] = useState("");
  const [ruleRec, setRuleRec] = useState("");

  // Standard QA form
  const [qaSearch, setQaSearch] = useState("");
  const [qaQuestion, setQaQuestion] = useState("");
  const [qaAnswer, setQaAnswer] = useState("");
  const [qaKbId, setQaKbId] = useState<string>(kbs[0]?.id || "kb2");
  const [qaCat, setQaCat] = useState<ContractCategory | "general">("general");
  const [qaSourceType, setQaSourceType] = useState<"manual" | "hit_test">("manual");

  // Hit Testing state (admin only)
  const [htQuery, setHtQuery] = useState("");
  const [htCat, setHtCat] = useState<ContractCategory | "all">("all");
  const [htStance, setHtStance] = useState<Stance | "all">("all");
  const [htBusy, setHtBusy] = useState(false);
  const [htResult, setHtResult] = useState<HitTestResponse | null>(null);

  const activeKb = kbs.find((k) => k.id === selectedKbId) || kbs[0];

  const filteredDocs = useMemo(() => {
    const q = search.trim().toLowerCase();
    const docs = activeKb?.documents || [];
    if (!q) return docs;
    return docs.filter((d) => d.title.toLowerCase().includes(q) || d.content.toLowerCase().includes(q));
  }, [activeKb, search]);

  const pendingQas = useMemo(() => qaEntries.filter((q) => q.status === "pending"), [qaEntries]);
  const approvedQas = useMemo(() => {
    const q = qaSearch.trim().toLowerCase();
    const list = qaEntries.filter((item) => item.status === "approved");
    if (!q) return list;
    return list.filter(
      (item) => item.question.toLowerCase().includes(q) || item.answer.toLowerCase().includes(q)
    );
  }, [qaEntries, qaSearch]);

  const handleToggleAdminMode = () => {
    setAdminMode((prev) => {
      const next = !prev;
      if (!next && subTab === "hittest") {
        setSubTab("kb");
      }
      return next;
    });
  };

  const handleAddDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docTitle.trim() || !docContent.trim() || !activeKb) return;
    const res = await fetch("/api/kb", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-echoai-admin-mode": "true",
      },
      body: JSON.stringify({
        kbId: activeKb.id,
        title: docTitle.trim(),
        content: docContent.trim(),
        category: "general",
        fileType: "md",
      }),
    });
    if (res.ok) {
      setDocTitle("");
      setDocContent("");
      await onRefreshBootstrap();
      onNotify("知识库文档已热更新并重建 FTS5 索引");
    } else {
      const err = await res.json();
      onNotify(err.error || "添加文档失败");
    }
  };

  const handleDeleteDoc = async (id: string) => {
    const res = await fetch(`/api/kb/${id}`, {
      method: "DELETE",
      headers: { "x-echoai-admin-mode": "true" },
    });
    if (res.ok) {
      if (previewDoc?.id === id) setPreviewDoc(null);
      await onRefreshBootstrap();
      onNotify("已删除知识库文档并刷新索引");
    }
  };

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    const keywords = ruleKeywords
      .split(/[,，、\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!ruleDim.trim() || keywords.length === 0 || !ruleHardStop.trim()) return;
    const res = await fetch("/api/playbook", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-echoai-admin-mode": "true",
      },
      body: JSON.stringify({
        kbId: activeKb?.id || "kb2",
        category: ruleCat,
        stance: ruleStance,
        dimension: ruleDim.trim(),
        riskLevel: ruleRisk,
        standardPosition: ruleRec.trim() || "符合企业标准条款",
        fallbackPosition: "可协商备用措辞",
        hardStop: ruleHardStop.trim(),
        triggerKeywords: keywords,
        recommendedClause: ruleRec.trim() || ruleHardStop.trim(),
      }),
    });
    if (res.ok) {
      setRuleDim("");
      setRuleKeywords("");
      setRuleHardStop("");
      setRuleRec("");
      await onRefreshBootstrap();
      onNotify("Playbook 红线规则已热更新并立即生效");
    } else {
      const err = await res.json();
      onNotify(err.error || "新增规则失败");
    }
  };

  const handleDeleteRule = async (id: string) => {
    const res = await fetch(`/api/playbook/${id}`, {
      method: "DELETE",
      headers: { "x-echoai-admin-mode": "true" },
    });
    if (res.ok) {
      await onRefreshBootstrap();
      onNotify("已删除 Playbook 规则");
    }
  };

  const handleCreateApprovedQa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qaQuestion.trim() || !qaAnswer.trim()) return;
    const res = await fetch("/api/kb/qa", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-echoai-admin-mode": "true",
      },
      body: JSON.stringify({
        kbId: qaKbId || kbs[0]?.id || "kb2",
        category: qaCat,
        question: qaQuestion.trim(),
        answer: qaAnswer.trim(),
        sourceType: qaSourceType,
        status: "approved",
      }),
    });
    if (res.ok) {
      setQaQuestion("");
      setQaAnswer("");
      setQaSourceType("manual");
      await onRefreshBootstrap();
      onNotify("标准 QA 已入库并同步重建 FTS5 索引");
    } else {
      const err = await res.json();
      onNotify(err.error || "新增标准 QA 失败");
    }
  };

  const handleApproveQa = async (
    id: string,
    patch: { kbId: string; category: ContractCategory | "general"; question: string; answer: string }
  ) => {
    const res = await fetch(`/api/kb/qa/${id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "x-echoai-admin-mode": "true",
      },
      body: JSON.stringify({ ...patch, status: "approved" }),
    });
    if (res.ok) {
      await onRefreshBootstrap();
      onNotify("已审核入库，该标准 QA 已即时参与检索");
    } else {
      const err = await res.json();
      onNotify(err.error || "审核入库失败");
    }
  };

  const handleRejectQa = async (id: string) => {
    const res = await fetch(`/api/kb/qa/${id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "x-echoai-admin-mode": "true",
      },
      body: JSON.stringify({ status: "rejected" }),
    });
    if (res.ok) {
      await onRefreshBootstrap();
      onNotify("已驳回该条反哺候选");
    }
  };

  const handleDeleteQa = async (id: string) => {
    const res = await fetch(`/api/kb/qa/${id}`, {
      method: "DELETE",
      headers: { "x-echoai-admin-mode": "true" },
    });
    if (res.ok) {
      await onRefreshBootstrap();
      onNotify("已删除标准 QA 并移除索引");
    }
  };

  const handleExportQaDataset = () => {
    const approved = qaEntries.filter((q) => q.status === "approved");
    if (approved.length === 0) {
      onNotify("暂无已入库的标准 QA 可导出");
      return;
    }
    const payload = approved.map((q) => ({
      id: q.id,
      kbName: q.kbName,
      category: q.category,
      question: q.question,
      expectedAnswer: q.answer,
      reviewedBy: q.reviewedBy,
      updatedAt: q.updatedAt,
    }));
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `echoai-qa-dataset-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(link.href);
    onNotify(`已导出 ${approved.length} 条标准 QA 评测集（JSON）`);
  };

  const runHitTest = async (queryOverride?: string) => {
    const q = (queryOverride ?? htQuery).trim();
    if (!q || htBusy) return;
    if (queryOverride !== undefined) setHtQuery(queryOverride);
    setHtBusy(true);
    try {
      const res = await fetch("/api/kb/hit-test", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-echoai-admin-mode": "true",
        },
        body: JSON.stringify({
          query: q,
          category: htCat,
          stance: htStance,
          limit: 8,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onNotify(data.error || "命中测试失败");
        return;
      }
      setHtResult(data as HitTestResponse);
    } finally {
      setHtBusy(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto px-6 py-11 relative">
      <div className="max-w-[980px] mx-auto">
        <header className="flex flex-wrap items-start justify-between gap-5 mb-5">
          <div>
            <h1 className="flex items-center gap-[9px] text-[20px] font-semibold tracking-[-0.02em] leading-7 text-[#131a22]">
              <BookOpen className="w-5 h-5 text-[#007d51] shrink-0" strokeWidth={1.6} />
              <span>知识库</span>
            </h1>
            <p className="mt-1 text-[13px] leading-5 text-[#9ca3af]">
              由管理员统一维护标准文档、红线规则与标准 QA 口径，法务在会话与合同审查中只读引用。
            </p>
          </div>

          <button
            type="button"
            onClick={handleToggleAdminMode}
            className={`h-8 px-3 rounded-[6px] border text-[13px] inline-flex items-center gap-1.5 transition cursor-pointer ${
              adminMode
                ? "bg-[#fef3c7] border-[#f59e0b] text-[#92400e] font-medium"
                : "bg-white border-[#e5e8ec] text-[#131a22] hover:border-[#007d51] hover:text-[#007d51] hover:bg-[#f3f9f6]"
            }`}
          >
            {adminMode ? <Unlock className="w-[14px] h-[14px]" /> : <Lock className="w-[14px] h-[14px]" />}
            <span>{adminMode ? "管理员视图（可维护与调试）" : "法务只读视图 · 切换管理员"}</span>
          </button>
        </header>

        {/* Sub-tabs + Search (.kb-bar) */}
        <div className="flex items-center gap-4 mb-4 flex-wrap">
          <div className="flex items-center gap-1 flex-wrap">
            <button
              type="button"
              onClick={() => setSubTab("kb")}
              className={`h-7 px-2.5 rounded-[6px] text-[13px] inline-flex items-center gap-1.5 transition cursor-pointer ${
                subTab === "kb"
                  ? "bg-[#f3f9f6] text-[#007d51]"
                  : "text-[#4e565f] hover:bg-[#ebeff2]"
              }`}
            >
              <span>知识库文档</span>
              <b className={`font-normal text-[12px] tabular-nums ${subTab === "kb" ? "text-[#007d51]" : "text-[#9ca3af]"}`}>
                {kbs.reduce((acc, k) => acc + k.documents.length, 0)}
              </b>
            </button>
            <button
              type="button"
              onClick={() => setSubTab("playbook")}
              className={`h-7 px-2.5 rounded-[6px] text-[13px] inline-flex items-center gap-1.5 transition cursor-pointer ${
                subTab === "playbook"
                  ? "bg-[#f3f9f6] text-[#007d51]"
                  : "text-[#4e565f] hover:bg-[#ebeff2]"
              }`}
            >
              <Shield className="w-3.5 h-3.5" />
              <span>Playbook 规则</span>
              <b className={`font-normal text-[12px] tabular-nums ${subTab === "playbook" ? "text-[#007d51]" : "text-[#9ca3af]"}`}>
                {playbookRules.length}
              </b>
            </button>
            <button
              type="button"
              onClick={() => setSubTab("qa")}
              className={`h-7 px-2.5 rounded-[6px] text-[13px] inline-flex items-center gap-1.5 transition cursor-pointer ${
                subTab === "qa"
                  ? "bg-[#f3f9f6] text-[#007d51]"
                  : "text-[#4e565f] hover:bg-[#ebeff2]"
              }`}
            >
              <MessageSquareText className="w-3.5 h-3.5" />
              <span>标准 QA 沉淀</span>
              <b className={`font-normal text-[12px] tabular-nums ${subTab === "qa" ? "text-[#007d51]" : "text-[#9ca3af]"}`}>
                {qaEntries.filter((q) => q.status === "approved").length}
              </b>
              {adminMode && pendingQas.length > 0 && (
                <span className="px-1.5 py-[1px] rounded-full bg-[#fef3c7] text-[#92400e] text-[10.5px] font-semibold">
                  待审 {pendingQas.length}
                </span>
              )}
            </button>

            {adminMode && (
              <button
                type="button"
                onClick={() => setSubTab("hittest")}
                className={`h-7 px-2.5 rounded-[6px] text-[13px] inline-flex items-center gap-1.5 transition cursor-pointer ${
                  subTab === "hittest"
                    ? "bg-[#f3f9f6] text-[#007d51]"
                    : "text-[#4e565f] hover:bg-[#ebeff2]"
                }`}
              >
                <FlaskConical className="w-3.5 h-3.5" />
                <span>命中测试</span>
              </button>
            )}
          </div>

          {subTab === "kb" && (
            <div className="ml-auto relative w-[220px]">
              <Search className="w-[14px] h-[14px] text-[#9ca3af] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="搜索文档"
                className="w-full h-8 pl-[30px] pr-2.5 rounded-[6px] border border-[#e5e8ec] bg-white text-[13px] text-[#131a22] placeholder:text-[#9ca3af] focus:outline-none focus:border-[#007d51] focus:ring-2 focus:ring-[#007d51]/15 transition"
              />
            </div>
          )}

          {subTab === "qa" && (
            <div className="ml-auto flex items-center gap-2">
              {adminMode && (
                <button
                  type="button"
                  onClick={handleExportQaDataset}
                  className="h-8 px-2.5 rounded-[6px] border border-[#e5e8ec] bg-white hover:border-[#007d51] hover:text-[#007d51] hover:bg-[#f3f9f6] text-[12.5px] inline-flex items-center gap-1.5 transition cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>导出评测集</span>
                </button>
              )}
              <div className="relative w-[200px]">
                <Search className="w-[14px] h-[14px] text-[#9ca3af] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  value={qaSearch}
                  onChange={(e) => setQaSearch(e.target.value)}
                  placeholder="搜索标准问答"
                  className="w-full h-8 pl-[30px] pr-2.5 rounded-[6px] border border-[#e5e8ec] bg-white text-[13px] text-[#131a22] placeholder:text-[#9ca3af] focus:outline-none focus:border-[#007d51] focus:ring-2 focus:ring-[#007d51]/15 transition"
                />
              </div>
            </div>
          )}
        </div>

        {/* Tab 1: 知识库文档 */}
        {subTab === "kb" && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {kbs.map((kb) => {
                const isSelected = activeKb?.id === kb.id;
                return (
                  <button
                    key={kb.id}
                    type="button"
                    onClick={() => {
                      setSelectedKbId(kb.id);
                      setPreviewDoc(null);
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
                    <div className="mt-3 pt-2.5 border-t border-[#f5f5f5] flex items-center justify-between text-[12px] text-[#9ca3af]">
                      <span>{kb.documents.length} 篇权威文档</span>
                      <span className="px-2 py-[1px] rounded-full bg-[#ebeff2] text-[#4e565f] text-[11px]">
                        {adminMode ? "可维护" : "只读引用"}
                      </span>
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
                <div className="font-semibold text-[#92400e] flex items-center gap-1.5">
                  <Plus className="w-4 h-4" />
                  <span>向「{activeKb.name}」热更新文档（实时重建 FTS5 中文索引）</span>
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
                  onClick={() => {
                    setPreviewDoc(doc);
                    setPeekZoom(100);
                  }}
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
                          handleDeleteDoc(doc.id);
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
        )}

        {/* Tab 2: Playbook 规则 */}
        {subTab === "playbook" && (
          <div className="space-y-4">
            {adminMode && (
              <form
                onSubmit={handleAddRule}
                className="p-4 rounded-[10px] bg-[#fffbeb] border border-[#fde68a] space-y-2.5 text-[12.5px]"
              >
                <div className="font-semibold text-[#92400e]">新增 Playbook 红/黄/绿规则（热更新即时生效）</div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                  <input
                    value={ruleDim}
                    onChange={(e) => setRuleDim(e.target.value)}
                    placeholder="审查维度（如：解约通知期）"
                    className="h-8 px-2.5 rounded-[6px] border border-[#fcd34d] bg-white"
                  />
                  <select value={ruleCat} onChange={(e) => setRuleCat(e.target.value as ContractCategory)} className="h-8 px-2 rounded-[6px] border border-[#fcd34d] bg-white">
                    <option value="saas">SaaS 协议</option>
                    <option value="dpa">数据合规 DPA</option>
                    <option value="procurement">采购框架</option>
                    <option value="labor">劳动与竞业</option>
                  </select>
                  <select value={ruleStance} onChange={(e) => setRuleStance(e.target.value as Stance)} className="h-8 px-2 rounded-[6px] border border-[#fcd34d] bg-white">
                    <option value="甲方">甲方立场</option>
                    <option value="乙方">乙方立场</option>
                  </select>
                  <select value={ruleRisk} onChange={(e) => setRuleRisk(e.target.value as RiskLevel)} className="h-8 px-2 rounded-[6px] border border-[#fcd34d] bg-white">
                    <option value="high">高风险（红线）</option>
                    <option value="med">中风险（黄线）</option>
                    <option value="ok">合规（绿线）</option>
                  </select>
                </div>
                <input
                  value={ruleKeywords}
                  onChange={(e) => setRuleKeywords(e.target.value)}
                  placeholder="触发关键词（逗号分隔，如：自动续约, 60日, 续展）"
                  className="w-full h-8 px-2.5 rounded-[6px] border border-[#fcd34d] bg-white"
                />
                <input
                  value={ruleHardStop}
                  onChange={(e) => setRuleHardStop(e.target.value)}
                  placeholder="红线底线说明（Hard Stop）"
                  className="w-full h-8 px-2.5 rounded-[6px] border border-[#fcd34d] bg-white"
                />
                <input
                  value={ruleRec}
                  onChange={(e) => setRuleRec(e.target.value)}
                  placeholder="推荐改写措辞"
                  className="w-full h-8 px-2.5 rounded-[6px] border border-[#fcd34d] bg-white"
                />
                <button
                  type="submit"
                  className="h-8 px-3.5 rounded-[6px] text-white font-medium bg-[#007d51] hover:bg-[#009d82] cursor-pointer"
                >
                  发布规则到 Playbook
                </button>
              </form>
            )}

            <div className="space-y-2.5">
              {playbookRules.map((rule) => (
                <div key={rule.id} className="p-4 rounded-[10px] bg-white border border-[#e5e8ec] text-[13px] space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          rule.riskLevel === "high"
                            ? "bg-[#d03739]/10 text-[#b91c1c]"
                            : rule.riskLevel === "med"
                              ? "bg-[#da950b]/[0.13] text-[#9a6700]"
                              : "bg-[#f3f9f6] text-[#007d51]"
                        }`}
                      >
                        {rule.riskLevel === "high" ? "红线高风险" : rule.riskLevel === "med" ? "黄线可协商" : "绿线合规"}
                      </span>
                      <span className="font-semibold text-[#131a22]">{rule.dimension}</span>
                      <span className="text-[11.5px] text-[#9ca3af]">
                        {CAT_LABELS[rule.category]} · {rule.stance}立场 · {rule.kbName}
                      </span>
                    </div>
                    {adminMode && (
                      <button
                        type="button"
                        onClick={() => handleDeleteRule(rule.id)}
                        className="w-[26px] h-[26px] rounded-[6px] text-[#9ca3af] hover:bg-[#fdecea] hover:text-[#b3261e] inline-flex items-center justify-center cursor-pointer"
                        title="删除规则"
                      >
                        <Trash2 className="w-[14px] h-[14px]" />
                      </button>
                    )}
                  </div>
                  <div className="text-[12.5px] text-[#4e565f]">
                    <ShieldAlert className="w-3.5 h-3.5 inline mr-1 text-[#b91c1c]" />
                    <strong>不可接受底线：</strong>
                    {rule.hardStop}
                  </div>
                  <div className="text-[12.5px] text-[#006642] bg-[#f3f9f6] px-2.5 py-1.5 rounded-[6px]">
                    <strong>推荐改写：</strong>
                    {rule.recommendedClause}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Tab 3: 标准 QA 沉淀（反哺知识库） */}
        {subTab === "qa" && (
          <div className="space-y-4">
            {/* Admin Pending Feedback Queue */}
            {adminMode && pendingQas.length > 0 && (
              <div className="p-4 rounded-[10px] bg-[#fffbeb] border border-[#fde68a] space-y-3">
                <div className="flex items-center justify-between">
                  <div className="text-[13.5px] font-semibold text-[#92400e]">
                    待审反哺队列（{pendingQas.length} 条）
                  </div>
                  <span className="text-[12px] text-[#92400e]/80">
                    审核通过后立即写入 FTS5 索引，供全员对话与命中测试召回
                  </span>
                </div>
                <div className="space-y-2.5">
                  {pendingQas.map((entry) => (
                    <PendingQaReviewCard
                      key={entry.id}
                      entry={entry}
                      kbs={kbs}
                      onApprove={handleApproveQa}
                      onReject={handleRejectQa}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Admin Direct Add QA Form */}
            {adminMode && (
              <form
                onSubmit={handleCreateApprovedQa}
                className="p-4 rounded-[10px] bg-[#fafafa] border border-[#e5e8ec] space-y-2.5 text-[13px]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold text-[#131a22] flex items-center gap-1.5">
                    <Plus className="w-4 h-4 text-[#007d51]" />
                    <span>
                      {qaSourceType === "hit_test"
                        ? "从命中测试补录标准 QA（直接审核入库）"
                        : "手动新增标准 QA（直接审核入库）"}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <select
                      value={qaKbId}
                      onChange={(e) => setQaKbId(e.target.value)}
                      className="h-7 px-2 rounded-[6px] border border-[#e5e8ec] text-[12px] bg-white"
                      aria-label="归属知识库"
                    >
                      {kbs.map((k) => (
                        <option key={k.id} value={k.id}>
                          {k.name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={qaCat}
                      onChange={(e) => setQaCat(e.target.value as ContractCategory | "general")}
                      className="h-7 px-2 rounded-[6px] border border-[#e5e8ec] text-[12px] bg-white"
                      aria-label="适用分类"
                    >
                      <option value="general">通用法务</option>
                      <option value="saas">SaaS 协议</option>
                      <option value="dpa">数据合规 DPA</option>
                      <option value="procurement">采购框架</option>
                      <option value="labor">劳动与竞业</option>
                    </select>
                  </div>
                </div>
                <input
                  value={qaQuestion}
                  onChange={(e) => setQaQuestion(e.target.value)}
                  placeholder="输入法务高频提问，如：竞业限制经济补偿金最低按什么标准支付？"
                  className="w-full h-9 px-3 rounded-[8px] border border-[#e5e8ec] bg-white focus:outline-none focus:border-[#007d51]"
                />
                <textarea
                  rows={3}
                  value={qaAnswer}
                  onChange={(e) => setQaAnswer(e.target.value)}
                  placeholder="输入经法务负责人确认的标准口径与依据..."
                  className="w-full p-2.5 rounded-[8px] border border-[#e5e8ec] bg-white focus:outline-none focus:border-[#007d51]"
                />
                <button
                  type="submit"
                  disabled={!qaQuestion.trim() || !qaAnswer.trim()}
                  className="h-8 px-3.5 rounded-[6px] text-white text-[13px] font-medium bg-[#007d51] hover:bg-[#009d82] disabled:opacity-45 cursor-pointer"
                >
                  保存并立即入库索引
                </button>
              </form>
            )}

            {/* Approved Standard QA List */}
            {approvedQas.length === 0 ? (
              <div className="p-8 rounded-[10px] border border-[#e5e8ec] bg-white text-center text-[13px] text-[#9ca3af] space-y-1">
                <p>暂无已入库的标准 QA 口径。</p>
                <p>
                  法务可在「已保存」中将高价值问答「推荐入知识库」，或切换管理员视图直接新增 / 从命中测试补录。
                </p>
              </div>
            ) : (
              <div className="border border-[#e5e8ec] rounded-[14px] bg-white overflow-hidden">
                {approvedQas.map((qa, idx) => (
                  <div
                    key={qa.id}
                    className={`p-4 hover:bg-[#f3f9f6]/60 transition-colors ${
                      idx > 0 ? "border-t border-[#e5e8ec]" : ""
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="text-[14px] font-semibold text-[#131a22]">{qa.question}</div>
                        <div className="text-[13px] leading-[1.7] text-[#4e565f] whitespace-pre-wrap">
                          {qa.answer}
                        </div>
                      </div>
                      {adminMode && (
                        <button
                          type="button"
                          onClick={() => handleDeleteQa(qa.id)}
                          className="w-[26px] h-[26px] rounded-[6px] text-[#9ca3af] hover:bg-[#fdecea] hover:text-[#b3261e] inline-flex items-center justify-center shrink-0 cursor-pointer"
                          title="删除标准 QA"
                        >
                          <Trash2 className="w-[14px] h-[14px]" />
                        </button>
                      )}
                    </div>
                    <div className="mt-2.5 flex items-center gap-2 flex-wrap text-[11.5px] text-[#9ca3af]">
                      <span className="px-2 py-[1px] rounded-full bg-[#f3f9f6] text-[#007d51] font-medium">
                        已索引
                      </span>
                      <span className="px-2 py-[1px] rounded-full bg-[#ebeff2] text-[#4e565f]">
                        {CAT_LABELS[qa.category]}
                      </span>
                      <span>{qa.kbName}</span>
                      {qa.reviewedBy && <span>· 审核人：{qa.reviewedBy}</span>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab 4: 命中测试（仅管理员视图可见） */}
        {subTab === "hittest" && adminMode && (
          <div className="space-y-4">
            <div className="p-4 rounded-[10px] bg-[#fafafa] border border-[#e5e8ec] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-[14px] font-semibold text-[#131a22]">检索命中测试（Hit Testing）</div>
                  <div className="text-[12px] text-[#4e565f] mt-0.5">
                    输入真实法务提问，实时查看 FTS5 命中的文档段落、标准 QA 与 Playbook 红线规则及匹配度。
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={htCat}
                    onChange={(e) => setHtCat(e.target.value as ContractCategory | "all")}
                    className="h-8 px-2.5 rounded-[6px] border border-[#e5e8ec] bg-white text-[12.5px]"
                    aria-label="筛选合同类型"
                  >
                    <option value="all">全部类型</option>
                    <option value="saas">SaaS 协议</option>
                    <option value="dpa">数据合规 DPA</option>
                    <option value="procurement">采购框架</option>
                    <option value="labor">劳动与竞业</option>
                  </select>
                  <select
                    value={htStance}
                    onChange={(e) => setHtStance(e.target.value as Stance | "all")}
                    className="h-8 px-2.5 rounded-[6px] border border-[#e5e8ec] bg-white text-[12.5px]"
                    aria-label="筛选立场"
                  >
                    <option value="all">全部立场</option>
                    <option value="甲方">甲方</option>
                    <option value="乙方">乙方</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <input
                  value={htQuery}
                  onChange={(e) => setHtQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      runHitTest();
                    }
                  }}
                  placeholder="输入测试问题，例如：竞业限制经济补偿金按什么标准支付？"
                  className="flex-1 h-9 px-3 rounded-[8px] border border-[#e5e8ec] bg-white text-[13.5px] focus:outline-none focus:border-[#007d51]"
                />
                <button
                  type="button"
                  disabled={htBusy || !htQuery.trim()}
                  onClick={() => runHitTest()}
                  className="h-9 px-4 rounded-[6px] bg-[#007d51] hover:bg-[#009d82] text-white text-[13px] font-medium inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer shrink-0"
                >
                  <FlaskConical className="w-4 h-4" />
                  <span>{htBusy ? "测试中..." : "运行命中测试"}</span>
                </button>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap text-[12px] text-[#4e565f]">
                <span className="text-[#9ca3af]">快捷试测：</span>
                {[
                  "竞业限制经济补偿金标准",
                  "跨境传输 24 小时安全事件通知",
                  "SaaS 服务费年度赔偿上限",
                ].map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => runHitTest(sample)}
                    className="px-2.5 py-0.5 rounded-full bg-white border border-[#e5e8ec] hover:border-[#007d51] hover:text-[#007d51] transition cursor-pointer"
                  >
                    {sample}
                  </button>
                ))}
              </div>
            </div>

            {htResult && (
              <div className="space-y-4">
                {/* Summary bar */}
                <div className="px-4 py-2.5 rounded-[10px] bg-white border border-[#e5e8ec] flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
                  <div className="flex items-center gap-3 flex-wrap text-[#4e565f]">
                    <span>
                      耗时 <strong className="text-[#131a22]">{htResult.durationMs} ms</strong>
                    </span>
                    <span>
                      命中段落 <strong className="text-[#007d51]">{htResult.chunks.length}</strong> 条
                    </span>
                    <span>
                      命中红线规则 <strong className="text-[#b91c1c]">{htResult.rules.length}</strong> 条
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setQaQuestion(htResult.query);
                      setQaSourceType("hit_test");
                      setSubTab("qa");
                    }}
                    className="h-7 px-2.5 rounded-[6px] border border-[#007d51]/40 bg-[#f3f9f6] text-[#007d51] text-[12px] font-medium hover:bg-[#007d51] hover:text-white transition cursor-pointer"
                  >
                    + 将此问题补录为标准 QA
                  </button>
                </div>

                {/* Extracted Tokens */}
                {htResult.tokens.length > 0 && (
                  <div className="flex items-center gap-1.5 flex-wrap text-[11.5px]">
                    <span className="text-[#9ca3af]">分词特征（二元组）：</span>
                    {htResult.tokens.slice(0, 14).map((tok, i) => (
                      <span key={i} className="px-1.5 py-[1px] rounded bg-[#ebeff2] text-[#4e565f]">
                        {tok}
                      </span>
                    ))}
                  </div>
                )}

                {/* Hit Chunks & QAs */}
                <div className="space-y-2.5">
                  <div className="text-[13px] font-semibold text-[#131a22]">
                    召回段落与标准 QA（按 BM25 相关性排序）
                  </div>
                  {htResult.chunks.length === 0 ? (
                    <div className="p-6 rounded-[10px] border border-[#e5e8ec] bg-white text-center text-[13px] text-[#9ca3af]">
                      未命中任何知识库段落。建议点击上方「将此问题补录为标准 QA」补齐知识盲区。
                    </div>
                  ) : (
                    htResult.chunks.map((chunk, idx) => (
                      <div
                        key={chunk.id}
                        className="p-4 rounded-[10px] bg-white border border-[#e5e8ec] space-y-2 text-[13px]"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap min-w-0">
                            <span className="px-1.5 py-0.5 rounded bg-[#ebeff2] text-[#131a22] text-[11px] font-semibold tabular-nums">
                              #{idx + 1}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
                                chunk.sourceType === "qa"
                                  ? "bg-[#f3f9f6] text-[#007d51]"
                                  : "bg-[#ebeff2] text-[#4e565f]"
                              }`}
                            >
                              {chunk.sourceType === "qa" ? "标准 QA" : "知识库文档"}
                            </span>
                            <span className="font-semibold text-[#131a22] truncate">{chunk.title}</span>
                            <span className="text-[11.5px] text-[#9ca3af]">{chunk.kbName}</span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0 tabular-nums">
                            <div className="w-16 h-1.5 rounded-full bg-[#ebeff2] overflow-hidden">
                              <div
                                className="h-full rounded-full bg-[#007d51]"
                                style={{ width: `${chunk.score}%` }}
                              />
                            </div>
                            <span className="text-[12px] font-semibold text-[#007d51]">
                              {chunk.score}%
                            </span>
                            <span className="text-[11px] text-[#9ca3af]">BM25 {chunk.rawBm25}</span>
                          </div>
                        </div>

                        <div className="text-[12.5px] leading-[1.7] text-[#4e565f] whitespace-pre-wrap bg-[#fafafa] p-2.5 rounded-[6px] border border-[#f5f5f5]">
                          {chunk.excerpt}
                        </div>

                        {chunk.matchedTerms.length > 0 && (
                          <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                            <span className="text-[#9ca3af]">命中词：</span>
                            {chunk.matchedTerms.map((t, ti) => (
                              <span key={ti} className="px-1.5 py-[1px] rounded bg-[#f3f9f6] text-[#007d51]">
                                {t}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>

                {/* Hit Playbook Rules */}
                {htResult.rules.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[13px] font-semibold text-[#131a22]">触发的 Playbook 规则</div>
                    {htResult.rules.map((r) => (
                      <div
                        key={r.id}
                        className="p-3.5 rounded-[10px] bg-white border border-[#e5e8ec] text-[12.5px] space-y-1"
                      >
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                              r.riskLevel === "high"
                                ? "bg-[#d03739]/10 text-[#b91c1c]"
                                : "bg-[#da950b]/[0.13] text-[#9a6700]"
                            }`}
                          >
                            {r.riskLevel === "high" ? "红线高风险" : "黄线可协商"}
                          </span>
                          <span className="font-semibold text-[#131a22]">{r.dimension}</span>
                          <span className="text-[#9ca3af]">
                            {CAT_LABELS[r.category]} · {r.stance}
                          </span>
                          <span className="ml-auto text-[11px] text-[#007d51]">
                            触发词：{r.matchedKeywords.join("、")}
                          </span>
                        </div>
                        <div className="text-[#4e565f]">{r.hardStop}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 右侧文档预览抽屉（对齐 ToB.html .peek） */}
      <aside
        className={`echo-peek ${previewDoc ? "open" : ""}`}
        aria-hidden={!previewDoc}
        aria-label="文件预览"
      >
        <header className="h-12 shrink-0 flex items-center justify-between pl-4 pr-3 border-b border-[#f5f5f5]">
          <button
            type="button"
            onClick={() => setPreviewDoc(null)}
            className="inline-flex items-center gap-1 h-[26px] text-[13px] text-[#9ca3af] hover:text-[#131a22] transition cursor-pointer"
          >
            <ChevronLeft className="w-[14px] h-[14px]" strokeWidth={1.8} />
            <span>返回文档列表</span>
          </button>
          <button
            type="button"
            onClick={() => setPreviewDoc(null)}
            className="w-7 h-7 rounded-[6px] text-[#9ca3af] hover:bg-[#ebeff2] hover:text-[#131a22] inline-flex items-center justify-center transition cursor-pointer"
            aria-label="关闭预览"
          >
            <X className="w-[15px] h-[15px]" strokeWidth={1.6} />
          </button>
        </header>

        {previewDoc && (
          <>
            <div className="shrink-0 flex items-center gap-2.5 px-4 py-3 border-b border-[#f5f5f5]">
              <span className="w-7 h-7 shrink-0 rounded-[6px] bg-[#f3f9f6] text-[#007d51] grid place-items-center">
                <FileText className="w-[15px] h-[15px]" strokeWidth={1.6} />
              </span>
              <div className="min-w-0">
                <h3 className="text-[14px] font-medium text-[#131a22] truncate">{previewDoc.title}</h3>
                <p className="mt-0.5 text-[12px] leading-4 text-[#9ca3af]">
                  {previewDoc.kbName} · 只读法源原文
                </p>
              </div>
            </div>

            <div className="flex-1 overflow-auto bg-[#f4f6f8] p-4">
              <article
                className="max-w-[460px] mx-auto px-11 py-10 bg-white rounded-[6px] text-[13px] leading-[1.9] text-[#4e565f]"
                style={{
                  boxShadow: "var(--shadow-xs)",
                  zoom: peekZoom / 100,
                }}
              >
                <h4 className="text-[15px] font-semibold text-center text-[#131a22] mb-5">
                  {previewDoc.title}
                </h4>
                <div className="whitespace-pre-wrap">{previewDoc.content}</div>
              </article>
            </div>

            <footer className="h-11 shrink-0 flex items-center gap-3 px-4 border-t border-[#f5f5f5] text-[12px] text-[#9ca3af]">
              <span>第 <b className="font-medium text-[#131a22]">1</b> / 1 页</span>
              <span className="ml-auto tabular-nums">{peekZoom}%</span>
              <button
                type="button"
                onClick={() => setPeekZoom((z) => Math.max(80, z - 10))}
                className="w-6 h-6 rounded-[6px] text-[#9ca3af] hover:bg-[#ebeff2] hover:text-[#131a22] grid place-items-center cursor-pointer"
                aria-label="缩小"
              >
                −
              </button>
              <button
                type="button"
                onClick={() => setPeekZoom((z) => Math.min(140, z + 10))}
                className="w-6 h-6 rounded-[6px] text-[#9ca3af] hover:bg-[#ebeff2] hover:text-[#131a22] grid place-items-center cursor-pointer"
                aria-label="放大"
              >
                +
              </button>
            </footer>
          </>
        )}
      </aside>
    </div>
  );
}

interface SavedTurnsViewProps {
  savedTurns: SavedTurnRecord[];
  submittedSourceIds: Set<string>;
  onRecommendToKb: (turn: SavedTurnRecord) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onNotify: (msg: string) => void;
}

export function SavedTurnsView({
  savedTurns,
  submittedSourceIds,
  onRecommendToKb,
  onDelete,
  onNotify,
}: SavedTurnsViewProps) {
  return (
    <div className="flex-1 overflow-y-auto px-6 py-11">
      <div className="max-w-[820px] mx-auto">
        <header className="flex items-start justify-between gap-5 mb-5">
          <div>
            <h1 className="flex items-center gap-[9px] text-[20px] font-semibold tracking-[-0.02em] leading-7 text-[#131a22]">
              <Bookmark className="w-5 h-5 text-[#007d51] shrink-0" strokeWidth={1.6} />
              <span>已保存</span>
            </h1>
            <p className="mt-1 text-[13px] leading-5 text-[#9ca3af]">
              收藏某一轮问答，提问和回答都留着，可随时复制或推荐反哺至企业知识库。
            </p>
          </div>
          <span className="text-[12px] text-[#9ca3af] tabular-nums shrink-0 mt-1">
            共 {savedTurns.length} 条
          </span>
        </header>

        {savedTurns.length === 0 ? (
          <p className="py-6 text-center text-[13px] text-[#9ca3af]">
            还没有收藏。在对话里点回答下方的书签，就能存下这一轮。
          </p>
        ) : (
          <div className="border border-[#e5e8ec] rounded-[14px] bg-white overflow-hidden">
            {savedTurns.map((s, idx) => {
              const alreadySubmitted = submittedSourceIds.has(s.id);
              return (
                <div
                  key={s.id}
                  className={`px-4 pt-[15px] pb-[13px] hover:bg-[#f3f9f6] transition-colors ${
                    idx > 0 ? "border-t border-[#e5e8ec]" : ""
                  }`}
                >
                  <div className="text-[14px] font-medium leading-[22px] text-[#131a22]">
                    {s.question}
                  </div>
                  <div className="mt-1 text-[13px] leading-[1.7] text-[#4e565f] line-clamp-2 whitespace-pre-wrap">
                    {s.answer}
                  </div>
                  <div className="flex items-center gap-1.5 mt-[9px] text-[12px] leading-[18px] text-[#9ca3af]">
                    <span className="text-[#4e565f] tabular-nums shrink-0">
                      {new Date(s.createdAt).toLocaleDateString("zh-CN")}
                    </span>
                    <div className="ml-auto flex items-center gap-1 shrink-0">
                      {alreadySubmitted ? (
                        <span className="h-6 px-2 rounded-[6px] text-[11.5px] text-[#007d51] bg-[#f3f9f6] inline-flex items-center">
                          已推荐入库
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onRecommendToKb(s)}
                          className="h-6 px-2 rounded-[6px] text-[12px] text-[#007d51] hover:bg-[#f3f9f6] inline-flex items-center gap-1 transition cursor-pointer"
                        >
                          <Sparkles className="w-3 h-3" />
                          <span>推荐入知识库</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(s.answer);
                          onNotify("已复制回答正文");
                        }}
                        className="h-6 px-2 rounded-[6px] text-[12px] text-[#4e565f] hover:bg-[#ebeff2] hover:text-[#131a22] transition cursor-pointer"
                      >
                        复制
                      </button>
                      <button
                        type="button"
                        onClick={() => onDelete(s.id)}
                        className="h-6 px-2 rounded-[6px] text-[12px] text-[#4e565f] hover:bg-[#fdf0ee] hover:text-[#b3261e] transition cursor-pointer"
                      >
                        取消收藏
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
