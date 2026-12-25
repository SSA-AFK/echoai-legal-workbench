"use client";

import React, { memo, useEffect, useRef } from "react";
import type { Editor } from "@tiptap/react";
import { sanitizeRichHtml } from "@/lib/documents/rich-text";
import type {
  ClauseDiffResult,
  ContractClause,
  ContractRecord,
  ContractVersionRecord,
  UserPreferences,
} from "@/lib/types";
import { TiptapClauseEditor, type ClauseDraft } from "./TiptapClauseEditor";
import type { LiveDiffPreview } from "./types";

const RULER_TICKS = [0, 2, 4, 6, 8, 10, 12, 14, 16];
export const PAPER_BASE_WIDTH = 650;

export interface CanvasPaperPagesProps {
  contract: ContractRecord;
  version: ContractVersionRecord;
  pages: ContractClause[][];
  hasUnsavedDraft: boolean;
  fitWidth: boolean;
  zoom: number;
  customFont: string;
  customSize: string;
  preferences: UserPreferences;
  canEdit: boolean;
  editMode: boolean;
  saving: boolean;
  busyAi: boolean;
  expanded: boolean;
  viewMode: "diff" | "clean";
  diffMap: Map<string, ClauseDiffResult>;
  changedClauseUids: string[];
  diffFocusIdx: number;
  pulsedUid: string | null;
  liveDiffPreview: LiveDiffPreview | null;
  fields: Record<string, string>;
  onFieldChange: (field: string, value: string, original: string) => void;
  draftsRef: React.MutableRefObject<Record<string, ClauseDraft>>;
  focusUid: string | undefined;
  onBeginEdit: (uid: string) => void;
  onDraftChange: (clauseUid: string, draft: ClauseDraft) => void;
  onFocusEditor: (editor: Editor | null) => void;
  onSelectionAiAction: (prompt: string) => Promise<void>;
  onInsertClause: (title: string, body: string) => Promise<void>;
  onFitZoomChange: (fitPercent: number) => void;
  onVisiblePageChange: (page: number) => void;
}

function DocumentField({ label, value, onChange }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  React.useLayoutEffect(() => {
    const node = ref.current;
    // Preserve the caret and IME composition while typing. Sync repeated fields on other pages.
    if (node && node !== document.activeElement && node.textContent !== value) node.textContent = value;
  }, [value]);
  return (
    <span
      ref={ref}
      role="textbox"
      aria-label={label}
      contentEditable="plaintext-only"
      className="inline-block w-full cursor-text whitespace-pre-wrap [overflow-wrap:anywhere] min-h-[1em] hover:bg-[#f3f9f6] focus:outline-1 focus:outline-[#007d51]"
      onInput={event => onChange(event.currentTarget.innerText.replace(/\r/g, ""))}
      onKeyDown={event => {
        if (event.key === "Enter" && !event.nativeEvent.isComposing) event.preventDefault();
      }}
    />
  );
}

export const CanvasPaperPages = memo(function CanvasPaperPages({
  contract,
  version,
  pages,
  hasUnsavedDraft,
  fitWidth,
  zoom,
  customFont,
  customSize,
  preferences,
  canEdit,
  editMode,
  saving,
  busyAi,
  viewMode,
  diffMap,
  changedClauseUids,
  diffFocusIdx,
  pulsedUid,
  liveDiffPreview,
  fields,
  onFieldChange,
  draftsRef,
  focusUid,
  onBeginEdit,
  onDraftChange,
  onFocusEditor,
  onSelectionAiAction,
  onInsertClause,
  onFitZoomChange,
  onVisiblePageChange,
}: CanvasPaperPagesProps) {
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const measure = () => {
      const available = Math.max(240, el.clientWidth);
      const nextFit = Math.max(35, Math.min(100, Math.floor((available / PAPER_BASE_WIDTH) * 100)));
      onFitZoomChange(nextFit);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [onFitZoomChange]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    let rafId: number | null = null;
    const handleScroll = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        const containerRect = el.getBoundingClientRect();
        const anchorY = containerRect.top + containerRect.height * 0.35;
        let bestPage = 1;
        let bestDist = Number.POSITIVE_INFINITY;
        for (let i = 1; i <= pages.length; i++) {
          const pageEl = el.querySelector(`#docx-page-${i}`);
          if (!pageEl) continue;
          const rect = pageEl.getBoundingClientRect();
          if (rect.top <= anchorY && rect.bottom >= anchorY) {
            bestPage = i;
            break;
          }
          const dist = Math.min(Math.abs(rect.top - anchorY), Math.abs(rect.bottom - anchorY));
          if (dist < bestDist) {
            bestDist = dist;
            bestPage = i;
          }
        }
        onVisiblePageChange(bestPage);
      });
    };
    el.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      el.removeEventListener("scroll", handleScroll);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [pages.length, onVisiblePageChange]);

  const partyAName =
    contract.meta.partyA ?? (contract.stance === "甲方" ? preferences.company : contract.counterparty || "待补充甲方");
  const partyBName =
    contract.meta.partyB ?? (contract.stance === "乙方" ? preferences.company : contract.counterparty || "待补充乙方");

  const field = (key: string, label: string, original: string) => editMode ? (
    <DocumentField label={label} value={fields[key] ?? original}
      onChange={value => onFieldChange(key, value, original)} />
  ) : original;

  return (
    <div
      ref={scrollRef}
      data-testid="canvas-paper-scroll"
      className="flex-1 overflow-auto docx-paper-bg relative"
    >
      <div className={`flex flex-col items-center ${fitWidth ? "w-full" : "min-w-full w-max"}`}>
        {/* Sticky Word Ruler */}
        <div
          className="sticky top-0 z-[8] w-full h-[22px] shrink-0 flex items-center justify-center border-b select-none pointer-events-none"
          style={{ background: "#f4f5f7", borderColor: "#d4d8df" }}
          aria-hidden="true"
        >
          <div
            className="docx-ruler-inner h-[14px] relative flex items-end justify-between px-[58px] text-[9px] text-[#7b8492] leading-none border border-[#d0d5dd]"
            style={{
              width: fitWidth ? "100%" : Math.round((PAPER_BASE_WIDTH * zoom) / 100),
              background:
                "linear-gradient(90deg, #e3e6eb 0 56px, #ffffff 56px calc(100% - 56px), #e3e6eb calc(100% - 56px) 100%)",
            }}
          >
            {RULER_TICKS.map((n) => (
              <span key={n}>{n}</span>
            ))}
          </div>
        </div>

        {/* Paginated A4 Pages */}
        <div className="flex flex-col self-stretch" style={{ zoom: zoom / 100 }}>
        {pages.map((pageClauses, pageIdx) => {
          const pageNum = pageIdx + 1;
          const isFirst = pageIdx === 0;
          const isLast = pageIdx === pages.length - 1;
          return (
            <div
              key={pageNum}
              id={`docx-page-${pageNum}`}
              inert={saving}
              className="docx-page flex flex-col justify-between self-center"
              style={{
                width: fitWidth ? "100%" : PAPER_BASE_WIDTH,
                fontFamily: customFont || undefined,
                fontSize: customSize || undefined,
              }}
            >
              <div className="flex-1 text-justify">
                {preferences.headerFooter && (
                  <div className="flex items-baseline justify-between gap-3 pb-1.5 mb-5 border-b border-[#8c959f] text-[10.5px] text-[#59636e] tracking-[0.02em] select-none">
                    <span>{fields.title ?? contract.title}</span>
                    <span>合同编号：{fields.code ?? contract.meta.code ?? contract.id.toUpperCase()}</span>
                  </div>
                )}

                {isFirst && (
                  <div>
                    <div className="flex justify-end items-baseline gap-1 text-[0.9em] text-[#222] mb-3.5">
                      <span>合同编号：</span>
                      <span className="min-w-[120px] inline-block border-b border-[#333] px-1.5 pb-[1px] text-center font-serif">
                        {field("code", "合同编号", contract.meta.code ?? contract.id.toUpperCase())}
                      </span>
                    </div>
                    <h1 className="text-[1.52em] font-bold text-[#000000] text-center tracking-[0.1em] mt-1 mb-[22px] leading-[1.45]">
                      {field("title", "合同标题", contract.title)}
                    </h1>
                    <table className="docx-parties-table">
                      <tbody>
                        <tr>
                          <td className="lbl">甲方（客户）</td>
                          <td className="val">{field("partyA", "甲方名称", partyAName)}</td>
                          <td className="lbl">乙方（服务商）</td>
                          <td className="val">{field("partyB", "乙方名称", partyBName)}</td>
                        </tr>
                        <tr>
                          <td className="lbl">统一社会信用代码</td>
                          <td className="val">{field("partyACode", "甲方统一社会信用代码", contract.meta.partyACode ?? "91310000MA1FL88X20")}</td>
                          <td className="lbl">统一社会信用代码</td>
                          <td className="val">{field("partyBCode", "乙方统一社会信用代码", contract.meta.partyBCode ?? "91110108MA019K6P8R")}</td>
                        </tr>
                        <tr>
                          <td className="lbl">注册地址</td>
                          <td className="val">{field("partyAAddr", "甲方注册地址", contract.meta.partyAAddr ?? "上海市浦东新区张江高科技园区")}</td>
                          <td className="lbl">注册地址</td>
                          <td className="val">{field("partyBAddr", "乙方注册地址", contract.meta.partyBAddr ?? "北京市海淀区中关村软件园")}</td>
                        </tr>
                        <tr>
                          <td className="lbl">法定代表人/代表</td>
                          <td className="val">{field("partyARep", "甲方代表", contract.meta.partyARep ?? "陈明远")}</td>
                          <td className="lbl">法定代表人/代表</td>
                          <td className="val">{field("partyBRep", "乙方代表", contract.meta.partyBRep ?? "林志诚")}</td>
                        </tr>
                        <tr>
                          <td className="lbl">签订地点</td>
                          <td className="val">{field("signPlace", "签订地点", contract.meta.signPlace ?? "上海市浦东新区")}</td>
                          <td className="lbl">签订日期</td>
                          <td className="val">{field("signDate", "签订日期", contract.meta.signDate ?? "2026年12月")}</td>
                        </tr>
                      </tbody>
                    </table>
                    <p className="text-[1em] leading-[1.92] text-[#111] mb-3.5 indent-[2em]">
                      {field("preamble", "合同前言", contract.meta.preamble ?? "鉴于甲方拟采购相关企业服务，乙方具备相应专业资质与履约能力，双方本着平等互利、诚实信用的原则，依据《中华人民共和国民法典》及相关法律法规，经友好协商，达成如下协议条款以资共同遵守：")}
                    </p>
                  </div>
                )}

                <div>
                  {pageClauses.map((clause) => {
                    const diffInfo = diffMap.get(clause.clauseUid);
                    const isLivePreview = liveDiffPreview?.clauseUid === clause.clauseUid;
                    const hasDiff = Boolean(diffInfo?.hasChanges) || isLivePreview;
                    const richHtml =
                      !editMode && !isLivePreview && clause.richHtml ? sanitizeRichHtml(clause.richHtml) : "";
                    const readProps = canEdit
                      ? {
                          title: "点击即可直接编辑本条款",
                          onClick: () => onBeginEdit(clause.clauseUid),
                        }
                      : {};
                    const isFocused =
                      isLivePreview ||
                      (changedClauseUids[diffFocusIdx] === clause.clauseUid && viewMode === "diff");
                    const isPulsed =
                      pulsedUid === clause.clauseUid || Boolean(isLivePreview && liveDiffPreview?.isAnimating);

                    return (
                      <div key={clause.clauseUid}>
                        <div
                          data-clause-uid={clause.clauseUid}
                          className={`cr-clause ${hasDiff && viewMode === "diff" ? "has-diff" : ""} ${
                            isFocused ? "is-focus-diff" : ""
                          } ${isPulsed ? "ai-editing" : ""}`}
                        >
                          <h4 className="text-[1.03em] font-bold text-[#000000] mt-2 mb-1 flex items-baseline justify-between gap-2 leading-[1.6]">
                            <span className="flex w-full gap-1 whitespace-nowrap [&>span]:whitespace-pre-wrap">
                              {clause.clauseNumber} {field("heading:" + clause.clauseUid, `第${clause.orderIndex + 1}项条款标题`, clause.title === clause.clauseNumber ? "" : clause.title)}
                            </span>
                            {isLivePreview ? (
                              <span
                                className="text-[10.5px] font-medium px-1.5 py-[1px] rounded bg-[#f3f9f6] text-[#007d51] whitespace-nowrap shrink-0 select-none"
                                style={{ fontFamily: "var(--font-sans)" }}
                              >
                                {liveDiffPreview.statusLabel}
                              </span>
                            ) : (
                              viewMode === "diff" &&
                              hasDiff && (
                                <span
                                  className="text-[10.5px] font-normal text-[#8a94a0] whitespace-nowrap shrink-0 select-none"
                                  style={{ fontFamily: "var(--font-sans)" }}
                                >
                                  {version.versionLabel} · {version.actor}
                                </span>
                              )
                            )}
                          </h4>

                          {isLivePreview ? (
                            <div className="whitespace-pre-wrap indent-[2em] leading-[1.92] text-[#111111]">
                              {liveDiffPreview.tokens.slice(0, liveDiffPreview.revealedCount).map((tok, idx) => {
                                if (tok.type === "removed") {
                                  return (
                                    <del key={idx} className="diff-del">
                                      {tok.value}
                                    </del>
                                  );
                                }
                                if (tok.type === "added") {
                                  return (
                                    <ins key={idx} className="diff-ins">
                                      {tok.value}
                                    </ins>
                                  );
                                }
                                return <span key={idx}>{tok.value}</span>;
                              })}
                              {liveDiffPreview.isAnimating && <span className="echo-caret" aria-hidden="true" />}
                            </div>
                          ) : editMode ? (
                            <TiptapClauseEditor
                              eager={clause === version.clauses[0]}
                              clauseUid={clause.clauseUid}
                              clauseTitle={clause.title}
                              clauseNumber={clause.clauseNumber}
                              initialBody={draftsRef.current[clause.clauseUid]?.body ?? clause.body}
                              initialRichHtml={draftsRef.current[clause.clauseUid]?.richHtml ?? clause.richHtml}
                              autoFocus={focusUid === clause.clauseUid}
                              busyAi={busyAi || saving}
                              onChange={onDraftChange}
                              onFocusEditor={onFocusEditor}
                              onSelectionAiAction={onSelectionAiAction}
                            />
                          ) : viewMode === "diff" && diffInfo && diffInfo.hasChanges ? (
                            <div
                              {...readProps}
                              className="whitespace-pre-wrap indent-[2em] leading-[1.92] text-[#111111] cursor-text hover:bg-[#0f172a]/[0.018] transition-colors"
                            >
                              {diffInfo.tokens.map((tok, idx) => {
                                if (tok.type === "removed") {
                                  return (
                                    <del key={idx} className="diff-del">
                                      {tok.value}
                                    </del>
                                  );
                                }
                                if (tok.type === "added") {
                                  return (
                                    <ins key={idx} className="diff-ins">
                                      {tok.value}
                                    </ins>
                                  );
                                }
                                return <span key={idx}>{tok.value}</span>;
                              })}
                            </div>
                          ) : richHtml ? (
                            <div
                              {...readProps}
                              className="tiptap-clause-content"
                              dangerouslySetInnerHTML={{ __html: richHtml }}
                            />
                          ) : (
                            <div
                              {...readProps}
                              className="whitespace-pre-wrap indent-[2em] leading-[1.92] text-[#111111]"
                            >
                              {clause.body}
                            </div>
                          )}
                        </div>

                        {clause.clauseUid === "c4" && contract.meta.feeRows && contract.meta.feeRows.length > 0 && (
                          <div className="my-2">
                            <div className="text-[0.94em] font-bold text-center text-[#000] mb-1">
                              {field("feeTableTitle", "费用表标题", contract.meta.feeTableTitle ?? "服务费用明细表")}
                            </div>
                            <table className="docx-data-table">
                              <thead>
                                <tr>
                                  <th>服务模块</th>
                                  <th>规格说明</th>
                                  <th>年度费用（元）</th>
                                </tr>
                              </thead>
                              <tbody>
                                {contract.meta.feeRows.map((row, idx) => (
                                  <tr key={idx}>
                                    <td>{field(`feeRows:${idx}:item`, `第${idx + 1}行项目`, row.item)}</td>
                                    <td>{field(`feeRows:${idx}:spec`, `第${idx + 1}行规格`, row.spec)}</td>
                                    <td className="num">{field(`feeRows:${idx}:amount`, `第${idx + 1}行金额`, row.amount)}</td>
                                  </tr>
                                ))}
                                {contract.meta.feeTotal !== undefined && (
                                  <tr className="font-bold bg-[#fafafa]">
                                    <td colSpan={2}>年度合计（含税）</td>
                                    <td className="num">{field("feeTotal", "年度合计", contract.meta.feeTotal)}</td>
                                  </tr>
                                )}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {isLast && (
                  <div className="mt-4">
                    {canEdit && !hasUnsavedDraft && !saving && (
                      <div className="mt-2.5 flex justify-center">
                        <button
                          type="button"
                          onClick={() =>
                            void onInsertClause(
                              `第${version.clauses.length + 1}条 补充约定`,
                              "双方就未尽事宜另行协商并签署书面补充协议，与本协议具有同等法律效力。"
                            )
                          }
                          className="text-[11.5px] text-[#9ca3af] px-3 py-1 border border-dashed border-[#cbd5e1] rounded-[4px] hover:text-[#007d51] hover:border-[#007d51] hover:bg-[#f3f9f6] transition cursor-pointer"
                          style={{ fontFamily: "var(--font-sans)" }}
                        >
                          + 插入新条款
                        </button>
                      </div>
                    )}

                    {contract.meta.attachments && contract.meta.attachments.length > 0 && (
                      <div className="mt-4 pt-2.5 border-t border-dashed border-[#cbd2d9]">
                        <div className="font-bold text-[#000] mb-1">本协议附件（与本协议具有同等法律效力）：</div>
                        <ol className="m-0 pl-[2em] list-decimal leading-[1.9] text-[#111]">
                          {contract.meta.attachments.map((att, ai) => (
                            <li key={ai}>{field(`attachment:${ai}`, `附件${ai + 1}`, att)}</li>
                          ))}
                        </ol>
                      </div>
                    )}

                    <div className="mt-6 text-[0.98em] text-[#111]">
                      <div className="text-center text-[#333] my-3 mb-7 text-[0.95em]">
                        （以下无正文，为本协议签署页）
                      </div>
                      <div className="grid grid-cols-2 gap-x-8 gap-y-6">
                        <div className="leading-[2.25]">
                          <div>
                            <b className="font-bold text-[#000]">甲方（公章）：</b>
                            {field("partyA", "甲方名称", partyAName)}
                          </div>
                          <div>
                            <b className="font-bold text-[#000]">授权代表（签字）：</b>
                            <span className="inline-block min-w-[96px] border-b border-[#222] px-1 leading-[1.3]">
                              &nbsp;
                            </span>
                          </div>
                          <div>
                            <b className="font-bold text-[#000]">签署日期：</b>
                            {field("signDate", "签订日期", contract.meta.signDate ?? "2026年12月")}
                          </div>
                        </div>
                        <div className="leading-[2.25]">
                          <div>
                            <b className="font-bold text-[#000]">乙方（公章）：</b>
                            {field("partyB", "乙方名称", partyBName)}
                          </div>
                          <div>
                            <b className="font-bold text-[#000]">授权代表（签字）：</b>
                            <span className="inline-block min-w-[96px] border-b border-[#222] px-1 leading-[1.3]">
                              &nbsp;
                            </span>
                          </div>
                          <div>
                            <b className="font-bold text-[#000]">签署日期：</b>
                            {field("signDate", "签订日期", contract.meta.signDate ?? "2026年12月")}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {preferences.headerFooter && (
                <div className="mt-6 pt-2 border-t border-[#cbd2d9] flex items-center justify-center text-[10.5px] text-[#59636e] tabular-nums tracking-[0.04em] select-none">
                  预览第 {pageNum} 页 / 共 {pages.length} 页
                </div>
              )}
            </div>
          );
        })}
        </div>
      </div>
    </div>
  );
});
