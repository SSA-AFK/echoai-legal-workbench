import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { getDb, openWorkspace } from "@/lib/db/client";
import { defaultPreferences } from "@/lib/db/seed";
import { HttpError } from "@/lib/http";
import { roles, type Identity, type Role } from "./context";

const derive = promisify(scrypt);
export const token = () => randomBytes(32).toString("base64url");
export const hash = (value: string) => createHash("sha256").update(value).digest("hex");
export async function passwordHash(password: string, salt = token()) {
  const key = await derive(password, salt, 64) as Buffer;
  return salt + ":" + key.toString("hex");
}
export async function matches(password: string, stored: string) {
  const check = await passwordHash(password, stored.split(":")[0]);
  return check.length === stored.length && timingSafeEqual(Buffer.from(check), Buffer.from(stored));
}

type Demo = { user: Identity; expires: number };
const shared = globalThis as typeof globalThis & { echoDemoSessions?: Map<string, Demo> };
const demos = shared.echoDemoSessions ??= new Map<string, Demo>();
export function dropDemo(key: string) {
  const demo = demos.get(key);
  if (!demo) return;
  demos.delete(key);
  // Let active requests finish before SQLite is reclaimed.
}
export function demoSession(key: string, expires: number) {
  for (const [id, d] of demos) if (d.expires <= Date.now()) dropDemo(id);
  if (demos.size >= 20) throw new HttpError(429, "体验人数已满，请稍后重试");
  const uid = randomUUID();
  const user: Identity = { db: openWorkspace(":memory:"), role: "demo", uid, digest: key,
    profile: { ...defaultPreferences(), name: "体验用户", role: roles.demo } };
  demos.set(key, { user, expires });
}

export const cookieName = "echo_session";
export function digestFor(request: Request) {
  return hash(request.headers.get("cookie")?.match(/(?:^|;\s*)echo_session=([\w-]+)/)?.[1] ?? "");
}
export function lookup(digest: string): Identity | null {
  const demo = demos.get(digest);
  if (demo) {
    if (demo.expires > Date.now()) return demo.user;
    dropDemo(digest);
    return null;
  }
  const db = getDb();
  const row = db.prepare(`SELECT a.uid, a.role, a.profile FROM accounts a JOIN sessions s ON a.uid=s.uid
    WHERE s.digest=? AND s.expires>? AND a.disabled=0`).get(digest, Date.now());
  if (!row) return null;
  const role = row.role as Role;
  return { uid: String(row.uid), role, db, digest, profile: { ...JSON.parse(String(row.profile)), role: roles[role] } };
}

export function checkOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const url = new URL(request.url);
  const expected = url.protocol + "//" + (request.headers.get("host") || url.host);
  if (request.headers.get("sec-fetch-site") === "cross-site" || (origin && origin !== expected)) {
    throw new HttpError(403, "请从本站操作");
  }
}
export function sessionResponse(request: Request, secret: string, seconds?: number) {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  const age = seconds === undefined ? "" : "; Max-Age=" + seconds;
  return Response.json({ ok: true }, { headers: {
    "Set-Cookie": cookieName + "=" + secret + "; HttpOnly; Path=/; SameSite=Lax" + secure + age,
    "Cache-Control": "no-store",
  } });
}
