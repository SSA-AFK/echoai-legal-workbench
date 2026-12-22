export function plainTextToRichHtml(body: string): string {
  const escaped = body.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
  return escaped.split(/\r\n?|\n/).map(line => `<p>${line}</p>`).join("");
}

const allowed = new Set(["p", "br", "strong", "em", "u", "ul", "ol", "li"]);
const discard = new Set(["script", "style", "iframe", "object", "svg"]);

function alignment(attributes: string): string {
  const style = /\sstyle\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attributes);
  if (!style) return "";
  const align = /(?:^|;)\s*text-align\s*:\s*(left|center|right|justify)\s*(?:;|$)/i
    .exec(style[1] ?? style[2] ?? style[3]);
  return align ? ' style="text-align: ' + align[1].toLowerCase() + '"' : "";
}

const SANITIZE_CACHE_MAX = 256;
const SANITIZE_CACHE_MAX_LEN = 20_000;
const sanitizeCache = new Map<string, string>();

export function sanitizeRichHtml(html: string): string {
  if (!html) return "";
  const cacheable = html.length <= SANITIZE_CACHE_MAX_LEN;
  if (cacheable) {
    const hit = sanitizeCache.get(html);
    if (hit !== undefined) return hit;
  }
  // Rebuild tags from constants only. A stray "<" must never join adjacent text into markup.
  const tokens = /[^<]+|<!--[\s\S]*?-->|<(\/?)([a-z][\w:-]*)(?=[\s/>])((?:[^<>"']|"[^"<]*"|'[^'<]*')*)>|</gi;
  const blocked: string[] = [];
  const output: string[] = [];
  let meaningful = false;
  for (const [raw, closing, name, attrs] of html.matchAll(tokens)) {
    if (!name) {
      if (blocked.length || raw.startsWith("<!--")) continue;
      output.push(raw === "<" ? "&lt;" : raw);
      if (raw.replace(/&(?:nbsp|#0*(?:160|32|9|10|13)|#x0*(?:a0|20|9|a|d));/gi, "").trim()) meaningful = true;
      continue;
    }
    const tag = name.toLowerCase();
    if (blocked.length) {
      if (closing && tag === blocked.at(-1)) blocked.pop();
      else if (!closing && tag === blocked.at(-1) && (tag === "svg" || tag === "object")) blocked.push(tag);
      continue;
    }
    if (discard.has(tag)) {
      if (!closing && !(tag === "svg" && attrs.endsWith("/"))) blocked.push(tag);
      continue;
    }
    const safe = tag === "b" ? "strong" : tag === "i" ? "em" : tag;
    if (!allowed.has(safe) || (closing && safe === "br")) continue;
    const style = !closing && (safe === "p" || safe === "li") ? alignment(attrs) : "";
    output.push("<" + closing + safe + style + ">");
  }
  const result = meaningful ? output.join("") : "";
  if (cacheable) {
    if (sanitizeCache.size >= SANITIZE_CACHE_MAX) {
      const oldest = sanitizeCache.keys().next().value;
      if (oldest !== undefined) sanitizeCache.delete(oldest);
    }
    sanitizeCache.set(html, result);
  }
  return result;
}

export function buildSelectionAiPrompt(mode: "revise" | "check", params: {
  clauseNumber: string; clauseTitle: string; clauseUid: string; selectedText: string;
}): string | null {
  const text = params.selectedText.trim();
  if (!text) return null;
  const chars = Array.from(text);
  const excerpt = chars.slice(0, 300).join("") + (chars.length > 300 ? "…" : "");
  // The router recognizes an advisory question even when the excerpt mentions 合同变更.
  const instruction = mode === "revise"
    ? "请帮我改写以下选中原文，保留其余内容。"
    : "是否存在合规风险？请按 Playbook 审查以下选中原文，仅给出核查意见。";
  return instruction + "\n" + params.clauseNumber + " " + params.clauseTitle
    + "（" + params.clauseUid + "）选中原文：" + JSON.stringify(excerpt);
}
