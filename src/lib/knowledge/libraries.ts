export type KnowledgeVisibleRole = "admin" | "legal" | "staff";

export interface LibraryDefinition {
  id: string;
  name: string;
  visibleRoles: KnowledgeVisibleRole[];
}

export const libraries: LibraryDefinition[] = [
  { id: "kb1", name: "劳动合同与竞业限制", visibleRoles: ["admin", "legal"] },
  { id: "kb2", name: "合同审查模板库", visibleRoles: ["admin", "legal", "staff"] },
  { id: "kb3", name: "数据合规资料", visibleRoles: ["admin", "legal"] },
  { id: "kb4", name: "演示用示例库", visibleRoles: ["admin", "legal", "staff"] },
];

const VALID_ROLES = new Set<KnowledgeVisibleRole>(["admin", "legal", "staff"]);

export function normalizeVisibleRoles(input: readonly string[] | null | undefined): KnowledgeVisibleRole[] {
  const roles = new Set<KnowledgeVisibleRole>(["admin", "legal"]);
  if (input) {
    for (const item of input) {
      if (VALID_ROLES.has(item as KnowledgeVisibleRole)) roles.add(item as KnowledgeVisibleRole);
    }
  }
  return ["admin", "legal", ...(roles.has("staff") ? (["staff"] as const) : [])];
}

export function parseVisibleRoles(raw: unknown, fallbackId?: string): KnowledgeVisibleRole[] {
  if (raw === null || raw === undefined) {
    const fallback = fallbackId ? libraries.find(lib => lib.id === fallbackId)?.visibleRoles : undefined;
    return normalizeVisibleRoles(fallback ?? ["admin", "legal"]);
  }
  if (typeof raw === "string" && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.every((item): item is string => typeof item === "string")) {
        return normalizeVisibleRoles(parsed);
      }
    } catch {
      console.warn(`[knowledge] invalid visible_roles JSON for library ${fallbackId ?? "unknown"}; failing closed to admin/legal`);
      return ["admin", "legal"];
    }
  }
  console.warn(`[knowledge] invalid visible_roles value for library ${fallbackId ?? "unknown"}; failing closed to admin/legal`);
  return ["admin", "legal"];
}
