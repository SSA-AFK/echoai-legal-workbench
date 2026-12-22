import type { ContractCategory } from "@/lib/types";

export const CONTRACT_CATEGORY_LABELS: Record<ContractCategory | "general", string> = {
  saas: "SaaS 协议",
  dpa: "数据合规 DPA",
  procurement: "采购框架",
  labor: "劳动与竞业",
  other: "其他合同",
  general: "通用法务",
};
