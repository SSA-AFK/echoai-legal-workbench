"use client";

import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  FileText,
  FileUp,
  Search,
  ShieldCheck,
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
  const [fontFamily, setFontFamily] = useState(preferences.fontFamily || "");
  const [fontSize, setFontSize] = useState(preferences.fontSize);
  const [headerFooter, setHeaderFooter] = useState(preferences.headerFooter);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setName(preferences.name);
      setStance(preferences.stance);
      setExportFmt(preferences.exportFmt);
      setFontFamily(preferences.fontFamily || "");
      setFontSize(preferences.fontSize);
      setHeaderFooter(preferences.headerFooter);
    }
  }, [open, preferences]);

  if (!open) return null;

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSavePreferences({
        name: name.trim() || preferences.name,
        stance,
        exportFmt,
        fontFamily,
        fontSize,
        headerFooter,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[90] grid place-items-center p-4"
      style={{ background: "rgba(15, 23, 42, 0.26)" }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-pop w-[min(680px,calc(100vw-32px))] h-[min(520px,calc(100vh-48px))] bg-white rounded-[16px] overflow-hidden flex border border-[#e5e8ec]"
        style={{ boxShadow: "var(--shadow-lg)" }}
        role="dialog"
        aria-modal="true"
        aria-label="账户与设置"
      >
        {/* Left Nav (.st-nav) */}
        <nav
          className="w-[172px] shrink-0 border-r px-3 py-4 flex flex-col gap-1"
          style={{ background: "var(--side-bg)", borderColor: "var(--border)" }}
        >
          <div className="px-2 pt-0.5 pb-3 text-[13px] font-semibold tracking-[-0.01em] text-[#131a22]">
            账户与设置
          </div>
          {(
            [
              { id: "profile", label: "个人资料", icon: User },
              { id: "review", label: "审查偏好", icon: FileText },
              { id: "security", label: "通用与安全", icon: ShieldCheck },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`w-full h-[34px] px-2.5 rounded-[6px] text-[13px] flex items-center gap-2 transition cursor-pointer ${
                  active
                    ? "bg-[#f3f9f6] text-[#007d51] font-medium"
                    : "text-[#4e565f] hover:bg-[#ebeff2] hover:text-[#131a22]"
                }`}
              >
                <Icon className={`w-[15px] h-[15px] shrink-0 ${active ? "text-[#007d51]" : ""}`} strokeWidth={1.7} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Right Body (.st-body) */}
        <div className="flex-1 flex flex-col min-w-0 bg-white">
          <header
            className="h-[52px] pl-5 pr-4 border-b flex items-center justify-between shrink-0"
            style={{ borderColor: "var(--side-line)" }}
          >
            <h3 className="text-[15px] font-semibold text-[#131a22]">
              {tab === "profile" ? "个人资料" : tab === "review" ? "审查偏好" : "通用与安全"}
            </h3>
            <button
              type="button"
              onClick={onClose}
              className="w-[22px] h-[22px] rounded-[6px] text-[#9ca3af] hover:bg-[#ebeff2] hover:text-[#131a22] inline-flex items-center justify-center cursor-pointer"
              aria-label="关闭账户与设置"
            >
              <X className="w-[15px] h-[15px]" />
            </button>
          </header>

          <div className="flex-1 overflow-y-auto p-5 text-[13px]">
            {tab === "profile" && (
              <>
                <div className="flex items-center gap-3.5 pb-4 mb-4 border-b border-[#f5f5f5]">
                  <div
                    className="w-[46px] h-[46px] rounded-full grid place-items-center text-white text-[18px] font-semibold shrink-0"
                    style={{ background: "var(--primary)" }}
                  >
                    {(name || "O").slice(0, 1).toUpperCase()}
                  </div>
                  <div>
                    <b className="block text-[15px] font-semibold text-[#131a22]">{name || preferences.name}</b>
                    <small className="block text-[12.5px] text-[#4e565f] mt-0.5">
                      {preferences.company} · {preferences.dept}
                    </small>
                  </div>
                </div>

                <div className="mb-3.5">
                  <label className="block text-[13px] font-medium text-[#131a22] mb-1.5">
                    姓名（同步至修订记录执行人）
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={20}
                    className="w-full max-w-[260px] h-9 px-3 rounded-[10px] border border-[#e5e8ec] text-[13px] focus:outline-none focus:border-[#007d51] focus:ring-[3px] focus:ring-[#f3f9f6] transition"
                  />
                  <p className="mt-1.5 text-[12px] text-[#9ca3af]">
                    修改后将实时更新侧栏显示、首页问候语及后续合同修订留痕中的执行人姓名。
                  </p>
                </div>

                <div className="divide-y divide-[#f5f5f5]">
                  <div className="flex items-center justify-between gap-4 py-3">
                    <div>
                      <b className="block text-[13.5px] font-medium text-[#131a22]">工作邮箱</b>
                      <small className="block text-[12px] text-[#9ca3af] mt-0.5">{preferences.email}</small>
                    </div>
                    <span className="text-[11px] text-[#9ca3af] bg-[#ebeff2] px-2 py-[1px] rounded-full whitespace-nowrap">
                      企业 SSO 绑定
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-4 py-3">
                    <div>
                      <b className="block text-[13.5px] font-medium text-[#131a22]">所属部门</b>
                      <small className="block text-[12px] text-[#9ca3af] mt-0.5">{preferences.dept}</small>
                    </div>
                    <span className="text-[11px] text-[#9ca3af] bg-[#ebeff2] px-2 py-[1px] rounded-full whitespace-nowrap">
                      由管理员维护
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-4 py-3">
                    <div>
                      <b className="block text-[13.5px] font-medium text-[#131a22]">系统角色</b>
                      <small className="block text-[12px] text-[#9ca3af] mt-0.5">{preferences.role}</small>
                    </div>
                    <span className="text-[11px] text-[#9ca3af] bg-[#ebeff2] px-2 py-[1px] rounded-full whitespace-nowrap">
                      由管理员维护
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-4 py-3">
                    <div>
                      <b className="block text-[13.5px] font-medium text-[#131a22]">当前登录设备</b>
                      <small className="block text-[12px] text-[#9ca3af] mt-0.5">Windows · 桌面端 · 当前会话</small>
                    </div>
                    <span className="text-[12px] font-medium px-2.5 py-0.5 rounded-full bg-[#f3f9f6] text-[#007d51]">
                      在线
                    </span>
                  </div>
                </div>
              </>
            )}

            {tab === "review" && (
              <div className="divide-y divide-[#f5f5f5]">
                <div className="flex items-center justify-between gap-4 pb-3">
                  <div>
                    <b className="block text-[13.5px] font-medium text-[#131a22]">默认我方立场</b>
                    <small className="block text-[12px] text-[#9ca3af] mt-0.5">
                      发起新合同审查或上传本地合同时自动选用
                    </small>
                  </div>
                  <select
                    value={stance}
                    onChange={(e) => setStance(e.target.value as Stance)}
                    className="h-8 px-2.5 rounded-[6px] border border-[#e5e8ec] text-[12.5px] bg-white text-[#131a22] cursor-pointer"
                  >
                    <option value="甲方">甲方（采购 / 发包方）</option>
                    <option value="乙方">乙方（供应 / 服务方）</option>
                  </select>
                </div>
                <div className="flex items-center justify-between gap-4 py-3">
                  <div>
                    <b className="block text-[13.5px] font-medium text-[#131a22]">默认导出格式</b>
                    <small className="block text-[12px] text-[#9ca3af] mt-0.5">
                      导出合同交付物时的首选文件类型
                    </small>
                  </div>
                  <select
                    value={exportFmt}
                    onChange={(e) => setExportFmt(e.target.value as ExportFormat)}
                    className="h-8 px-2.5 rounded-[6px] border border-[#e5e8ec] text-[12.5px] bg-white text-[#131a22] cursor-pointer"
                  >
                    <option value="docx-redline">修订稿（Word .docx）</option>
                    <option value="docx-clean">洁净定稿（Word .docx）</option>
                    <option value="pdf-report">风险审查报告（PDF/打印）</option>
                  </select>
                </div>
                <div className="flex items-center justify-between gap-4 py-3">
                  <div>
                    <b className="block text-[13.5px] font-medium text-[#131a22]">合同默认字体</b>
                    <small className="block text-[12px] text-[#9ca3af] mt-0.5">
                      实时应用于右侧 DOCX 合同纸张正文
                    </small>
                  </div>
                  <select
                    value={fontFamily}
                    onChange={(e) => setFontFamily(e.target.value)}
                    className="h-8 px-2.5 rounded-[6px] border border-[#e5e8ec] text-[12.5px] bg-white text-[#131a22] cursor-pointer"
                  >
                    <option value="">默认宋体</option>
                    <option value="FangSong, 'STFangsong', 'Noto Serif SC', serif">仿宋</option>
                    <option value="'SimHei', 'PingFang SC', sans-serif">黑体</option>
                    <option value="KaiTi, 'STKaiti', 'Noto Serif SC', serif">楷体</option>
                    <option value="'Microsoft YaHei', 'PingFang SC', sans-serif">微软雅黑</option>
                  </select>
                </div>
                <div className="flex items-center justify-between gap-4 py-3">
                  <div>
                    <b className="block text-[13.5px] font-medium text-[#131a22]">合同默认字号</b>
                    <small className="block text-[12px] text-[#9ca3af] mt-0.5">
                      符合正式中文法律合同阅读习惯
                    </small>
                  </div>
                  <select
                    value={fontSize}
                    onChange={(e) => setFontSize(e.target.value)}
                    className="h-8 px-2.5 rounded-[6px] border border-[#e5e8ec] text-[12.5px] bg-white text-[#131a22] cursor-pointer"
                  >
                    <option value="12px">小五 (12)</option>
                    <option value="13.5px">五号 (13.5)</option>
                    <option value="15px">小四 (15)</option>
                    <option value="16px">四号 (16)</option>
                    <option value="18px">三号 (18)</option>
                  </select>
                </div>
                <div className="flex items-center justify-between gap-4 py-3">
                  <div>
                    <b className="block text-[13.5px] font-medium text-[#131a22]">显示页眉页脚与协议编号</b>
                    <small className="block text-[12px] text-[#9ca3af] mt-0.5">
                      在右侧 A4 纸张与导出文件顶部/底部自动展示
                    </small>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={headerFooter}
                    onClick={() => setHeaderFooter((v) => !v)}
                    className="st-switch"
                    aria-label="显示页眉页脚与协议编号"
                  />
                </div>
              </div>
            )}

            {tab === "security" && (
              <>
                <div className="p-3.5 rounded-[10px] bg-[#f3f9f6] border border-[#007d51]/[0.22] space-y-1">
                  <b className="flex items-center gap-1.5 text-[13px] font-semibold text-[#007d51]">
                    <ShieldCheck className="w-4 h-4" />
                    <span>企业数据安全与隐私承诺</span>
                  </b>
                  <p className="text-[12.5px] leading-[1.65] text-[#4e565f]">
                    所有合同正文、版本快照与审计日志均存储在本地 SQLite 数据库中，绝不用于第三方模型训练。未配置外部 API Key 时自动运行在离线演示模式。
                  </p>
                </div>
                <div className="mt-4 space-y-1.5">
                  <div className="text-[13px] font-medium text-[#131a22]">常用快捷键</div>
                  <div className="flex items-center justify-between text-[12.5px] text-[#4e565f] py-1">
                    <span>新建对话</span>
                    <kbd className="text-[11px] px-[7px] py-[1px] rounded-[6px] bg-[#ebeff2] text-[#131a22] border border-[#e5e8ec]">
                      ⌘ / Ctrl + N
                    </kbd>
                  </div>
                  <div className="flex items-center justify-between text-[12.5px] text-[#4e565f] py-1">
                    <span>搜索会话与合同</span>
                    <kbd className="text-[11px] px-[7px] py-[1px] rounded-[6px] bg-[#ebeff2] text-[#131a22] border border-[#e5e8ec]">
                      ⌘ / Ctrl + K
                    </kbd>
                  </div>
                  <div className="flex items-center justify-between text-[12.5px] text-[#4e565f] py-1">
                    <span>关闭当前弹窗</span>
                    <kbd className="text-[11px] px-[7px] py-[1px] rounded-[6px] bg-[#ebeff2] text-[#131a22] border border-[#e5e8ec]">
                      Esc
                    </kbd>
                  </div>
                </div>
              </>
            )}
          </div>

          <div
            className="px-5 py-3 border-t flex justify-end gap-2 shrink-0"
            style={{ borderColor: "var(--side-line)" }}
          >
            <button
              type="button"
              onClick={onClose}
              className="h-8 px-3 rounded-[6px] border border-[#e5e8ec] bg-white hover:border-[#007d51] hover:text-[#007d51] hover:bg-[#f3f9f6] text-[13px] transition cursor-pointer"
            >
              取消
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="h-8 px-3.5 rounded-[6px] text-[13px] font-medium text-[#f9fafc] bg-[#007d51] hover:bg-[#009d82] active:scale-[0.97] transition cursor-pointer"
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
    <div
      className="fixed inset-0 z-[90] grid place-items-center p-4"
      style={{ background: "rgba(15, 23, 42, 0.26)" }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-pop w-[min(440px,100%)] bg-white rounded-[14px] p-5"
        style={{ boxShadow: "var(--shadow-lg)" }}
      >
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-[15px] font-semibold text-[#131a22]">确认本地合同修订结果</h3>
          <button
            type="button"
            onClick={onClose}
            className="w-[22px] h-[22px] rounded-[6px] text-[#9ca3af] hover:bg-[#ebeff2] hover:text-[#131a22] inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-[14px] h-[14px]" />
          </button>
        </div>

        <div className="mt-3 p-3.5 rounded-[10px] bg-[#fafafa] border border-[#e5e8ec] text-[13px] leading-[1.65] text-[#131a22] space-y-1">
          <div>
            <strong>合同名称：</strong>
            {contract.title}
          </div>
          <div>
            <strong>当前版本：</strong>
            {contract.currentVersionLabel} · 执行人：{actorName}
          </div>
          <div>
            <strong>审查处置：</strong>已采纳 {acceptedCount} 项 · 已忽略 {ignoredCount} 项 · 依据：{contract.kbTitle}
          </div>
        </div>

        {pendingHighCount > 0 && (
          <div className="mt-2 p-2.5 rounded-[6px] bg-[#d03739]/[0.08] text-[#b91c1c] text-[12.5px] leading-[1.55] flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              仍有 <strong>{pendingHighCount} 项红色高风险条款</strong> 未经法务处置。依据合规红线门禁（服务端 422 强制校验），高风险清零前禁止锁定定稿。
            </div>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 mt-4 flex-wrap">
          <button
            type="button"
            disabled={busy}
            onClick={() => run("discard")}
            className="mr-auto h-8 px-2.5 rounded-[6px] text-[13px] text-[#b3261e] hover:bg-[#fdf0ee] transition cursor-pointer"
          >
            放弃本次修改
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => run("save_draft")}
            className="h-8 px-3 rounded-[6px] border border-[#e5e8ec] bg-white hover:border-[#007d51] hover:text-[#007d51] hover:bg-[#f3f9f6] text-[13px] text-[#131a22] transition cursor-pointer"
          >
            暂存草稿
          </button>
          <button
            type="button"
            disabled={busy || pendingHighCount > 0}
            onClick={() => run("confirm_lock")}
            className="h-8 px-3.5 rounded-[6px] text-[13px] font-medium text-white bg-[#007d51] hover:bg-[#009d82] disabled:opacity-45 disabled:cursor-not-allowed transition cursor-pointer"
          >
            确认应用并锁定定稿
          </button>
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
    <div
      className="fixed inset-0 z-[90] grid place-items-center p-4"
      style={{ background: "rgba(15, 23, 42, 0.26)" }}
      onClick={onClose}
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
            onClick={onClose}
            className="w-[22px] h-[22px] rounded-[6px] text-[#9ca3af] hover:bg-[#ebeff2] hover:text-[#131a22] inline-flex items-center justify-center cursor-pointer"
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

        {err && <div className="text-[12px] text-[#b91c1c] bg-[#d03739]/[0.08] px-3 py-2 rounded-[6px]">{err}</div>}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="h-8 px-3 rounded-[6px] border border-[#e5e8ec] bg-white hover:border-[#007d51] hover:text-[#007d51] text-[13px] cursor-pointer"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={busy}
            className="h-8 px-3.5 rounded-[6px] text-[13px] font-medium text-white bg-[#007d51] hover:bg-[#009d82] cursor-pointer"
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
    <div
      className="fixed inset-0 z-[80] flex justify-center pt-[14vh] px-2 pb-5"
      style={{ background: "var(--overlay)" }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-pop w-[min(580px,100%)] h-max bg-white rounded-[16px] border border-[#e5e8ec] overflow-hidden"
        style={{ boxShadow: "var(--shadow-lg)" }}
      >
        <div className="p-4 border-b flex items-center gap-3" style={{ borderColor: "var(--border)" }}>
          <Search className="w-[18px] h-[18px] text-[#9ca3af] shrink-0" />
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="搜索对话标题或本地合同…"
            className="flex-1 min-w-0 bg-transparent border-0 outline-none text-[14px] text-[#131a22] placeholder:text-[#9ca3af]"
          />
          <kbd className="text-[11px] text-[#9ca3af] border border-[#e5e8ec] rounded-[6px] px-1 whitespace-nowrap">
            ESC
          </kbd>
        </div>
        <div className="max-h-[320px] overflow-y-auto p-2 text-[13px]">
          {matchedContracts.length > 0 && (
            <div>
              <div className="px-2.5 pt-2.5 pb-1 text-[11px] text-[#9ca3af] tracking-[0.02em]">本地合同</div>
              {matchedContracts.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    onSelectContract(c.id);
                    onClose();
                  }}
                  className="w-full px-3 py-2.5 rounded-[10px] text-[#4e565f] hover:bg-[#ebeff2] hover:text-[#131a22] flex items-center justify-between text-left transition cursor-pointer"
                >
                  <span className="font-medium text-[#131a22]">{c.title}</span>
                  <span className="text-[11.5px] text-[#9ca3af]">
                    {c.currentVersionLabel} · {c.stance}
                  </span>
                </button>
              ))}
            </div>
          )}
          {matchedConvs.length > 0 && (
            <div>
              <div className="px-2.5 pt-2.5 pb-1 text-[11px] text-[#9ca3af] tracking-[0.02em]">历史会话</div>
              {matchedConvs.map((conv) => (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => {
                    onSelectConversation(conv);
                    onClose();
                  }}
                  className="w-full px-3 py-2.5 rounded-[10px] text-[#4e565f] hover:bg-[#ebeff2] hover:text-[#131a22] flex items-center justify-between text-left transition cursor-pointer"
                >
                  <span>{conv.title}</span>
                  <span className="text-[11.5px] text-[#9ca3af]">{conv.groupLabel}</span>
                </button>
              ))}
            </div>
          )}
          {matchedContracts.length === 0 && matchedConvs.length === 0 && (
            <div className="p-6 text-center text-[12px] text-[#9ca3af]">没有匹配的对话或合同</div>
          )}
        </div>
      </div>
    </div>
  );
}
