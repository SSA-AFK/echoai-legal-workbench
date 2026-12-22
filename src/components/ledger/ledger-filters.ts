export type LedgerQueueFilter = "all" | "draft" | "locked";

export interface LedgerFilterState {
  queue: LedgerQueueFilter;
  cat: string;
  search: string;
}

const VALID_QUEUES: ReadonlySet<LedgerQueueFilter> = new Set(["all", "draft", "locked"]);
const VALID_CATS: ReadonlySet<string> = new Set(["all", "saas", "dpa", "procurement", "labor", "other"]);

export function formatRelativeUpdate(iso: string): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return "近期更新";
  const diffMs = Date.now() - ts;
  if (diffMs < 0) return "刚刚更新";
  const mins = Math.floor(diffMs / 60000);
  if (mins < 5) return "刚刚更新";
  if (mins < 60) return `更新于 ${mins} 分钟前`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `更新于 ${hours} 小时前`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `更新于 ${days} 天前`;
  const d = new Date(ts);
  return `更新于 ${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function readLedgerFiltersFromUrl(): LedgerFilterState {
  if (typeof window === "undefined") {
    return { queue: "all", cat: "all", search: "" };
  }
  const params = new URLSearchParams(window.location.search);
  const rawQueue = params.get("queue");
  const rawCat = params.get("cat");
  const rawQ = params.get("q");
  return {
    queue: rawQueue && VALID_QUEUES.has(rawQueue as LedgerQueueFilter) ? (rawQueue as LedgerQueueFilter) : "all",
    cat: rawCat && VALID_CATS.has(rawCat) ? rawCat : "all",
    search: rawQ ?? "",
  };
}

export function syncLedgerFiltersToUrl(filters: LedgerFilterState): void {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  if (filters.queue !== "all") {
    url.searchParams.set("queue", filters.queue);
  } else {
    url.searchParams.delete("queue");
  }
  if (filters.cat !== "all") {
    url.searchParams.set("cat", filters.cat);
  } else {
    url.searchParams.delete("cat");
  }
  const trimmed = filters.search.trim();
  if (trimmed) {
    url.searchParams.set("q", trimmed);
  } else {
    url.searchParams.delete("q");
  }
  const next = `${url.pathname}${url.search}${url.hash}`;
  const curr = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (next !== curr) {
    window.history.replaceState(null, "", next);
  }
}
