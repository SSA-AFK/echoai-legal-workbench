import { z } from "zod";
import { current } from "@/lib/auth/context";
import { checkContract, protect } from "@/lib/auth/guard";
import { hash, matches, passwordHash, token } from "@/lib/auth/session";
import { HttpError, nonempty, readJson } from "@/lib/http";
import { transaction } from "@/lib/db/client";
import { audit } from "@/lib/db/store";

const role = z.enum(["staff", "legal", "admin"]);
const password = z.string().min(8).max(128);
const grantLevel = z.enum(["editor", "viewer", "none"]);
const command = z.discriminatedUnion("action", [
  z.object({ action: z.literal("password"), old: password, password }),
  z.object({ action: z.literal("invite"), role }),
  z.object({ action: z.literal("revoke"), id: nonempty }),
  z.object({ action: z.literal("member"), id: nonempty, role, dept: nonempty.max(80), disabled: z.boolean() }),
  z.object({ action: z.literal("reset"), id: nonempty, password }),
  z.object({ action: z.literal("grant"), id: nonempty, contract: nonempty, level: grantLevel.optional(), allow: z.boolean().optional() }),
]);

export const GET = protect("account", (_request: Request) => {
  const { db, uid, role } = current();
  const admin = role === "admin";
  const members = db.prepare(`SELECT uid, login, role, disabled, json_extract(profile,'$.name') name,
    json_extract(profile,'$.dept') dept FROM accounts WHERE ? OR disabled=0`).all(Number(admin));
  const owned = db.prepare(`SELECT c.id, json_extract(c.data,'$.title') title FROM contracts c
    JOIN access_rights r ON r.contract=c.id WHERE r.uid=? AND r.owner=1`).all(uid);
  const grants = db.prepare(`SELECT contract, uid, access_level AS level FROM access_rights WHERE owner=0 AND contract IN
    (SELECT contract FROM access_rights WHERE owner=1 AND uid=?)`).all(uid);
  const history = db.prepare("SELECT at FROM login_history WHERE uid=? ORDER BY at DESC LIMIT 10").all(uid);
  const invites = admin ? db.prepare("SELECT digest id, role, expires FROM invitations WHERE expires>?").all(Date.now()) : [];
  const events = admin ? db.prepare(`SELECT action, actor, json_extract(data,'$.createdAt') at
    FROM audit_events ORDER BY rowid DESC LIMIT 50`).all() : [];
  return Response.json({ uid, role, members, owned, grants, history, invites, events });
});

export const POST = protect("account", async (request: Request) => {
  const { db, uid, role, digest } = current();
  if (role === "demo") throw new HttpError(403, "体验账号不能管理企业");
  const input = await readJson(request, command);
  if (input.action !== "password" && input.action !== "grant" && role !== "admin")
    throw new HttpError(403, "仅企业管理员可操作");
  if (input.action === "password") {
    const stored = db.prepare("SELECT password FROM accounts WHERE uid=?").get(uid)!;
    if (!await matches(input.old, String(stored.password))) throw new HttpError(403, "原密码错误");
  }
  const encoded = "password" in input ? await passwordHash(input.password) : "";
  return transaction(db, () => {
    if (!db.prepare("SELECT 1 FROM sessions WHERE digest=? AND expires>?").get(digest, Date.now()))
      throw new HttpError(401, "请重新登录");
    if ("id" in input && input.action !== "revoke" &&
        (input.id === uid || !db.prepare("SELECT 1 FROM accounts WHERE uid=?").get(input.id)))
      throw new HttpError(400, "请选择其他成员");
    let code: string | undefined;
    switch (input.action) {
      case "invite":
        code = token().slice(0, 20);
        db.prepare("INSERT INTO invitations VALUES(?,?,?)").run(hash(code), input.role, Date.now() + 86400000);
        break;
      case "revoke":
        db.prepare("DELETE FROM invitations WHERE digest=?").run(input.id);
        break;
      case "member":
        db.prepare("UPDATE accounts SET role=?, disabled=?, profile=json_set(profile,'$.dept',?) WHERE uid=?")
          .run(input.role, Number(input.disabled), input.dept, input.id);
        db.prepare("DELETE FROM sessions WHERE uid=?").run(input.id);
        break;
      case "password":
      case "reset": {
        const target = input.action === "password" ? uid : input.id;
        db.prepare("UPDATE accounts SET password=? WHERE uid=?").run(encoded, target);
        db.prepare("DELETE FROM sessions WHERE uid=?").run(target);
        break;
      }
      case "grant": {
        checkContract(input.contract, "owner");
        const nextLevel = input.level ?? (input.allow === undefined ? undefined : input.allow ? "editor" : "none");
        if (!nextLevel) throw new HttpError(400, "请指定合同授权级别");
        if (nextLevel === "none") {
          db.prepare("DELETE FROM access_rights WHERE contract=? AND uid=? AND owner=0").run(input.contract, input.id);
        } else {
          db.prepare(
            `INSERT INTO access_rights(contract, uid, owner, access_level) VALUES(?, ?, 0, ?)
             ON CONFLICT(contract, uid) DO UPDATE SET access_level = excluded.access_level WHERE owner = 0`
          ).run(input.contract, input.id, nextLevel);
        }
        break;
      }
    }
    const resolvedGrantLevel = input.action === "grant"
      ? (input.level ?? (input.allow ? "editor" : "none"))
      : undefined;
    audit(input.action === "grant" ? input.contract : null, "account_" + input.action, {
      target: "id" in input && input.action !== "revoke" ? input.id : uid,
      role: "role" in input ? input.role : undefined,
      level: resolvedGrantLevel,
      allow: resolvedGrantLevel !== undefined ? resolvedGrantLevel !== "none" : undefined,
    });
    return Response.json({ ok: true, code });
  });
});
