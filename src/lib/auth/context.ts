import { AsyncLocalStorage } from "node:async_hooks";
import type { DatabaseSync } from "node:sqlite";
import type { UserPreferences } from "@/lib/types";

export type Role = "admin" | "legal" | "staff" | "demo";
export interface Identity {
  uid: string;
  role: Role;
  db: DatabaseSync;
  profile: UserPreferences;
  digest: string;
}
export const identity = new AsyncLocalStorage<Identity>();
export function current() {
  const user = identity.getStore();
  if (!user) throw new Error("缺少请求身份");
  return user;
}
export const roles = { admin: "企业管理员", legal: "法务人员", staff: "普通员工", demo: "体验用户" };

