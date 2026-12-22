# EchoAI v2 后端接口

接口位于同源 `/api`。JSON 写入使用 `Content-Type: application/json`。校验错误返回 `{ error, ...details }`，详情中的 `version` 是正在显示的快照，`contract.currentVersionId` 指向当前活动版本。

| 方法和路径 | 输入与响应 |
| --- | --- |
| `GET /bootstrap` | 返回 `contracts`、`conversations`、`kbs`、`qaEntries`、`playbookRules`、`savedTurns`、`preferences` 和 `engineMode`。 |
| `GET /contracts` | 可按 `status=draft|locked` 和 `riskLevel=high|med|ok` 筛选。 |
| `POST /contracts` | JSON 提交 `title` 和 `text`，或 multipart 提交 `file`。可选 `title`（文件上传时）、`category`、`stance` 和 `counterparty`。返回 `contract` 和 `version`。 |
| `GET /contracts/:id` | 返回 `contract`、`version`、`versions`、`findings`、`auditEvents` 和 `diffs`。可传 `versionId` 与 `baseVersionId` 比较任意两个快照。 |
| `POST /contracts/:id/review` | 可选 `category` 和 `stance`。返回本轮 `findings`、当前 `currentFindings`、`citations` 和 `engineMode`。引文偏移使用 JavaScript 字符索引。 |
| `POST /contracts/:id/revise` | 必填 `baseVersionId`。人工提交 `changes: [{ clauseUid, body }]`，AI 提交 `instruction` 和可选的 `clauseUids`。`409` 携带冲突条款标识和双方快照。AI 引文失配或关键实体发生未授权变更时，`422` 携带待确认建议及警告。 |
| `PATCH /contracts/:id/findings/:findingId` | 提交 `status: accepted\|ignored`。应用采纳建议时提交 `applySuggestion: true` 和 `baseVersionId`。 |
| `POST /contracts/:id/finalize` | `action` 为 `confirm_lock`、`save_draft` 或 `discard`。可附 `baseVersionId` 检查界面状态是否过期。锁定前如有高风险待处置，返回 `422` 和 `findingIds`。 |
| `GET /contracts/:id/export` | 参数 `format=docx-redline\|docx-clean\|pdf-report` 和可选的 `versionId`。`pdf-report` 返回可打印为 PDF 的 HTML 附件。 |
| `GET, POST /conversations` | 创建时可传 `title` 和 `contractId`。 |
| `GET /conversations/:id` | 返回会话和按写入顺序排序的消息。 |
| `POST /conversations/:id/messages` | 提交 `content`。涉及正文修改时提交 `baseVersionId`，也可显式指定 `clauseUids`。返回用户消息及助手消息，修订时附带合同快照。 |
| `GET, POST /kb` | 列出知识库和文档，或用 `q` 取得排名前三的知识库切片。新增支持 JSON 正文或 multipart 文件，均需指定 `kbId`。 |
| `PATCH, DELETE /kb/:id` | 以知识库文档 ID 更新或删除，更新后立即刷新检索索引。 |
| `POST /kb/hit-test` | 管理员专用命中测试：输入 `query` 与可选 `category`、`stance`、`limit`、`rerank`（默认 `true`），返回分词、双层检索模式、粗排候选数、按精排分排序的文档切片/标准 QA 与命中的 Playbook 规则。 |
| `GET, POST /kb/qa` | 查询或提交标准 QA 条目；普通用户提交强制为 `pending`，管理员携带 `status: approved` 可直接入库建索引。 |
| `PATCH, DELETE /kb/qa/:id` | 管理员审核（`approved`/`rejected`）、编辑或删除标准 QA，并同步更新 `kb_qa_fts` 与审计日志。 |
| `GET, POST /playbook`、`PATCH, DELETE /playbook/:id` | 查询或写入按合同类别、立场和风险级别匹配的结构化规则。 |
| `GET, POST /saved`、`DELETE /saved/:id` | 收藏单轮问答，创建时提交 `question`、`answer` 和可选的 `conversationId`。 |
| `GET, PATCH /preferences` | 更新姓名、默认立场、导出格式等偏好。输入中的 `dept` 和 `role` 被忽略。 |

知识库与 Playbook 写入要求 `x-echoai-admin-mode: true`。该请求头用于本地工作台的管理员视图开关。

`npm.cmd run eval` 默认使用离线引擎。通过进程环境提供 `DEEPSEEK_API_KEY` 时，同一数据集使用配置的模型服务。报告写入 `evals/latest-report.json` 和 `evals/latest-report.md`。`npm.cmd run eval:retrieval` 用于对比 `fts_only` 与双层精排 `fts_plus_rerank` 的召回指标，报告写入 `evals/latest-retrieval-report.md`。
