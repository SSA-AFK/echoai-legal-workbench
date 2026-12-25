import { richBlocks } from "./rich-blocks";
import { Document, Packer, Paragraph, Table, TableCell, TableRow, TextRun } from "docx";
import type { AuditEventRecord, ClauseDiffResult, ContractRecord, ContractVersionRecord, DiffToken, ExportFormat, ReviewFindingRecord } from "@/lib/types";

function runs(token: DiffToken, style?: { bold: boolean; italics: boolean; underline: boolean }): TextRun[] {
  return token.value.split("\n").map((text, index) => new TextRun({
    text, bold: style?.bold, italics: style?.italics, break: index ? 1 : undefined, strike: token.type === "removed",
    color: token.type === "removed" ? "A00000" : token.type === "added" ? "007030" : undefined,
    underline: token.type === "added" || style?.underline ? { type: "single" } : undefined,
  }));
}

// Walk the new text once. Deletions belong at the cursor and consume no rich-text offsets.
function formattedParagraphs(html: string, tokens: DiffToken[]) {
  const blocks = richBlocks(html);
  const plain = blocks.map(b => b.spans.map(s => s.text).join("")).join("\n");
  if (plain !== tokens.filter(t => t.type !== "removed").map(t => t.value).join("")) {
    // Legacy snapshots may have different rendered and reviewed bodies. Export only the reviewed text.
    return [new Paragraph({ children: tokens.flatMap(t => runs(t)) })];
  }
  let index = 0;
  let offset = 0;
  return blocks.map((block, bi) => {
    const children = block.prefix ? [new TextRun(block.prefix)] : [];
    const deletions = () => {
      while (tokens[index]?.type === "removed") children.push(...runs(tokens[index++]));
    };
    const consume = (length: number, style?: typeof block.spans[number]) => {
      while (length) {
        deletions();
        const token = tokens[index];
        const n = Math.min(length, token.value.length - offset);
        if (style) children.push(...runs({ type: token.type, value: token.value.slice(offset, offset + n) }, style));
        length -= n;
        offset += n;
        if (offset === token.value.length) {
          index++;
          offset = 0;
        }
      }
    };
    for (const span of block.spans) consume(span.text.length, span);
    deletions();
    if (bi < blocks.length - 1) consume(1); // paragraph break
    return new Paragraph({ children, alignment: block.alignment, indent: block.depth ? { left: block.depth * 360 } : undefined });
  });
}

function escape(value: string): string {
  return value.replace(/[&<>"']/gu, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
}

export async function exportDocument(format: ExportFormat, contract: ContractRecord, version: ContractVersionRecord,
  diffs: ClauseDiffResult[], findings: ReviewFindingRecord[], events: AuditEventRecord[]) {
  const { meta } = contract;
  const identity = [meta.code && `合同编号：${meta.code}`, meta.partyA && `甲方：${meta.partyA}`,
    meta.partyACode, meta.partyAAddr, meta.partyARep, meta.partyB && `乙方：${meta.partyB}`, meta.partyBCode,
    meta.partyBAddr, meta.partyBRep, meta.signPlace, meta.signDate, meta.preamble].filter((value): value is string => !!value);
  const feeTitle = meta.feeTableTitle ?? "表 4-1 服务订阅配置与年度费用明细";
  const feeRows = meta.feeRows ?? [];
  const feeCells = feeRows.map(row => [row.item, row.spec, row.amount]);
  if (meta.feeTotal) feeCells.push(["年度合计（含税）", "", meta.feeTotal]);
  const attachments = meta.attachments ?? [];
  if (format === "pdf-report") {
    const counts = (level: string) => findings.filter(finding => finding.riskLevel === level).length;
    const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>${escape(contract.title)}</title>
<style>@page{size:A4;margin:18mm}body{font:14px/1.65 sans-serif;color:#222}h2,h3{break-after:avoid}p{white-space:pre-wrap}td,th{padding:4px 12px;border:1px solid #aaa}table{border-collapse:collapse}</style></head><body>
<h1>${escape(contract.title)}</h1><p>${escape(version.versionLabel)}</p>${identity.map(value => `<p>${escape(value)}</p>`).join("")}
<h2>风险摘要</h2><p>高风险 ${counts("high")} · 中风险 ${counts("med")} · 已合规 ${counts("ok")} · 待处置高风险 ${findings.filter(f => f.riskLevel === "high" && f.status === "pending").length}</p>
<ul>${findings.map(finding => `<li>${escape(finding.clauseTitle)} · ${escape(finding.ruleRef)} · ${escape(finding.status)}。 ${escape(finding.reason)}</li>`).join("")}</ul>
<h2>合同正文</h2>${version.clauses.map(clause => `<section><h3>${escape(clause.title)}</h3><p>${escape(clause.body)}</p>${feeRows.length && clause.clauseUid === "c4" ? `<table><caption>${escape(feeTitle)}</caption>${feeCells.map(cells => `<tr>${cells.map(cell => `<td>${escape(cell)}</td>`).join("")}</tr>`).join("")}</table>` : ""}</section>`).join("")}
${attachments.map(value => `<p>${escape(value)}</p>`).join("")}<h2>审计记录</h2><ol>${events.map(event => `<li>${escape(event.createdAt)} · ${escape(event.actor)} · ${escape(event.detail)}</li>`).join("")}</ol>
</body></html>`;
    return { body: html, mime: "text/html; charset=utf-8", extension: "html" };
  }

  const redline = format === "docx-redline";
  const children: Array<Paragraph | Table> = [];
  if (meta.code) children.push(new Paragraph({ text: "合同编号：" + meta.code, alignment: "right" }));
  children.push(new Paragraph({ text: contract.title, heading: "Title", alignment: "center" }));
  const partyRows = [
    ["甲方", meta.partyA, "乙方", meta.partyB],
    ["统一社会信用代码", meta.partyACode, "统一社会信用代码", meta.partyBCode],
    ["注册地址", meta.partyAAddr, "注册地址", meta.partyBAddr],
    ["法定代表人", meta.partyARep, "法定代表人", meta.partyBRep],
    ["签订地点", meta.signPlace, "签订日期", meta.signDate],
  ].filter(row => row[1] || row[3]);
  if (partyRows.length) {
    children.push(new Table({
      width: { size: 100, type: "pct" },
      rows: partyRows.map(row => new TableRow({
        children: row.map(text => new TableCell({ children: [new Paragraph(text ?? "")] })),
      })),
    }));
  }
  if (meta.preamble) children.push(new Paragraph(meta.preamble));
  const rich = new Map(version.clauses.map(c => [c.clauseUid, c.richHtml]));
  const clauses = redline ? diffs : version.clauses.map(clause => ({
    ...clause, tokens: [{ type: "equal", value: clause.body } satisfies DiffToken],
  }));
  for (const clause of clauses) {
    if (clause.title) children.push(new Paragraph({ text: clause.title, heading: "Heading2" }));
    const html = rich.get(clause.clauseUid);
    if (html) children.push(...formattedParagraphs(html, clause.tokens));
    else children.push(new Paragraph({ children: clause.tokens.flatMap(t => runs(t)) }));
    if (clause.clauseUid === "c4" && feeRows.length) {
      children.push(new Paragraph(feeTitle), new Table({
        rows: [["服务模块", "规格与服务期限", "含税年费（元）"], ...feeCells]
          .map(cells => new TableRow({ children: cells.map(text => new TableCell({ children: [new Paragraph(text)] })) })),
      }));
    }
  }
  children.push(...attachments.map(text => new Paragraph(text)));
  const buffer = await Packer.toBuffer(new Document({ sections: [{ children }] }));
  return { body: new Uint8Array(buffer), mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", extension: "docx" };
}
