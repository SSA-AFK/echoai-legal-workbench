"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AlertTriangle, ClipboardCheck, Search, Upload, X } from "lucide-react";
import type { ContractRecord } from "@/lib/types";
import { ContractCard } from "./ContractCard";
import {
  readLedgerFiltersFromUrl,
  syncLedgerFiltersToUrl,
  type LedgerQueueFilter,
} from "./ledger-filters";

export interface ContractLedgerViewProps {
  contracts: ContractRecord[];
  onOpenContract: (contractId: string) => void;
  onOpenUpload: () => void;
  onDeleteContract: (contractId: string) => Promise<void>;
}

export function ContractLedgerView({
  contracts,
  onOpenContract,
  onOpenUpload,
  onDeleteContract,
}: ContractLedgerViewProps) {
  const [queue, setQueue] = useState<LedgerQueueFilter>(() => readLedgerFiltersFromUrl().queue);
  const [cat, setCat] = useState<string>(() => readLedgerFiltersFromUrl().cat);
  const [search, setSearch] = useState<string>(() => readLedgerFiltersFromUrl().search);
  const [pendingDelete, setPendingDelete] = useState<ContractRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    syncLedgerFiltersToUrl({ queue, cat, search });
  }, [queue, cat, search]);

  useEffect(() => {
    const onPopState = () => {
      const next = readLedgerFiltersFromUrl();
      setQueue(next.queue);
      setCat(next.cat);
      setSearch(next.search);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    if (!pendingDelete) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !deleting) {
        setPendingDelete(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pendingDelete, deleting]);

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

  const handleConfirmDelete = async () => {
    if (!pendingDelete || deleting) return;
    setDeleting(true);
    try {
      await onDeleteContract(pendingDelete.id);
      setPendingDelete(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto px-8 py-7 bg-[#f9fafb]">
      <div className="max-w-[1140px]">
        <header className="flex flex-wrap items-start justify-between gap-5 mb-5">
          <div>
            <h1 className="flex items-center gap-[9px] text-[21px] font-semibold tracking-[-0.02em] leading-7 text-[#131a22]">
              <ClipboardCheck className="w-5 h-5 text-[#007d51] shrink-0" strokeWidth={1.7} />
              <span>合同审查</span>
            </h1>
            <p className="mt-1 text-[13px] leading-5 text-[#4e565f]">
              管理和审查你的企业合同，鼠标移至卡片下方信息区或使用键盘聚焦可快速操作；已定稿合同受合规留痕保护。
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <span className="text-[13px] text-[#4e565f] tabular-nums mr-1">共 {contracts.length} 份合同</span>
            <button
              type="button"
              onClick={onOpenUpload}
              className="h-9 px-4 rounded-[8px] bg-[#007d51] hover:bg-[#009d82] active:scale-[0.98] text-[13.5px] font-medium text-[#f9fafc] inline-flex items-center gap-1.5 shadow-[0_1px_2px_rgba(0,125,81,0.22)] transition cursor-pointer"
            >
              <Upload className="w-[15px] h-[15px]" strokeWidth={1.9} />
              <span>上传合同</span>
            </button>
          </div>
        </header>

        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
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
                  className={`inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-[8px] border text-[13px] transition cursor-pointer ${
                    active
                      ? "border-[#e5e8ec] bg-white text-[#131a22] font-semibold shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
                      : "border-transparent bg-transparent text-[#4e565f] hover:bg-[#ebeff2]"
                  }`}
                >
                  <span>{p.label}</span>
                  <b
                    className={`px-1.5 rounded-full text-[11.5px] font-medium tabular-nums ${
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
              aria-label="按合同类型筛选"
              className="h-[34px] px-2.5 rounded-[8px] border border-[#e5e8ec] text-[13px] bg-white text-[#131a22] focus:outline-none focus:border-[#007d51]"
            >
              <option value="all">全部类型</option>
              <option value="saas">SaaS 协议</option>
              <option value="dpa">数据合规 DPA</option>
              <option value="procurement">采购框架</option>
              <option value="labor">劳动与竞业</option>
              <option value="other">其他合同</option>
            </select>
            <div className="relative w-[220px]">
              <Search className="w-[14px] h-[14px] text-[#9ca3af] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="搜合同名称、相对方"
                className="w-full h-[34px] pl-[30px] pr-2.5 rounded-[8px] border border-[#e5e8ec] bg-white text-[13px] text-[#131a22] placeholder:text-[#9ca3af] focus:outline-none focus:border-[#007d51] focus:ring-2 focus:ring-[#007d51]/15 transition"
              />
            </div>
          </div>
        </div>

        {filtered.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {filtered.map((c) => (
              <ContractCard
                key={c.id}
                contract={c}
                onOpen={onOpenContract}
                onRequestDelete={setPendingDelete}
              />
            ))}
          </div>
        ) : (
          <div className="bg-white rounded-[14px] border border-[#e5e8ec] py-14 px-6 text-center text-[14px] text-[#4e565f]">
            <p className="mb-3">
              {contracts.length === 0 ? "当前还没有待审查的合同" : "没有符合筛选条件的合同审查记录"}
            </p>
            <div className="flex items-center justify-center gap-2.5">
              {contracts.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setQueue("all");
                    setCat("all");
                    setSearch("");
                  }}
                  className="h-8 px-3.5 rounded-[8px] border border-[#e5e8ec] bg-white hover:border-[#007d51] hover:text-[#007d51] text-[13px] cursor-pointer transition"
                >
                  查看全部合同
                </button>
              )}
              <button
                type="button"
                onClick={onOpenUpload}
                className="h-8 px-3.5 rounded-[8px] bg-[#007d51] hover:bg-[#009d82] text-white text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>上传合同</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {pendingDelete && (
        <div
          className="fixed inset-0 z-[95] grid place-items-center p-4"
          style={{ background: "rgba(15, 23, 42, 0.36)" }}
          onClick={() => {
            if (!deleting) setPendingDelete(null);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-pop w-[min(420px,calc(100vw-32px))] bg-white rounded-[16px] border border-[#e5e8ec] p-6"
            style={{ boxShadow: "var(--shadow-lg)" }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-contract-title"
          >
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-full bg-[#fef2f2] text-[#d03739] flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" strokeWidth={1.9} />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <h3 id="delete-contract-title" className="text-[16px] font-semibold text-[#131a22] leading-6">
                    确认删除合同？
                  </h3>
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={() => setPendingDelete(null)}
                    aria-label="关闭弹窗"
                    className="w-7 h-7 -mt-1 -mr-1 rounded-[6px] text-[#9ca3af] hover:bg-[#ebeff2] hover:text-[#131a22] inline-flex items-center justify-center cursor-pointer disabled:opacity-40"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <p className="mt-2 text-[13.5px] leading-relaxed text-[#4e565f]">
                  确定要删除合同 <span className="font-semibold text-[#131a22]">「{pendingDelete.title}」</span> 吗？
                </p>
                <p className="mt-1.5 text-[12.5px] leading-5 text-[#6b7280]">
                  删除后，该合同的所有历史版本、风险审查结果与审计记录将一并移除，且无法恢复。
                </p>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setPendingDelete(null)}
                className="h-9 px-4 rounded-[8px] border border-[#e5e8ec] bg-white hover:bg-[#f4f6f8] text-[13px] font-medium text-[#4e565f] transition cursor-pointer disabled:opacity-50"
              >
                取消
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="h-9 px-4 rounded-[8px] bg-[#d03739] hover:bg-[#b91c1c] text-white text-[13px] font-medium transition cursor-pointer disabled:opacity-50"
              >
                {deleting ? "删除中..." : "确认删除"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
