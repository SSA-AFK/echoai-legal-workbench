import type { ContractCategory, RiskLevel, Stance } from "../src/lib/types";

export interface GoldenCase {
  id: string;
  category: ContractCategory;
  stance: Stance;
  text: string;
  expected: Array<{ ruleId: string; riskLevel: RiskLevel }>;
  negative?: boolean;
  stancePair?: string;
}

const saasVenue = "第一条 争议解决\n协商不成的，任何一方可以向乙方住所地有管辖权的人民法院起诉。";
const procurementPay = "第一条 付款与验收\n货物到货即付全款，验收在付款后另行组织。";

export const goldenDataset: GoldenCase[] = [
  { id: "saas-cap", category: "saas", stance: "甲方", text: "第一条 责任限制\n乙方累计赔偿责任总额不超过当月服务费，适用于所有数据泄露和侵权索赔。",
    expected: [{ ruleId: "SAAS-CAP-A", riskLevel: "high" }] },
  { id: "saas-sla", category: "saas", stance: "甲方", text: "第一条 服务等级\n乙方对服务可用性仅承诺尽力而为，发生停机不提供补偿。",
    expected: [{ ruleId: "SAAS-SLA", riskLevel: "med" }] },
  { id: "saas-venue-buyer", category: "saas", stance: "甲方", text: saasVenue, stancePair: "saas-venue",
    expected: [{ ruleId: "SAAS-JUR-A", riskLevel: "high" }] },
  { id: "saas-venue-provider", category: "saas", stance: "乙方", text: saasVenue, stancePair: "saas-venue",
    expected: [], negative: true },
  { id: "dpa-cross-border", category: "dpa", stance: "甲方", text: "第一条 数据跨境\n乙方可以将行为日志发送到境外数据中心长期存储。",
    expected: [{ ruleId: "DPA-CROSS", riskLevel: "high" }] },
  { id: "dpa-rights", category: "dpa", stance: "甲方", text: "第一条 数据主体行权\n乙方收到查阅和删除请求后应提供合理协助。",
    expected: [{ ruleId: "DPA-RIGHTS", riskLevel: "med" }] },
  { id: "dpa-compliant", category: "dpa", stance: "甲方", text: "第一条 跨境传输\n双方须在出境前签署适用 SCC 标准合同并完成影响评估。\n第二条 安全事件通知\n乙方须在发现泄露后 24 小时内书面通知甲方。",
    expected: [], negative: true },
  { id: "procurement-buyer", category: "procurement", stance: "甲方", text: procurementPay, stancePair: "procurement-pay",
    expected: [{ ruleId: "PO-PAY-A", riskLevel: "high" }] },
  { id: "procurement-seller", category: "procurement", stance: "乙方", text: procurementPay, stancePair: "procurement-pay",
    expected: [], negative: true },
  { id: "procurement-ip", category: "procurement", stance: "甲方", text: "第一条 知识产权\n乙方对交付物的知识产权侵权不承担任何赔偿责任。",
    expected: [{ ruleId: "PO-IP", riskLevel: "high" }] },
  { id: "labor-compensation", category: "labor", stance: "甲方", text: "第一条 竞业补偿\n补偿包含在乙方在职工资中，离职后不再另行支付。",
    expected: [{ ruleId: "LAB-PAY-A", riskLevel: "high" }] },
  { id: "labor-scope", category: "labor", stance: "甲方", text: "第一条 竞业限制\n乙方离职后 36 个月不得入职任何互联网公司。",
    expected: [{ ruleId: "LAB-SCOPE", riskLevel: "med" }] },
  { id: "labor-compliant", category: "labor", stance: "乙方", text: "第一条 竞业补偿\n甲方在竞业限制期间按月支付经济补偿，标准为离职前月平均工资的 35%。",
    expected: [{ ruleId: "LAB-OK", riskLevel: "ok" }], negative: true },
];
