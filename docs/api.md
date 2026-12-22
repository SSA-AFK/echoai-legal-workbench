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
| `PATCH /contracts/:id/findings/:findingId` | 提交 `status: accepted\|ignored`。忽略高风险时必须提供去除首尾空白后 1–500 字的 `ignoreReason`，否则拒绝处置。应用采纳建议时提交 `applySuggestion: true` 和 `baseVersionId`。 |
| `POST /contracts/:id/finalize` | `action` 为 `confirm_lock`、`save_draft` 或 `discard`。可附 `baseVersionId` 检查界面状态是否过期。锁定要求当前正文已按合同类型和立场审查，否则返回 `422`。如有高风险待处置，返回 `422` 和 `findingIds`。 |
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

知识库与 Playbook 维护同时要求管理员身份和 `x-echoai-admin-mode: true`。普通成员提交 QA 只能进入待审队列。

## 账号与授权

- `GET /api/auth` 返回是否需要初始化及当前会话身份。首次启动使用部署环境的 `ECHOAI_SETUP_CODE`，未配置时在本机项目目录生成 `.scratch/echoai-setup.txt`。该文件只供部署者读取，切勿共享或纳入版本库。
- `POST /api/auth` 接收 JSON，`action` 可为 `setup / join / login / demo / logout`。登录标识为注册时填写的账号或邮箱，联系邮箱单独维护。密码长度 8 至 128 字符。普通会话服务端有效期 12 小时，记住登录为 7 天，体验为 1 小时。体验仅支持单进程，重启失效。
- 其余接口要求有效会话。未登录返回 401，角色无权操作返回 403，无权读取的合同和私有资源返回 404。合同所有者在设置中按成员授予查看和修订权限，只有所有者可删除草稿。定稿要求管理员或法务身份及合同访问权限。
- `GET /api/account` 返回登录记录、成员、本人拥有的合同及其授权。管理员还可查有效邀请和最近 50 条审计摘要。`POST /api/account` 支持 `password / invite / revoke / member / reset / grant`。一次性邀请码有效期 24 小时。账号停用、角色或密码更新会注销目标账号的现有会话。忘记密码由其他管理员重置，建议设置第二位管理员。

`npm.cmd run eval` 默认使用离线引擎。通过进程环境提供 `DEEPSEEK_API_KEY` 时，同一数据集使用配置的模型服务。报告写入 `evals/latest-report.json` 和 `evals/latest-report.md`。`npm.cmd run eval:retrieval` 用于对比 `fts_only` 与双层精排 `fts_plus_rerank` 的召回指标，报告写入 `evals/latest-retrieval-report.md`。

## 合同分析

`POST /api/contracts/:id/analysis` 接收 `{ versionId, semantic?: boolean }`，只读指定合同的版本。返回 `versionId`、`fields`（摘要）、`conflicts`（疑似矛盾）、`checklist`（按合同类别匹配的主题），以及是否可以语义复核和本次是否已复核的标识。原文证据包含 `clauseUid` 和 `originalExcerpt`。找不到所属版本返回 404。

默认只执行本机规则。配置在线服务且显式传入 `semantic: true` 时，发送该版本的条款、立场及待查字段，补充未识别字段、主题及跨条款疑点。校验失败重试一次，连续失败返回 502。前端保留本机分析结果。分析不写正文、风险处置或审查标记。
