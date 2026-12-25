import { workspaceFetch } from "./session";
import type {
  AuditEventRecord,
  CitationItem,
  ClauseDiffResult,
  ContractCategory,
  ContractRecord,
  ContractVersionRecord,
  EngineMode,
  ExportFormat,
  HitTestResponse,
  KbDocumentRecord,
  KbQaEntryRecord,
  MessageRecord,
  PlaybookRuleRecord,
  ReviewFindingRecord,
  ReviewExportDraft,
  RiskLevel,
  SavedTurnRecord,
  Stance,
  UserPreferences,
} from "@/lib/types";

export type AnalysisResponse = import("@/lib/domain/analysis").ContractAnalysis & { available: boolean; enhanced: boolean };

export class ApiError extends Error {
  status: number;
  data: Record<string, unknown>;

  constructor(message: string, status: number, data: Record<string, unknown> = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.data = data;
  }
}

export interface KbLibraryItem {
  id: string;
  name: string;
  visibleRoles?: Array<"admin" | "legal" | "staff">;
  documents: KbDocumentRecord[];
}

export interface BootstrapResponse {
  contracts: ContractRecord[];
  conversations: Array<{
    id: string;
    title: string;
    groupLabel: "今天" | "昨天" | "前 7 天";
    contractId: string | null;
    createdAt: string;
    updatedAt: string;
  }>;
  kbs: KbLibraryItem[];
  playbookRules: PlaybookRuleRecord[];
  qaEntries: KbQaEntryRecord[];
  savedTurns: SavedTurnRecord[];
  preferences?: UserPreferences;
  engineMode?: EngineMode;
}

export interface ContractDetailResponse {
  contract: ContractRecord;
  version: ContractVersionRecord;
  versions: ContractVersionRecord[];
  findings: ReviewFindingRecord[];
  auditEvents: AuditEventRecord[];
  diffs: ClauseDiffResult[];
}

export interface ConversationDetailResponse {
  conversation?: {
    id: string;
    title: string;
    groupLabel: "今天" | "昨天" | "前 7 天";
    contractId: string | null;
    createdAt: string;
    updatedAt: string;
  };
  messages: MessageRecord[];
}

export interface CreateConversationResponse {
  conversation: {
    id: string;
    title: string;
    groupLabel: "今天" | "昨天" | "前 7 天";
    contractId: string | null;
    createdAt: string;
    updatedAt: string;
  };
}

export interface StreamDonePayload {
  conversation?: {
    id: string;
    title: string;
    groupLabel: "今天" | "昨天" | "前 7 天";
    contractId: string | null;
    createdAt: string;
    updatedAt: string;
  };
  userMessage?: MessageRecord;
  message?: MessageRecord;
  version?: { versionLabel?: string; focusClauseUid?: string };
  contract?: ContractRecord;
  review?: unknown;
  invokedSkills?: string[];
}

export interface StreamErrorEvent {
  type: "error";
  status?: number;
  error?: string;
  conflictingClauseUids?: string[];
  latestVersion?: ContractVersionRecord;
}

export interface StreamConversationHandlers {
  onSkillStart?: (label: string) => void;
  onSkillDone?: (label: string, summary: string) => void;
  onDelta?: (text: string) => void;
  onErrorEvent?: (ev: StreamErrorEvent) => void;
}

export interface ReviseContractResponse {
  version?: ContractVersionRecord;
  contract?: ContractRecord;
}

export interface CreateContractResponse {
  contract: ContractRecord;
}

export interface RunContractReviewResponse {
  contractId: string;
  version: ContractVersionRecord;
  category: ContractCategory;
  stance: Stance;
  findings: ReviewFindingRecord[];
  currentFindings: ReviewFindingRecord[];
  citations: CitationItem[];
  engineMode: EngineMode;
}

const ADMIN_HEADER = { "x-echoai-admin-mode": "true" } as const;

async function requestJson<T>(
  url: string,
  init?: RequestInit,
  fallbackError = "请求失败"
): Promise<T> {
  const res = await workspaceFetch(url, init);
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const message =
      typeof data.error === "string" && data.error.trim() ? data.error : fallbackError;
    throw new ApiError(message, res.status, data);
  }
  return data as T;
}

export const apiClient = {
  getBootstrap(): Promise<BootstrapResponse> {
    return requestJson<BootstrapResponse>("/api/bootstrap", undefined, "加载工作台数据失败");
  },

  analyzeContract(contractId: string, versionId: string, semantic = false) {
    return requestJson<AnalysisResponse>(`/api/contracts/${contractId}/analysis`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ versionId, semantic }),
    }, "合同分析失败");
  },

  getContractDetail(contractId: string, versionId?: string): Promise<ContractDetailResponse> {
    const qs = versionId ? `?versionId=${encodeURIComponent(versionId)}` : "";
    return requestJson<ContractDetailResponse>(
      `/api/contracts/${contractId}${qs}`,
      undefined,
      "加载合同详情失败"
    );
  },

  createContractFromFile(formData: FormData): Promise<CreateContractResponse> {
    return requestJson<CreateContractResponse>(
      "/api/contracts",
      { method: "POST", body: formData },
      "导入合同失败"
    );
  },

  createContractFromText(payload: {
    title: string;
    counterparty: string;
    category: ContractCategory;
    stance: Stance;
    text: string;
  }): Promise<CreateContractResponse> {
    return requestJson<CreateContractResponse>(
      "/api/contracts",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      },
      "导入合同失败"
    );
  },

  deleteContract(contractId: string): Promise<{ ok?: boolean }> {
    return requestJson<{ ok?: boolean }>(
      `/api/contracts/${contractId}`,
      { method: "DELETE" },
      "删除合同失败"
    );
  },

  runContractReview(
    contractId: string,
    body?: { stance?: Stance; category?: ContractCategory }
  ): Promise<RunContractReviewResponse> {
    return requestJson<RunContractReviewResponse>(
      `/api/contracts/${contractId}/review`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body ?? {}),
      },
      "执行 Playbook 初审失败"
    );
  },

  reviseContract(
    contractId: string,
    payload: {
      baseVersionId: string;
      changes: import("@/lib/types").ManualChange[];
    }
  ): Promise<ReviseContractResponse> {
    return requestJson<ReviseContractResponse>(
      `/api/contracts/${contractId}/revise`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      },
      "保存修订失败"
    );
  },

  decideFinding(
    contractId: string,
    findingId: string,
    payload: {
      choices?: string;
      expectedSuggestion?: string;
      ignoreReason?: string;
      status: "accepted" | "ignored";
      applySuggestion: boolean;
      baseVersionId: string;
    }
  ): Promise<Record<string, unknown>> {
    return requestJson<Record<string, unknown>>(
      `/api/contracts/${contractId}/findings/${findingId}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      },
      "处置风险项失败"
    );
  },

  async exportContract(
    contractId: string,
    format: ExportFormat,
    versionId: string,
    draft?: ReviewExportDraft
  ): Promise<Blob> {
    const url = `/api/contracts/${contractId}/export?format=${encodeURIComponent(
      format
    )}&versionId=${encodeURIComponent(versionId)}`;
    const res = await workspaceFetch(url, draft ? {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(draft),
    } : undefined);
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      const message = typeof data.error === "string" && data.error ? data.error : "导出失败";
      throw new ApiError(message, res.status, data);
    }
    return res.blob();
  },

  finalizeContract(
    contractId: string,
    payload: {
      action: "confirm_lock" | "save_draft" | "discard";
      baseVersionId: string;
    }
  ): Promise<Record<string, unknown>> {
    return requestJson<Record<string, unknown>>(
      `/api/contracts/${contractId}/finalize`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      },
      "操作被服务端门禁拦截"
    );
  },

  getConversation(convId: string): Promise<ConversationDetailResponse> {
    return requestJson<ConversationDetailResponse>(
      `/api/conversations/${convId}`,
      undefined,
      "加载对话失败"
    );
  },

  createConversation(payload: {
    title: string;
    contractId: string | null;
  }): Promise<CreateConversationResponse> {
    return requestJson<CreateConversationResponse>(
      "/api/conversations",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      },
      "创建对话失败"
    );
  },

  async streamConversationMessage(
    convId: string,
    payload: { content: string; baseVersionId?: string },
    handlers: StreamConversationHandlers = {}
  ): Promise<{ donePayload: StreamDonePayload | null; abortedByError: boolean }> {
    const body: Record<string, unknown> = { content: payload.content, stream: true };
    if (payload.baseVersionId) {
      body.baseVersionId = payload.baseVersionId;
    }

    const res = await workspaceFetch(`/api/conversations/${convId}/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/x-ndjson",
      },
      body: JSON.stringify(body),
    });

    if (!res.ok || !res.body) {
      const errData = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      const message =
        typeof errData.error === "string" && errData.error ? errData.error : "发送失败";
      throw new ApiError(message, res.status, errData);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let donePayload: StreamDonePayload | null = null;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const raw of lines) {
        const line = raw.trim();
        if (!line) continue;
        const ev = JSON.parse(line);
        if (ev.type === "skill_start") {
          handlers.onSkillStart?.(ev.label);
        } else if (ev.type === "skill_done") {
          handlers.onSkillDone?.(ev.label, ev.summary);
        } else if (ev.type === "delta" && typeof ev.text === "string") {
          handlers.onDelta?.(ev.text);
        } else if (ev.type === "error") {
          handlers.onErrorEvent?.(ev as StreamErrorEvent);
          return { donePayload: null, abortedByError: true };
        } else if (ev.type === "done") {
          donePayload = ev.payload as StreamDonePayload;
        }
      }
    }

    return { donePayload, abortedByError: false };
  },

  updatePreferences(
    patch: Partial<UserPreferences>
  ): Promise<{ preferences: UserPreferences }> {
    return requestJson<{ preferences: UserPreferences }>(
      "/api/preferences",
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      },
      "保存偏好设置失败"
    );
  },

  saveTurn(payload: {
    conversationId: string | null;
    question: string;
    answer: string;
  }): Promise<Record<string, unknown>> {
    return requestJson<Record<string, unknown>>(
      "/api/saved",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      },
      "收藏问答失败"
    );
  },

  deleteSavedTurn(id: string): Promise<Record<string, unknown>> {
    return requestJson<Record<string, unknown>>(
      `/api/saved/${id}`,
      { method: "DELETE" },
      "取消收藏失败"
    );
  },

  createKbDocument(payload: {
    kbId: string;
    title: string;
    content: string;
    category: ContractCategory | "general";
    fileType: string;
  }): Promise<Record<string, unknown>> {
    return requestJson<Record<string, unknown>>(
      "/api/kb",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...ADMIN_HEADER,
        },
        body: JSON.stringify(payload),
      },
      "添加文档失败"
    );
  },

  updateKbVisibility(
    kbId: string,
    visibleRoles: Array<"admin" | "legal" | "staff">
  ): Promise<Record<string, unknown>> {
    return requestJson<Record<string, unknown>>(
      "/api/kb",
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...ADMIN_HEADER,
        },
        body: JSON.stringify({ kbId, visibleRoles }),
      },
      "更新知识库可见范围失败"
    );
  },

  deleteKbDocument(id: string): Promise<Record<string, unknown>> {
    return requestJson<Record<string, unknown>>(
      `/api/kb/${id}`,
      {
        method: "DELETE",
        headers: { ...ADMIN_HEADER },
      },
      "删除文档失败"
    );
  },

  createPlaybookRule(payload: {
    kbId: string;
    category: ContractCategory;
    stance: Stance;
    dimension: string;
    riskLevel: RiskLevel;
    standardPosition: string;
    fallbackPosition: string;
    hardStop: string;
    triggerKeywords: string[];
    recommendedClause: string;
  }): Promise<Record<string, unknown>> {
    return requestJson<Record<string, unknown>>(
      "/api/playbook",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...ADMIN_HEADER,
        },
        body: JSON.stringify(payload),
      },
      "新增规则失败"
    );
  },

  deletePlaybookRule(id: string): Promise<Record<string, unknown>> {
    return requestJson<Record<string, unknown>>(
      `/api/playbook/${id}`,
      {
        method: "DELETE",
        headers: { ...ADMIN_HEADER },
      },
      "删除规则失败"
    );
  },

  createKbQa(
    payload: {
      kbId: string;
      category: ContractCategory | "general";
      question: string;
      answer: string;
      sourceType: "saved_turn" | "hit_test" | "manual";
      sourceId?: string;
      status?: "pending" | "approved";
    },
    adminMode = false
  ): Promise<Record<string, unknown>> {
    return requestJson<Record<string, unknown>>(
      "/api/kb/qa",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(adminMode ? ADMIN_HEADER : {}),
        },
        body: JSON.stringify(payload),
      },
      adminMode ? "新增标准 QA 失败" : "推荐入库失败"
    );
  },

  updateKbQa(
    id: string,
    patch: {
      kbId?: string;
      category?: ContractCategory | "general";
      question?: string;
      answer?: string;
      status: "approved" | "rejected";
    }
  ): Promise<Record<string, unknown>> {
    return requestJson<Record<string, unknown>>(
      `/api/kb/qa/${id}`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...ADMIN_HEADER,
        },
        body: JSON.stringify(patch),
      },
      patch.status === "approved" ? "审核入库失败" : "驳回失败"
    );
  },

  deleteKbQa(id: string): Promise<Record<string, unknown>> {
    return requestJson<Record<string, unknown>>(
      `/api/kb/qa/${id}`,
      {
        method: "DELETE",
        headers: { ...ADMIN_HEADER },
      },
      "删除标准 QA 失败"
    );
  },

  runKbHitTest(payload: {
    query: string;
    category: ContractCategory | "all";
    stance: Stance | "all";
    limit: number;
    rerank: boolean;
  }): Promise<HitTestResponse> {
    return requestJson<HitTestResponse>(
      "/api/kb/hit-test",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...ADMIN_HEADER,
        },
        body: JSON.stringify(payload),
      },
      "命中测试失败"
    );
  },
};
