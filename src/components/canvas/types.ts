import type {
  AuditEventRecord,
  ClauseDiffResult,
  ContractRecord,
  ContractVersionRecord,
  DiffToken,
  ReviewFindingRecord,
} from "@/lib/types";

export interface ContractDetailBundle {
  contract: ContractRecord;
  version: ContractVersionRecord;
  versions: ContractVersionRecord[];
  findings: ReviewFindingRecord[];
  auditEvents: AuditEventRecord[];
  diffs: ClauseDiffResult[];
  accessLevel?: "viewer" | "editor" | "owner";
}

export interface ConflictState {
  message: string;
  conflictingClauseUids: string[];
  latestVersion: ContractVersionRecord;
  pendingChanges: Array<{ clauseUid: string; body: string; richHtml?: string }>;
}

export interface LiveDiffPreview {
  clauseUid: string;
  tokens: DiffToken[];
  revealedCount: number;
  statusLabel: string;
  isAnimating: boolean;
}
