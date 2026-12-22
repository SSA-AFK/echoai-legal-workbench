import { HttpError, respond, type RouteContext } from "@/lib/http";
import { current, identity } from "./context";
import { checkOrigin, digestFor, lookup } from "./session";

export type ContractAccess = "viewer" | "editor" | "owner";
const ACCESS_RANK: Record<ContractAccess, number> = { viewer: 1, editor: 2, owner: 3 };

export function allowedContracts() {
  const { uid, db, role } = current();
  if (role === "demo") return null;
  return new Set(db.prepare("SELECT contract FROM access_rights WHERE uid=?").all(uid).map(r => String(r.contract)));
}

export function contractAccess(id: string): ContractAccess | null {
  const { uid, db, role } = current();
  if (role === "demo") return "owner";
  const row = db.prepare("SELECT owner, access_level FROM access_rights WHERE contract=? AND uid=?").get(id, uid) as
    | { owner: number; access_level: string | null }
    | undefined;
  if (!row) return null;
  if (Number(row.owner) === 1 || row.access_level === "owner") return "owner";
  if (row.access_level === "viewer") return "viewer";
  return "editor";
}

export function checkContract(id: string, required: ContractAccess | boolean = "viewer") {
  const { role } = current();
  if (role === "demo") return;
  const minLevel: ContractAccess = typeof required === "boolean" ? (required ? "owner" : "viewer") : required;
  const actual = contractAccess(id);
  if (!actual) throw new HttpError(404, "合同不存在或未授权");
  if (ACCESS_RANK[actual] < ACCESS_RANK[minLevel]) {
    throw new HttpError(403, minLevel === "owner" ? "仅合同拥有者可操作" : "只读协作者无权修改或审查合同");
  }
}
export function checkPrivate(kind: "private_chats" | "private_saves", id: string) {
  const { uid, db, role } = current();
  if (role !== "demo" && !db.prepare("SELECT 1 FROM " + kind + " WHERE item=? AND uid=?").get(id, uid))
    throw new HttpError(404, "记录不存在");
}

type Scope = "account" | "contract" | "contract-edit" | "chat" | "save";
export function protect<T extends [] | [RouteContext<{ id: string }>]>(
  scope: Scope, handler: (request: Request, ...args: T) => Response | Promise<Response>
) {
  return (request: Request, ...args: T) => respond(async () => {
    checkOrigin(request);
    const user = lookup(digestFor(request));
    const expected = request.headers.get("x-echoai-user");
    if (!user || (expected && expected !== user.uid)) throw new HttpError(401, "请重新登录");
    return identity.run(user, async () => {
      if (scope !== "account" && args[0]) {
        const { id } = await args[0].params;
        if (scope === "contract") checkContract(id, request.method === "DELETE" ? "owner" : "viewer");
        if (scope === "contract-edit") checkContract(id, "editor");
        if (scope === "save") checkPrivate("private_saves", id);
        if (scope === "chat") {
          checkPrivate("private_chats", id);
          const chat = user.db.prepare("SELECT contract_id FROM conversations WHERE id=?").get(id);
          if (chat?.contract_id) checkContract(String(chat.contract_id), "viewer");
        }
      }
      const result = await handler(request, ...args);
      result.headers.set("Cache-Control", "private, no-store");
      return result;
    });
  });
}
