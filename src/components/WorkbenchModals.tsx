"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  FileUp,
  Lock,
  Search,
  ShieldCheck,
  Sliders,
  User,
  X,
} from "lucide-react";
import type {
  ContractCategory,
  ContractRecord,
  ConversationRecord,
  ExportFormat,
  Stance,
  UserPreferences,
} from "@/lib/types";

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  preferences: UserPreferences;
  onSavePreferences: (patch: Partial<UserPreferences>) => Promise<void>;
}

export function SettingsModal({ open, onClose, preferences, onSavePreferences }: SettingsModalProps) {
  const [tab, setTab] = useState<"profile" | "review" | "security">("profile");
  const [name, setName] = useState(preferences.name);
  const [stance, setStance] = useState<Stance>(preferences.stance);
  const [exportFmt, setExportFmt] = useState<ExportFormat>(preferences.exportFmt);
  const [fontSize, setFontSize] = useState(preferences.fontSize);
  const [headerFooter, setHeaderFooter] = useState(preferences.headerFooter);
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSavePreferences({ name: name.trim() || preferences.name, stance, exportFmt, fontSize, headerFooter });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "var(--overlay)" }}>
      <div
        className="w-[min(680px,100%)] h-[min(500px,90vh)] bg-white rounded-2xl overflow-hidden flex border border-[#e5e8ec]"
        style={{ boxShadow: "var(--shadow-lg)" }}
      >
        {/* Left Nav */}
        <div className="w-[172px] shrink-0 border-r p-3 flex flex-col gap-1" style={{ background: "var(--side-bg)", borderColor: "var(--border)" }}>
          <div className="px-2 py-2 text-[14px] font-semibold text-[#131a22]">账户与设置</div>
          {(
            [
              { id: "profile", label: "个人资料", icon: User },
              { id: "review", label: "审查偏好", icon: Sliders },
              { id: "security", label: "通用与安全", icon: ShieldCheck },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`w-full px-2.5 py-2 rounded-lg text-[13px] flex items-center gap-2 cursor-pointer ${
                  tab === item.id ? "bg-[#e8f5ef] text-[#007d51] font-medium" : "text-[#4e565f] hover:bg-[#ebeff2]"
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Right Body */}
        <div className="flex-1 flex flex-col min-w-0">
          <div className="h-[52px] px-5 border-b flex items-center justify-between" style={{ borderColor: "var(--border)" }}>
            <span className="font-semibold text-[#131a22]">
              {tab === "profile" ? "个人资料" : tab === "review" ? "审查偏好" : "通用与安全"}
            </span>
            <button type="button" onClick={onClose} className="p-1 rounded-lg hover:bg-[#f4f6f8] cursor-pointer">
              <X className="w-4 h-4 text-[#6b7280]" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-4 text-[13px]">
            {tab === "profile" && (
              <>
                <div className="flex items-center gap-3 pb-3 border-b border-[#f0f2f5]">
                  <div
                    className="w-11 h-11 rounded-full flex items-center justify-center text-white text-[16px] font-semibold"
                    style={{ background: "var(--primary)" }}
                  >
                    {(name || "O").slice(0, 1).toUpperCase()}
                  </div>
                  <div>
                    <div className="font-semibold text-[#131a22]">{preferences.company}</div>
                    <div className="text-[12px] text-[#6b7280]">{preferences.email} · 在线</div>
                  </div>
                </div>

                <div>
                  <label className="block text-[12px] font-medium text-[#4e565f] mb-1">
                    显示姓名（修改后实时同步全站修订与审计执行人）
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-[#dce2e8] focus:outline-none focus:border-[#007d51]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[12px] text-[#6b7280] mb-1">所属部门（管理员只读维护）</label>
                    <div className="h-9 px-3 rounded-lg bg-[#f4f6f8] border border-[#e5e8ec] flex items-center text-[#4e565f]">
                      <Lock className="w-3.5 h-3.5 mr-1.5 text-[#9ca3af]" />
                      {preferences.dept}
                    </div>
                  </div>
                  <div>
                    <label className="block text-[12px] text-[#6b7280] mb-1">企业角色（管理员只读维护）</label>
                    <div className="h-9 px-3 rounded-lg bg-[#f4f6f8] border border-[#e5e8ec] flex items-center text-[#4e565f] truncate">
                      <Lock className="w-3.5 h-3.5 mr-1.5 text-[#9ca3af] shrink-0" />
                      <span className="truncate">{preferences.role}</span>
                    </div>
                  </div>
                </div>
              </>
            )}

            {tab === "review" && (
              <>
                <div>
                  <label className="block text-[12px] font-medium text-[#4e565f] mb-1">默认审查立场</label>
                  <select
                    value={stance}
                    onChange={(e) => setStance(e.target.value as Stance)}
                    className="w-full h-9 px-3 rounded-lg border border-[#dce2e8] bg-white"
                  >
                    <option value="甲方">甲方（采购方 / 数据控制者 / 用人单位）</option>
                    <option value="乙方">乙方（服务方 / 供应商）</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#4e565f] mb-1">默认导出格式</label>
                  <select
                    value={exportFmt}
                    onChange={(e) => setExportFmt(e.target.value as ExportFormat)}
                    className="w-full h-9 px-3 rounded-lg border border-[#dce2e8] bg-white"
                  >
                    <option value="docx-redline">修订稿 Word (.docx 红删绿增)</option>
                    <option value="docx-clean">洁净定稿 Word (.docx)</option>
                    <option value="pdf-report">风险审查归档报告 (PDF/打印)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#4e565f] mb-1">合同正文默认字号</label>
                  <select
                    value={fontSize}
                    onChange={(e) => setFontSize(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-[#dce2e8] bg-white"
                  >
                    <option value="12px">小五 (12px)</option>
                    <option value="13.5px">五号 (13.5px)</option>
                    <option value="15px">小四 (15px)</option>
                    <option value="16px">四号 (16px)</option>
                  </select>
                </div>
                <label className="flex items-center justify-between pt-2">
                  <span className="text-[#131a22]">合同页与导出包含页眉页脚及协议编号</span>
                  <input
                    type="checkbox"
                    checked={headerFooter}
                    onChange={(e) => setHeaderFooter(e.target.checked)}
                    className="w-4 h-4 accent-[#007d51]"
                  />
                </label>
              </>
            )}

            {tab === "security" && (
              <>
                <div className="p-3.5 rounded-xl bg-[#f3f9f6] border border-[#d2ecdd] text-[#006642] space-y-1.5">
                  <div className="font-semibold flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4" />
                    <span>企业数据安全与隐私承诺</span>
                  </div>
                  <p className="text-[12px] leading-relaxed">
                    所有合同正文、版本快照与审计日志均存储在本地 SQLite 数据库中，绝不用于第三方模型训练。未配置外部 API Key 时自动运行在离线演示模式。
                  </p>
                </div>
                <div className="space-y-1.5 text-[12px] text-[#4e565f]">
                  <div className="font-medium text-[#131a22]">常用快捷键</div>
                  <div className="flex justify-between py-1 border-b border-[#f0f2f5]"><span>新建对话</span><kbd className="px-1.5 py-0.5 rounded bg-[#f4f6f8]">Ctrl + N</kbd></div>
                  <div className="flex justify-between py-1 border-b border-[#f0f2f5]"><span>搜索会话与合同</span><kbd className="px-1.5 py-0.5 rounded bg-[#f4f6f8]">Ctrl + K</kbd></div>
                  <div className="flex justify-between py-1"><span>关闭当前弹窗</span><kbd className="px-1.5 py-0.5 rounded bg-[#f4f6f8]">Esc</kbd></div>
                </div>
              </>
            )}
          </div>

          <div className="px-5 py-3 border-t flex justify-end gap-2" style={{ borderColor: "var(--border)" }}>
            <button
              type="button"
              onClick={onClose}
              className="h-8 px-3.5 rounded-lg border border-[#e5e8ec] text-[13px] hover:bg-[#f4f6f8] cursor-pointer"
            >
              取消
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="h-8 px-4 rounded-lg text-[13px] font-medium text-white cursor-pointer"
              style={{ background: "var(--primary)" }}
            >
              {saving ? "保存中..." : "保存设置"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface CloseConfirmModalProps {
  open: boolean;
  onClose: () => void;
  contract: ContractRecord | null;
  pendingHighCount: number;
  acceptedCount: number;
  ignoredCount: number;
  actorName: string;
  onAction: (action: "confirm_lock" | "save_draft" | "discard") => Promise<void>;
}

export function CloseConfirmModal({
  open,
  onClose,
  contract,
  pendingHighCount,
  acceptedCount,
  ignoredCount,
  actorName,
  onAction,
}: CloseConfirmModalProps) {
  const [busy, setBusy] = useState(false);
  if (!open || !contract) return null;

  const run = async (act: "confirm_lock" | "save_draft" | "discard") => {
    setBusy(true);
    try {
      await onAction(act);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "var(--overlay)" }}>
      <div className="w-[min(440px,100%)] bg-white rounded-2xl border border-[#e5e8ec] p-5" style={{ boxShadow: "var(--shadow-lg)" }}>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-[15px] font-semibold text-[#131a22]">确认本地合同修订结果</h3>
          <button type="button" onClick={onClose} className="p-1 rounded hover:bg-[#f4f6f8] cursor-pointer">
            <X className="w-4 h-4 text-[#6b7280]" />
          </button>
        </div>

        <div className="text-[12.5px] text-[#4e565f] space-y-2 mb-4">
          <div className="p-3 rounded-xl bg-[#f8fafb] border border-[#e5e8ec] space-y-1">
            <div><strong>合同名称：</strong>{contract.title}</div>
            <div><strong>当前版本：</strong>{contract.currentVersionLabel} · 执行人：{actorName}</div>
            <div><strong>审查处置：</strong>已采纳 {acceptedCount} 项 · 已忽略 {ignoredCount} 项 · 依据：{contract.kbTitle}</div>
          </div>

          {pendingHighCount > 0 && (
            <div className="p-3 rounded-xl bg-[#fef2f2] border border-[#fecaca] text-[#991b1b] flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                仍有 <strong>{pendingHighCount} 项红色高风险条款</strong> 未经法务处置。依据合规红线门禁（服务端 422 强制校验），高风险清零前禁止锁定定稿。
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 pt-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => run("discard")}
            className="h-8 px-3 rounded-lg text-[12.5px] font-medium text-[#b3261e] hover:bg-[#fdf0ee] cursor-pointer"
          >
            放弃本次修改
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => run("save_draft")}
              className="h-8 px-3 rounded-lg border border-[#e5e8ec] text-[12.5px] font-medium text-[#131a22] hover:bg-[#f4f6f8] cursor-pointer"
            >
              暂存草稿
            </button>
            <button
              type="button"
              disabled={busy || pendingHighCount > 0}
              onClick={() => run("confirm_lock")}
              className="h-8 px-3.5 rounded-lg text-[12.5px] font-medium text-white disabled:opacity-45 cursor-pointer"
              style={{ background: "var(--primary)" }}
            >
              确认应用并锁定定稿
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface UploadContractModalProps {
  open: boolean;
  onClose: () => void;
  defaultStance: Stance;
  onCreated: (contractId: string) => Promise<void>;
}

export function UploadContractModal({ open, onClose, defaultStance, onCreated }: UploadContractModalProps) {
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [counterparty, setCounterparty] = useState("");
  const [category, setCategory] = useState<ContractCategory>("saas");
  const [stance, setStance] = useState<Stance>(defaultStance);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    if (!file && !text.trim()) {
      setErr("请上传 .docx / .pdf / .txt 文件，或直接粘贴合同正文。");
      return;
    }
    setBusy(true);
    try {
      let res: Response;
      if (file) {
        const form = new FormData();
        form.append("file", file);
        if (title.trim()) form.append("title", title.trim());
        form.append("counterparty", counterparty.trim() || "待补充相对方");
        form.append("category", category);
        form.append("stance", stance);
        res = await fetch("/api/contracts", { method: "POST", body: form });
      } else {
        res = await fetch("/api/contracts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: title.trim() || "新建待审合同",
            counterparty: counterparty.trim() || "待补充相对方",
            category,
            stance,
            text: text.trim(),
          }),
        });
      }
      const data = await res.json();
      if (!res.ok) {
        setErr(data.error || "导入合同失败");
        return;
      }
      setFile(null);
      setTitle("");
      setCounterparty("");
      setText("");
      await onCreated(data.contract.id);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "var(--overlay)" }}>
      <form
        onSubmit={handleSubmit}
        className="w-[min(520px,100%)] bg-white rounded-2xl border border-[#e5e8ec] p-5 space-y-3.5"
        style={{ boxShadow: "var(--shadow-lg)" }}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-[15px] font-semibold text-[#131a22]">上传本地合同 · 发起 Playbook 审查</h3>
          <button type="button" onClick={onClose} className="p-1 rounded hover:bg-[#f4f6f8] cursor-pointer">
            <X className="w-4 h-4 text-[#6b7280]" />
          </button>
        </div>

        <label className="block p-4 rounded-xl border-2 border-dashed border-[#cbd2d9] hover:border-[#007d51] bg-[#f9fbfc] text-center cursor-pointer">
          <FileUp className="w-6 h-6 mx-auto mb-1 text-[#007d51]" />
          <div className="text-[13px] font-medium text-[#131a22]">
            {file ? `已选择：${file.name}` : "点击选择 .docx / .pdf / .txt / .md 合同文件"}
          </div>
          <div className="text-[11.5px] text-[#6b7280] mt-0.5">后台自动去噪并切分为带稳定 clauseUid 的结构化条款树</div>
          <input
            type="file"
            accept=".docx,.pdf,.txt,.md"
            className="hidden"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
        </label>

        <div className="grid grid-cols-2 gap-3 text-[13px]">
          <div>
            <label className="block text-[12px] text-[#4e565f] mb-1">合同标题（上传时可留空自动提取）</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="如：云服务采购协议"
              className="w-full h-9 px-3 rounded-lg border border-[#dce2e8]"
            />
          </div>
          <div>
            <label className="block text-[12px] text-[#4e565f] mb-1">相对方名称</label>
            <input
              type="text"
              value={counterparty}
              onChange={(e) => setCounterparty(e.target.value)}
              placeholder="如：星云数科有限公司"
              className="w-full h-9 px-3 rounded-lg border border-[#dce2e8]"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 text-[13px]">
          <div>
            <label className="block text-[12px] text-[#4e565f] mb-1">合同类型（匹配 Playbook）</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as ContractCategory)}
              className="w-full h-9 px-3 rounded-lg border border-[#dce2e8] bg-white"
            >
              <option value="saas">SaaS 协议</option>
              <option value="dpa">数据合规 DPA</option>
              <option value="procurement">采购框架协议</option>
              <option value="labor">劳动与竞业限制</option>
              <option value="other">其他通用合同</option>
            </select>
          </div>
          <div>
            <label className="block text-[12px] text-[#4e565f] mb-1">我方立场</label>
            <select
              value={stance}
              onChange={(e) => setStance(e.target.value as Stance)}
              className="w-full h-9 px-3 rounded-lg border border-[#dce2e8] bg-white"
            >
              <option value="甲方">甲方</option>
              <option value="乙方">乙方</option>
            </select>
          </div>
        </div>

        {!file && (
          <div>
            <label className="block text-[12px] text-[#4e565f] mb-1">或直接粘贴合同正文</label>
            <textarea
              rows={4}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="第一条 服务范围...\n第二条 责任限制..."
              className="w-full p-2.5 rounded-lg border border-[#dce2e8] text-[12.5px]"
            />
          </div>
        )}

        {err && <div className="text-[12px] text-[#b91c1c] bg-[#fef2f2] px-3 py-2 rounded-lg">{err}</div>}

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="h-8 px-3.5 rounded-lg border border-[#e5e8ec] text-[13px] cursor-pointer">
            取消
          </button>
          <button
            type="submit"
            disabled={busy}
            className="h-8 px-4 rounded-lg text-[13px] font-medium text-white cursor-pointer"
            style={{ background: "var(--primary)" }}
          >
            {busy ? "解析导入中..." : "导入并打开审查"}
          </button>
        </div>
      </form>
    </div>
  );
}

interface SearchPaletteProps {
  open: boolean;
  onClose: () => void;
  conversations: ConversationRecord[];
  contracts: ContractRecord[];
  onSelectConversation: (conv: ConversationRecord) => void;
  onSelectContract: (contractId: string) => void;
}

export function SearchPalette({
  open,
  onClose,
  conversations,
  contracts,
  onSelectConversation,
  onSelectContract,
}: SearchPaletteProps) {
  const [q, setQ] = useState("");
  if (!open) return null;

  const lower = q.trim().toLowerCase();
  const matchedConvs = conversations.filter((c) => !lower || c.title.toLowerCase().includes(lower));
  const matchedContracts = contracts.filter(
    (c) => !lower || c.title.toLowerCase().includes(lower) || c.counterparty.toLowerCase().includes(lower)
  );

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-24 p-4" style={{ background: "var(--overlay)" }} onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-[min(560px,100%)] bg-white rounded-2xl border border-[#e5e8ec] overflow-hidden"
        style={{ boxShadow: "var(--shadow-lg)" }}
      >
        <div className="px-4 h-12 border-b flex items-center gap-2.5" style={{ borderColor: "var(--border)" }}>
          <Search className="w-4 h-4 text-[#9ca3af]" />
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="搜索历史会话或本地合同..."
            className="flex-1 text-[13.5px] focus:outline-none"
          />
          <kbd className="text-[11px] px-1.5 py-0.5 rounded bg-[#f4f6f8] text-[#6b7280]">Esc</kbd>
        </div>
        <div className="max-h-80 overflow-y-auto p-2 space-y-2 text-[13px]">
          {matchedContracts.length > 0 && (
            <div>
              <div className="px-2 py-1 text-[11px] font-medium text-[#9ca3af]">本地合同</div>
              {matchedContracts.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    onSelectContract(c.id);
                    onClose();
                  }}
                  className="w-full px-2.5 py-2 rounded-lg hover:bg-[#f3f9f6] flex items-center justify-between text-left cursor-pointer"
                >
                  <span className="font-medium text-[#131a22]">{c.title}</span>
                  <span className="text-[11.5px] text-[#6b7280]">{c.currentVersionLabel} · {c.stance}</span>
                </button>
              ))}
            </div>
          )}
          {matchedConvs.length > 0 && (
            <div>
              <div className="px-2 py-1 text-[11px] font-medium text-[#9ca3af]">历史会话</div>
              {matchedConvs.map((conv) => (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => {
                    onSelectConversation(conv);
                    onClose();
                  }}
                  className="w-full px-2.5 py-2 rounded-lg hover:bg-[#f4f6f8] flex items-center justify-between text-left cursor-pointer"
                >
                  <span className="text-[#131a22]">{conv.title}</span>
                  <span className="text-[11.5px] text-[#9ca3af]">{conv.groupLabel}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
