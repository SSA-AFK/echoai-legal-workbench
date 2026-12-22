"use client";

import React, { useState } from "react";
import { FlaskConical } from "lucide-react";
import { apiClient } from "@/lib/client/api-client";
import { CONTRACT_CATEGORY_LABELS } from "@/components/shared/labels";
import type { ContractCategory, HitTestResponse, Stance } from "@/lib/types";

export interface HitTestTabProps {
  onPrefillQaFromHitTest: (query: string) => void;
  onNotify: (msg: string) => void;
}

export function HitTestTab({ onPrefillQaFromHitTest, onNotify }: HitTestTabProps) {
  const [htQuery, setHtQuery] = useState("");
  const [htCat, setHtCat] = useState<ContractCategory | "all">("all");
  const [htStance, setHtStance] = useState<Stance | "all">("all");
  const [htRerank, setHtRerank] = useState(true);
  const [htBusy, setHtBusy] = useState(false);
  const [htResult, setHtResult] = useState<HitTestResponse | null>(null);

  const runHitTest = async (queryOverride?: string) => {
    const q = (queryOverride ?? htQuery).trim();
    if (!q || htBusy) return;
    if (queryOverride !== undefined) setHtQuery(queryOverride);
    setHtBusy(true);
    try {
      const data = await apiClient.runKbHitTest({
        query: q,
        category: htCat,
        stance: htStance,
        limit: 8,
        rerank: htRerank,
      });
      setHtResult(data);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "命中测试失败");
    } finally {
      setHtBusy(false);
    }
  };

  return (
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
            <label className="h-8 px-2.5 rounded-[6px] border border-[#e5e8ec] bg-white text-[12px] text-[#4e565f] inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={htRerank}
                onChange={(e) => setHtRerank(e.target.checked)}
                className="accent-[#007d51]"
              />
              <span>双层精排 (FTS5→Rerank)</span>
            </label>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <input
            value={htQuery}
            onChange={(e) => setHtQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void runHitTest();
              }
            }}
            placeholder="输入测试问题，例如：竞业限制经济补偿金按什么标准支付？"
            className="flex-1 h-9 px-3 rounded-[8px] border border-[#e5e8ec] bg-white text-[13.5px] focus:outline-none focus:border-[#007d51]"
          />
          <button
            type="button"
            disabled={htBusy || !htQuery.trim()}
            onClick={() => void runHitTest()}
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
              onClick={() => void runHitTest(sample)}
              className="px-2.5 py-0.5 rounded-full bg-white border border-[#e5e8ec] hover:border-[#007d51] hover:text-[#007d51] transition cursor-pointer"
            >
              {sample}
            </button>
          ))}
        </div>
      </div>

      {htResult && (
        <div className="space-y-4">
          <div className="px-4 py-2.5 rounded-[10px] bg-white border border-[#e5e8ec] flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
            <div className="flex items-center gap-3 flex-wrap text-[#4e565f]">
              <span>
                模式{" "}
                <strong className="text-[#131a22]">
                  {htResult.retrievalMode === "fts_only" ? "仅 FTS5 粗召回" : "双层检索（粗排→精排）"}
                </strong>
                {typeof htResult.coarseCandidateCount === "number"
                  ? `（粗召回 ${htResult.coarseCandidateCount} 候选）`
                  : ""}
              </span>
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
              onClick={() => onPrefillQaFromHitTest(htResult.query)}
              className="h-7 px-2.5 rounded-[6px] border border-[#007d51]/40 bg-[#f3f9f6] text-[#007d51] text-[12px] font-medium hover:bg-[#007d51] hover:text-white transition cursor-pointer"
            >
              + 将此问题补录为标准 QA
            </button>
          </div>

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

          <div className="space-y-2.5">
            <div className="text-[13px] font-semibold text-[#131a22]">
              {htResult.retrievalMode === "fts_only"
                ? "召回段落与标准 QA（仅按 BM25 粗排）"
                : "召回段落与标准 QA（FTS5 Top-20 粗召回 + 多特征精排）"}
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
                      {chunk.headingPath && (
                        <span className="px-2 py-0.5 rounded bg-[#f3f9f6] text-[#007d51] text-[11px] truncate max-w-[260px]">
                          {chunk.headingPath}
                        </span>
                      )}
                      <span className="text-[11.5px] text-[#9ca3af]">{chunk.kbName}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 tabular-nums">
                      {htResult.retrievalMode !== "fts_only" &&
                        typeof chunk.coarseRank === "number" &&
                        chunk.coarseRank !== idx + 1 && (
                          <span className="px-1.5 py-0.5 rounded bg-[#f3f9f6] text-[#007d51] text-[11px] font-medium">
                            粗排 #{chunk.coarseRank} → #{idx + 1}
                          </span>
                        )}
                      <div className="w-16 h-1.5 rounded-full bg-[#ebeff2] overflow-hidden">
                        <div className="h-full rounded-full bg-[#007d51]" style={{ width: `${chunk.score}%` }} />
                      </div>
                      <span className="text-[12px] font-semibold text-[#007d51]">{chunk.score}%</span>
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
                      {CONTRACT_CATEGORY_LABELS[r.category]} · {r.stance}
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
  );
}
