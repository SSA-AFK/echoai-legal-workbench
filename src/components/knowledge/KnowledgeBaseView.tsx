"use client";

import React, { useMemo, useState } from "react";
import {
  BookOpen,
  Download,
  FlaskConical,
  Lock,
  MessageSquareText,
  Search,
  Shield,
  Unlock,
} from "lucide-react";
import type { KbLibraryItem } from "@/lib/client/api-client";
import type { KbDocumentRecord, KbQaEntryRecord, PlaybookRuleRecord } from "@/lib/types";
import { HitTestTab } from "./HitTestTab";
import { KbDocumentPreviewDrawer } from "./KbDocumentPreviewDrawer";
import { KbDocumentsTab } from "./KbDocumentsTab";
import { PlaybookRulesTab } from "./PlaybookRulesTab";
import { StandardQaTab } from "./StandardQaTab";

export type { KbLibraryItem };

export interface KnowledgeBaseViewProps {
  canManage: boolean;
  kbs: KbLibraryItem[];
  playbookRules: PlaybookRuleRecord[];
  qaEntries: KbQaEntryRecord[];
  onRefreshBootstrap: () => Promise<void>;
  onNotify: (msg: string) => void;
}

export function KnowledgeBaseView({
  canManage,
  kbs,
  playbookRules,
  qaEntries,
  onRefreshBootstrap,
  onNotify,
}: KnowledgeBaseViewProps) {
  const [adminMode, setAdminMode] = useState(false);
  const [subTab, setSubTab] = useState<"kb" | "playbook" | "qa" | "hittest">("kb");
  const [selectedKbId, setSelectedKbId] = useState<string>(kbs[0]?.id || "kb2");
  const [search, setSearch] = useState("");
  const [qaSearch, setQaSearch] = useState("");
  const [previewDoc, setPreviewDoc] = useState<KbDocumentRecord | null>(null);
  const [qaQuestion, setQaQuestion] = useState("");
  const [qaSourceType, setQaSourceType] = useState<"manual" | "hit_test">("manual");

  const activeKb = kbs.find((k) => k.id === selectedKbId) || kbs[0];
  const pendingCount = useMemo(() => qaEntries.filter((q) => q.status === "pending").length, [qaEntries]);
  const approvedCount = useMemo(() => qaEntries.filter((q) => q.status === "approved").length, [qaEntries]);

  const handleToggleAdminMode = () => {
    setAdminMode((prev) => {
      const next = !prev;
      if (!next && subTab === "hittest") {
        setSubTab("kb");
      }
      return next;
    });
  };

  const handleExportQaDataset = () => {
    const approved = qaEntries.filter((q) => q.status === "approved");
    if (approved.length === 0) {
      onNotify("暂无已入库的标准 QA 可导出");
      return;
    }
    const payload = approved.map((q) => ({
      id: q.id,
      kbName: q.kbName,
      category: q.category,
      question: q.question,
      expectedAnswer: q.answer,
      reviewedBy: q.reviewedBy,
      updatedAt: q.updatedAt,
    }));
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `echoai-qa-dataset-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(link.href);
    onNotify(`已导出 ${approved.length} 条标准 QA 评测集（JSON）`);
  };

  return (
    <div className="flex-1 overflow-y-auto px-6 py-11 relative">
      <div className="max-w-[980px] mx-auto">
        <header className="flex flex-wrap items-start justify-between gap-5 mb-5">
          <div>
            <h1 className="flex items-center gap-[9px] text-[20px] font-semibold tracking-[-0.02em] leading-7 text-[#131a22]">
              <BookOpen className="w-5 h-5 text-[#007d51] shrink-0" strokeWidth={1.6} />
              <span>知识库</span>
            </h1>
            <p className="mt-1 text-[13px] leading-5 text-[#9ca3af]">
              由管理员与法务统一维护标准文档、红线规则与标准 QA 口径，普通员工仅可查阅已向其开放的知识库。
            </p>
          </div>

          {canManage && <button
            type="button"
            onClick={handleToggleAdminMode}
            className={`h-8 px-3 rounded-[6px] border text-[13px] inline-flex items-center gap-1.5 transition cursor-pointer ${
              adminMode
                ? "bg-[#fef3c7] border-[#f59e0b] text-[#92400e] font-medium"
                : "bg-white border-[#e5e8ec] text-[#131a22] hover:border-[#007d51] hover:text-[#007d51] hover:bg-[#f3f9f6]"
            }`}
          >
            {adminMode ? <Unlock className="w-[14px] h-[14px]" /> : <Lock className="w-[14px] h-[14px]" />}
            <span>{adminMode ? "维护视图（可编辑与调试）" : "只读视图 · 切入维护视图"}</span>
          </button>}
        </header>

        <div className="flex items-center gap-4 mb-4 flex-wrap">
          <div className="flex items-center gap-1 flex-wrap">
            <button
              type="button"
              onClick={() => setSubTab("kb")}
              className={`h-7 px-2.5 rounded-[6px] text-[13px] inline-flex items-center gap-1.5 transition cursor-pointer ${
                subTab === "kb" ? "bg-[#f3f9f6] text-[#007d51]" : "text-[#4e565f] hover:bg-[#ebeff2]"
              }`}
            >
              <span>知识库文档</span>
              <b className={`font-normal text-[12px] tabular-nums ${subTab === "kb" ? "text-[#007d51]" : "text-[#9ca3af]"}`}>
                {kbs.reduce((acc, k) => acc + k.documents.length, 0)}
              </b>
            </button>
            <button
              type="button"
              onClick={() => setSubTab("playbook")}
              className={`h-7 px-2.5 rounded-[6px] text-[13px] inline-flex items-center gap-1.5 transition cursor-pointer ${
                subTab === "playbook" ? "bg-[#f3f9f6] text-[#007d51]" : "text-[#4e565f] hover:bg-[#ebeff2]"
              }`}
            >
              <Shield className="w-3.5 h-3.5" />
              <span>Playbook 规则</span>
              <b className={`font-normal text-[12px] tabular-nums ${subTab === "playbook" ? "text-[#007d51]" : "text-[#9ca3af]"}`}>
                {playbookRules.length}
              </b>
            </button>
            <button
              type="button"
              onClick={() => setSubTab("qa")}
              className={`h-7 px-2.5 rounded-[6px] text-[13px] inline-flex items-center gap-1.5 transition cursor-pointer ${
                subTab === "qa" ? "bg-[#f3f9f6] text-[#007d51]" : "text-[#4e565f] hover:bg-[#ebeff2]"
              }`}
            >
              <MessageSquareText className="w-3.5 h-3.5" />
              <span>标准 QA 沉淀</span>
              <b className={`font-normal text-[12px] tabular-nums ${subTab === "qa" ? "text-[#007d51]" : "text-[#9ca3af]"}`}>
                {approvedCount}
              </b>
              {adminMode && pendingCount > 0 && (
                <span className="px-1.5 py-[1px] rounded-full bg-[#fef3c7] text-[#92400e] text-[10.5px] font-semibold">
                  待审 {pendingCount}
                </span>
              )}
            </button>

            {adminMode && (
              <button
                type="button"
                onClick={() => setSubTab("hittest")}
                className={`h-7 px-2.5 rounded-[6px] text-[13px] inline-flex items-center gap-1.5 transition cursor-pointer ${
                  subTab === "hittest" ? "bg-[#f3f9f6] text-[#007d51]" : "text-[#4e565f] hover:bg-[#ebeff2]"
                }`}
              >
                <FlaskConical className="w-3.5 h-3.5" />
                <span>命中测试</span>
              </button>
            )}
          </div>

          {subTab === "kb" && (
            <div className="ml-auto relative w-[220px]">
              <Search className="w-[14px] h-[14px] text-[#9ca3af] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="搜索文档"
                className="w-full h-8 pl-[30px] pr-2.5 rounded-[6px] border border-[#e5e8ec] bg-white text-[13px] text-[#131a22] placeholder:text-[#9ca3af] focus:outline-none focus:border-[#007d51] focus:ring-2 focus:ring-[#007d51]/15 transition"
              />
            </div>
          )}

          {subTab === "qa" && (
            <div className="ml-auto flex items-center gap-2">
              {adminMode && (
                <button
                  type="button"
                  onClick={handleExportQaDataset}
                  className="h-8 px-2.5 rounded-[6px] border border-[#e5e8ec] bg-white hover:border-[#007d51] hover:text-[#007d51] hover:bg-[#f3f9f6] text-[12.5px] inline-flex items-center gap-1.5 transition cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>导出评测集</span>
                </button>
              )}
              <div className="relative w-[200px]">
                <Search className="w-[14px] h-[14px] text-[#9ca3af] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  value={qaSearch}
                  onChange={(e) => setQaSearch(e.target.value)}
                  placeholder="搜索标准问答"
                  className="w-full h-8 pl-[30px] pr-2.5 rounded-[6px] border border-[#e5e8ec] bg-white text-[13px] text-[#131a22] placeholder:text-[#9ca3af] focus:outline-none focus:border-[#007d51] focus:ring-2 focus:ring-[#007d51]/15 transition"
                />
              </div>
            </div>
          )}
        </div>

        {subTab === "kb" && (
          <KbDocumentsTab
            kbs={kbs}
            selectedKbId={selectedKbId}
            onSelectKb={setSelectedKbId}
            search={search}
            adminMode={adminMode}
            onPreviewDoc={setPreviewDoc}
            previewDocId={previewDoc?.id ?? null}
            onRefreshBootstrap={onRefreshBootstrap}
            onNotify={onNotify}
          />
        )}

        {subTab === "playbook" && (
          <PlaybookRulesTab
            rules={playbookRules}
            activeKbId={activeKb?.id || "kb2"}
            adminMode={adminMode}
            onRefreshBootstrap={onRefreshBootstrap}
            onNotify={onNotify}
          />
        )}

        {subTab === "qa" && (
          <StandardQaTab
            kbs={kbs}
            qaEntries={qaEntries}
            qaSearch={qaSearch}
            adminMode={adminMode}
            qaQuestion={qaQuestion}
            onQaQuestionChange={setQaQuestion}
            qaSourceType={qaSourceType}
            onQaSourceTypeChange={setQaSourceType}
            onRefreshBootstrap={onRefreshBootstrap}
            onNotify={onNotify}
          />
        )}

        {subTab === "hittest" && adminMode && (
          <HitTestTab
            onPrefillQaFromHitTest={(query) => {
              setQaQuestion(query);
              setQaSourceType("hit_test");
              setSubTab("qa");
            }}
            onNotify={onNotify}
          />
        )}
      </div>

      <KbDocumentPreviewDrawer doc={previewDoc} onClose={() => setPreviewDoc(null)} />
    </div>
  );
}
