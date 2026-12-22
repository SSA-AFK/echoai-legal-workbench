import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { getDb, transaction } from "@/lib/db/client";
import { preferences } from "@/lib/db/store";
import { defaultPreferences } from "@/lib/db/seed";
import { HttpError, readJson, respond } from "@/lib/http";
import { checkOrigin, demoSession, digestFor, dropDemo, hash, lookup, matches, passwordHash, sessionResponse, token } from "@/lib/auth/session";

const hasAdmin = () => !!getDb().prepare("SELECT 1 FROM accounts LIMIT 1").get();
function setupCode() {
  if (process.env.ECHOAI_SETUP_CODE) return process.env.ECHOAI_SETUP_CODE;
  const path = ".scratch/echoai-setup.txt";
  if (!existsSync(path)) {
    mkdirSync(".scratch", { recursive: true });
    writeFileSync(path, token(), { flag: "wx", mode: 0o600 });
  }
  return readFileSync(path, "utf8").trim();
}
export function GET(request: Request) {
  if (!hasAdmin()) setupCode();
  const user = lookup(digestFor(request));
  return Response.json({ setup: !hasAdmin(), uid: user?.uid, role: user?.role }, { headers: { "Cache-Control": "no-store" } });
}

const credentials = z.object({
  action: z.enum(["login", "setup", "join"]),
  login: z.string().trim().min(1).max(120).toLowerCase(),
  password: z.string().min(8).max(128),
  name: z.string().trim().min(1).max(60).optional(),
  company: z.string().trim().min(1).max(100).optional(),
  code: z.string().trim().max(128).optional(),
  remember: z.boolean().optional()
});
const attempts = new Map<string, number[]>();
export function POST(request: Request) {
  return respond(async () => {
    checkOrigin(request);
    if (!request.headers.get("content-type")?.startsWith("application/json")) throw new HttpError(415, "需要 JSON");
    const data = await readJson(request, z.union([credentials, z.object({ action: z.enum(["demo", "logout"]) })]));
    const old = digestFor(request);
    const db = getDb();
    const end = () => {
      db.prepare("DELETE FROM sessions WHERE digest=? OR expires<=?").run(old, Date.now());
      dropDemo(old);
    };
    if (data.action === "logout") {
      end();
      return sessionResponse(request, "", 0);
    }
    const secret = token();
    const key = hash(secret);
    if (!("login" in data)) {
      demoSession(key, Date.now() + 3600000);
      end();
      return sessionResponse(request, secret);
    }
    const { action, login, password, name, company, code } = data;
    const now = Date.now();
    for (const [k, times] of attempts) if (times[times.length - 1] < now - 600000) attempts.delete(k);
    const recent = (attempts.get(login) ?? []).filter(t => t > now - 600000);
    if (recent.length >= 8 || attempts.size > 2000) throw new HttpError(429, "尝试过于频繁，请稍后重试");
    attempts.set(login, [...recent, now]);
    const account = db.prepare("SELECT uid,password,disabled FROM accounts WHERE login=?").get(login);
    if (action === "login") {
      const valid = await matches(password, String(account?.password ?? "missing"));
      if (!account || account.disabled || !valid) throw new HttpError(401, "账号或密码有误，或账号已停用");
    } else {
      if (!name || !code || (action === "setup" && !company)) throw new HttpError(400, "请完整填写注册资料");
      if (action === "setup" && (hasAdmin() || code !== setupCode()))
        throw new HttpError(403, "初始化码无效或已完成初始化");
    }
    const encoded = action === "login" ? "" : await passwordHash(password);
    const seconds = data.remember ? 604800 : 43200;
    transaction(db, () => {
      const uid = action === "login" ? String(account!.uid) : randomUUID();
      if (action === "login") {
        if (!db.prepare("SELECT 1 FROM accounts WHERE uid=? AND password=? AND disabled=0").get(uid, String(account!.password)))
          throw new HttpError(401, "请重新登录");
      } else {
        const first = action === "setup";
        if (first && hasAdmin()) throw new HttpError(409, "已完成初始化");
        const invite = first ? null : db.prepare("DELETE FROM invitations WHERE digest=? AND expires>? RETURNING role").get(hash(code!), Date.now());
        if (!first && !invite) throw new HttpError(403, "邀请码无效、已使用或已过期");
        if (db.prepare("SELECT 1 FROM accounts WHERE login=?").get(login)) throw new HttpError(409, "账号已存在");
        const org = first ? company : db.prepare("SELECT json_extract(profile,'$.company') company FROM accounts WHERE role='admin' LIMIT 1").get()!.company;
        const profile = { ...(first ? preferences() : defaultPreferences()), name, company: org,
          email: login.includes("@") ? login : "", dept: first ? preferences().dept : "未设置" };
        db.prepare("INSERT INTO accounts(uid,login,password,role,profile) VALUES(?,?,?,?,?)")
          .run(uid, login, encoded, first ? "admin" : String(invite!.role), JSON.stringify(profile));
        if (first) {
          db.prepare("INSERT INTO access_rights(contract, uid, owner, access_level) SELECT id,?,1,'owner' FROM contracts").run(uid);
          db.prepare("INSERT INTO private_chats SELECT id,? FROM conversations").run(uid);
          db.prepare("INSERT INTO private_saves SELECT id,? FROM saved_turns").run(uid);
        }
      }
      end();
      db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(key, uid, Date.now() + seconds * 1000);
      db.prepare("INSERT INTO login_history VALUES(?,?)").run(uid, Date.now());
    });
    attempts.delete(login);
    return sessionResponse(request, secret, data.remember ? seconds : undefined);
  });
}
