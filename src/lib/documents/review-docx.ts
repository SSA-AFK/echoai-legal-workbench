import JSZip from "jszip";
import { DOMParser, XMLSerializer } from "@xmldom/xmldom";
import { HttpError } from "@/lib/http";
import type { ContractClause, ReviewFindingRecord, ReviewExportDraft } from "@/lib/types";
import { reviewEdits } from "./diff";

type Anchor = { clauses: ContractClause[]; clauseUid: string };
const compact = (value: string) => value.replace(/\s/g, "");

function locateBody(flat: string, needle: string, anchor?: Anchor) {
  const first = flat.indexOf(needle);
  if (needle && first >= 0 && first === flat.lastIndexOf(needle) &&
    (!anchor || anchor.clauses.filter(c => compact(c.body) === needle).length === 1)) return first;
  if (needle && first >= 0 && anchor) {
    const { clauses, clauseUid } = anchor;
    const target = clauses.find(c => c.clauseUid === clauseUid);
    // Prefer a heading plus body. Equal headings are disambiguated by document order
    // only when every occurrence is accounted for in this exact contract version.
    for (const heading of new Set([compact(target?.title ?? ""), ""])) {
      const key = heading + needle;
      const peers = clauses.filter(c => compact(c.body) === needle && (!heading || compact(c.title) === heading));
      const ordinal = peers.findIndex(c => c.clauseUid === clauseUid);
      const matches: number[] = [];
      for (let at = flat.indexOf(key); at >= 0 && matches.length <= peers.length; at = flat.indexOf(key, at + key.length))
        matches.push(at + heading.length);
      if (ordinal >= 0 && matches.length === peers.length) return matches[ordinal];
    }
  }
  throw new HttpError(422, "Word 原文与当前条款的标题或位置不一致，请重新核对文档版本");
}

type Edit = ReturnType<typeof reviewEdits>[number];
type Boundary = { start: number; end: number };

// A cell or section boundary belongs to the template. Split a replacement there
// and keep the replacement text at the first affected location.
function splitAtBoundaries(body: string, edit: Edit, boundaries: Boundary[]): Edit[] {
  const end = edit.start + edit.removed.length;
  let start = edit.start;
  const result: Edit[] = [];
  function emit(until: number) {
    if (until <= start) return;
    result.push({ start, removed: body.slice(start, until), added: result.length ? "" : edit.added });
  }
  for (const boundary of boundaries) {
    if (boundary.end <= start || boundary.start >= end) continue;
    emit(boundary.start);
    start = boundary.end;
  }
  emit(end);
  if (!result.length && edit.added) result.push({ ...edit, removed: "" });
  return result;
}

export async function reviewDocx(bytes: Uint8Array, body: string, suggestion: string, choices: string, imported = false, anchor?: Anchor) {
  return (await renderWordReview(bytes, body, suggestion, choices, imported, anchor)).file;
}

export async function renderWordReview(bytes: Uint8Array, body: string, suggestion: string, choices: string, imported = false, anchor?: Anchor) {
  const { file, results } = await renderBatch(bytes, imported, [{ body, anchor, proposals: [{ suggestion, choices }] }], false);
  return { file, ...results[0] };
}

type Target = { body: string; anchor?: Anchor; proposals: { suggestion: string; choices: string }[] };

export async function exportWordReview(bytes: Uint8Array, imported: boolean, clauses: ContractClause[],
  findings: ReviewFindingRecord[], draft?: ReviewExportDraft) {
  const pending = findings.filter(f => f.status === "pending" && f.excerptGrounded && f.suggestion.trim());
  if (draft && !pending.some(f => f.id === draft.findingId && f.suggestion === draft.expectedSuggestion))
    throw new HttpError(409, "审查建议已变化，请重新打开合同");
  const targets: Target[] = [];
  for (const clause of clauses) {
    const proposals = pending.filter(f => f.clauseUid === clause.clauseUid && f.suggestion !== clause.body)
      .map(f => ({ suggestion: f.suggestion, choices: draft?.findingId === f.id ? draft.choices : "" }));
    if (proposals.length) targets.push({ body: clause.body, anchor: { clauses, clauseUid: clause.clauseUid }, proposals });
  }
  if (!targets.length) return bytes;
  return (await renderBatch(bytes, imported, targets.reverse(), true)).file;
}

// Locate all clauses against the same source and write the package just once.
async function renderBatch(bytes: Uint8Array, imported: boolean, targets: Target[], native: boolean) {
  const zip = await JSZip.loadAsync(bytes);
  const xml = await zip.file("word/document.xml")?.async("string");
  if (!xml) throw new HttpError(422, "无法读取 Word 正文");
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  const ns = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  const element = (name: string) => doc.createElementNS(ns, "w:" + name);
  // Compare structure and properties, not the paragraphs whose text is being edited.
  // Never persist a Word revision if it has changed the template's grid or sections.
  const serializer = new XMLSerializer();
  const layoutProperties = new Set(["tblPr", "tblGrid", "tblPrEx", "trPr", "tcPr", "sectPr"]);
  function layoutSnapshot() {
    const entries: string[] = [];
    for (const node of Array.from(doc.getElementsByTagNameNS(ns, "*"))) {
      if (["tbl", "tr", "tc"].includes(node.localName)) entries.push(node.localName);
      if (layoutProperties.has(node.localName)) entries.push(serializer.serializeToString(node));
    }
    return JSON.stringify(entries);
  }
  const originalLayout = layoutSnapshot();
  const parts: { node: Element; start: number; end: number }[] = [];
  let text = "";
  let revision = 0;
  for (const node of Array.from(doc.getElementsByTagName("*"))) {
    if (node.namespaceURI !== ns) continue;
    revision = Math.max(revision, Number(node.getAttribute("w:id")) || 0);
    // Mammoth separates paragraphs with a blank line, while our exporter uses soft breaks.
    const start = text.length;
    switch (node.localName) {
      case "p": text += imported ? "\n\n" : "\n"; break;
      case "br": case "cr": text += "\n"; break;
      case "tab": text += "\t"; break;
      case "t": text += node.textContent ?? ""; break;
    }
    if (text.length > start) parts.push({ node, start, end: text.length });
  }
  const flat = compact(text);
  const offsets: number[] = [];
  for (let i = 0; i < text.length; i++) if (!/\s/.test(text[i])) offsets.push(i);
  const results = [];
  for (const { body, anchor, proposals } of targets) {
    const base = locateBody(flat, compact(body), anchor);
    const exact = text.startsWith(body, offsets[base]) ? offsets[base] : -1;
    // Imported text extraction trims indentation and may skip soft line breaks.
    // Anchor both ends independently so an edit can span those gaps.
    const positions: number[] = [];
    for (let i = 0, index = base; i < body.length; i++) {
      if (!/\s/.test(body[i])) positions[i] = offsets[index++];
      else positions[i] = i ? Math.min(positions[i - 1] + 1, offsets[index] ?? text.length) : offsets[index];
    }
    positions.push(positions[body.length - 1] + 1);
    const boundaries: Boundary[] = [];
    const protectedNodes = new Set<Element>();
    let cursor = 0;
    for (const part of parts) {
      const { node, start, end } = part;
      if (end <= positions[0] || start >= positions[body.length]) continue;
      if (node.localName === "p") {
        let previous = node.previousSibling;
        while (previous && previous.nodeType !== 1) previous = previous.previousSibling;
        const left = previous as Element | null;
        // The first paragraph in each cell, the paragraph following a table,
        // and both sides of a section-ending paragraph must remain in place.
        if (left?.localName === "p" && !left.getElementsByTagNameNS(ns, "sectPr").length &&
          !node.getElementsByTagNameNS(ns, "sectPr").length) continue;
      } else if (node.localName !== "br" || !["page", "column"].includes(node.getAttribute("w:type") ?? "")) continue;
      protectedNodes.add(node);
      while (cursor < body.length && positions[cursor] < start) cursor++;
      const begin = cursor;
      while (cursor < body.length && positions[cursor] < end) cursor++;
      boundaries.push({ start: begin, end: cursor });
    }
    const pending: (Edit & { choice: string })[] = [];
    for (const { suggestion, choices } of proposals) {
      const group = reviewEdits(body, suggestion).flatMap(edit => splitAtBoundaries(body, edit, boundaries));
      if (choices && choices !== "all" && choices.length !== group.length)
        throw new HttpError(422, "修订数量不匹配，请重新打开审阅");
      group.forEach((edit, i) => pending.push({ ...edit, choice: choices === "all" ? "a" : choices[i] ?? "p" }));
    }
    pending.sort((a, b) => a.start - b.start || Number(a.choice === "p") - Number(b.choice === "p"));
    const edits: Edit[] = [];
    let choices = "";
    for (const { choice, ...edit } of pending) {
      const last = edits.at(-1);
      if (last && (edit.start === last.start || edit.start < last.start + last.removed.length)) {
        if (edit.start === last.start && edit.removed === last.removed && edit.added === last.added) continue;
        throw new HttpError(409, "同一处原文有相互冲突的建议，请先在 SuperDoc 中处理其中一项");
      }
      edits.push(edit);
      choices += choice;
    }
    let replacement = body;
    const date = new Date().toISOString();
    function revisionNode(kind: "ins" | "del") {
      const change = element(kind);
      change.setAttribute("w:id", String(++revision));
      change.setAttribute("w:author", "EchoAI");
      change.setAttribute("w:date", date);
      return change;
    }
    const splits: Element[] = [];
    function asText(node: Element) {
      if (node.localName === "t") return node;
      const t = element("t");
      if (node.localName === "p") {
        let left = node.previousSibling;
        while (left && left.nodeType !== 1) left = left.previousSibling;
        if (!left || (left as Element).localName !== "p")
          throw new HttpError(422, "文档结构已变化，请重新打开审阅");
        const run = element("r");
        run.appendChild(t);
        left.appendChild(run);
      } else {
        if (node.getAttribute("w:type") && node.getAttribute("w:type") !== "textWrapping")
          throw new HttpError(422, "请先核对分页或分栏符");
        node.parentNode!.replaceChild(t, node);
      }
      return t;
    }
    for (let i = edits.length - 1; i >= 0; i--) {
      if (choices[i] === "r") continue;
      const { start, removed, added } = edits[i];
      if (choices[i] === "a")
        replacement = replacement.slice(0, start) + added + replacement.slice(start + removed.length);
      const from = exact >= 0 ? exact + start : positions[start];
      const to = exact >= 0 ? from + removed.length : positions[start + removed.length];
      if (compact(text.slice(from, to)) !== compact(removed))
        throw new HttpError(422, "原文与审查内容不一致，请核对文档版本");
      const hits = removed ? parts.filter(p => p.start < to && p.end > from && !protectedNodes.has(p.node))
        : [parts.find(p => p.node.localName === "t" && p.start <= from && p.end >= from)];
      if (!hits[0]) throw new HttpError(422, "无法定位修订边界，请核对文档版本");
      // Process from the end so the remaining offsets and original run references stay valid.
      for (const part of hits.slice().reverse()) {
        if (!part) continue;
        const structural = part.node.localName !== "t";
        const node = asText(part.node);
        const accepted = choices[i] === "a";
        const run = node.parentNode as Element;
        const parent = run.parentNode as Element;
        if (run.localName !== "r" || !["p", "hyperlink"].includes(parent.localName))
          throw new HttpError(422, "目标文字已有修订或特殊结构，请先核对 Word 原文");
        const value = structural ? text.slice(part.start, part.end) : node.textContent!;
        const left = Math.max(0, from - part.start), right = Math.min(value.length, to - part.start);
        const props = Array.from(run.childNodes).find(n => (n as Element).localName === "rPr");
        const newRun = () => {
          const copy = run.cloneNode(false);
          if (props) copy.appendChild(props.cloneNode(true));
          return copy;
        };
        const next = run.nextSibling;
        function append(content: string, kind?: "ins" | "del") {
          if (!content) return;
          const copy = newRun();
          for (const segment of content.split(/(\r?\n\n?|\t)/)) {
            if (!segment) continue;
            if (segment === "\t" || segment.endsWith("\n")) {
              if (kind === "ins" && !native) {
                const mark = element("t");
                mark.appendChild(doc.createTextNode(segment === "\t" ? "→" : "¶"));
                copy.appendChild(mark);
              }
              const separator = element(segment === "\t" ? "tab" : "br");
              copy.appendChild(separator);
              if (!kind && imported && segment.endsWith("\n")) splits.push(separator);
              continue;
            }
            const t = element(kind === "del" ? "delText" : "t");
            t.setAttribute("xml:space", "preserve");
            t.appendChild(doc.createTextNode(segment));
            copy.appendChild(t);
          }
          if (!kind) return parent.insertBefore(copy, next);
          const change = revisionNode(kind);
          change.appendChild(copy);
          parent.insertBefore(change, next);
        }
        node.setAttribute("xml:space", "preserve");
        node.textContent = structural ? "" : value.slice(0, left);
        const tail = newRun();
        while (node.nextSibling) tail.appendChild(node.nextSibling);
        if (!accepted && native && structural) {
          if (part.node.localName === "p") {
            // Word tracks a paragraph join on the preceding paragraph mark.
            const props = Array.from(parent.childNodes).find(n => (n as Element).localName === "pPr")
              ?? parent.insertBefore(element("pPr"), parent.firstChild);
            const style = Array.from(props.childNodes).find(n => (n as Element).localName === "rPr")
              ?? props.appendChild(element("rPr"));
            style.appendChild(revisionNode("del"));
          } else {
            const deletion = revisionNode("del");
            const deletedRun = newRun();
            deletedRun.appendChild(part.node);
            deletion.appendChild(deletedRun);
            parent.insertBefore(deletion, next);
          }
        } else if (!accepted) {
          // A visible paragraph mark gives SuperDoc a navigable deletion even for a join alone.
          append(structural ? (value === "\t" ? "→" : "¶") : value.slice(left, right), "del");
        }
        if (part === hits[0]) append(added, accepted ? undefined : "ins");
        if (part.node.localName === "p") {
          const following = part.node;
          if (accepted) {
            if (left || right < value.length) append("\n");
            for (const child of Array.from(following.childNodes)) {
              if ((child as Element).localName !== "pPr") parent.appendChild(child);
            }
            following.parentNode!.removeChild(following);
          }
        } else if (structural && !accepted && !native) {
          const separator = newRun();
          separator.appendChild(part.node);
          parent.insertBefore(separator, next);
        } else append(value.slice(right));
        if (tail.childNodes.length > (props ? 1 : 0)) parent.insertBefore(tail, next);
      }
    }
    // Split only after all original offsets are consumed. Keep the paragraph style
    // and run formatting on both sides without duplicating paragraph identifiers.
    for (const separator of splits) {
      const run = separator.parentNode as Element;
      const paragraph = run.parentNode as Element;
      if (paragraph.localName !== "p") throw new HttpError(422, "链接内部无法拆分段落");
      const following = element("p");
      const props = Array.from(paragraph.childNodes).find(n => (n as Element).localName === "pPr");
      if (props) {
        // Word stores the section end on the last paragraph. Splitting must move
        // that marker to the suffix, never copy it into both paragraphs.
        following.appendChild(props.cloneNode(true));
        const section = (props as Element).getElementsByTagNameNS(ns, "sectPr")[0];
        if (section) section.parentNode!.removeChild(section);
      }
      const suffix = run.cloneNode(false);
      const style = Array.from(run.childNodes).find(n => (n as Element).localName === "rPr");
      if (style) suffix.appendChild(style.cloneNode(true));
      while (separator.nextSibling) suffix.appendChild(separator.nextSibling);
      run.removeChild(separator);
      following.appendChild(suffix);
      while (run.nextSibling) following.appendChild(run.nextSibling);
      paragraph.parentNode!.insertBefore(following, paragraph.nextSibling);
    }
    results.push({ edits, replacement, preserveLayout: boundaries.length > 0 });
  }
  if (layoutSnapshot() !== originalLayout)
    throw new HttpError(422, "修订会改变原有表格或分节设置，未保存修改");
  zip.file("word/document.xml", serializer.serializeToString(doc));
  const file = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
  return { file, results };
}
