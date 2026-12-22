"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Eye, EyeOff, KeyRound, LockKeyhole, UserRound } from "lucide-react";
import s from "./login.module.css";

export default function LoginPage() {
  const [mode, setMode] = useState<"login" | "join" | "setup">("login");
  const [busy, setBusy] = useState(true);
  const join = mode !== "login";
  const setup = mode === "setup";
  useEffect(() => {
    fetch("/api/auth", { cache: "no-store" }).then(async res => {
      if (!res.ok) throw new Error();
      const state = await res.json();
      if (state.uid) { location.replace("/?view=home"); return; }
      if (state.setup) setMode("setup");
      setBusy(false);
    }).catch(() => setNotice("连接失败，请刷新重试"));
  }, []);
  async function submit(data: { action: string; [key: string]: unknown }) {
    setBusy(true);
    setNotice("");
    try {
      const response = await fetch("/api/auth", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
      if (!response.ok) {
        setNotice((await response.json()).error || "登录失败");
        return;
      }
      const next = new URLSearchParams(location.search).get("next");
      new BroadcastChannel("echo-auth").postMessage("changed");
      location.replace(data.action !== "demo" && next?.startsWith("/?") ? next : "/?view=home");
    } catch {
      setNotice("无法连接工作台，请稍后重试");
    } finally { setBusy(false); }
  }
  const [visible, setVisible] = useState(false);
  const [notice, setNotice] = useState("");

  return (
    <main className={s.page}>
      <section className={s.brand}>
        <Link href="/about" className={s.brandLink} aria-label="关于 EchoAI">
          <strong>EchoAI</strong>
        </Link>
        <div className={s.copy}>
          <div>AI LEGAL WORKSPACE</div>
          <h2>让每一份合同，<br />都经得起推敲。</h2>
          <p>智能审查 <b>·</b> 精准修订 <b>·</b> 全程留痕</p>
        </div>
        <footer>从合同起草到审查定稿，<br />AI 辅助决策，专业由你掌握。</footer>
      </section>
      <section className={s.panel}>
        <form key={mode} onSubmit={event => {
          event.preventDefault();
          if (busy) return;
          const fields = new FormData(event.currentTarget);
          void submit({ ...Object.fromEntries(fields), remember: fields.has("remember"), action: mode });
        }}>
          <h1>{setup ? "创建企业管理员" : join ? "加入企业" : "欢迎使用 EchoAI"}</h1>
          <p>{setup ? "首次初始化将保留现有数据并归入此账号" : join ? "使用管理员提供的邀请码创建账号" : "企业智能法务工作台"}</p>
          {setup && <label className={s.field}><UserRound /><input name="company" aria-label="企业名称" placeholder="企业名称" required maxLength={100} /></label>}
          {join && <label className={s.field}><KeyRound /><input name="code" aria-label={setup ? "初始化码" : "企业邀请码"} placeholder={setup ? "请输入本机初始化码" : "请输入企业邀请码"} required /></label>}
          {join && <label className={s.field}><UserRound /><input name="name" aria-label="姓名" placeholder="姓名" required maxLength={60} /></label>}
          <label className={s.field}><UserRound /><input name="login" autoComplete="username" aria-label="邮箱或账号" placeholder="请输入邮箱或账号" required maxLength={120} /></label>
          <div className={s.field}>
            <LockKeyhole />
            <input name="password" aria-label="密码" type={visible ? "text" : "password"} placeholder={join ? "请设置密码（至少 8 位）" : "请输入密码"} required minLength={8} maxLength={128} autoComplete={join ? "new-password" : "current-password"} />
            <button type="button" aria-label={visible ? "隐藏密码" : "显示密码"} onClick={() => setVisible(!visible)}>
              {visible ? <EyeOff /> : <Eye />}
            </button>
          </div>
          {!join && <div className={s.options}>
            <label><input name="remember" type="checkbox" />记住我</label>
            <button type="button" onClick={() => setNotice("请联系企业管理员重置密码。")}>忘记密码？</button>
          </div>}
          <button className={s.primary} disabled={busy}>{busy ? "请稍候…" : setup ? "创建并进入工作台" : join ? "注册并加入" : "登录工作台"}</button>
          {(setup || !join) && <button disabled={busy} className={s.demo} type="button" onClick={() => submit({ action: "demo" })}>体验 EchoAI <ArrowRight size={17} /></button>}
          {!setup && <div className={s.switch}>{join ? "已有账号？" : "还没有账号？"}
            <button type="button" onClick={() => { setMode(join ? "login" : "join"); setVisible(false); setNotice(""); }}>
              {join ? "返回登录" : "使用邀请码加入"}
            </button>
          </div>}
          <div className={s.notice} role="status">{notice}</div>
        </form>
        <footer>{setup ? "初始化码由部署者设置 · 仅首次使用" : "体验模式仅使用独立示例数据 · 有效期 1 小时"}</footer>
      </section>
    </main>
  );
}
