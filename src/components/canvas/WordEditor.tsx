"use client";

import { useEffect, useRef, useState } from "react";
import type { ReviewExportDraft } from "@/lib/types";
import type { SuperDoc } from "superdoc";
import { workspaceFetch } from "@/lib/client/session";

import type { ContractDetailBundle } from "./types";
import type { reviewEdits } from "@/lib/documents/diff";
import { apiClient } from "@/lib/client/api-client";

interface WordReview {
  edits: ReturnType<typeof reviewEdits>;
  preserveLayout: boolean;
  suggestion: string;
}

interface Props {
  reviewDraft: React.RefObject<ReviewExportDraft | undefined>;
  onExport: () => Promise<void>;
  detail: ContractDetailBundle;
  request?: { findingId?: string };
  onReviewClosed: () => void;
  contractId: string;
  versionId: string;
  title: string;
  name: string;
  editable: boolean;
  onDirty: (dirty: boolean) => void;
  onSaved: (versionId: string, message?: string) => Promise<boolean>;
}

let loading: Promise<typeof SuperDoc> | undefined;

function loadSuperDoc() {
  if (!loading) {
    const host = window as Window & { SuperDoc?: typeof SuperDoc; SUPERDOC_ENGINE_CDN_BASE_URL?: string };
    host.SUPERDOC_ENGINE_CDN_BASE_URL = location.origin + "/word";
    loading = new Promise<typeof SuperDoc>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "/word/dist-cdn/superdoc.min.js";
      script.onload = () => host.SuperDoc ? resolve(host.SuperDoc) : reject(new Error("文档组件加载失败"));
      script.onerror = () => reject(new Error("无法加载本地 Word 编辑器"));
      document.head.append(script);
    }).catch(error => {
      loading = undefined;
      throw error;
    });
  }
  return loading;
}

export function WordEditor({ reviewDraft, onExport, contractId, versionId, title, name, editable: canEdit, onDirty, onSaved, detail, request, onReviewClosed }: Props) {
  const lastScroll = useRef(0);
  const surface = useRef<HTMLDivElement>(null);
  const toolbar = useRef<HTMLDivElement>(null);
  const instance = useRef<SuperDoc | null>(null);
  const userName = useRef(name);
  const loadedFile = useRef<File | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const candidates = canEdit ? detail.findings.filter(f => f.status === "pending" && f.excerptGrounded &&
    f.suggestion.trim() && detail.version.clauses.some(c => c.clauseUid === f.clauseUid && c.body !== f.suggestion)) : [];
  const [reviewId, setReviewId] = useState("");
  const [choices, setChoices] = useState("");
  const [reason, setReason] = useState("");
  const finding = candidates.find(f => f.id === reviewId);
  const editable = canEdit && !finding;
  const [review, setReview] = useState<WordReview>();
  const edits = review?.edits ?? [];
  const decisions = choices || "p".repeat(edits.length);
  const cursor = decisions.indexOf("p");
  const current = edits[cursor];
  const refusing = !current && !decisions.includes("a");
  const needsReason = refusing && finding?.riskLevel === "high";
  useEffect(() => {
    reviewDraft.current = finding && choices ? {
      findingId: finding.id, expectedSuggestion: finding.suggestion, choices,
    } : undefined;
    onDirty(dirty || Boolean(finding && choices));
    return () => { reviewDraft.current = undefined; };
  }, [dirty, finding, choices, onDirty, reviewDraft]);

  function selectReview(id: string, confirmed = false) {
    if (!confirmed && choices && !window.confirm("放弃尚未保存的修订选择？")) return;
    if (id && id === reviewId && !choices) return;
    setReview(undefined);
    setChoices("");
    setReason("");
    setReviewId(id);
    if (!id) onReviewClosed();
  }
  useEffect(() => {
    if (!request || dirty || saving) return;
    const match = candidates.find(f => !request.findingId || f.id === request.findingId);
    if (match) selectReview(match.id);
  }, [request]);

  async function confirmReview() {
    if (!finding || current || saving) return;
    setSaving(true);
    setError("");
    try {
      const result = await apiClient.decideFinding(contractId, finding.id, {
        baseVersionId: versionId, status: refusing ? "ignored" : "accepted", applySuggestion: !refusing,
        ignoreReason: needsReason ? reason.trim() : undefined,
        choices: refusing ? undefined : decisions, expectedSuggestion: finding.suggestion,
      });
      const next = (result.version as { id: string } | undefined)?.id ?? versionId;
      const message = refusing ? "已拒绝修订，保留原文" : decisions.includes("r") ? "已保存部分修改，请重新审查" : "已接受修订并保存新版本";
      selectReview("", true);
      if (!(await onSaved(next, message))) throw new Error("已处理，请重新打开最新版本");
    } catch (e) {
      setError(e instanceof Error ? e.message : "修订处理失败");
    } finally {
      setSaving(false);
    }
  }
  const url = "/api/contracts/" + encodeURIComponent(contractId) +
    (finding ? "/findings/" + encodeURIComponent(finding.id) + "?includeEdits=1&choices=" + choices + "&versionId=" : "/document?versionId=") +
    encodeURIComponent(versionId);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const container = surface.current!;
    const controls = toolbar.current!;
    let initialized = false;
    setReady(false);
    setError("");
    async function start() {
      const [Editor, response] = await Promise.all([loadSuperDoc(), workspaceFetch(url, { signal })]);
      if (!response.ok) throw new Error((await response.json()).error || "读取合同失败，请重新打开");
      let blob: Blob;
      let pending = false;
      if (finding) {
        const form = await response.formData();
        const documentPart = form.get("document");
        const metadata = form.get("review");
        if (!(documentPart instanceof Blob) || typeof metadata !== "string") throw new Error("未收到完整的 Word 修订稿");
        const plan: WordReview = JSON.parse(metadata);
        if (plan.suggestion !== finding.suggestion) throw new Error("审查建议已变化，请重新打开合同");
        if (signal.aborted) return;
        setReview(plan);
        pending = choices ? choices.includes("p") : plan.edits.length > 0;
        blob = documentPart;
      } else blob = await response.blob();
      const file = new File([blob], "contract.docx", { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
      if (signal.aborted) return;
      loadedFile.current = file;
      instance.current = new Editor({
        selector: container,
        document: file,
        documentMode: editable ? "editing" : "viewing",
        viewing: { trackedChanges: finding ? "markup" : "original" },
        user: { name: userName.current, email: "local@echoai.invalid" },
        locale: "zh-CN",
        measurementUnit: "cm",
        telemetry: { enabled: false },
        zoom: { mode: "fit-width" },
        ui: { toolbar: editable ? { container: controls } : false },
        onReady: () => {
          if (signal.aborted) return;
          initialized = true;
          setReady(true);
          if (finding && !pending) container.scrollTop = lastScroll.current;
          if (finding && pending) {
            void instance.current?.ui.trackChanges.navigateNext().catch(() => {
              if (!signal.aborted) setError("自动定位失败，请滚动查看修订");
            });
          }
        },
        onEditorUpdate: () => {
          if (!initialized || signal.aborted || !editable) return;
          setDirty(true);
        },
        onContentError: () => { if (!signal.aborted) setError("无法解析这份 Word 文档"); },
        onException: () => { if (!signal.aborted) setError("文档编辑器遇到错误，请下载当前内容后重试"); },
      });
    }
    void start().catch(reason => {
      if (!signal.aborted) setError(reason instanceof Error ? reason.message : "打开文档失败");
    });
    return () => {
      if (finding) lastScroll.current = container.scrollTop;
      controller.abort();
      instance.current?.destroy();
      instance.current = null;
      loadedFile.current = null;
      controls.replaceChildren();
      container.replaceChildren();
    };
  }, [attempt, editable, onDirty, url]);

  async function save(download: boolean) {
    const editor = instance.current;
    if (!editor || saving || !ready || (!download && (!dirty || !editable))) return;
    setSaving(true);
    setError("");
    try {
      // An unchanged document can be downloaded byte-for-byte without reflowing it through the editor.
      const blob = download && !dirty && loadedFile.current
        ? loadedFile.current : await editor.export({ triggerDownload: false });
      if (download) {
        const audit = await workspaceFetch(url, { method: "PATCH" });
        if (!audit.ok) throw new Error("下载记录写入失败，请重试");
        const anchor = document.createElement("a");
        anchor.href = URL.createObjectURL(blob);
        anchor.download = title + ".docx";
        anchor.click();
        setTimeout(() => URL.revokeObjectURL(anchor.href), 1000);
        return;
      }
      const response = await workspaceFetch(url, { method: "POST", body: blob });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "文档保存失败");
      if (instance.current !== editor) return;
      if (!(await onSaved(data.versionId))) throw new Error("已保存，请重新打开最新版本");
      onDirty(false);
      setDirty(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "操作失败，请重试");
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        if (!event.repeat) void save(false);
      }
    }
    window.addEventListener("keydown", shortcut, true);
    return () => window.removeEventListener("keydown", shortcut, true);
  });

  return (
    <section className="flex min-h-0 flex-1 flex-col bg-white" aria-label="Word 文档">
      <link rel="stylesheet" href="/word/dist-cdn/superdoc.min.css" precedence="default" />
      {finding ? <div className="border-b border-[#e5e8ec] bg-[#f3f9f6] px-3 py-2 text-xs space-y-2">
        <div className="flex items-center gap-2">
          <strong className="text-[#007d51]">AI 修订</strong>
          <select aria-label="选择审查条款" className="min-w-0 flex-1 truncate" disabled={saving}
            value={finding.id} onChange={e => selectReview(e.target.value)}>
            {candidates.map(f => {
              const sameTitle = detail.version.clauses.filter(c => c.title === f.clauseTitle);
              const occurrence = sameTitle.findIndex(c => c.clauseUid === f.clauseUid);
              return <option key={f.id} value={f.id}>
                {f.clauseTitle}{sameTitle.length > 1 && occurrence >= 0 ? `（第 ${occurrence + 1} 处）` : ""} · {f.ruleRef}
              </option>;
            })}
          </select>
          <button className="text-[#007d51] disabled:opacity-50" disabled={!ready || saving}
            onClick={async () => {
              setSaving(true);
              try { await onExport(); } finally { setSaving(false); }
            }}>导出修订稿</button>
          <button disabled={saving} onClick={() => selectReview("")}>退出审阅</button>
        </div>
        <p className="max-h-14 overflow-auto text-[#4e565f]">{finding.reason}</p>
        <div className="flex flex-wrap gap-2 items-center" role="status">
          {review?.preserveLayout && <span className="w-full text-[#526057]">保留表格和分节布局，跨边界的文字分处确认。</span>}
          {!review ? null : !edits.length ? <span>仅涉及版式边界，已保留原布局。可退出审阅后核对风险。</span> : current ? <>
            <span>{cursor + 1} / {edits.length}</span>
            <span className="min-w-24 flex-1 max-h-16 overflow-auto">
              <del className="text-red-800">{current.removed.replace(/\n\n?/g, "¶ ")}</del>{" "}
              <ins className="text-[#007d51]">{current.added.replace(/\n\n?/g, "¶ ")}</ins>
            </span>
            {(["a", "r"] as const).map(choice => <button key={choice} disabled={!ready || saving}
              className="border border-[#007d51] text-[#007d51] bg-white rounded-md px-3 py-1.5 disabled:opacity-50 hover:bg-[#e5f5ed]"
              onClick={() => setChoices(decisions.replace("p", choice))}>{choice === "a" ? "接受" : "拒绝"}</button>)}
          </> : <>
            <span>接受 {decisions.split("a").length - 1} 处 · 拒绝 {decisions.split("r").length - 1} 处</span>
            {needsReason && <input className="flex-1 bg-white border rounded px-2 py-1" maxLength={500}
              aria-label="拒绝高风险修订的理由" placeholder="请填写保留原文的理由" value={reason} onChange={e => setReason(e.target.value)} />}
            <button className="bg-[#007d51] text-white rounded-md px-3 py-1.5 disabled:opacity-50"
              disabled={!ready || saving || (needsReason && !reason.trim())} onClick={() => void confirmReview()}>
              {refusing ? "确认拒绝" : "保存修订"}</button>
          </>}
          {choices && <button disabled={saving} onClick={() => {
            const previous = (cursor < 0 ? edits.length : cursor) - 1;
            setChoices(previous > 0 ? decisions.slice(0, previous) + "p".repeat(edits.length - previous) : "");
          }}>撤销上一步</button>}
          {!ready && !error && <span>正在打开修订稿…</span>}
        </div>
      </div> : <div className="flex items-center justify-end gap-3 px-3 py-1.5 border-b border-[#e5e8ec] text-xs">
        <span className="mr-auto text-[#526057]" role="status">
          {saving ? "正在处理…" : !ready ? "正在打开 Word 文档…" : dirty ? "修改尚未保存" : editable ? "整篇编辑 · Ctrl+S 保存" : "只读预览"}
        </span>
        {candidates.length > 0 && <button className="text-[#007d51] disabled:opacity-50" disabled={dirty || saving || !ready}
          onClick={() => selectReview(candidates[0].id)}>AI 修订（{candidates.length}）</button>}
        <button disabled={!ready || saving} className="cursor-pointer text-[#007d51] disabled:opacity-50"
          onClick={() => void save(true)}>下载当前文档</button>
        {editable && <button disabled={!ready || !dirty || saving} className="cursor-pointer bg-[#007d51] text-white px-3 py-1.5 rounded-md disabled:opacity-50"
          onClick={() => void save(false)}>保存新版本</button>}
      </div>}
      {error && <div role="alert" className="p-2 text-sm text-red-800">{error}
        {!dirty && <button className="ml-2 underline" onClick={() => setAttempt(n => n + 1)}>重试</button>}
      </div>}
      <div ref={toolbar} className="shrink-0 min-w-0" inert={saving} />
      <div ref={surface} data-testid="word-surface" className="min-h-0 flex-1 overflow-auto" inert={saving} />
    </section>
  );
}
