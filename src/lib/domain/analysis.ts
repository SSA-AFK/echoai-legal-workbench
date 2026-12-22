import type { ContractCategory, ContractClause, ContractRecord, ContractVersionRecord } from "@/lib/types";

export type Evidence = { clauseUid: string; originalExcerpt: string };
type Field = { label: string; value: string; sources: Evidence[] };
type Check = [string, RegExp, string];
const common: Check[] = [
  ["违约责任", /违约金|违约责任|赔偿损失|承担.{0,8}赔偿/, "核对违约情形、补救期限和赔偿范围"],
  ["争议解决", /仲裁委员会|诉讼|法院管辖|管辖法院|提交.{0,12}仲裁/, "明确争议处理途径及受理机构"],
];
const topics: Record<ContractCategory, Check[]> = {
  saas: [
    ["服务可用性", /可用率|可用性|SLA|正常运行时间/i, "核对服务指标、计算周期和未达标补救"],
    ["数据归属", /数据.{0,12}(归属|所有权|归[甲乙]方|属于)/, "确认客户数据及衍生数据的权属"],
    ["数据退出", /数据.{0,14}(返还|迁移|删除|导出)|(?:迁移|返还|删除|导出).{0,10}数据/, "明确终止后的导出、迁移及删除期限"],
    ["安全事件通知", /(?:泄露|安全事件).{0,40}(通知|报告|告知)/, "核对通知时限与处置责任"],
  ],
  procurement: [
    ["交付", /交货|交付|到货/, "列明时间、地点和交接方式"],
    ["验收", /验收|检验合格/, "约定验收标准、异议及整改复验"],
    ["付款", /付款|支付|结算/, "明确付款条件、票据及期限"],
    ["质保", /质保|保修|质量保证/, "核对质保期、维修和替换成本"],
  ],
  dpa: [
    ["处理范围", /处理目的|处理范围|处理.{0,6}指示|书面指示/, "明确处理目的、范围和指示"],
    ["转委托", /转委托|分包商|子处理者|再委托/, "明确下游处理者的准入与监督"],
    ["安全事件通知", /(?:泄露|安全事件).{0,40}(通知|报告|告知)/, "核对事件通知时限和协作要求"],
    ["数据处置", /删除|销毁|返还数据/, "明确处理结束后的删除或返还机制"],
  ],
  labor: [
    ["期限", /期限|有效期|离职后.{0,10}(年|月)/, "明确义务起止时间"],
    ["报酬或补偿", /工资|报酬|补偿金|薪酬/, "核对金额、发放周期及支付条件"],
    ["保密范围", /保密|商业秘密/, "核对适用信息与例外"],
  ],
  other: [["履行期限", /期限|有效期|届满|生效之日/, "核对起止时间与终止条件"]],
};

const summaries: [string, RegExp][] = [
  ["履行期限", /服务期|合同期限|有效期|自.{0,20}起至|履行期限/],
  ["支付安排", /付款|支付|结算|补偿金|报酬/],
  ["续约", /续约|续订|自动延长|自动顺延/],
  ["终止条件", /解除|终止|提前.{0,10}通知/],
  ["争议解决", /管辖|法院|仲裁/],
];

function sentences(clauses: ContractClause[]) {
  return clauses.flatMap(({ clauseUid, body }) => Array.from(body.matchAll(/[^。；！？\n]+/gu),
    ([text]) => ({ clauseUid, originalExcerpt: text.trim() })).filter(e => e.originalExcerpt));
}

const amountPattern = /(合同总金额|合同总价款?|合同金额|合同价款总额|总金额|总价款?|首付款?|预付款|尾款|进度款|第[一二三四五六七八九十\d]+期款?)\s*(?:为|是|共计|合计|[:：])?\s*(?:人民币|￥|¥)?\s*((?:\d{1,3}(?:[,，]\d{3})+|\d+)(?:\.\d{1,6})?)\s*(万?)元/g;
function amounts(rows: Evidence[]) {
  return rows.flatMap(source => Array.from(source.originalExcerpt.matchAll(amountPattern), ([, label, raw, unit]) => {
    const [whole, fraction = ""] = raw.replace(/[,，]/g, "").split(".");
    const precision = unit ? 6 : 2;
    if (fraction.length > precision || whole.length > 13) return null;
    const cents = Number(whole + fraction.padEnd(precision, "0"));
    return Number.isSafeInteger(cents) ? { source, label, cents, total: /总|合同金额/.test(label) } : null;
  }).filter(v => v !== null));
}
const yuan = (cents: number) => (cents / 100).toLocaleString("zh-CN", { maximumFractionDigits: 2 }) + " 元";

export function analyzeContract(contract: ContractRecord, version: ContractVersionRecord) {
  const rows = sentences(version.clauses);
  const fields: Field[] = [];
  const conflicts: Field[] = [];
  const values = amounts(rows);
  const totals = values.filter(v => v.total);
  const installments = values.filter(v => !v.total);
  const { meta } = contract;
  for (const [label, stored] of [["甲方", meta.partyA], ["乙方", meta.partyB]] as const) {
    const party = new RegExp(label + "\\s*(?:[（(][^）)]{1,15}[）)])?\\s*[:：]\\s*([^，,。；]{2,80})");
    const names = new Map<string, Evidence>();
    for (const row of rows) {
      const name = party.exec(row.originalExcerpt)?.[1].trim();
      if (name) names.set(name, row);
    }
    const sources = [...names.values()];
    const value = [...names.keys()].join(" / ") || stored || "未识别";
    fields.push({ label, value, sources });
    if (names.size > 1) conflicts.push({ label: label + "名称存在多个写法", value, sources });
  }
  const unique = [...new Set(totals.map(t => t.cents))];
  fields.push({ label: "合同总额", value: unique.map(yuan).join(" / ") || (meta.feeTotal ? "费用表合计 " + meta.feeTotal : "未识别"),
    sources: totals.map(t => t.source) });
  for (const [label, pattern] of summaries) {
    const sources = rows.filter(r => pattern.test(r.originalExcerpt)).slice(0, 3);
    fields.push({ label, value: sources.map(e => e.originalExcerpt).join("；") || "未识别", sources });
  }
  if (unique.length > 1) conflicts.push({ label: "合同总额不一致", value: unique.map(yuan).join(" / "), sources: totals.map(t => t.source) });
  const stages = new Set(installments.map(v => v.label));
  if (unique.length === 1 && installments.length >= 2 && stages.size === installments.length &&
      (stages.has("尾款") || installments.every(v => v.label.startsWith("第")))) {
    const sum = installments.reduce((n, v) => n + v.cents, 0);
    if (Number.isSafeInteger(sum) && sum !== unique[0]) conflicts.push({ label: "分期合计与总额不符",
      value: "已识别分期合计 " + yuan(sum) + "，与总额相差 " + yuan(Math.abs(sum - unique[0])) + "。请核对是否另有款项。",
      sources: [...totals, ...installments].map(v => v.source) });
  }
  const ratios = new Map<string, { basisPoints: number; source: Evidence }>();
  for (const source of rows) {
    for (const [, label, value] of source.originalExcerpt.matchAll(/(首付款?|预付款|尾款|进度款|第[一二三四五六七八九十\d]+期款?)\s*(?:为|占|按|支付|[:：])?\s*(?:合同总金额|合同总价|合同金额)?的?\s*(\d{1,3}(?:\.\d{1,2})?)\s*[%％]/g)) {
      ratios.set(label, { basisPoints: Math.round(Number(value) * 100), source });
    }
  }
  if (ratios.size >= 2 && ratios.has("尾款")) {
    const total = [...ratios.values()].reduce((sum, v) => sum + v.basisPoints, 0);
    if (total !== 10000) conflicts.push({ label: "分期比例待核对",
      value: "已识别付款比例合计 " + total / 100 + "%，请核对是否有遗漏或重复。",
      sources: [...ratios.values()].map(v => v.source) });
  }
  const deadlines = new Map<string, Map<string, Evidence>>();
  for (const source of rows) {
    const text = source.originalExcerpt;
    const m = /(付款期限|交付期限|验收期限|付款账期)\s*(?:为|是|[:：])?\s*(\d+)\s*(个?工作日|天|日)/.exec(text);
    if (m) {
      const key = m[1] + (m[3].includes("工作") ? "（工作日）" : "（自然日）");
      const group = deadlines.get(key) ?? new Map<string, Evidence>();
      group.set(m[2], source);
      deadlines.set(key, group);
    }
    const date = /(?:自|从|起始日[为：:]?)\s*(\d{4})年(\d{1,2})月(\d{1,2})日\s*起?\s*(?:至|到)\s*(\d{4})年(\d{1,2})月(\d{1,2})日/.exec(text);
    if (date && Date.UTC(+date[1], +date[2] - 1, +date[3]) > Date.UTC(+date[4], +date[5] - 1, +date[6]))
      conflicts.push({ label: "起止日期倒置", value: text, sources: [source] });
  }
  for (const [label, group] of deadlines) {
    if (group.size > 1) conflicts.push({ label: label + "存在多个约定", value: [...group.keys()].join(" / ") + "，请核对适用条件。", sources: [...group.values()] });
  }
  const auto = rows.find(r => /(?:自动续约|自动续订)/.test(r.originalExcerpt) && !/不|不得|禁止|取消/.test(r.originalExcerpt));
  const manual = rows.find(r => /(?:不|不得|禁止|不会|不予)自动续[约订]/.test(r.originalExcerpt));
  if (auto && manual) conflicts.push({ label: "续约方式可能冲突", value: "同时出现自动续约与不自动续约，请核对例外条件。", sources: [auto, manual] });
  const checklist = [...common, ...topics[contract.category]].map(([label, pattern, suggestion]) => ({
    label, suggestion, source: rows.find(r => pattern.test(r.originalExcerpt) && !/(?:未约定|未明确|不涉及|无此)/.test(r.originalExcerpt)),
  }));
  return { versionId: version.id, fields, conflicts, checklist };
}

export type ContractAnalysis = ReturnType<typeof analyzeContract>;
