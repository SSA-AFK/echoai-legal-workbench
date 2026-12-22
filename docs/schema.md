# EchoAI v2 · SQLite 数据库 Schema 说明

所有数据存储在本地 SQLite（默认 `./data/echoai-legal.db`，测试通过 `ECHOAI_DB_PATH=:memory:` 隔离），开启 `PRAGMA journal_mode = WAL` 与 `PRAGMA foreign_keys = ON`。

## 1. 核心表职责

| 表名 | 类型 | 核心职责与不变量 |
| :--- | :--- | :--- |
| `contracts` | 主实体表 | 合同元数据（标题、相对方、分类、我方立场、当前版本 ID、是否已定稿 `submitted`、未确认脏标记 `has_unconfirmed_edits`、元信息 JSON）。 |
| `contract_versions` | **不可变快照（Immutable Snapshots）** | 仅记录正文实质变更（`import` / `ai_revision` / `manual_edit` / `confirm_lock`），保存递增版本号（`v1.0`、`v1.1`…）、`parent_version_id`、执行人、摘要与完整条款树 `clauses_json`。 |
| `review_findings` | 风险批注与处置表 | 关联 `contract_id` + `version_id` + `clause_uid`，记录 `risk_level`（`high`/`med`/`ok`）、`rule_ref`、`original_excerpt`、`excerpt_grounded`、`reason`、`suggestion`、`status`（`pending`/`accepted`/`ignored`）及处置人。 |
| `audit_events` | **仅追加审计日志（Append-Only）** | 与版本号彻底解耦。记录 `export_docx_redline`、`export_docx_clean`、`export_pdf`、`finding_accepted`、`finding_ignored`、`finalize_locked`、`draft_saved`、`edits_discarded`、`admin_rule_updated` 等合规留痕。 |
| `conversations` / `messages` | 会话持久化 | 多会话列表与消息流，保存每轮 AI 路由结果（`route_intent`、`citations_json`、`engine_mode`、`warnings_json`、`steps_json`）。 |
| `kb_documents` / `kb_chunks` / `kb_chunks_fts` | 企业知识库与检索索引 | 默认只读、管理员视图可热更新；`kb_chunks_fts` 为基于 `unicode61` 的中文二元组 FTS5 索引表。 |
| `kb_qa_entries` / `kb_qa_fts` | 标准 QA 沉淀与索引 | 存储法务反哺及管理员维护的标准 QA（`pending`/`approved`/`rejected`）；仅 `approved` 条目写入 `kb_qa_fts` 并参与检索召回。 |
| `playbook_rules` | Policy-as-Code 规则表 | 存储 4 类合同的红/黄/绿标准、触发关键词/正则、甲方/乙方立场规则与推荐改写措辞，支持管理员视图热更新。 |
| `saved_turns` | 已保存问答 | 收藏的单轮高质量法务问答。 |
| `user_preferences` | 本地偏好 | 单行存储当前法务姓名（改名实时同步后续执行人）、默认立场、默认导出格式、合同字体字号等；部门与角色为只读字段。 |

## 2. 写入边界

- 合同的活动版本及草稿检查点分别由 `current_version_id` 和 `confirmed_version_id` 指向。放弃修改只移动活动指针，保留原修订快照及审计事件。后续版本编号按该合同的历史最大编号递增。
- 修订在同一事务内比较版本链、创建正文快照、复制仍适用的风险项并追加审计。对已出现实质变更的同一条款发起过期写入，服务端返回 `409`。
- 采纳并应用建议时，处置记录随修订写入新快照。原版本上的风险项仍反映原文状态，放弃修订后可重新处置。
- `kb_libraries` 存储四个库的目录。知识库文档、内容切片和 FTS5 索引在同一个事务内更新。查询按 `bm25()` 排序。

## V2.3 本机部署

每个企业使用单独的服务进程、数据目录、域名和 SQLite 文件。当前不支持同一实例内切换企业。使用独立的初始化码。体验空间为每个访客创建单独的内存数据库，不接入在线模型。

`accounts` 保存登录标识、加盐密码摘要、角色及个人设置。`sessions`、`invitations` 只存令牌摘要和到期信息。`login_history` 记录登录时间。首次创建管理员时在同一事务内建立 `access_rights`、`private_chats`、`private_saves` 的数据归属。历史合同、版本、审计、消息、收藏和知识库原始行均保留。旧版 `user_preferences` 仅作为初始化来源，后续账号偏好独立更新。
