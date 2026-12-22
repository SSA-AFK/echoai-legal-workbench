# EchoAI v2 (`echoai-legal-v2`) · 工程协作规范（AGENTS.md）

## 1. 项目定位与边界
- **定位**：本地优先（Local-First）的企业法务双轨智能文档工作台（Next.js App Router + TypeScript + SQLite）。
- **与原版关系**：`../echoai-legal-workbench` 为零依赖单文件 HTML 演示版，保持只读不改动；本仓库为真实全栈实现。

## 2. 不可违背的业务红线（Hard Invariants）
1. **高风险清零门禁（HITL）**：服务端 `POST /api/contracts/[id]/finalize` 必须校验当前版本所有 `riskLevel = 'high'` 的 `review_findings` 均已处置（`accepted` 或 `ignored`），否则返回 `422 Unprocessable Entity`。
2. **版本与审计彻底解耦**：仅实质正文修改（`import` / `ai_revision` / `manual_edit` / `confirm_lock`）才在 `contract_versions` 追加新版本；导出 `.docx`/PDF、浏览、筛选、规则变更等仅追加 `audit_events`，绝不膨胀版本号。
3. **条款级乐观锁**：所有正文写入必须携带 `baseVersionId`；若服务端版本已前进，不同 `clauseUid` 改动可执行安全合并，同一 `clauseUid` 冲突必须返回 `409 Conflict`。
4. **前台零技术配置暴露**：前端不暴露模型选择器与手动选库按钮；由后端 Intent Router 自动路由检索。知识库默认只读，仅显式切入「管理员视图」才允许热更新文档与 Playbook 规则。
5. **可信 AI 双校验**：所有大模型结构化输出必须经 `zod` 校验（失败重试一次）+ `Citation Grounding`（验证 `originalExcerpt` 真实存在于目标 `clauseUid` 正文）+ 非目标关键实体（金额/主体/条款号）误改检测。

## 3. 目录结构约定
- `src/lib/types.ts`、`src/lib/http.ts`：核心领域类型与 API Route HTTP 工具（错误封装、参数校验、管理员鉴权）。
- `src/lib/db/`：SQLite（`node:sqlite`）初始化与 FTS5 索引（`client.ts`）、通用存储/审计辅助（`store.ts`）、4 类合同与知识库种子数据（`seed.ts`、`seed-knowledge.ts`、`seed-contracts.json`）。
- `src/lib/documents/`：脏合同解析与稳定 `clauseUid` 切分（`parser.ts`）、中文词素级 Diff（`diff.ts`）、`.docx`/HTML 导出（`exporter.ts`）、富文本净化与选区提示词构造（`rich-text.ts`）。
- `src/lib/domain/`：业务领域服务——合同与乐观锁合并（`contracts.ts`）、Playbook 审查（`review.ts`）、条款修订（`revision.ts`）、会话与消息（`conversations.ts`）、知识库/规则/QA 维护（`knowledge.ts`）。
- `src/lib/ai/`：单一 `LLMClient` 边界（`llm.ts`）、双层 FTS5 检索与 Intent Router（`retrieval.ts`）、结构化分块与中文二元组索引（`indexing.ts`）、法务技能调度（`legal-skills.ts`）。
- `src/lib/client/api-client.ts`：前端统一 HTTP/NDJSON 流式客户端（浏览器安全，零服务端依赖）。
- `src/components/`：按功能域拆分的 React 客户端组件目录（`workbench/`、`canvas/`、`ledger/`、`knowledge/`、`modals/`、`layout/`、`saved/`、`shared/`）。
- `src/types/vendor.d.ts`：第三方无类型库的环境声明。
- `src/app/api/**`：Next.js App Router API Route Handlers（主测试接缝）。
- `tests/api-and-rules.test.ts`：基于 `:memory:` SQLite 的 Route Handler 与业务红线自动化测试。
- `evals/run-eval.ts`、`evals/run-retrieval-eval.ts`：基于 Golden Dataset 的离线评测脚本（Offline Eval Harness）。

## 4. 常用开发与验收命令
```powershell
npm.cmd run dev        # 启动开发服务器（http://localhost:3001）
npm.cmd run typecheck  # TypeScript 严格类型检查
npm.cmd test           # 运行全部 API 门禁、解析回环与检索回归测试
npm.cmd run eval       # 运行 Golden Dataset 离线评测并输出报告
npm.cmd run build      # 生产构建检查
```
