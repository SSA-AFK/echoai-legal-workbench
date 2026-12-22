"use client";

import React from "react";
import { Eye, Lock, Pencil, Trash2 } from "lucide-react";
import type { ContractRecord } from "@/lib/types";
import { CONTRACT_CATEGORY_LABELS } from "@/components/shared/labels";
import { formatRelativeUpdate } from "./ledger-filters";

export interface ContractCardProps {
  contract: ContractRecord;
  onOpen: (contractId: string) => void;
  onRequestDelete: (contract: ContractRecord) => void;
}

export function ContractCard({ contract: c, onOpen, onRequestDelete }: ContractCardProps) {
  const stats = c.reviewStats;
  const completionPct = stats ? stats.completionPct : c.submitted ? 100 : 0;
  const pendingHigh = stats?.pendingHigh ?? 0;
  const clauses = c.previewClauses ?? [];

  return (
    <article
      role="button"
      tabIndex={0}
      aria-label={`${c.submitted ? "查看" : "编辑"}合同：${c.title}`}
      onClick={() => onOpen(c.id)}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen(c.id);
        }
      }}
      className="group relative flex flex-col bg-white rounded-[12px] border border-[#e5e8ec] overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:border-[#007d51]/45 hover:shadow-[0_8px_22px_rgba(15,23,42,0.07)] hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007d51] focus-visible:ring-offset-2 focus-visible:border-[#007d51] transition-all duration-200 cursor-pointer"
    >
      {/* 上半部分：合同文档微缩略图 */}
      <div className="relative h-[160px] bg-white border-b border-[#edf0f3] px-3.5 pt-3 pb-2 overflow-hidden select-none">
        <div className="flex items-start justify-between gap-2 pb-1.5">
          <div className="min-w-0">
            <div className="text-[9.5px] font-bold text-[#131a22] leading-tight truncate">{c.title}</div>
            <div className="text-[7px] text-[#6b7280] mt-0.5 truncate">
              {c.meta?.code ? `编号 ${c.meta.code}` : c.counterparty || "企业标准合同"}
            </div>
          </div>
          <span className="shrink-0 px-1.5 py-[1px] rounded bg-[#f3f9f6] text-[#007d51] text-[7px] font-semibold tabular-nums">
            {c.currentVersionLabel}
          </span>
        </div>

        <div className="h-[11px] rounded-[2px] bg-[#007d51]/85 px-1.5 flex items-center justify-between text-white text-[6.5px] font-medium mb-1.5">
          <span className="truncate">{CONTRACT_CATEGORY_LABELS[c.category]}</span>
          <span className="shrink-0 opacity-90">{c.stance}视角</span>
        </div>

        <div
          className="space-y-1.5 text-[7.2px] leading-[1.46] text-[#4e565f]"
          style={{ fontFamily: "var(--docx-font-body)" }}
        >
          {clauses.length > 0 ? (
            clauses.slice(0, 3).map((cl, idx) => {
              const heading =
                cl.clauseNumber && !cl.title.includes(cl.clauseNumber) ? `${cl.clauseNumber} ${cl.title}` : cl.title;
              return (
                <div key={`${c.id}-prev-${idx}`}>
                  <div className="font-semibold text-[#1f2937] truncate">{heading}</div>
                  <p className="text-[#6b7280] line-clamp-2 m-0">{cl.body}</p>
                </div>
              );
            })
          ) : (
            <div className="pt-1.5 space-y-1.5">
              <div className="h-1.5 w-4/5 rounded bg-[#ebeff2]" />
              <div className="h-1.5 w-full rounded bg-[#f3f5f7]" />
              <div className="h-1.5 w-5/6 rounded bg-[#f3f5f7]" />
              <div className="h-1.5 w-3/4 rounded bg-[#ebeff2] mt-2" />
              <div className="h-1.5 w-full rounded bg-[#f3f5f7]" />
            </div>
          )}
        </div>

        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-9 bg-gradient-to-t from-white via-white/85 to-transparent" />
      </div>

      {/* 下半部分：文字信息与操作切换层 */}
      <div className="group/info relative p-3 flex flex-col flex-1 gap-2">
        <div>
          <h2 title={c.title} className="text-[13.5px] font-semibold text-[#131a22] leading-[1.35] line-clamp-1">
            {c.title}
          </h2>
          <p title={c.counterparty || c.kbTitle} className="text-[11.5px] text-[#6b7280] mt-0.5 truncate">
            {c.counterparty || c.kbTitle}
          </p>
        </div>

        <div className="relative mt-auto">
          <div className="flex flex-col gap-1.5 transition-opacity duration-150 group-hover/info:opacity-0 group-hover/info:pointer-events-none group-focus-within:opacity-0 group-focus-within:pointer-events-none [@media(hover:none)]:opacity-100 [@media(hover:none)]:pointer-events-auto">
            <div className="flex items-center gap-1.5 text-[11.5px] text-[#6b7280] flex-wrap">
              <span className="inline-flex items-center px-1.5 py-[1px] rounded-[4px] bg-[#f1f4f7] text-[#4e565f] text-[11px] font-medium">
                {c.submitted ? "已定稿" : CONTRACT_CATEGORY_LABELS[c.category]}
              </span>
              <span className="tabular-nums truncate">{formatRelativeUpdate(c.updatedAt)}</span>
            </div>

            <div className="pt-0.5 flex items-center justify-between gap-2 text-[12px]">
              <div className="flex items-center gap-1 min-w-0">
                <span className="text-[#4e565f]">完成度</span>
                <span
                  className={`font-semibold tabular-nums ${
                    c.submitted || completionPct === 100
                      ? "text-[#1a8a51]"
                      : stats?.reviewed === false
                        ? "text-[#6b7280]"
                        : pendingHigh > 0
                          ? "text-[#d03739]"
                          : "text-[#da950b]"
                  }`}
                >
                  {completionPct}%
                </span>
              </div>

              {c.submitted ? (
                <span className="inline-flex items-center px-1.5 py-[1px] rounded-full bg-[#f3f9f6] text-[#007d51] text-[10.5px] font-medium shrink-0">
                  已出具意见
                </span>
              ) : stats?.reviewed === false ? (
                <span className="inline-flex items-center px-1.5 py-[1px] rounded-full bg-[#eef2ff] text-[#3b5bdb] text-[10.5px] font-medium shrink-0">
                  {c.reviewedVersionId || c.hasUnconfirmedEdits ? "待复审" : "未初审"}
                </span>
              ) : pendingHigh > 0 ? (
                <span className="inline-flex items-center px-1.5 py-[1px] rounded-full bg-[#d03739]/10 text-[#b91c1c] text-[10.5px] font-medium shrink-0 tabular-nums">
                  高风险 {pendingHigh}
                </span>
              ) : c.hasUnconfirmedEdits ? (
                <span className="inline-flex items-center px-1.5 py-[1px] rounded-full bg-[#da950b]/[0.13] text-[#9a6700] text-[10.5px] font-medium shrink-0">
                  待确认修订
                </span>
              ) : (
                <span className="inline-flex items-center px-1.5 py-[1px] rounded-full bg-[#ebeff2] text-[#4e565f] text-[10.5px] font-medium shrink-0">
                  {completionPct === 100 ? "审查完成" : "待处置"}
                </span>
              )}
            </div>
          </div>

          <div className="absolute inset-0 flex items-center gap-2 opacity-0 pointer-events-none group-hover/info:opacity-100 group-hover/info:pointer-events-auto group-focus-within:opacity-100 group-focus-within:pointer-events-auto [@media(hover:none)]:static [@media(hover:none)]:mt-2 [@media(hover:none)]:opacity-100 [@media(hover:none)]:pointer-events-auto transition-opacity duration-150">
            {c.submitted ? (
              <>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpen(c.id);
                  }}
                  aria-label={`查看 ${c.title}`}
                  className="flex-1 h-8 px-3 rounded-[8px] bg-[#007d51] hover:bg-[#009d82] text-white text-[12.5px] font-medium inline-flex items-center justify-center gap-1.5 shadow-[0_2px_8px_rgba(0,125,81,0.22)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007d51] focus-visible:ring-offset-1 transition cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" strokeWidth={1.9} />
                  <span>查看</span>
                </button>
                <span
                  title="已定稿合同受合规留痕保护，不可直接删除"
                  aria-label="已定稿合同受合规留痕保护，不可直接删除"
                  onClick={(e) => e.stopPropagation()}
                  className="h-8 px-2.5 rounded-[8px] bg-[#f3f5f7] text-[#6b7280] border border-[#e5e8ec] text-[12px] font-medium inline-flex items-center gap-1 shrink-0 cursor-not-allowed select-none"
                >
                  <Lock className="w-3.5 h-3.5" strokeWidth={1.9} />
                  <span>已锁定</span>
                </span>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpen(c.id);
                  }}
                  aria-label={`编辑 ${c.title}`}
                  className="flex-1 h-8 px-3 rounded-[8px] bg-[#007d51] hover:bg-[#009d82] text-white text-[12.5px] font-medium inline-flex items-center justify-center gap-1.5 shadow-[0_2px_8px_rgba(0,125,81,0.22)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007d51] focus-visible:ring-offset-1 transition cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" strokeWidth={1.9} />
                  <span>编辑</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!c.submitted) onRequestDelete(c);
                  }}
                  aria-label={`删除 ${c.title}`}
                  className="flex-1 h-8 px-3 rounded-[8px] bg-white hover:bg-[#fef2f2] text-[#d03739] border border-[#f5c2c2] hover:border-[#d03739] text-[12.5px] font-medium inline-flex items-center justify-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d03739] focus-visible:ring-offset-1 transition cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" strokeWidth={1.9} />
                  <span>删除</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
