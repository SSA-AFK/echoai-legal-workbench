"use client";

import React, { useEffect, useState } from "react";
import { FileUp, X } from "lucide-react";
import { apiClient } from "@/lib/client/api-client";
import type { ContractCategory, Stance } from "@/lib/types";

export interface UploadContractModalProps {
  open: boolean;
  onClose: () => void;
  defaultStance: Stance;
  onCreated: (contractId: string, notice?: string) => Promise<void>;
}

export function UploadContractModal({ open, onClose, defaultStance, onCreated }: UploadContractModalProps) {
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [counterparty, setCounterparty] = useState("");
  const [category, setCategory] = useState<ContractCategory>("saas");
  const [stance, setStance] = useState<Stance>(defaultStance);
  const [text, setText] = useState("");
  const [autoReview, setAutoReview] = useState(true);
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState<"idle" | "parsing" | "reviewing">("idle");
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setStance(defaultStance);
      setErr(null);
    }
  }, [open, defaultStance]);

  if (!open) return null;

  const handleClose = () => {
    if (!busy) onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    if (!file && !text.trim()) {
      setErr("请上传 .docx / .pdf / .txt 文件，或直接粘贴合同正文。");
      return;
    }
    setBusy(true);
    setStage("parsing");
    try {
      const data = file
        ? await (() => {
            const form = new FormData();
            form.append("file", file);
            if (title.trim()) form.append("title", title.trim());
            form.append("counterparty", counterparty.trim() || "待补充相对方");
            form.append("category", category);
            form.append("stance", stance);
            return apiClient.createContractFromFile(form);
          })()
        : await apiClient.createContractFromText({
            title: title.trim() || "新建待审合同",
            counterparty: counterparty.trim() || "待补充相对方",
            category,
            stance,
            text: text.trim(),
          });

      let notice: string | undefined;
      if (autoReview) {
        setStage("reviewing");
        try {
          const reviewRes = await apiClient.runContractReview(data.contract.id, {
            stance: data.contract.stance,
          });
          const findingsCount = reviewRes.currentFindings?.length ?? reviewRes.findings?.length ?? 0;
          notice =
            findingsCount > 0
              ? `合同已导入并完成 Playbook 初审，识别出 ${findingsCount} 项审查意见`
              : "合同已导入并完成 Playbook 初审，暂未检出红/黄线风险";
        } catch {
          notice = "合同已导入，自动初审未完成，可进入合同后手动点击审查重试";
        }
      }

      setFile(null);
      setTitle("");
      setCounterparty("");
      setText("");
      await onCreated(data.contract.id, notice);
      onClose();
    } catch (error) {
      setErr(error instanceof Error ? error.message : "导入合同失败");
    } finally {
      setBusy(false);
      setStage("idle");
    }
  };

  return (
    <div
      className="fixed inset-0 z-[90] grid place-items-center p-4"
      style={{ background: "rgba(15, 23, 42, 0.26)" }}
      onClick={handleClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="animate-pop w-[min(520px,100%)] bg-white rounded-[14px] p-5 space-y-3.5"
        style={{ boxShadow: "var(--shadow-lg)" }}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-[15px] font-semibold text-[#131a22]">上传本地合同 · 发起审查</h3>
          <button
            type="button"
            disabled={busy}
            onClick={handleClose}
            className="w-[22px] h-[22px] rounded-[6px] text-[#9ca3af] hover:bg-[#ebeff2] hover:text-[#131a22] disabled:opacity-45 disabled:cursor-not-allowed inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-[14px] h-[14px]" />
          </button>
        </div>

        <label className="block p-4 rounded-[10px] border-2 border-dashed border-[#cbd2d9] hover:border-[#007d51] bg-[#fafafa] text-center cursor-pointer transition">
          <FileUp className="w-6 h-6 mx-auto mb-1 text-[#007d51]" />
          <div className="text-[13px] font-medium text-[#131a22]">
            {file ? `已选择：${file.name}` : "点击选择 .docx / .pdf / .txt / .md 合同文件"}
          </div>
          <div className="text-[11.5px] text-[#9ca3af] mt-0.5">后台自动去噪并切分为带稳定 clauseUid 的结构化条款树</div>
          <input
            type="file"
            accept=".docx,.pdf,.txt,.md"
            className="hidden"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
        </label>

        <div className="grid grid-cols-2 gap-3 text-[13px]">
          <div>
            <label className="block text-[12.5px] font-medium text-[#131a22] mb-1">合同标题</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="上传时可留空自动提取"
              className="w-full h-9 px-3 rounded-[10px] border border-[#e5e8ec] focus:outline-none focus:border-[#007d51]"
            />
          </div>
          <div>
            <label className="block text-[12.5px] font-medium text-[#131a22] mb-1">相对方名称</label>
            <input
              type="text"
              value={counterparty}
              onChange={(e) => setCounterparty(e.target.value)}
              placeholder="如：星云数科有限公司"
              className="w-full h-9 px-3 rounded-[10px] border border-[#e5e8ec] focus:outline-none focus:border-[#007d51]"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 text-[13px]">
          <div>
            <label className="block text-[12.5px] font-medium text-[#131a22] mb-1">合同类型</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as ContractCategory)}
              className="w-full h-9 px-3 rounded-[10px] border border-[#e5e8ec] bg-white focus:outline-none focus:border-[#007d51]"
            >
              <option value="saas">SaaS 协议</option>
              <option value="dpa">数据合规 DPA</option>
              <option value="procurement">采购框架协议</option>
              <option value="labor">劳动与竞业限制</option>
              <option value="other">其他通用合同</option>
            </select>
          </div>
          <div>
            <label className="block text-[12.5px] font-medium text-[#131a22] mb-1">我方立场</label>
            <select
              value={stance}
              onChange={(e) => setStance(e.target.value as Stance)}
              className="w-full h-9 px-3 rounded-[10px] border border-[#e5e8ec] bg-white focus:outline-none focus:border-[#007d51]"
            >
              <option value="甲方">甲方</option>
              <option value="乙方">乙方</option>
            </select>
          </div>
        </div>

        {!file && (
          <div>
            <label className="block text-[12.5px] font-medium text-[#131a22] mb-1">或直接粘贴合同正文</label>
            <textarea
              rows={4}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={"第一条 服务范围...\n第二条 责任限制..."}
              className="w-full p-2.5 rounded-[10px] border border-[#e5e8ec] text-[12.5px] focus:outline-none focus:border-[#007d51]"
            />
          </div>
        )}

        <label className="flex items-start gap-2.5 p-3 rounded-[10px] border border-[#e5e8ec] bg-[#fafafa] hover:border-[#007d51]/40 transition cursor-pointer select-none">
          <input
            type="checkbox"
            checked={autoReview}
            onChange={(e) => setAutoReview(e.target.checked)}
            disabled={busy}
            className="mt-0.5 w-4 h-4 rounded accent-[#007d51] cursor-pointer shrink-0"
          />
          <span className="min-w-0">
            <span className="block text-[13px] font-medium text-[#131a22]">
              上传后自动按 Playbook 初审
            </span>
            <span className="block text-[11.5px] text-[#6b7280] mt-0.5">
              上传后立即排查红/黄线风险，不增加版本号
            </span>
          </span>
        </label>

        {err && <div className="text-[12px] text-[#b91c1c] bg-[#d03739]/[0.08] px-3 py-2 rounded-[6px]">{err}</div>}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={handleClose}
            className="h-8 px-3 rounded-[6px] border border-[#e5e8ec] bg-white hover:border-[#007d51] hover:text-[#007d51] disabled:opacity-45 disabled:cursor-not-allowed text-[13px] cursor-pointer"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={busy}
            className="h-8 px-3.5 rounded-[6px] text-[13px] font-medium text-white bg-[#007d51] hover:bg-[#009d82] disabled:opacity-65 disabled:cursor-not-allowed cursor-pointer"
          >
            {stage === "parsing"
              ? "正在解析合同…"
              : stage === "reviewing"
                ? "正在执行 Playbook 初审…"
                : "导入并打开审查"}
          </button>
        </div>
      </form>
    </div>
  );
}
