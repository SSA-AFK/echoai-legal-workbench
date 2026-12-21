# EchoAI v2 · 系统架构说明（Architecture）

## 1. 核心数据流（Chat + Live Canvas + Compliance Gates）

```mermaid
flowchart LR
    UI["1:1 高保真前端工作台<br/>(首页 / 左聊右改 A4 画布 / 放大悬浮 AI / 审计抽屉 / 只读与管理员知识库)"]
    API["Next.js App Router API 层<br/>(主测试接缝 · 乐观锁 · 422/409 硬门禁)"]
    Router["Intent Router & 检索引擎<br/>(SQLite FTS5 CJK-Bigram + Playbook 规则路由)"]
    Parser["文档解析与导出管道<br/>(mammoth / pdf-parse / docx / 统一中文 Diff Token)"]
    LLM["LLMClient 适配器<br/>(DeepSeek OpenAI 兼容 / 无 Key 离线降级 + zod + Citation Grounding)"]
    DB[("本地 SQLite<br/>(Immutable Versions + Append-Only Audit Events + Policy-as-Code)")]

    UI <--> API
    API --> Parser
    API --> Router
    Router --> DB
    API --> LLM
    LLM --> Router
    API --> DB
```

## 2. 关键技术决策（基于前置原型实验实测）
1. **稳定条款树（`clauseUid`）**：导入脏合同前先剥离页眉、页脚、页码与机密水印行，按中文章节号切分条款树，基于规范化标题 + 首段指纹生成锚定 `clauseUid`，避免增删单条时其余条款漂移。
2. **中文短词检索**：放弃在少于 3 字符词上零命中的纯 `trigram`，采用 `CJK Unigram + Bigram` 预处理写入 FTS5 `unicode61` 虚拟表并按 `bm25()` 排序，辅以合同类型与立场元数据过滤，兼顾 2 字中文高频法务词（如“违约”“竞业”）与英文缩写（`SLA`/`SCC`/`IP`）。
3. **单一中文红线 Diff 源**：采用 `Intl.Segmenter('zh-CN', { granularity: 'word' })` + `diffArrays` 生成细粒度中文字词 Diff Token，前端 A4 纸张与 `.docx` 导出器共用同一套 Token 序列，保证所见即所得。
4. **条款级乐观锁**：提交修订时携带 `baseVersionId`。若服务端版本已更新，服务端自动对比受影响的 `clauseUid` 集合——互不重叠则基于最新快照合并生成新版本，重叠同一条款则返回 `409 Conflict` 并附带双方版本供前端解决。
5. **双校验可信 AI**：所有审查与修订输出经 `zod` Schema 校验（失败自动重试一次）+ `Citation Grounding`（验证引文存在于目标条款原文中）+ 非目标关键实体（金额/百分比/主体名）意外改动告警。
