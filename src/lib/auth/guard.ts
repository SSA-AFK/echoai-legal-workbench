import { HttpError, respond, type RouteContext } from "@/lib/http";
import { current, identity } from "./context";
import { checkOrigin, digestFor, lookup } from "./session";

export function allowedContracts() {
  const { uid, db, role } = current();
  if (role === "demo") return null;
  return new Set(db.prepare("SELECT contract FROM access_rights WHERE uid=?").all(uid).map(r => String(r.contract)));
}
export function checkContract(id: string, owner = false) {
  const { uid, db, role } = current();
  if (role !== "demo" && !db.prepare("SELECT 1 FROM access_rights WHERE contract=? AND uid=? AND owner>=?").get(id, uid, Number(owner)))
    throw new HttpError(404, "合同不存在或未授权");
}
export function checkPrivate(kind: "private_chats" | "private_saves", id: string) {
  const { uid, db, role } = current();
  if (role !== "demo" && !db.prepare("SELECT 1 FROM " + kind + " WHERE item=? AND uid=?").get(id, uid))
    throw new HttpError(404, "记录不存在");
}

type Scope = "account" | "contract" | "chat" | "save";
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
        if (scope === "contract") checkContract(id, request.method === "DELETE");
        if (scope === "save") checkPrivate("private_saves", id);
        if (scope === "chat") {
          checkPrivate("private_chats", id);
          const chat = user.db.prepare("SELECT contract_id FROM conversations WHERE id=?").get(id);
          if (chat?.contract_id) checkContract(String(chat.contract_id));
        }
      }
      const result = await handler(request, ...args);
      result.headers.set("Cache-Control", "private, no-store");
      return result;
    });
  });
}
