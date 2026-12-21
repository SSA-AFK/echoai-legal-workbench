# EchoAI v2 · 企业法务双轨智能文档工作台

> 本地优先（Local-First）、基于 **Next.js + TypeScript + SQLite** 的 Agentic Document Workbench，面向企业法务的真实合同审改闭环。

## 核心能力
- **真实文档进出**：上传 `.docx` / `.pdf` / `.txt` / `.md` 自动去噪并切分为带稳定 `clauseUid` 的条款树；支持导出红删绿增修订稿 `.docx`、洁净定稿 `.docx` 与可打印风险审查报告。
- **不可变版本快照 + 审计解耦**：正文修订写入 `contract_versions`，导出/确认/处置写入 `audit_events`，绝不膨胀版本号；写操作支持 `baseVersionId` 条款级乐观锁（跨条款安全合并、同条款返回 `409`）。
- **后台自动路由与策略即代码**：前台隐藏模型与选库开关，后台 Intent Router 自动匹配本地 SQLite FTS5 中文二元组知识库与 Playbook 红/黄/绿规则；知识库默认只读，支持显式「管理员视图」热更新。
- **可信 AI 双校验与服务端硬门禁**：支持 OpenAI 兼容接口（默认 DeepSeek，无 Key 自动降级至带标识的离线演示模式），强制 `zod` 结构校验 + Citation Grounding + 非目标实体保护；服务端强制校验高风险清零（未清零返回 `422`）。

## 快速启动
```powershell
copy .env.example .env.local   # 可选：填入 DEEPSEEK_API_KEY；留空即使用离线演示模式
npm.cmd install
npm.cmd run dev                # 访问 http://localhost:3001
```

## 验证与评测命令
```powershell
npm.cmd run typecheck          # TypeScript 严格检查
npm.cmd test                   # API 门禁、脏合同回环与 20 条短词检索回归测试
npm.cmd run eval               # Golden Dataset 离线评测（输出 evals/latest-report.md）
npm.cmd run build              # 生产构建
```

## 文档导航
- [AGENTS.md](AGENTS.md) — 工程协作规范与业务红线
- [docs/architecture.md](docs/architecture.md) — 系统架构与实验技术决策
- [docs/schema.md](docs/schema.md) — SQLite 表结构与不变量
- [docs/api.md](docs/api.md) — 18 个后端 API 契约
