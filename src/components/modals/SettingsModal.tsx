"use client";

import { AccountPanel } from "./AccountPanel";
import { leaveWorkspace } from "@/lib/client/session";
import React, { useEffect, useState } from "react";
import { FileText, ShieldCheck, User, X } from "lucide-react";
import type { ExportFormat, Stance, UserPreferences } from "@/lib/types";

export interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  preferences: UserPreferences;
  onSavePreferences: (patch: Partial<UserPreferences>) => Promise<void>;
}

export function SettingsModal({ open, onClose, preferences, onSavePreferences }: SettingsModalProps) {
  const [tab, setTab] = useState<"profile" | "review" | "security" | "account">("profile");
  const [email, setEmail] = useState(preferences.email);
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
      setEmail(preferences.email);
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
        email: email.trim(),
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
        <nav
          className="w-[116px] sm:w-[172px] shrink-0 border-r px-3 py-4 flex flex-col gap-1"
          style={{ background: "var(--side-bg)", borderColor: "var(--border)" }}
        >
          <div className="px-2 pt-0.5 pb-3 text-[13px] font-semibold tracking-[-0.01em] text-[#131a22]">
            账户与设置
          </div>
          {(
            [
              { id: "profile", label: "个人资料", icon: User },
              { id: "review", label: "审查偏好", icon: FileText },
              { id: "account", label: "账号与权限", icon: ShieldCheck },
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
          <button className="mt-auto py-2 rounded-lg text-red-700 hover:bg-red-50 cursor-pointer" onClick={async () => {
            if (!confirm("退出会清除本标签页未保存的草稿，确认退出？")) return;
            try {
              const res = await fetch("/api/auth", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "logout" }) });
              if (res.ok) leaveWorkspace();
              else alert("退出失败，请重试");
            } catch { alert("连接失败，请重试"); }
          }}>退出登录</button>
        </nav>

        <div className="flex-1 flex flex-col min-w-0 bg-white">
          <header
            className="h-[52px] pl-5 pr-4 border-b flex items-center justify-between shrink-0"
            style={{ borderColor: "var(--side-line)" }}
          >
            <h3 className="text-[15px] font-semibold text-[#131a22]">
              {tab === "profile" ? "个人资料" : tab === "review" ? "审查偏好" : tab === "account" ? "账号与权限" : "通用与安全"}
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
            {tab === "account" && <AccountPanel />}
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
                      <input type="email" aria-label="工作邮箱" placeholder="联系邮箱（不改变登录账号）" value={email} onChange={e => setEmail(e.target.value)} className="max-w-full w-56 p-1 border-b border-[var(--border)]" />
                    </div>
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
                      <small className="block text-[12px] text-[#9ca3af] mt-0.5">当前浏览器</small>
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
                    合同、版本和审计记录保存在本机。在线对话、审查、修订及语义复核可能将相关内容发送至已配置的模型服务。合同分析默认在本机执行，编辑草稿暂存于当前浏览器标签页。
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
              hidden={tab === "account"}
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
