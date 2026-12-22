"use client";

import React, { useState } from "react";
import { ShieldAlert, Trash2 } from "lucide-react";
import { apiClient } from "@/lib/client/api-client";
import { CONTRACT_CATEGORY_LABELS } from "@/components/shared/labels";
import type { ContractCategory, PlaybookRuleRecord, RiskLevel, Stance } from "@/lib/types";

export interface PlaybookRulesTabProps {
  rules: PlaybookRuleRecord[];
  activeKbId: string;
  adminMode: boolean;
  onRefreshBootstrap: () => Promise<void>;
  onNotify: (msg: string) => void;
}

export function PlaybookRulesTab({
  rules,
  activeKbId,
  adminMode,
  onRefreshBootstrap,
  onNotify,
}: PlaybookRulesTabProps) {
  const [ruleDim, setRuleDim] = useState("");
  const [ruleCat, setRuleCat] = useState<ContractCategory>("saas");
  const [ruleStance, setRuleStance] = useState<Stance>("甲方");
  const [ruleRisk, setRuleRisk] = useState<RiskLevel>("high");
  const [ruleKeywords, setRuleKeywords] = useState("");
  const [ruleHardStop, setRuleHardStop] = useState("");
  const [ruleRec, setRuleRec] = useState("");

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    const keywords = ruleKeywords
      .split(/[,，、\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!ruleDim.trim() || keywords.length === 0 || !ruleHardStop.trim()) return;
    try {
      await apiClient.createPlaybookRule({
        kbId: activeKbId || "kb2",
        category: ruleCat,
        stance: ruleStance,
        dimension: ruleDim.trim(),
        riskLevel: ruleRisk,
        standardPosition: ruleRec.trim() || "符合企业标准条款",
        fallbackPosition: "可协商备用措辞",
        hardStop: ruleHardStop.trim(),
        triggerKeywords: keywords,
        recommendedClause: ruleRec.trim() || ruleHardStop.trim(),
      });
      setRuleDim("");
      setRuleKeywords("");
      setRuleHardStop("");
      setRuleRec("");
      await onRefreshBootstrap();
      onNotify("Playbook 红线规则已热更新并立即生效");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "新增规则失败");
    }
  };

  const handleDeleteRule = async (id: string) => {
    try {
      await apiClient.deletePlaybookRule(id);
      await onRefreshBootstrap();
      onNotify("已删除 Playbook 规则");
    } catch {
      // preserve silent failure behavior on delete
    }
  };

  return (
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
            <select
              value={ruleCat}
              onChange={(e) => setRuleCat(e.target.value as ContractCategory)}
              className="h-8 px-2 rounded-[6px] border border-[#fcd34d] bg-white"
            >
              <option value="saas">SaaS 协议</option>
              <option value="dpa">数据合规 DPA</option>
              <option value="procurement">采购框架</option>
              <option value="labor">劳动与竞业</option>
            </select>
            <select
              value={ruleStance}
              onChange={(e) => setRuleStance(e.target.value as Stance)}
              className="h-8 px-2 rounded-[6px] border border-[#fcd34d] bg-white"
            >
              <option value="甲方">甲方立场</option>
              <option value="乙方">乙方立场</option>
            </select>
            <select
              value={ruleRisk}
              onChange={(e) => setRuleRisk(e.target.value as RiskLevel)}
              className="h-8 px-2 rounded-[6px] border border-[#fcd34d] bg-white"
            >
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
        {rules.map((rule) => (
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
                  {CONTRACT_CATEGORY_LABELS[rule.category]} · {rule.stance}立场 · {rule.kbName}
                </span>
              </div>
              {adminMode && (
                <button
                  type="button"
                  onClick={() => void handleDeleteRule(rule.id)}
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
  );
}
