"use client";

import React, { useMemo, useState } from "react";
import {
  Bookmark,
  BookOpen,
  Copy,
  FilePlus2,
  Lock,
  Plus,
  Search,
  Shield,
  ShieldAlert,
  Trash2,
  Unlock,
} from "lucide-react";
import type {
  ContractCategory,
  ContractRecord,
  KbDocumentRecord,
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

const CAT_LABELS: Record<ContractCategory, string> = {
  saas: "SaaS 协议",
  dpa: "数据合规 DPA",
  procurement: "采购框架",
  labor: "劳动与竞业",
  other: "其他合同",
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
    <div className="flex-1 overflow-y-auto px-8 py-6">
      <div className="max-w-[1180px] mx-auto space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-[20px] font-bold text-[#131a22]">合同审查台账</h1>
            <p className="text-[13px] text-[#4e565f] mt-0.5">
              共 {contracts.length} 份本地合同 · 点击任意合同直接进入「左聊右改」A4 实时修订画布
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenUpload}
            className="h-9 px-4 rounded-xl text-[13px] font-medium text-white flex items-center gap-1.5 cursor-pointer"
            style={{ background: "var(--primary)", boxShadow: "var(--shadow-xs)" }}
          >
            <FilePlus2 className="w-4 h-4" />
            <span>发起审查（上传合同）</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5">
            {(
              [
                { id: "all", label: `全部 (${contracts.length})` },
                { id: "draft", label: `审查修订中 (${contracts.filter((c) => !c.submitted).length})` },
                { id: "locked", label: `已出具意见 (${contracts.filter((c) => c.submitted).length})` },
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setQueue(p.id)}
                className={`h-8 px-3 rounded-full text-[12.5px] font-medium transition cursor-pointer ${
                  queue === p.id
                    ? "bg-[#e8f5ef] text-[#007d51]"
                    : "bg-[#f4f6f8] text-[#4e565f] hover:bg-[#ebeff2]"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <select
              value={cat}
              onChange={(e) => setCat(e.target.value)}
              className="h-8 px-2.5 rounded-lg border border-[#e5e8ec] text-[12.5px] bg-white"
            >
              <option value="all">全部类型</option>
              <option value="saas">SaaS 协议</option>
              <option value="dpa">数据合规 DPA</option>
              <option value="procurement">采购框架</option>
              <option value="labor">劳动与竞业</option>
            </select>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#9ca3af] absolute left-2.5 top-2.5" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="搜索合同或相对方..."
                className="h-8 w-52 pl-8 pr-3 rounded-lg border border-[#e5e8ec] text-[12.5px] focus:outline-none focus:border-[#007d51]"
              />
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#e5e8ec] overflow-hidden" style={{ boxShadow: "var(--shadow-xs)" }}>
          <table className="w-full text-left border-collapse text-[13px]">
            <thead>
              <tr className="bg-[#f8fafb] border-b border-[#e5e8ec] text-[12px] text-[#4e565f]">
                <th className="py-3 px-4 font-medium">合同与相对方</th>
                <th className="py-3 px-3 font-medium w-[84px]">我方立场</th>
                <th className="py-3 px-3 font-medium w-[168px]">审查标准</th>
                <th className="py-3 px-3 font-medium w-[100px]">最新版本</th>
                <th className="py-3 px-3 font-medium w-[96px]">截止</th>
                <th className="py-3 px-3 font-medium w-[112px]">状态</th>
                <th className="py-3 px-4 font-medium w-[130px] text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f0f2f5]">
              {filtered.map((c) => (
                <tr
                  key={c.id}
                  onClick={() => onOpenContract(c.id)}
                  className="hover:bg-[#f3f9f6]/60 cursor-pointer transition"
                >
                  <td className="py-3 px-4">
                    <div className="font-medium text-[#131a22]">{c.title}</div>
                    <div className="text-[12px] text-[#6b7280] mt-0.5">
                      {c.counterparty || "内部合同"} · {CAT_LABELS[c.category]}
                    </div>
                  </td>
                  <td className="py-3 px-3">
                    <span className="px-2 py-0.5 rounded bg-[#f4f6f8] text-[#131a22] text-[12px] font-medium">
                      {c.stance}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-[#4e565f] text-[12.5px]">{c.kbTitle}</td>
                  <td className="py-3 px-3">
                    <span className="px-2 py-0.5 rounded bg-[#e8f5ef] text-[#007d51] text-[12px] font-medium">
                      {c.currentVersionLabel}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-[12px] text-[#4e565f]">{c.dueLabel}</td>
                  <td className="py-3 px-3">
                    {c.submitted ? (
                      <span className="px-2 py-0.5 rounded-full bg-[#d2ecdd] text-[#007d51] text-[11.5px] font-medium">
                        已出具意见
                      </span>
                    ) : c.hasUnconfirmedEdits ? (
                      <span className="px-2 py-0.5 rounded-full bg-[#fef3c7] text-[#92400e] text-[11.5px] font-medium">
                        待确认修订
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full bg-[#fee2e2] text-[#b91c1c] text-[11.5px] font-medium">
                        待审查确认
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenContract(c.id);
                      }}
                      className="px-2.5 py-1 rounded-lg border border-[#007d51]/30 text-[#007d51] text-[12px] font-medium hover:bg-[#e8f5ef] cursor-pointer"
                    >
                      {c.submitted ? "查看定稿" : "在会话中修订"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

interface KnowledgeBaseViewProps {
  kbs: KbLibraryItem[];
  playbookRules: PlaybookRuleRecord[];
  onRefreshBootstrap: () => Promise<void>;
  onNotify: (msg: string) => void;
}

export function KnowledgeBaseView({
  kbs,
  playbookRules,
  onRefreshBootstrap,
  onNotify,
}: KnowledgeBaseViewProps) {
  const [adminMode, setAdminMode] = useState(false);
  const [subTab, setSubTab] = useState<"kb" | "playbook">("kb");
  const [selectedKbId, setSelectedKbId] = useState<string>(kbs[0]?.id || "kb2");
  const [previewDoc, setPreviewDoc] = useState<KbDocumentRecord | null>(null);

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

  const activeKb = kbs.find((k) => k.id === selectedKbId) || kbs[0];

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

  return (
    <div className="flex-1 overflow-y-auto px-8 py-6">
      <div className="max-w-[1040px] mx-auto space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-[20px] font-bold text-[#131a22]">企业法律知识库与 Playbook 红线</h1>
            <p className="text-[13px] text-[#4e565f] mt-0.5">
              由管理员统一维护权威法源与红线规则，法务在会话与合同审查中默认只读自动路由引用
            </p>
          </div>

          <button
            type="button"
            onClick={() => setAdminMode((v) => !v)}
            className={`h-9 px-3.5 rounded-xl border text-[12.5px] font-medium flex items-center gap-1.5 transition cursor-pointer ${
              adminMode
                ? "bg-[#fef3c7] border-[#f59e0b] text-[#92400e]"
                : "bg-white border-[#e5e8ec] text-[#4e565f] hover:bg-[#f4f6f8]"
            }`}
          >
            {adminMode ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
            <span>{adminMode ? "管理员视图（可热更新）" : "当前：法务只读视图（切换管理员）"}</span>
          </button>
        </div>

        <div className="flex items-center gap-2 border-b border-[#e5e8ec] pb-2">
          <button
            type="button"
            onClick={() => setSubTab("kb")}
            className={`px-3 py-1.5 rounded-lg text-[13px] font-medium flex items-center gap-1.5 cursor-pointer ${
              subTab === "kb" ? "bg-[#e8f5ef] text-[#007d51]" : "text-[#4e565f] hover:bg-[#f4f6f8]"
            }`}
          >
            <BookOpen className="w-4 h-4" />
            <span>企业知识库 ({kbs.reduce((acc, k) => acc + k.documents.length, 0)} 篇)</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab("playbook")}
            className={`px-3 py-1.5 rounded-lg text-[13px] font-medium flex items-center gap-1.5 cursor-pointer ${
              subTab === "playbook" ? "bg-[#e8f5ef] text-[#007d51]" : "text-[#4e565f] hover:bg-[#f4f6f8]"
            }`}
          >
            <Shield className="w-4 h-4" />
            <span>Playbook 策略即代码 ({playbookRules.length} 条)</span>
          </button>
        </div>

        {subTab === "kb" ? (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="space-y-2">
              {kbs.map((kb) => (
                <button
                  key={kb.id}
                  type="button"
                  onClick={() => {
                    setSelectedKbId(kb.id);
                    setPreviewDoc(null);
                  }}
                  className={`w-full p-3.5 rounded-xl border text-left transition cursor-pointer ${
                    activeKb?.id === kb.id
                      ? "bg-[#f3f9f6] border-[#007d51]/40"
                      : "bg-white border-[#e5e8ec] hover:bg-[#fafafa]"
                  }`}
                >
                  <div className="font-semibold text-[13.5px] text-[#131a22]">{kb.name}</div>
                  <div className="text-[12px] text-[#6b7280] mt-1">
                    {kb.documents.length} 篇权威文档 · {adminMode ? "可维护" : "只读引用"}
                  </div>
                </button>
              ))}
            </div>

            <div className="lg:col-span-2 space-y-4">
              {adminMode && activeKb && (
                <form
                  onSubmit={handleAddDoc}
                  className="p-4 rounded-xl bg-[#fffbeb] border border-[#fde68a] space-y-2.5 text-[13px]"
                >
                  <div className="font-semibold text-[#92400e] flex items-center gap-1.5">
                    <Plus className="w-4 h-4" />
                    <span>向「{activeKb.name}」热更新文档（实时重建 FTS5 中文索引）</span>
                  </div>
                  <input
                    value={docTitle}
                    onChange={(e) => setDocTitle(e.target.value)}
                    placeholder="文档标题，如：2026 数据出境合规红线补充指引.md"
                    className="w-full h-9 px-3 rounded-lg border border-[#fcd34d] bg-white"
                  />
                  <textarea
                    rows={3}
                    value={docContent}
                    onChange={(e) => setDocContent(e.target.value)}
                    placeholder="输入权威条款或合规指引正文..."
                    className="w-full p-2.5 rounded-lg border border-[#fcd34d] bg-white"
                  />
                  <button
                    type="submit"
                    className="h-8 px-3.5 rounded-lg text-white text-[12.5px] font-medium cursor-pointer"
                    style={{ background: "var(--primary)" }}
                  >
                    保存并立即生效
                  </button>
                </form>
              )}

              <div className="bg-white rounded-2xl border border-[#e5e8ec] divide-y divide-[#f0f2f5]">
                {(activeKb?.documents || []).map((doc) => (
                  <div
                    key={doc.id}
                    onClick={() => setPreviewDoc(doc)}
                    className="p-3.5 hover:bg-[#f3f9f6]/50 flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-[13.5px] text-[#131a22] truncate">{doc.title}</div>
                      <div className="text-[12px] text-[#6b7280] truncate mt-0.5">{doc.content.slice(0, 72)}...</div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="px-2 py-0.5 rounded bg-[#e8f5ef] text-[#007d51] text-[11px]">
                        已索引
                      </span>
                      {adminMode && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteDoc(doc.id);
                          }}
                          className="p-1.5 rounded hover:bg-[#fee2e2] text-[#b91c1c] cursor-pointer"
                          title="删除文档"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {previewDoc && (
                <div className="p-4 rounded-2xl bg-[#f8fafb] border border-[#e5e8ec] space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="font-semibold text-[14px] text-[#131a22]">{previewDoc.title}</div>
                    <span className="text-[11.5px] text-[#6b7280]">{previewDoc.kbName} · 只读原文</span>
                  </div>
                  <div className="text-[13px] text-[#374151] whitespace-pre-wrap leading-relaxed max-h-60 overflow-y-auto">
                    {previewDoc.content}
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {adminMode && (
              <form
                onSubmit={handleAddRule}
                className="p-4 rounded-xl bg-[#fffbeb] border border-[#fde68a] space-y-2.5 text-[12.5px]"
              >
                <div className="font-semibold text-[#92400e]">新增 Playbook 红/黄/绿规则（热更新即时生效）</div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                  <input
                    value={ruleDim}
                    onChange={(e) => setRuleDim(e.target.value)}
                    placeholder="审查维度（如：解约通知期）"
                    className="h-8 px-2.5 rounded-lg border border-[#fcd34d] bg-white"
                  />
                  <select value={ruleCat} onChange={(e) => setRuleCat(e.target.value as ContractCategory)} className="h-8 px-2 rounded-lg border border-[#fcd34d] bg-white">
                    <option value="saas">SaaS 协议</option>
                    <option value="dpa">数据合规 DPA</option>
                    <option value="procurement">采购框架</option>
                    <option value="labor">劳动与竞业</option>
                  </select>
                  <select value={ruleStance} onChange={(e) => setRuleStance(e.target.value as Stance)} className="h-8 px-2 rounded-lg border border-[#fcd34d] bg-white">
                    <option value="甲方">甲方立场</option>
                    <option value="乙方">乙方立场</option>
                  </select>
                  <select value={ruleRisk} onChange={(e) => setRuleRisk(e.target.value as RiskLevel)} className="h-8 px-2 rounded-lg border border-[#fcd34d] bg-white">
                    <option value="high">高风险（红线）</option>
                    <option value="med">中风险（黄线）</option>
                    <option value="ok">合规（绿线）</option>
                  </select>
                </div>
                <input
                  value={ruleKeywords}
                  onChange={(e) => setRuleKeywords(e.target.value)}
                  placeholder="触发关键词（逗号分隔，如：自动续约, 60日, 续展）"
                  className="w-full h-8 px-2.5 rounded-lg border border-[#fcd34d] bg-white"
                />
                <input
                  value={ruleHardStop}
                  onChange={(e) => setRuleHardStop(e.target.value)}
                  placeholder="红线底线说明（Hard Stop）"
                  className="w-full h-8 px-2.5 rounded-lg border border-[#fcd34d] bg-white"
                />
                <input
                  value={ruleRec}
                  onChange={(e) => setRuleRec(e.target.value)}
                  placeholder="推荐改写措辞"
                  className="w-full h-8 px-2.5 rounded-lg border border-[#fcd34d] bg-white"
                />
                <button
                  type="submit"
                  className="h-8 px-3.5 rounded-lg text-white font-medium cursor-pointer"
                  style={{ background: "var(--primary)" }}
                >
                  发布规则到 Playbook
                </button>
              </form>
            )}

            <div className="space-y-2.5">
              {playbookRules.map((rule) => (
                <div key={rule.id} className="p-4 rounded-2xl bg-white border border-[#e5e8ec] text-[13px] space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                          rule.riskLevel === "high"
                            ? "bg-[#fee2e2] text-[#b91c1c]"
                            : rule.riskLevel === "med"
                              ? "bg-[#fef3c7] text-[#9a6700]"
                              : "bg-[#d2ecdd] text-[#007d51]"
                        }`}
                      >
                        {rule.riskLevel === "high" ? "红线高风险" : rule.riskLevel === "med" ? "黄线可协商" : "绿线合规"}
                      </span>
                      <span className="font-semibold text-[#131a22]">{rule.dimension}</span>
                      <span className="text-[11.5px] text-[#6b7280]">
                        {CAT_LABELS[rule.category]} · {rule.stance}立场 · {rule.kbName}
                      </span>
                    </div>
                    {adminMode && (
                      <button
                        type="button"
                        onClick={() => handleDeleteRule(rule.id)}
                        className="p-1.5 rounded hover:bg-[#fee2e2] text-[#b91c1c] cursor-pointer"
                        title="删除规则"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="text-[12.5px] text-[#4e565f]">
                    <ShieldAlert className="w-3.5 h-3.5 inline mr-1 text-[#b91c1c]" />
                    <strong>不可接受底线：</strong>
                    {rule.hardStop}
                  </div>
                  <div className="text-[12.5px] text-[#006642] bg-[#f3f9f6] px-2.5 py-1.5 rounded-lg">
                    <strong>推荐改写：</strong>
                    {rule.recommendedClause}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

interface SavedTurnsViewProps {
  savedTurns: SavedTurnRecord[];
  onDelete: (id: string) => Promise<void>;
  onNotify: (msg: string) => void;
}

export function SavedTurnsView({ savedTurns, onDelete, onNotify }: SavedTurnsViewProps) {
  return (
    <div className="flex-1 overflow-y-auto px-8 py-6">
      <div className="max-w-[820px] mx-auto space-y-4">
        <div>
          <h1 className="text-[20px] font-bold text-[#131a22]">已保存法务问答</h1>
          <p className="text-[13px] text-[#4e565f] mt-0.5">收藏的高价值法条解读与审查意见，支持一键复制复用</p>
        </div>

        {savedTurns.length === 0 ? (
          <div className="p-10 text-center rounded-2xl border border-[#e5e8ec] text-[#6b7280] text-[13px]">
            暂无已保存的问答记录。在对话中点击任意 AI 回复下方的书签图标即可收藏。
          </div>
        ) : (
          <div className="space-y-3">
            {savedTurns.map((s) => (
              <div key={s.id} className="p-4 rounded-2xl bg-white border border-[#e5e8ec] space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="font-semibold text-[14px] text-[#131a22] flex items-center gap-1.5">
                    <Bookmark className="w-4 h-4 text-[#007d51] shrink-0" />
                    <span>{s.question}</span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(s.answer);
                        onNotify("已复制回答正文");
                      }}
                      className="p-1.5 rounded-lg hover:bg-[#f4f6f8] text-[#4e565f] cursor-pointer"
                      title="复制"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(s.id)}
                      className="p-1.5 rounded-lg hover:bg-[#fee2e2] text-[#b91c1c] cursor-pointer"
                      title="删除收藏"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <div className="text-[13px] text-[#374151] whitespace-pre-wrap leading-relaxed">{s.answer}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
