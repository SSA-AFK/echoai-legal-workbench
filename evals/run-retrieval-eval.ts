import { writeFile } from "node:fs/promises";
import { getDb, resetDbForTesting, transaction } from "../src/lib/db/client";
import { writeDocument, writeQaEntry } from "../src/lib/domain/knowledge";
import { searchKnowledge } from "../src/lib/ai/retrieval";
import type { ContractCategory, KbDocumentRecord, KbQaEntryRecord } from "../src/lib/types";

interface RetrievalEvalCase {
  id: string;
  query: string;
  category?: ContractCategory;
  expectedTitleIncludes: string;
  expectedExcerptIncludes?: string;
}

const structuredFixtureDocs: KbDocumentRecord[] = [
  {
    id: "eval-doc-saas-handbook",
    kbId: "kb2",
    kbName: "合同审查模板库",
    title: "SaaS 协议全条款审查手册",
    category: "saas",
    fileType: "md",
    status: "parsed",
    isFavorite: false,
    updatedAt: "2026-12-21T08:00:00.000Z",
    content: [
      "第一章 服务等级与运维",
      "第一条 服务可用性承诺：乙方保证核心生产环境月度可用性不低于 99.9%，计划内维护须提前五个工作日通知。",
      "第二条 服务费抵扣阶梯：月度可用性低于 99.9% 时按 10% 抵扣当月服务费，低于 99.0% 时甲方有权解除协议。",
      "第二章 商业条款与续约",
      "第三条 价格冻结与续约窗口：首年续约调价幅度不得超过 5%，自动续约取消通知期不得超过三十日。",
      "第四条 赔偿责任上限与例外：累计赔偿责任以年度服务费为限，但数据泄露、保密违约及第三方知识产权侵权不受上限约束。",
    ].join("\n"),
  },
  {
    id: "eval-doc-dpa-handbook",
    kbId: "kb3",
    kbName: "数据合规资料",
    title: "数据合规与跨境传输操作指引",
    category: "dpa",
    fileType: "md",
    status: "parsed",
    isFavorite: false,
    updatedAt: "2026-12-21T08:00:00.000Z",
    content: [
      "第一章 跨境传输与评估",
      "第一条 合法出境路径：向境外接收方提供个人信息前，必须完成个人信息保护影响评估（PIA）并签署标准合同（SCC）。",
      "第二条 分包商再委托审批：引入境外或境内次级处理者须提前十五个工作日书面报批，并传递同等安全义务。",
      "第二章 安全事件与删除返还",
      "第三条 安全事件二十四小时初报：知悉数据泄露后须在二十四小时内书面初报，说明受影响字段与紧急阻断措施。",
      "第四条 终止后数据返还与删除证明：协议终止后三十日内提供通用格式导出，并出具加盖公章的数据彻底销毁证明。",
    ].join("\n"),
  },
  {
    id: "eval-doc-noise-distractor",
    kbId: "kb4",
    kbName: "演示用示例库",
    title: "综合商务合同常见术语汇编",
    category: "general",
    fileType: "md",
    status: "parsed",
    isFavorite: false,
    updatedAt: "2026-12-21T08:00:00.000Z",
    content: [
      "第一章 通用术语说明",
      "第一条 术语总览：本汇编整理了合同审查中常见的可用性、服务费、续约、调价、赔偿、数据、出境、评估、删除、证明、分包、补偿、验收、质保、管辖等名词解释，仅作培训参考，不构成具体红线标准。",
      "第二条 培训答疑记录：日常合同谈判中经常涉及服务可用性、服务费抵扣、续约通知期、安全事件通报、数据销毁证明与竞业限制经济补偿等高频词汇，法务同事应以专项审查手册和标准 QA 为准。",
    ].join("\n"),
  },
];

const evalQaEntries: KbQaEntryRecord[] = [
  {
    id: "eval-qa-1",
    kbId: "kb1",
    kbName: "劳动合同与竞业限制",
    category: "labor",
    question: "竞业限制经济补偿金最低比例和支付方式怎么约定？",
    answer: "离职后须按月支付，标准不得低于离职前十二个月平均工资的 30%，且不得包含在在职工资中。",
    status: "approved",
    sourceType: "manual",
    submittedBy: "Olivia",
    reviewedBy: "Olivia",
    createdAt: "2026-12-21T08:00:00.000Z",
    updatedAt: "2026-12-21T08:00:00.000Z",
  },
  {
    id: "eval-qa-2",
    kbId: "kb2",
    kbName: "合同审查模板库",
    category: "procurement",
    question: "采购合同到货即付全款是否触碰红线？",
    answer: "触碰甲方高风险红线。货款支付必须绑定书面验收合格报告，并预留合同约定的质保金。",
    status: "approved",
    sourceType: "manual",
    submittedBy: "Olivia",
    reviewedBy: "Olivia",
    createdAt: "2026-12-21T08:00:00.000Z",
    updatedAt: "2026-12-21T08:00:00.000Z",
  },
];

const evalCases: RetrievalEvalCase[] = [
  // Structured clause precision cases (with distractor doc present)
  { id: "S1", query: "月度可用性低于99.9%如何抵扣服务费", category: "saas", expectedTitleIncludes: "SaaS 协议全条款审查手册", expectedExcerptIncludes: "第二条 服务费抵扣阶梯" },
  { id: "S2", query: "首年续约调价幅度与自动续约取消通知期", category: "saas", expectedTitleIncludes: "SaaS 协议全条款审查手册", expectedExcerptIncludes: "第三条 价格冻结与续约窗口" },
  { id: "S3", query: "哪些情形不受赔偿责任上限约束", category: "saas", expectedTitleIncludes: "SaaS 协议全条款审查手册", expectedExcerptIncludes: "第四条 赔偿责任上限与例外" },
  { id: "S4", query: "境外提供个人信息前需要做哪些评估", category: "dpa", expectedTitleIncludes: "数据合规与跨境传输操作指引", expectedExcerptIncludes: "第一条 合法出境路径" },
  { id: "S5", query: "次级处理者分包商提前多少天报批", category: "dpa", expectedTitleIncludes: "数据合规与跨境传输操作指引", expectedExcerptIncludes: "第二条 分包商再委托审批" },
  { id: "S6", query: "数据泄露二十四小时书面初报要写什么", category: "dpa", expectedTitleIncludes: "数据合规与跨境传输操作指引", expectedExcerptIncludes: "第三条 安全事件二十四小时初报" },
  { id: "S7", query: "协议终止后数据导出与销毁证明要求", category: "dpa", expectedTitleIncludes: "数据合规与跨境传输操作指引", expectedExcerptIncludes: "第四条 终止后数据返还与删除证明" },
  // Approved QA precision cases
  { id: "Q1", query: "竞业限制经济补偿金最低比例和支付方式", category: "labor", expectedTitleIncludes: "标准 QA · 竞业限制经济补偿金最低比例" },
  { id: "Q2", query: "采购合同到货即付全款是否触碰红线", category: "procurement", expectedTitleIncludes: "标准 QA · 采购合同到货即付全款" },
  // Core 15 seed knowledge cases
  { id: "K1", query: "违约金调整空间与催告回执", expectedTitleIncludes: "违约与违约金" },
  { id: "K2", query: "竞业限制适用对象与限制地域", expectedTitleIncludes: "竞业限制适用对象" },
  { id: "K3", query: "保密信息例外依法披露", expectedTitleIncludes: "保密信息与例外" },
  { id: "K4", query: "付款节点预付款验收款质保金", expectedTitleIncludes: "付款节点与质保金" },
  { id: "K5", query: "IP 开源依赖与侵权替换抗辩", expectedTitleIncludes: "IP 与软件许可" },
  { id: "K6", query: "管辖法院连接点避免诉讼仲裁并列", expectedTitleIncludes: "管辖法院" },
  { id: "K7", query: "质保期限现场维修备品替换运费", expectedTitleIncludes: "质保与备品备件" },
  { id: "K8", query: "不可抗力减损义务与长期中断退出", expectedTitleIncludes: "不可抗力与减损" },
  { id: "K9", query: "数据主体访问更正删除行权协助", expectedTitleIncludes: "行权与处理者协助" },
  { id: "K10", query: "归档保存最终正文与版本号证据链", expectedTitleIncludes: "归档与证据链" },
  { id: "K11", query: "签约权限金额上限授权有效期", expectedTitleIncludes: "授权审批示例" },
  { id: "K12", query: "书面验收测试条件整改复验", expectedTitleIncludes: "验收与整改" },
];

function evaluate(rerank: boolean) {
  let top1 = 0;
  let top3 = 0;
  let mrrSum = 0;
  const started = performance.now();
  const details: Array<{ id: string; query: string; rank: number | null; topTitle: string }> = [];

  for (const item of evalCases) {
    const results = searchKnowledge(item.query, 3, item.category, { rerank });
    const matchIndex = results.findIndex(r =>
      r.title.includes(item.expectedTitleIncludes) &&
      (!item.expectedExcerptIncludes || r.excerpt.includes(item.expectedExcerptIncludes))
    );
    const rank = matchIndex >= 0 ? matchIndex + 1 : null;
    if (rank === 1) top1++;
    if (rank !== null && rank <= 3) top3++;
    if (rank !== null) mrrSum += 1 / rank;
    details.push({
      id: item.id,
      query: item.query,
      rank,
      topTitle: results[0]?.title ?? "(无结果)",
    });
  }

  const totalMs = performance.now() - started;
  return {
    mode: rerank ? "fts_plus_rerank" : "fts_only",
    total: evalCases.length,
    top1Rate: top1 / evalCases.length,
    top3Rate: top3 / evalCases.length,
    mrr: mrrSum / evalCases.length,
    avgMs: totalMs / evalCases.length,
    details,
  };
}

async function main() {
  process.env.ECHOAI_DB_PATH = ":memory:";
  const db = getDb();
  transaction(db, () => {
    for (const doc of structuredFixtureDocs) writeDocument(doc);
    for (const qa of evalQaEntries) writeQaEntry(qa);
  });

  const baseline = evaluate(false);
  const upgraded = evaluate(true);

  const pct = (n: number) => `${(n * 100).toFixed(1)}%`;
  const report = [
    "# EchoAI Retrieval Evaluation (FTS5 Baseline vs Dual-Layer Rerank)",
    "",
    `Cases: ${evalCases.length} (7 structured clause cases + 2 approved QA cases + 12 seed KB cases, with noisy distractor document)`,
    "",
    "| Metric | Baseline (`fts_only`) | Upgraded (`fts_plus_rerank`) | Delta |",
    "| --- | --- | --- | --- |",
    `| Top-1 Accuracy | ${pct(baseline.top1Rate)} | ${pct(upgraded.top1Rate)} | ${((upgraded.top1Rate - baseline.top1Rate) * 100).toFixed(1)} pp |`,
    `| Top-3 Recall | ${pct(baseline.top3Rate)} | ${pct(upgraded.top3Rate)} | ${((upgraded.top3Rate - baseline.top3Rate) * 100).toFixed(1)} pp |`,
    `| MRR | ${baseline.mrr.toFixed(3)} | ${upgraded.mrr.toFixed(3)} | ${(upgraded.mrr - baseline.mrr >= 0 ? "+" : "")}${(upgraded.mrr - baseline.mrr).toFixed(3)} |`,
    `| Avg Latency | ${baseline.avgMs.toFixed(2)} ms | ${upgraded.avgMs.toFixed(2)} ms | ${(upgraded.avgMs - baseline.avgMs >= 0 ? "+" : "")}${(upgraded.avgMs - baseline.avgMs).toFixed(2)} ms |`,
    "",
    "| Case | Query | Baseline Rank | Rerank Rank | Rerank Top-1 |",
    "| --- | --- | --- | --- | --- |",
    ...evalCases.map((c, idx) => {
      const b = baseline.details[idx];
      const u = upgraded.details[idx];
      return `| ${c.id} | ${c.query} | ${b.rank ?? "Miss"} | ${u.rank ?? "Miss"} | ${u.topTitle} |`;
    }),
    "",
  ].join("\n");

  await writeFile("evals/latest-retrieval-report.md", report, "utf8");
  console.log(report);

  if (upgraded.top3Rate < 0.95 || upgraded.mrr < baseline.mrr) {
    process.exitCode = 1;
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(resetDbForTesting);
