import type { MainView } from "@/components/layout/Sidebar";
import type { UserPreferences } from "@/lib/types";

const navKey = () => "echoai.workbench.nav." + window.sessionStorage.getItem("echoai.uid");
const VALID_VIEWS: ReadonlySet<MainView> = new Set(["home", "chat", "ledger", "kb", "saved"]);
const LEDGER_FILTER_PARAMS = ["queue", "cat", "q"] as const;

export interface PersistedNavState {
  view: MainView;
  convId: string | null;
  contractId: string | null;
}

export const DEFAULT_PREFS: UserPreferences = {
  name: "Olivia",
  dept: "法务部",
  role: "企业法务 · 合同审查人（知识库只读）",
  email: "olivia.chen@xingchen.com",
  company: "星辰智联科技有限公司",
  stance: "甲方",
  exportFmt: "docx-redline",
  fontFamily: "",
  fontSize: "13.5px",
  headerFooter: true,
  lang: "zh-CN",
  notify: true,
};

export function readUrlNavState(): PersistedNavState {
  if (typeof window === "undefined") {
    return { view: "home", convId: null, contractId: null };
  }
  const params = new URLSearchParams(window.location.search);
  const urlView = params.get("view") as MainView | null;
  const view: MainView = urlView && VALID_VIEWS.has(urlView) ? urlView : "home";
  const urlConv = params.get("conv");
  const urlContract = params.get("contract");
  return {
    view,
    convId: view === "chat" && urlConv ? urlConv : null,
    contractId: (view === "home" || view === "chat") && urlContract ? urlContract : null,
  };
}

export function readInitialNavState(): PersistedNavState {
  if (typeof window === "undefined") {
    return { view: "home", convId: null, contractId: null };
  }
  const params = new URLSearchParams(window.location.search);
  const urlView = params.get("view") as MainView | null;
  const urlConv = params.get("conv");
  const urlContract = params.get("contract");
  if (urlView && VALID_VIEWS.has(urlView)) {
    return { view: urlView, convId: urlConv || null, contractId: urlContract || null };
  }
  if (urlContract) {
    return { view: "home", convId: null, contractId: urlContract };
  }
  try {
    const raw = window.sessionStorage.getItem(navKey());
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedNavState>;
      if (parsed.view && VALID_VIEWS.has(parsed.view)) {
        return {
          view: parsed.view,
          convId: typeof parsed.convId === "string" ? parsed.convId : null,
          contractId: typeof parsed.contractId === "string" ? parsed.contractId : null,
        };
      }
    }
  } catch {
    // ignore storage errors
  }
  return { view: "home", convId: null, contractId: null };
}

export function writeNavState(state: PersistedNavState, mode: "push" | "replace"): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(navKey(), JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
  const url = new URL(window.location.href);
  if (state.view === "home" && !state.convId && !state.contractId) {
    url.searchParams.delete("view");
    url.searchParams.delete("conv");
    url.searchParams.delete("contract");
  } else {
    url.searchParams.set("view", state.view);
    if (state.view === "chat" && state.convId) {
      url.searchParams.set("conv", state.convId);
    } else {
      url.searchParams.delete("conv");
    }
    if (state.contractId && (state.view === "home" || state.view === "chat")) {
      url.searchParams.set("contract", state.contractId);
    } else {
      url.searchParams.delete("contract");
    }
  }
  if (state.view !== "ledger") {
    for (const key of LEDGER_FILTER_PARAMS) {
      url.searchParams.delete(key);
    }
  }
  const next = `${url.pathname}${url.search}${url.hash}`;
  const curr = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (next !== curr) {
    if (mode === "push") {
      window.history.pushState(null, "", next);
    } else {
      window.history.replaceState(null, "", next);
    }
  }
}
