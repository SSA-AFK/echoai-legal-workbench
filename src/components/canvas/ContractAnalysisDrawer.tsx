"use client";

import { useRef, useState } from "react";
import { X } from "lucide-react";
import { apiClient, type AnalysisResponse } from "@/lib/client/api-client";
import type { Evidence } from "@/lib/domain/analysis";
import type { ContractVersionRecord } from "@/lib/types";

const tabs = ["智能摘要", "条款矛盾", "缺失条款"] as const;
const action = "text-[#007d51] hover:underline focus-visible:outline-2 disabled:opacity-50 cursor-pointer";

export function ContractAnalysisDrawer({ version, onJump }: {
  version: ContractVersionRecord; onJump: (uid: string) => void;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<number>(0);
  const [data, setData] = useState<AnalysisResponse>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function load(semantic = false) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await apiClient.analyzeContract(version.contractId, version.id, semantic);
      if (result.versionId !== version.id) throw new Error("分析版本不一致，请重试");
      setData(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : "加载失败");
    } finally {
      setBusy(false);
    }
  }

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }
  function sources(items: Evidence[]) {
    return items.map(({ clauseUid, originalExcerpt }, index) => (
      <button key={index} className={action + " block text-left mt-1 text-[12px] leading-5"} onClick={() => {
        close();
        onJump(clauseUid);
      }}>
        {version.clauses.find(c => c.clauseUid === clauseUid)?.title || "定位条款"}
        {tab === 1 && <span className="block text-[#4e565f]">「{originalExcerpt}」</span>}
      </button>
    ));
  }
  const missing = data?.checklist.filter(item => !item.source) ?? [];
  return (
    <>
      <button ref={trigger} className={action + " mr-auto font-medium"} aria-expanded={open}
        onClick={() => { setOpen(true); if (!data) void load(); }}>合同分析</button>
      {open && <>
        <div className="cr-log-scrim open" onClick={close} />
        <section className="cr-log-panel open text-[13px] leading-5" role="dialog" aria-label="合同分析"
          onKeyDown={event => { if (event.key === "Escape") close(); }}>
          <div className="flex items-center justify-between px-4 py-3 border-b border-[#e2e7ec]">
            <strong className="text-[#131a22]">合同分析 <span className="font-normal text-[#666f78]">{version.versionLabel}</span></strong>
            <button autoFocus onClick={close} aria-label="收起分析" className="rounded-md p-1 hover:bg-[#ebeff2]"><X size={15} /></button>
          </div>
          <div className="flex gap-1 p-2 bg-[#fafafa]">
            {tabs.map((name, i) => <button key={name} aria-pressed={tab === i} onClick={() => setTab(i)}
              className={"rounded-full border px-2 py-1 text-xs " + (i === tab
                ? "bg-white border-[#e5e8ec] text-[#131a22] font-medium" : "border-transparent hover:bg-[#ebeff2]")}>
              {name}{data && i > 0 ? " " + (i === 1 ? data.conflicts.length : missing.length) : ""}
            </button>)}
          </div>
          <div className="flex-1 overflow-y-auto px-4 pb-4 break-words">
            {busy && <p role="status" className="pt-3">{data ? "正在复核条款语义…" : "正在分析当前版本…"}</p>}
            {error && <p role="alert" className="pt-3 text-[#b3261e]">{error} <button className={action} onClick={() => void load(!!data)}>重试</button></p>}
            {data && <>
              <p className="py-3 text-xs leading-5">{data.enhanced ? "本地规则及 AI 复核" : "本地规则分析"} · 仅供核对，不替代定稿审查。</p>
              {tab === 0 && data.fields.map(field => (
                <div key={field.label} className="border-t border-[#ebeff2] py-2.5">
                  <div className="text-xs text-[#666f78]">{field.label}</div>
                  <p className="mt-1 text-[#131a22]">{field.value}</p>
                  {field.sources.length ? sources(field.sources) : field.value !== "未识别" && <small>来自合同登记信息</small>}
                </div>
              ))}
              {tab === 1 && <>
                {!data.conflicts.length && <p>未检出明显矛盾。请继续核对金额、履约条件及例外约定。</p>}
                {data.conflicts.map((f, i) => <div key={i} className="border-t border-[#ebeff2] py-3">
                  <strong className="text-[#92400e]">{f.label}</strong>
                  <p className="mt-1">{f.value}</p>{sources(f.sources)}
                </div>)}
              </>}
              {tab === 2 && <>
                <p className="mb-2">按合同类型检查 {data.checklist.length} 个主题。未找到相关表述时列为待核对，命中也不代表内容充分。</p>
                {[...missing, ...data.checklist.filter(item => item.source)].map(item => (
                  <div key={item.label} className="border-t border-[#ebeff2] py-2.5">
                    <strong className={item.source ? "text-[#131a22]" : "text-[#92400e]"}>{item.label} · {item.source ? "已找到" : "未找到"}</strong>
                    <p>{item.suggestion}</p>{item.source && sources([item.source])}
                  </div>
                ))}
              </>}
            </>}
          </div>
          {data?.available && !data.enhanced && !error && <div className="p-3 border-t border-[#ebeff2] text-xs leading-5">
            <p>复核会将当前版本条款发送到已配置的模型服务。</p>
            <button disabled={busy} className={action} onClick={() => void load(true)}>发起 AI 语义复核</button>
          </div>}
        </section>
      </>}
    </>
  );
}
