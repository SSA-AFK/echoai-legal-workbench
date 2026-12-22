"use client";

import { useEffect, useState } from "react";
import { leaveWorkspace, workspaceFetch } from "@/lib/client/session";

const labels = { admin: "企业管理员", legal: "法务人员", staff: "普通员工" };
type Role = keyof typeof labels;
type GrantLevel = "editor" | "viewer" | "none";
type Member = { uid: string; name: string; login: string; role: Role; dept: string; disabled: number };
type Account = {
  role: Role | "demo"; uid: string; members: Member[];
  owned: { id: string; title: string }[]; grants: { uid: string; contract: string; level: "editor" | "viewer" }[];
  invites: { id: string; role: Role; expires: number }[];
  history: { at: number }[]; events: { actor: string; action: string; at: string }[];
};
const options = Object.entries(labels).map(([id, title]) => <option key={id} value={id}>{title}</option>);
const field = "min-w-0 w-full h-9 px-2 rounded-lg border border-[var(--border)] bg-white focus:outline-[var(--primary)]";
const button = "cursor-pointer rounded-lg bg-[var(--primary)] px-3 py-2 text-white hover:bg-[var(--primary-hover)]";
const block = "border-b border-[var(--border)] pb-4 space-y-2";

export function AccountPanel() {
  const [data, setData] = useState<Account>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [selected, select] = useState("");
  const [contract, choose] = useState("");
  async function load() {
    const res = await workspaceFetch("/api/account");
    if (!res.ok) throw new Error("账户信息加载失败");
    setData(await res.json());
  }
  useEffect(() => { load().catch(e => setMessage(e.message)); }, []);
  async function run(action: string, params: object) {
    setBusy(true);
    setMessage("");
    try {
      const res = await workspaceFetch("/api/account", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...params })
      });
      const result = await res.json();
      if (!res.ok) { setMessage(result.error); return; }
      if (action === "password") { leaveWorkspace(); return; }
      setMessage(result.code ? "一次性邀请码（24 小时有效，请立即复制） " + result.code : "已更新");
      await load();
    } catch { setMessage("请求失败，请刷新确认操作结果"); }
    finally { setBusy(false); }
  }
  if (!data) return <p>{message || "加载中…"}</p>;
  if (data.role === "demo") return <p>体验空间仅使用本地示例数据和离线分析，退出后无法恢复。</p>;
  const others = data.members.filter(m => m.uid !== data.uid);
  const member = others.find(m => m.uid === selected) ?? others[0];
  const item = data.owned.find(c => c.id === contract) ?? data.owned[0];
  const currentGrant: GrantLevel = data.grants.find(g => g.uid === member?.uid && g.contract === item?.id)?.level ?? "none";
  return <fieldset disabled={busy} className="space-y-4 min-w-0">
    {message && <p role="status" className="sticky top-0 z-10 bg-[#edf9f1] text-[#005b39] p-3 break-all rounded-lg select-text">{message}</p>}
    {data.role === "admin" && <section className={block}>
      <b>邀请成员</b>
      <form className="flex gap-2" onSubmit={e => {
        e.preventDefault();
        void run("invite", { role: new FormData(e.currentTarget).get("role") });
      }}>
        <select aria-label="邀请角色" className={field} name="role" defaultValue="staff">{options}</select>
        <button className={button + " shrink-0"}>生成邀请码</button>
      </form>
      {data.invites.map(i => <div key={i.id} className="flex justify-between">
        {labels[i.role]} · {new Date(i.expires).toLocaleString()} 到期
        <button className="cursor-pointer text-red-700" onClick={() => run("revoke", { id: i.id })}>撤销</button>
      </div>)}
    </section>}
    <section className={block}>
      <b>{data.role === "admin" ? "成员与合同权限" : "合同授权"}</b>
      {!member ? <p>暂无其他成员</p> : <>
        <select className={field} aria-label="选择成员" value={member.uid} onChange={e => select(e.target.value)}>
          {others.map(m => <option key={m.uid} value={m.uid}>{m.name} · {m.login} {m.disabled ? "（已停用）" : ""}</option>)}
        </select>
        {data.role === "admin" && <form key={member.uid} className="space-y-2" onSubmit={e => {
          e.preventDefault();
          const fields = new FormData(e.currentTarget);
          void run("member", { id: member.uid, dept: fields.get("dept"), role: fields.get("role"), disabled: fields.has("disabled") });
        }}>
          <div className="flex gap-2">
            <select className={field} aria-label="成员角色" name="role" defaultValue={member.role}>{options}</select>
            <input className={field} aria-label="部门" name="dept" required defaultValue={member.dept} />
          </div>
          <label><input name="disabled" type="checkbox" defaultChecked={!!member.disabled} /> 停用账号</label>
          <button className={button + " ml-3"}>更新成员并注销其会话</button>
        </form>}
        {item && <form key={`${member.uid}-${item.id}-${currentGrant}`} className="space-y-2" onSubmit={e => {
          e.preventDefault();
          const level = String(new FormData(e.currentTarget).get("level")) as GrantLevel;
          void run("grant", { contract: item.id, id: member.uid, level });
        }}>
          <select className={field} aria-label="我的合同" value={item.id} onChange={e => choose(e.target.value)}>
            {data.owned.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
          </select>
          <div className="flex gap-2">
            <select className={field} aria-label="合同协作者权限" name="level" defaultValue={currentGrant}>
              <option value="none">未授权</option>
              <option value="viewer">只读协作者（仅查看与导出）</option>
              <option value="editor">可审改协作者（审改、审查与 AI 修订）</option>
            </select>
            <button className={button + " shrink-0"}>保存合同权限</button>
          </div>
        </form>}
        {data.role === "admin" && <form key={"reset" + member.uid} className="flex gap-2" onSubmit={e => {
          e.preventDefault();
          if (!confirm("确认重置该成员的密码并注销其会话？")) return;
          void run("reset", { id: member.uid, password: new FormData(e.currentTarget).get("password") });
          e.currentTarget.reset();
        }}>
          <input type="password" autoComplete="new-password" className={field} required minLength={8} name="password" placeholder="成员新密码（至少 8 位）" />
          <button className={button + " shrink-0"}>重置密码</button>
        </form>}
      </>}
    </section>
    <form className={block} onSubmit={e => {
      e.preventDefault();
      void run("password", Object.fromEntries(new FormData(e.currentTarget)));
      e.currentTarget.reset();
    }}>
      <b>修改我的密码</b>
      <input className={field} type="password" name="old" required placeholder="当前密码" autoComplete="current-password" />
      <input className={field} type="password" name="password" required minLength={8} placeholder="新密码（至少 8 位）" autoComplete="new-password" />
      <button className={button}>更新密码并重新登录</button>
    </form>
    <details><summary className="cursor-pointer">最近登录记录</summary>
      {data.history.map((r,i) => <p key={i}>{new Date(r.at).toLocaleString()}</p>)}
    </details>
    {data.role === "admin" && <details><summary className="cursor-pointer">企业审计记录 · 最近 50 条</summary>
      {data.events.map((r,i) => <p key={i}>{new Date(r.at).toLocaleString()} · {r.actor} · {r.action}</p>)}
    </details>}
  </fieldset>;
}
