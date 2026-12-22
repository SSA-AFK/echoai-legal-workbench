import { sanitizeRichHtml } from "./rich-text";

type Span = { text: string; bold: boolean; italics: boolean; underline: boolean };
type Block = { spans: Span[]; alignment?: "left" | "right" | "center" | "both"; prefix: string; depth: number };

function decode(raw: string) {
  const named: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0" };
  return raw.replace(/&(amp|lt|gt|quot|apos|nbsp|#\d+|#x[\da-f]+);/gi, (entity, name: string) => {
    if (name[0] !== "#") return named[name.toLowerCase()];
    const code = Number(name.slice(1).replace(/^x/i, "0x"));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : entity;
  });
}

// Consume only the editor's sanitized vocabulary. List labels are presentation, not contract text.
export function richBlocks(html: string) {
  const blocks: Block[] = [];
  const marks = new Set<string>();
  const lists: number[] = [];
  let block: Block | undefined;
  let prefix = "";
  function start(tag: string) {
    const align = /text-align: (left|center|right|justify)/.exec(tag)?.[1];
    block = { spans: [], prefix, depth: lists.length,
      alignment: align === "justify" ? "both" : align as Block["alignment"] };
    blocks.push(block);
    prefix = "";
    return block;
  }
  for (const token of sanitizeRichHtml(html).match(/<[^>]+>|[^<]+/g) ?? []) {
    if (!token.startsWith("<") || token === "<br>") {
      (block ?? start("")).spans.push({ text: token === "<br>" ? "\n" : decode(token),
        bold: marks.has("strong"), italics: marks.has("em"), underline: marks.has("u") });
      continue;
    }
    const name = token.replace(/^<\/?/, "").split(/[ >]/)[0];
    const close = token.startsWith("</");
    if (name === "p") {
      if (close) block = undefined;
      else start(token);
    } else if (name === "ol" || name === "ul") {
      if (close) lists.pop();
      else lists.push(name === "ol" ? 0 : -1);
    } else if (name === "li") {
      block = undefined;
      const i = lists.length - 1;
      prefix = close ? "" : lists[i] >= 0 ? (++lists[i]) + ". " : "• ";
    } else if (close) marks.delete(name);
    else marks.add(name);
  }
  return blocks;
}

export function richBody(html: string) {
  return richBlocks(html).map(block => block.spans.map(span => span.text).join("")).join("\n");
}
