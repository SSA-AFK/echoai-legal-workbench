import { createHash } from "node:crypto";
import { extname } from "node:path";
import mammoth from "mammoth";
import pdfParse from "pdf-parse/lib/pdf-parse.js";
import { HttpError } from "@/lib/http";
import type { ContractClause } from "@/lib/types";

const noise = /^(?:第\s*\d+\s*页(?:\s*共\s*\d+\s*页)?|page\s+\d+(?:\s*(?:of|\/)\s*\d+)?|(?:机密文件|内部资料|保密文件)(?:\s*[|｜·—-]\s*.*)?|[-―—–_=─━*·]{3,})$/iu;
const article = /^(?:#{1,6}\s+)?(第\s*([一二三四五六七八九十百零〇\d]+)\s*[条章])\s*[、.：:]?\s*(.*)$/u;
const numbered = /^(\d{1,3})[、．.]\s*(?![\d.])(\S.*)$/u;

function normalized(value: string): string {
  return value.normalize("NFKC").replace(/\s+/gu, "").toLowerCase();
}

export function parseClauses(text: string): ContractClause[] {
  const lines = text.replace(/^\uFEFF/u, "").split(/\r\n?|\n|\f/u)
    .map(line => line.trim()).filter(line => !noise.test(line));
  const hasArticles = lines.some(line => article.test(line));
  const groups: Array<{ clauseNumber: string; title: string; anchorTitle: string; lines: string[] }> = [];
  let current = { clauseNumber: "", title: "", anchorTitle: "", lines: [] as string[] };
  function commit() {
    if (current.title || current.lines.some(Boolean)) groups.push(current);
  }
  for (const line of lines) {
    const match = article.exec(line) ?? (!hasArticles ? numbered.exec(line) : null);
    if (!match) { current.lines.push(line); continue; }
    commit();
    const articleMatch = match.length === 4;
    const label = articleMatch ? match[1] : `${match[1]}、`;
    const heading = articleMatch ? match[3] : match[2];
    const titledBody = /^([^：:。；！？]{1,36})[：:]\s*(\S.*)$/u.exec(heading);
    const inlineBody = !titledBody && /[。；！？]/u.test(heading);
    const headingTitle = titledBody?.[1] ?? (inlineBody ? "" : heading);
    current = {
      clauseNumber: articleMatch ? match[2] : match[1],
      title: headingTitle ? `${label} ${headingTitle}` : label,
      anchorTitle: headingTitle,
      lines: titledBody ? [titledBody[2]] : inlineBody ? [heading] : [],
    };
  }
  commit();
  const seen = new Map<string, number>();
  return groups.map(({ clauseNumber, title, anchorTitle, lines: bodyLines }, orderIndex) => {
    const body = bodyLines.join("\n").trim();
    const fingerprint = body.replace(/^\s*\d+(?:\.\d+)+(?:\s+|[、.])/gmu, "");
    const key = createHash("sha256").update(normalized(anchorTitle) + "\0" + normalized(fingerprint)).digest("hex").slice(0, 24);
    const duplicates = seen.get(key) ?? 0;
    seen.set(key, duplicates + 1);
    return { clauseUid: `cl-${key}${duplicates ? `-${duplicates + 1}` : ""}`, clauseNumber, title, body, orderIndex };
  });
}

export async function extractDocument(file: File): Promise<string> {
  const extension = extname(file.name).toLowerCase();
  if (![".docx", ".pdf", ".txt", ".md"].includes(extension)) throw new HttpError(415, "不支持的文件格式");
  if (file.size > 20 * 1024 * 1024) throw new HttpError(413, "文件不得超过 20 MB");
  const buffer = Buffer.from(await file.arrayBuffer());
  try {
    if (extension === ".docx") return (await mammoth.extractRawText({ buffer })).value;
    if (extension === ".pdf") {
      // The bundled legacy PDF.js keeps parser state in a shared module across documents.
      return await enqueuePdf(buffer);
    }
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(422, "无法提取文档文字，请检查文件格式及编码");
  }
}

let pdfQueue: Promise<unknown> = Promise.resolve();
function enqueuePdf(buffer: Buffer): Promise<string> {
  const operation = pdfQueue.then(async () => {
    let rendered = 0;
    const result = await pdfParse({ data: Uint8Array.from(buffer), isEvalSupported: false }, {
      async pagerender(page) {
        const { items } = await page.getTextContent({ normalizeWhitespace: false, disableCombineTextItems: false });
        let text = "";
        let previousY: number | undefined;
        for (const item of items) {
          if (!item.str) continue;
          const y = item.transform[5];
          if (previousY !== undefined && Math.abs(y - previousY) > 1) text += "\n";
          text += item.str;
          previousY = y;
        }
        rendered++;
        return text;
      },
    });
    if (rendered !== result.numpages) throw new HttpError(422, "PDF 含有无法读取的页面，未导入部分正文");
    return result.text;
  });
  pdfQueue = operation.catch(() => undefined);
  return operation;
}
