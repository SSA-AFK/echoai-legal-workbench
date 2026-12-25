export type ContractCategory = "saas" | "dpa" | "procurement" | "labor" | "other";
export type Stance = "甲方" | "乙方";
export type RiskLevel = "high" | "med" | "ok";
export type FindingStatus = "pending" | "accepted" | "ignored";
export type EngineMode = "live_llm" | "offline_demo";
export type ExportFormat = "docx-redline" | "docx-clean" | "pdf-report";

export interface ContractClause {
  clauseUid: string;
  clauseNumber: string;
  title: string;
  body: string;
  orderIndex: number;
  richHtml?: string;
}

export interface ContractMeta {
  signPlace?: string;
  preamble?: string;
  feeTableTitle?: string;
  code?: string;
  partyA?: string;
  partyACode?: string;
  partyAAddr?: string;
  partyARep?: string;
  partyB?: string;
  partyBCode?: string;
  partyBAddr?: string;
  partyBRep?: string;
  signDate?: string;
  feeRows?: Array<{ item: string; spec: string; amount: string }>;
  feeTotal?: string;
  attachments?: string[];
  sourceFilename?: string;
}

export type DocumentHeader = { title: string; counterparty: string; meta: ContractMeta };
export type ManualChange =
  | { clauseUid: string; body: string; richHtml?: string }
  | { field: string; body: string };

export interface ContractRecord {
  originalHeader?: DocumentHeader;
  reviewedVersionId?: string;
  id: string;
  title: string;
  counterparty: string;
  category: ContractCategory;
  stance: Stance;
  kbId: string;
  kbTitle: string;
  owner: string;
  dueLabel: string;
  submitted: boolean;
  hasUnconfirmedEdits: boolean;
  currentVersionId: string;
  currentVersionLabel: string;
  meta: ContractMeta;
  createdAt: string;
  updatedAt: string;
  previewClauses?: Array<{ clauseNumber: string; title: string; body: string }>;
  reviewStats?: { total: number; resolved: number; pendingHigh: number; completionPct: number; reviewed: boolean };
}

export interface ContractVersionRecord {
  header?: DocumentHeader;
  id: string;
  contractId: string;
  versionLabel: string;
  versionNumber: number;
  parentVersionId: string | null;
  actor: string;
  source: "import" | "ai_revision" | "manual_edit" | "confirm_lock";
  summary: string;
  focusClauseUid: string | null;
  clauses: ContractClause[];
  createdAt: string;
}

export interface ReviewExportDraft {
  findingId: string;
  expectedSuggestion: string;
  choices: string;
}

export interface ReviewFindingRecord {
  ignoreReason?: string;
  id: string;
  contractId: string;
  versionId: string;
  clauseUid: string;
  clauseTitle: string;
  riskLevel: RiskLevel;
  ruleId: string | null;
  ruleRef: string;
  originalExcerpt: string;
  excerptGrounded: boolean;
  excerptRange?: { start: number; end: number } | null;
  warnings?: string[];
  reason: string;
  suggestion: string;
  status: FindingStatus;
  decidedBy: string | null;
  decidedAt: string | null;
  createdAt: string;
}

export interface AuditEventRecord {
  id: string;
  contractId: string | null;
  kind: "edit" | "audit";
  action: string;
  actor: string;
  actorType: "user" | "ai" | "sys";
  versionLabel: string;
  clauseUid: string | null;
  detail: string;
  payloadJson: string;
  createdAt: string;
}

export interface DiffToken {
  type: "equal" | "added" | "removed";
  value: string;
}

export interface ClauseDiffResult {
  clauseUid: string;
  clauseNumber: string;
  title: string;
  hasChanges: boolean;
  tokens: DiffToken[];
}

export interface KbDocumentRecord {
  id: string;
  kbId: string;
  kbName: string;
  title: string;
  category: ContractCategory | "general";
  fileType: string;
  status: "parsed" | "parsing" | "unparsed";
  content: string;
  isFavorite: boolean;
  updatedAt: string;
}

export interface PlaybookRuleRecord {
  id: string;
  category: ContractCategory;
  kbId: string;
  kbName: string;
  dimension: string;
  stance: Stance;
  riskLevel: RiskLevel;
  standardPosition: string;
  fallbackPosition: string;
  hardStop: string;
  triggerKeywords: string[];
  signals?: PolicySignals;
  recommendedClause: string;
  updatedAt: string;
}

export interface PolicySignals {
  any?: string[];
  none?: string[];
  number?: {
    unit: "小时" | "个月" | "日" | "%";
    operator: "gt" | "lt";
    threshold: number;
    missing?: boolean;
  };
}

export interface ConversationRecord {
  id: string;
  title: string;
  groupLabel: "今天" | "昨天" | "前 7 天";
  contractId: string | null;
  createdAt: string;
  updatedAt: string;
}

export type QaEntryStatus = "pending" | "approved" | "rejected";

export interface KbQaEntryRecord {
  id: string;
  kbId: string;
  kbName: string;
  category: ContractCategory | "general";
  question: string;
  answer: string;
  status: QaEntryStatus;
  sourceType: "saved_turn" | "hit_test" | "manual";
  sourceId?: string | null;
  submittedBy: string;
  reviewedBy?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface HitTestChunkResult {
  sourceType: "kb" | "qa";
  id: string;
  documentId: string;
  title: string;
  kbName: string;
  category: string;
  excerpt: string;
  headingPath?: string;
  score: number;
  rawBm25: number;
  coarseRank?: number;
  rerankScore?: number;
  matchedTerms: string[];
}

export interface HitTestRuleResult {
  id: string;
  dimension: string;
  category: ContractCategory;
  stance: Stance;
  riskLevel: RiskLevel;
  kbName: string;
  hardStop: string;
  matchedKeywords: string[];
}

export interface HitTestResponse {
  query: string;
  tokens: string[];
  chunks: HitTestChunkResult[];
  rules: HitTestRuleResult[];
  durationMs: number;
  retrievalMode?: "fts_only" | "fts_plus_rerank";
  coarseCandidateCount?: number;
}

export interface CitationItem {
  sourceType: "kb" | "playbook" | "clause" | "qa";
  id: string;
  title: string;
  excerpt: string;
  grounded: boolean;
}

export interface MessageRecord {
  id: string;
  conversationId: string;
  role: "user" | "assistant";
  content: string;
  routeIntent: "legal_qa" | "playbook_review" | "clause_revision" | null;
  engineMode: EngineMode | null;
  citations: CitationItem[];
  steps: string[];
  warnings: string[];
  durationSec: number | null;
  reviewFindingIds?: string[];
  createdAt: string;
}

export interface SavedTurnRecord {
  id: string;
  conversationId: string | null;
  question: string;
  answer: string;
  createdAt: string;
}

export interface UserPreferences {
  name: string;
  dept: string;
  role: string;
  email: string;
  company: string;
  stance: Stance;
  exportFmt: ExportFormat;
  fontFamily: string;
  fontSize: string;
  headerFooter: boolean;
  lang: string;
  notify: boolean;
}
