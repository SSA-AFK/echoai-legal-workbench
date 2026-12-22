import { current, type Role } from "@/lib/auth/context";
import { z } from "zod";

export class HttpError extends Error {
  constructor(readonly status: number, message: string, readonly details?: object) { super(message); }
}

export async function respond(operation: () => Response | Promise<Response>): Promise<Response> {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof HttpError) return Response.json({ error: error.message, ...error.details }, { status: error.status });
    if (error instanceof z.ZodError) return Response.json({ error: "请求参数无效", issues: error.issues }, { status: 400 });
    throw error;
  }
}

export async function readJson<T>(request: Request, schema: z.ZodType<T, z.ZodTypeDef, unknown>): Promise<T> {
  let value: unknown;
  try { value = await request.json(); }
  catch (error) {
    if (error instanceof SyntaxError) throw new HttpError(400, "请求正文不是有效 JSON");
    throw error;
  }
  return schema.parse(value);
}

export type RouteContext<T extends Record<string, string> = { id: string }> = { params: Promise<T> };

export function canMaintainKnowledge(role: Role = current().role): boolean {
  return role === "admin" || role === "legal";
}

export function requireAdmin(request: Request): void {
  if (current().role !== "admin" || request.headers.get("x-echoai-admin-mode") !== "true") throw new HttpError(403, "请先切换至管理员视图");
}

export function requireKnowledgeMaintainer(request: Request): void {
  if (!canMaintainKnowledge() || request.headers.get("x-echoai-admin-mode") !== "true") {
    throw new HttpError(403, "仅管理员或法务人员在维护视图下可操作");
  }
}

export const nonempty = z.string().trim().min(1);
export const category = z.enum(["saas", "dpa", "procurement", "labor", "other"]);
export const stance = z.enum(["甲方", "乙方"]);
export const formats = z.enum(["docx-redline", "docx-clean", "pdf-report"]);
