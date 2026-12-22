import type { DatabaseSync } from "node:sqlite";
import fixtures from "@/lib/db/seed-contracts.json";
import { indexDocument } from "@/lib/ai/indexing";
import { libraries } from "@/lib/knowledge/libraries";
import { knowledge, seedRules } from "@/lib/db/seed-knowledge";
import { encode, insertAudit, insertContract, insertFinding, insertVersion } from "@/lib/db/writers";
import type { ContractCategory, ContractMeta, ContractVersionRecord, KbDocumentRecord, RiskLevel, UserPreferences } from "@/lib/types";

const timestamp = "2026-12-21T01:40:00.000Z";
const saasVersionTimes = ["2026-12-20T06:20:00.000Z", "2026-12-20T07:05:00.000Z", timestamp];

export function defaultPreferences(): UserPreferences {
  return {
    name: "Olivia", dept: "法务部", role: "法务专员", email: "", company: "星辰智联科技有限公司",
    stance: "甲方", exportFmt: "docx-redline", fontFamily: "宋体", fontSize: "12",
    headerFooter: true, lang: "zh-CN", notify: true,
  };
}

export function seedDb(db: DatabaseSync): void {
  const preferences = defaultPreferences();
  db.prepare("INSERT INTO user_preferences VALUES (1, ?)").run(encode(preferences));
  for (const library of libraries) {
    db.prepare("INSERT INTO kb_libraries(id, name, visible_roles) VALUES (?, ?, ?)").run(
      library.id,
      library.name,
      JSON.stringify(library.visibleRoles)
    );
  }
  knowledge.forEach(([kbId, title, content], index) => {
    const doc: KbDocumentRecord = {
      id: `doc${index + 1}`, kbId, kbName: libraries.find(library => library.id === kbId)!.name,
      title, category: "general", content, fileType: "md", status: "parsed", isFavorite: index < 3, updatedAt: timestamp,
    };
    db.prepare("INSERT INTO kb_documents VALUES (?, ?, ?)").run(doc.id, doc.kbId, encode(doc));
    indexDocument(db, doc);
  });
  for (const rule of seedRules(timestamp)) db.prepare("INSERT INTO playbook_rules VALUES (?, ?)").run(rule.id, encode(rule));
  for (const fixture of fixtures) {
    const { id, name, party, category, kbId, kbName, owner, due, submitted } = fixture;
    const latest = fixture.versions?.length ?? 1;
    const versionId = (number: number) => `${id}-v1.${number - 1}`;
    const meta: ContractMeta = fixture.meta ? {
      ...fixture.meta, signDate: fixture.meta.date,
      feeRows: fixture.meta.feeRows.map(([item, spec, term, amount]) => ({ item, spec: `${spec} · ${term}`, amount })),
      feeTotal: "540,000.00",
    } : {};
    insertContract(db, {
      id, title: name, counterparty: party, category: category as ContractCategory, stance: "甲方",
      kbId, kbTitle: kbName, owner, dueLabel: due, submitted, hasUnconfirmedEdits: false, meta,
      reviewedVersionId: versionId(latest), currentVersionId: versionId(latest), currentVersionLabel: `v1.${latest - 1}`,
      createdAt: id === "cr1" ? saasVersionTimes[0] : timestamp, updatedAt: timestamp,
    });
    const versions = fixture.versions ?? [{ actor: owner, label: "导入合同", overrides: {} }];
    versions.forEach(({ actor, label, overrides }, index) => {
      const version: ContractVersionRecord = {
        id: versionId(index + 1), contractId: id, versionLabel: `v1.${index}`, versionNumber: index + 1,
        parentVersionId: index ? versionId(index) : null, actor: actor.replace(/^Olivia（.*$/, "Olivia"),
        source: index === 0 ? "import" : index === 1 ? "ai_revision" : "manual_edit",
        summary: label, focusClauseUid: index === 1 ? "c6" : index === 2 ? "c10" : null,
        createdAt: id === "cr1" ? saasVersionTimes[index] : timestamp,
        clauses: fixture.clauses.map(({ id: clauseUid, title, text }, orderIndex) => ({
          clauseUid, clauseNumber: title.match(/^第\s*([^条]+)条/u)?.[1].trim() ?? String(orderIndex + 1),
          title, body: (overrides as Record<string, string>)[clauseUid] ?? text, orderIndex,
        })),
      };
      insertVersion(db, version);
      if (id === "cr1" && index === 2) insertAudit(db, {
        id: "cr1-export", contractId: id, kind: "audit", action: "export_docx_redline", actor: "Olivia", actorType: "user",
        versionLabel: "", clauseUid: null, detail: "导出修订稿供业务方确认",
        payloadJson: encode({ versionId: versionId(2) }), createdAt: "2026-12-20T09:42:00.000Z",
      });
      insertAudit(db, {
        id: `${version.id}-edit`, contractId: id, kind: "edit", action: version.source, actor: version.actor,
        actorType: index === 1 ? "ai" : "user", versionLabel: version.versionLabel, clauseUid: version.focusClauseUid,
        detail: label, payloadJson: "{}", createdAt: version.createdAt,
      });
    });
    for (const clause of fixture.clauses) {
      const adopted = clause.decision === "adopted";
      insertFinding(db, {
        id: `${id}-finding-${clause.id}`, contractId: id, versionId: versionId(latest),
        clauseUid: clause.id, clauseTitle: clause.title, riskLevel: clause.level as RiskLevel,
        ruleId: id === "cr1" && clause.id === "c14" ? "SAAS-JUR-A" : null, ruleRef: clause.ruleRef,
        originalExcerpt: clause.text, excerptGrounded: true, reason: clause.reason, suggestion: clause.suggestion,
        status: adopted ? "accepted" : "pending", decidedBy: adopted ? ("actor" in clause ? clause.actor ?? owner : owner) : null,
        decidedAt: adopted ? timestamp : null, createdAt: timestamp,
      });
    }
  }
  const turns = [
    ["SaaS 协议审查", "cr1", "如何约定 SLA？", "明确月度可用性算法、服务费抵扣和持续不达标的退出条件。"],
    ["跨境数据合规", "cr2", "出境前应核对哪些材料？", "核对接收方、数据范围、适用程序及影响评估。"],
    ["竞业限制补偿", "cr4", "竞业补偿怎么约定？", "写明离职后按月支付的金额、日期及收款账户。"],
    ["采购合同验收", "cr3", "验收材料有哪些？", "保留验收标准、测试结果、书面确认及整改记录。"],
  ];
  turns.forEach(([title, contractId, question, answer], index) => {
    const conversationId = `conv${index + 1}`;
    db.prepare("INSERT INTO conversations VALUES (?, ?, ?)").run(conversationId, contractId, encode({
      id: conversationId, title, contractId, groupLabel: index < 2 ? "今天" : index === 2 ? "昨天" : "前 7 天",
      createdAt: timestamp, updatedAt: timestamp,
    }));
    for (const role of ["user", "assistant"]) {
      const messageId = `${conversationId}-${role}`;
      db.prepare("INSERT INTO messages VALUES (?, ?, ?)").run(messageId, conversationId, encode({
        id: messageId, conversationId, role, content: role === "user" ? question : answer, routeIntent: role === "user" ? null : "legal_qa",
        engineMode: role === "user" ? null : "offline_demo", citations: [], steps: [], warnings: [], durationSec: null, createdAt: timestamp,
      }));
    }
    if (index < 3) db.prepare("INSERT INTO saved_turns VALUES (?, ?, ?)").run(`saved${index + 1}`, conversationId, encode({
      id: `saved${index + 1}`, conversationId, question, answer, createdAt: timestamp,
    }));
  });
}
