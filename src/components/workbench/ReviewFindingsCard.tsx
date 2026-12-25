"use client";

import React from "react";
import { Eye, ShieldAlert, Sparkles } from "lucide-react";
import type { LiveDiffPreview } from "@/components/canvas/types";
import type { ReviewFindingRecord } from "@/lib/types";

export interface ReviewFindingsCardProps {
  findings: ReviewFindingRecord[];
  actorFallbackName: string;
  liveDiffPreview: LiveDiffPreview | null;
  applyingFindingId: string | null;
  onPulseClause: (clauseUid: string) => void;
  onPreviewFinding: (finding: ReviewFindingRecord) => void;
  onApplyFinding: (finding: ReviewFindingRecord) => Promise<void>;
  onIgnoreFinding: (findingId: string, reason?: string) => Promise<void>;
}

export function ReviewFindingsCard({
  findings,
  actorFallbackName,
  liveDiffPreview,
  applyingFindingId,
  onPulseClause,
  onPreviewFinding,
  onApplyFinding,
  onIgnoreFinding,
}: ReviewFindingsCardProps) {
  const [ignoring, setIgnoring] = React.useState("");
  const [reason, setReason] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  if (findings.length === 0) return null;
  const pendingHigh = findings.filter((f) => f.riskLevel === "high" && f.status === "pending").length;

  return (
    <div className="mt-3 p-3.5 rounded-[12px] bg-[#fafafa] border border-[#e5e8ec] space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
        <div className="flex items-center gap-1.5 font-semibold text-[#131a22]">
          <ShieldAlert className="w-4 h-4 text-[#007d51]" />
          <span>合同审查分析卡片</span>
          <span className="text-[11.5px] font-normal text-[#4e565f]">共 {findings.length} 项</span>
        </div>
        {pendingHigh > 0 ? (
          <span className="px-2 py-0.5 rounded-full bg-[#d03739]/10 text-[#b91c1c] text-[11px] font-medium">
            {pendingHigh} 项高风险待处置（清零后可定稿）
          </span>
        ) : (
          <span className="px-2 py-0.5 rounded-full bg-[#f3f9f6] text-[#007d51] text-[11px] font-medium">
            高风险已清零
          </span>
        )}
      </div>

      <div className="space-y-2">
        {findings.map((f) => {
          const isPreviewing = liveDiffPreview?.clauseUid === f.clauseUid;
          const isApplying = applyingFindingId === f.id;
          return (
            <div
              key={f.id}
              className={`p-3 rounded-[10px] border transition text-[12.5px] space-y-2 ${
                f.status === "accepted"
                  ? "bg-[#f3f9f6] border-[#007d51]/35"
                  : f.status === "ignored"
                    ? "bg-[#fafafa] border-[#e5e8ec] opacity-75"
                    : isPreviewing
                      ? "bg-white border-[#007d51] shadow-[0_0_0_2px_rgba(0,125,81,0.12)]"
                      : "bg-white border-[#e5e8ec]"
              }`}
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => onPulseClause(f.clauseUid)}
                  className="flex items-center gap-1.5 text-left hover:underline cursor-pointer"
                >
                  <span
                    className={`px-1.5 py-[1px] rounded-full text-[11px] font-semibold ${
                      f.riskLevel === "high"
                        ? "bg-[#d03739]/10 text-[#b91c1c]"
                        : f.riskLevel === "med"
                          ? "bg-[#da950b]/[0.13] text-[#9a6700]"
                          : "bg-[#f3f9f6] text-[#007d51]"
                    }`}
                  >
                    {f.riskLevel === "high" ? "高风险" : f.riskLevel === "med" ? "中风险" : "合规"}
                  </span>
                  <span className="font-semibold text-[#131a22]">{f.clauseTitle}</span>
                  <span className="text-[11.5px] text-[#9ca3af]">· {f.ruleRef}</span>
                </button>

                {f.status !== "pending" && (
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#f3f9f6] text-[#007d51] font-medium">
                    {f.status === "accepted" ? "已一键采纳" : "已忽略"} · {f.decidedBy || actorFallbackName}{f.ignoreReason && " · " + f.ignoreReason}
                  </span>
                )}
              </div>

              <div className="text-[#4e565f] leading-[1.6]">{f.reason}</div>

              {f.suggestion && (
                <div className="p-2.5 rounded-[6px] bg-[#fafafa] border border-[#e5e8ec] text-[12px] leading-[1.6] text-[#131a22]">
                  <b className="block text-[11px] font-semibold text-[#007d51] mb-0.5">推荐改写建议</b>
                  {f.suggestion}
                </div>
              )}

              {f.status === "pending" && (
                <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                  {f.suggestion && (
                    <button
                      type="button"
                      disabled={Boolean(applyingFindingId) || !f.excerptGrounded}
                      onClick={() => onPreviewFinding(f)}
                      className={`h-7 px-2.5 rounded-[6px] border text-[12px] font-medium inline-flex items-center gap-1 transition cursor-pointer ${
                        isPreviewing
                          ? "border-[#007d51] bg-[#f3f9f6] text-[#007d51]"
                          : "border-[#e5e8ec] bg-white text-[#4e565f] hover:border-[#007d51] hover:text-[#007d51]"
                      }`}
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>{isPreviewing ? "定位修订" : "在 Word 中逐处审阅"}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={Boolean(applyingFindingId) || !f.suggestion || !f.excerptGrounded}
                    onClick={() => void onApplyFinding(f)}
                    className="h-7 px-3 rounded-[6px] bg-[#007d51] hover:bg-[#009d82] text-white text-[12px] font-medium inline-flex items-center gap-1 transition cursor-pointer disabled:opacity-50"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{isApplying ? "AI 实时修订中…" : "一键采纳修改"}</span>
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(applyingFindingId)}
                    onClick={() => {
                      if (f.riskLevel !== "high") return void onIgnoreFinding(f.id);
                      setIgnoring(f.id);
                      setReason("");
                    }}
                    className="h-7 px-2.5 rounded-[6px] border border-[#e5e8ec] bg-white text-[#4e565f] hover:bg-[#ebeff2] text-[12px] transition cursor-pointer disabled:opacity-50"
                  >
                    忽略风险
                  </button>
                  {ignoring === f.id && <div className="w-full mt-1 space-y-2">
                    <textarea autoFocus aria-label="忽略高风险的理由" value={reason} maxLength={500}
                      placeholder="填写忽略依据，将记录到审计日志（最多 500 字）"
                      className="w-full border border-[#d4dbe0] rounded-[6px] p-2 text-xs focus:border-[#007d51]"
                      onChange={e => setReason(e.target.value)} />
                    <div className="flex gap-3 items-center text-xs">
                      <button type="button" className="rounded-[6px] bg-[#007d51] text-white px-3 py-1.5 disabled:opacity-50"
                        disabled={!reason.trim() || submitting} onClick={async () => {
                          setSubmitting(true);
                          try { await onIgnoreFinding(f.id, reason.trim()); }
                          finally { setSubmitting(false); }
                        }}>确认忽略</button>
                      <button type="button" disabled={submitting} onClick={() => setIgnoring("")}>取消</button>
                    </div>
                  </div>}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
