"use client";

import React, { useMemo, useState } from "react";
import { X } from "lucide-react";
import type { AuditEventRecord } from "@/lib/types";

export interface CanvasAuditDrawerProps {
  open: boolean;
  currentVersionLabel: string;
  auditEvents: AuditEventRecord[];
  onClose: () => void;
  onJumpToClause: (clauseUid: string) => void;
}

export function CanvasAuditDrawer({
  open,
  currentVersionLabel,
  auditEvents,
  onClose,
  onJumpToClause,
}: CanvasAuditDrawerProps) {
  const [auditTab, setAuditTab] = useState<"all" | "edit" | "audit">("all");
  const [auditLimit, setAuditLimit] = useState(12);

  const filteredAudit = useMemo(() => {
    if (auditTab === "all") return auditEvents;
    return auditEvents.filter((e) => e.kind === auditTab);
  }, [auditEvents, auditTab]);

  return (
    <>
      <div onClick={onClose} className={`cr-log-scrim ${open ? "open" : ""}`} />
      <div className={`cr-log-panel ${open ? "open" : ""}`} aria-hidden={!open} aria-label="修订与审计记录">
        <div
          className="px-4 py-3 border-b flex items-center justify-between gap-2 shrink-0"
          style={{ borderColor: "var(--border)" }}
        >
          <div className="text-[13.5px] font-semibold text-[#131a22]">
            修订与审计记录
            <small className="font-normal text-[#9ca3af] text-[12px] ml-1.5">
              {currentVersionLabel} · {auditEvents.length} 条
            </small>
          </div>
          <button
            type="button"
            onClick={onClose}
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
              { id: "all", label: "全部" },
              { id: "edit", label: "正文修改" },
              { id: "audit", label: "确认与导出" },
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
                onClick={() => ev.clauseUid && onJumpToClause(ev.clauseUid)}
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
    </>
  );
}
