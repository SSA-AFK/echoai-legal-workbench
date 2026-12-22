"use client";

import React, { useMemo, useState } from "react";
import { Check, Plus, Trash2 } from "lucide-react";
import { apiClient, type KbLibraryItem } from "@/lib/client/api-client";
import { CONTRACT_CATEGORY_LABELS } from "@/components/shared/labels";
import type { ContractCategory, KbQaEntryRecord } from "@/lib/types";

interface PendingQaReviewCardProps {
  entry: KbQaEntryRecord;
  kbs: KbLibraryItem[];
  onApprove: (
    id: string,
    patch: { kbId: string; category: ContractCategory | "general"; question: string; answer: string }
  ) => Promise<void>;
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
          <span>
            · 来源：
            {entry.sourceType === "saved_turn"
              ? "已保存问答反哺"
              : entry.sourceType === "hit_test"
                ? "命中测试补录"
                : "手动提交"}
          </span>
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

export interface StandardQaTabProps {
  kbs: KbLibraryItem[];
  qaEntries: KbQaEntryRecord[];
  qaSearch: string;
  adminMode: boolean;
  qaQuestion: string;
  onQaQuestionChange: (val: string) => void;
  qaSourceType: "manual" | "hit_test";
  onQaSourceTypeChange: (val: "manual" | "hit_test") => void;
  onRefreshBootstrap: () => Promise<void>;
  onNotify: (msg: string) => void;
}

export function StandardQaTab({
  kbs,
  qaEntries,
  qaSearch,
  adminMode,
  qaQuestion,
  onQaQuestionChange,
  qaSourceType,
  onQaSourceTypeChange,
  onRefreshBootstrap,
  onNotify,
}: StandardQaTabProps) {
  const [qaAnswer, setQaAnswer] = useState("");
  const [qaKbId, setQaKbId] = useState<string>(kbs[0]?.id || "kb2");
  const [qaCat, setQaCat] = useState<ContractCategory | "general">("general");

  const pendingQas = useMemo(() => qaEntries.filter((q) => q.status === "pending"), [qaEntries]);
  const approvedQas = useMemo(() => {
    const q = qaSearch.trim().toLowerCase();
    const list = qaEntries.filter((item) => item.status === "approved");
    if (!q) return list;
    return list.filter(
      (item) => item.question.toLowerCase().includes(q) || item.answer.toLowerCase().includes(q)
    );
  }, [qaEntries, qaSearch]);

  const handleCreateApprovedQa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qaQuestion.trim() || !qaAnswer.trim()) return;
    try {
      await apiClient.createKbQa(
        {
          kbId: qaKbId || kbs[0]?.id || "kb2",
          category: qaCat,
          question: qaQuestion.trim(),
          answer: qaAnswer.trim(),
          sourceType: qaSourceType,
          status: "approved",
        },
        true
      );
      onQaQuestionChange("");
      setQaAnswer("");
      onQaSourceTypeChange("manual");
      await onRefreshBootstrap();
      onNotify("标准 QA 已入库并同步重建 FTS5 索引");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "新增标准 QA 失败");
    }
  };

  const handleApproveQa = async (
    id: string,
    patch: { kbId: string; category: ContractCategory | "general"; question: string; answer: string }
  ) => {
    try {
      await apiClient.updateKbQa(id, { ...patch, status: "approved" });
      await onRefreshBootstrap();
      onNotify("已审核入库，该标准 QA 已即时参与检索");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "审核入库失败");
    }
  };

  const handleRejectQa = async (id: string) => {
    try {
      await apiClient.updateKbQa(id, { status: "rejected" });
      await onRefreshBootstrap();
      onNotify("已驳回该条反哺候选");
    } catch {
      // preserve silent failure behavior on reject
    }
  };

  const handleDeleteQa = async (id: string) => {
    try {
      await apiClient.deleteKbQa(id);
      await onRefreshBootstrap();
      onNotify("已删除标准 QA 并移除索引");
    } catch {
      // preserve silent failure behavior on delete
    }
  };

  return (
    <div className="space-y-4">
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
            onChange={(e) => onQaQuestionChange(e.target.value)}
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
              className={`p-4 hover:bg-[#f3f9f6]/60 transition-colors ${idx > 0 ? "border-t border-[#e5e8ec]" : ""}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="text-[14px] font-semibold text-[#131a22]">{qa.question}</div>
                  <div className="text-[13px] leading-[1.7] text-[#4e565f] whitespace-pre-wrap">{qa.answer}</div>
                </div>
                {adminMode && (
                  <button
                    type="button"
                    onClick={() => void handleDeleteQa(qa.id)}
                    className="w-[26px] h-[26px] rounded-[6px] text-[#9ca3af] hover:bg-[#fdecea] hover:text-[#b3261e] inline-flex items-center justify-center shrink-0 cursor-pointer"
                    title="删除标准 QA"
                  >
                    <Trash2 className="w-[14px] h-[14px]" />
                  </button>
                )}
              </div>
              <div className="mt-2.5 flex items-center gap-2 flex-wrap text-[11.5px] text-[#9ca3af]">
                <span className="px-2 py-[1px] rounded-full bg-[#f3f9f6] text-[#007d51] font-medium">已索引</span>
                <span className="px-2 py-[1px] rounded-full bg-[#ebeff2] text-[#4e565f]">
                  {CONTRACT_CATEGORY_LABELS[qa.category]}
                </span>
                <span>{qa.kbName}</span>
                {qa.reviewedBy && <span>· 审核人：{qa.reviewedBy}</span>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
