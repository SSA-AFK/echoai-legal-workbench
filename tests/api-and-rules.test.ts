import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

process.env.ECHOAI_DB_PATH = ":memory:";
delete process.env.DEEPSEEK_API_KEY;

let cookie = "";
process.env.ECHOAI_SETUP_CODE = "test-only";
beforeEach(async () => {
  (await import("../src/lib/db/client")).resetDbForTesting();
  const auth = await import("../src/app/api/auth/route");
  const setup = await auth.POST(request("POST", { action: "setup", code: "test-only", login: "admin", name: "Olivia", company: "测试企业", password: "test-only-password" }));
  assert.equal(setup.status, 200);
  cookie = setup.headers.get("set-cookie")!.split(";")[0];
});

test("bootstrap exposes the complete offline workbench fixture", async () => {
  const { GET } = await import("../src/app/api/bootstrap/route");
  const response = await GET(request("GET"));
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.deepEqual(data.contracts.map((contract: { id: string }) => contract.id), ["cr1", "cr2", "cr3", "cr4", "cr5"]);
  assert.equal(data.contracts[0].currentVersionLabel, "v1.2");
  assert.equal(data.kbs.length, 4);
  assert.equal(data.conversations.length, 4);
  assert.equal(data.savedTurns.length, 3);
  assert.ok(data.playbookRules.length >= 10);
  assert.equal(data.preferences.name, "Olivia");
  assert.equal(data.engineMode, "offline_demo");

});

const request = (method: string, body?: object, url = "http://localhost/api", headers: Record<string, string> = {}) =>
  new Request(url, { method, headers: { cookie, "Content-Type": "application/json", ...headers }, body: body && JSON.stringify(body) });
const context = (id: string) => ({ params: Promise.resolve({ id }) });

test("dirty DOCX round-trips the clause text and exports visual redlines", async () => {
  const { Document, Packer, Paragraph } = await import("docx");
  const { extractRawText, convertToHtml } = await import("mammoth");
  const { POST } = await import("../src/app/api/contracts/route");
  const { POST: revise } = await import("../src/app/api/contracts/[id]/revise/route");
  const { GET: download } = await import("../src/app/api/contracts/[id]/export/route");
  const lines = ["机密文件", "第一条 服务", "乙方提供基础服务。", "第 1 页 共 2 页", "第二条 付款", "甲方支付 10,000 元。", "Page 2 of 2"];
  const buffer = await Packer.toBuffer(new Document({ sections: [{ children: lines.map(line => new Paragraph(line)) }] }));
  const form = new FormData();
  form.set("file", new File([new Uint8Array(buffer)], "服务协议.docx"));
  const imported = await POST(new Request("http://localhost/api/contracts", { method: "POST", headers: { cookie }, body: form }));
  assert.equal(imported.status, 201);
  const { contract, version } = await imported.json();
  assert.deepEqual(version.clauses.map((clause: { body: string }) => clause.body), ["乙方提供基础服务。", "甲方支付 10,000 元。"]);
  const response = await revise(request("POST", {
    baseVersionId: version.id, changes: [{ clauseUid: version.clauses[0].clauseUid, body: "乙方提供高级服务。" }],
  }), context(contract.id));
  assert.equal(response.status, 200);
  const file = async (format: string) => {
    const result = await download(request("GET", undefined, "http://localhost/api?format=" + format), context(contract.id));
    assert.equal(result.status, 200);
    assert.match(result.headers.get("Content-Disposition") ?? "", /attachment/);
    return { buffer: Buffer.from(await result.arrayBuffer()) };
  };
  const clean = (await extractRawText(await file("docx-clean"))).value.trim().split(/\n+/);
  assert.deepEqual(clean, ["服务协议", "第一条 服务", "乙方提供高级服务。", "第二条 付款", "甲方支付 10,000 元。"]);
  const redlineFile = await file("docx-redline");
  const html = (await convertToHtml(redlineFile, { styleMap: ["strike => s", "u => u"] })).value;
  assert.match(html, /<s>基础<\/s><u>高级<\/u>/);
  assert.match((await extractRawText(redlineFile)).value, /甲方支付 10,000 元。/);

});

test("overlapping stale edits conflict while disjoint edits merge without bypassing HITL", async () => {
  const { POST: revise } = await import("../src/app/api/contracts/[id]/revise/route");
  const { POST: finalize } = await import("../src/app/api/contracts/[id]/finalize/route");
  const { PATCH: decide } = await import("../src/app/api/contracts/[id]/findings/[findingId]/route");
  const { GET: details } = await import("../src/app/api/contracts/[id]/route");
  const ctx = context("cr1");
  const detail = async () => (await details(request("GET"), ctx)).json();
  const initial = await detail();
  const lock = () => finalize(request("POST", { action: "confirm_lock" }), ctx);
  assert.equal((await lock()).status, 422);
  const edit = (clauseUid: string, body: string) => revise(request("POST", {
    baseVersionId: initial.version.id, changes: [{ clauseUid, body }],
  }), ctx);
  assert.equal((await edit("c1", "修订后的定义。")).status, 200);
  const conflict = await edit("c1", "不应覆盖的定义。");
  assert.equal(conflict.status, 409);
  const conflictData = await conflict.json();
  assert.deepEqual(conflictData.conflictingClauseUids, ["c1"]);
  assert.equal(conflictData.baseVersion.id, initial.version.id);
  assert.equal(conflictData.currentVersion.versionLabel, "v1.3");
  const merged = await edit("c2", "修订后的交付义务。");
  assert.equal(merged.status, 200);
  const result = await merged.json();
  assert.equal(result.version.clauses[0].body, "修订后的定义。");
  assert.equal(result.version.clauses[1].body, "修订后的交付义务。");
  assert.equal((await lock()).status, 422);
  const pending = (await detail()).findings.filter((f: { riskLevel: string; status: string }) => f.riskLevel === "high" && f.status === "pending");
  assert.deepEqual(pending.map((f: { clauseUid: string }) => f.clauseUid), ["c14"]);
  const findingCtx = { params: Promise.resolve({ id: "cr1", findingId: pending[0].id }) };
  assert.equal((await decide(request("PATCH", { status: "ignored", ignoreReason: "  " }), findingCtx)).status, 422);
  assert.equal((await decide(request("PATCH", { status: "ignored", ignoreReason: "已取得例外批准" }), findingCtx)).status, 200);
  assert.equal((await lock()).status, 422);
  const { POST: reviewCurrent } = await import("../src/app/api/contracts/[id]/review/route");
  assert.equal((await reviewCurrent(request("POST", {}), ctx)).status, 200);
  for (const f of (await detail()).findings) {
    if (f.riskLevel === "high" && f.status === "pending") {
      const params = Promise.resolve({ id: "cr1", findingId: f.id });
      assert.equal((await decide(request("PATCH", { status: "ignored", ignoreReason: "复核通过" }), { params })).status, 200);
    }
  }
  assert.equal((await lock()).status, 200);
  assert.equal((await detail()).contract.submitted, true);
  assert.equal((await detail()).versions.length, 5);
  assert.equal((await edit("c3", "锁定后写入")).status, 409);

});

test("KB retrieval reaches at least 95% top-3 recall across twenty legal queries", async t => {
  const { GET } = await import("../src/app/api/kb/route");
  const benchmark = [
    ["违约", "违约与违约金"], ["竞业", "竞业限制适用对象"], ["赔偿", "赔偿责任上限"],
    ["保密", "保密信息与例外"], ["付款", "付款节点与质保金"], ["IP", "IP 与软件许可"],
    ["SLA", "SLA 可用性与服务抵扣"], ["SCC", "SCC 标准合同与 TIA"], ["续约", "续约与价格调整"],
    ["书面验收整改", "验收与整改"], ["管辖", "管辖法院"], ["泄露通知", "泄露事件应对"],
    ["数据删除证明", "删除与数据返还"], ["分包商", "分包商审批"], ["经济补偿金", "补偿金支付"],
    ["质保备件", "质保与备品备件"], ["不可抗力", "不可抗力与减损"], ["数据主体行权", "行权与处理者协助"],
    ["归档证据", "归档与证据链"], ["签约授权审批", "授权审批示例"],
  ];
  const misses: string[] = [];
  for (const [query, expected] of benchmark) {
    const response = await GET(request("GET", undefined, "http://localhost/api/kb?q=" + encodeURIComponent(query)));
    assert.equal(response.status, 200);
    const { chunks } = await response.json();
    if (!chunks.slice(0, 3).some((chunk: { title: string }) => chunk.title === expected)) misses.push(query);
  }
  assert.ok(misses.length <= 1, "未命中: " + misses.join("、"));
  t.diagnostic(`Top-3 recall: ${benchmark.length - misses.length}/${benchmark.length}`);
});

test("administrator writes are guarded and knowledge edits update search immediately", async () => {
  const kb = await import("../src/app/api/kb/route");
  const kbItem = await import("../src/app/api/kb/[id]/route");
  const playbook = await import("../src/app/api/playbook/route");
  const playbookItem = await import("../src/app/api/playbook/[id]/route");
  const admin = { "x-echoai-admin-mode": "true" };
  const call = (method: string, body?: object) => request(method, body, undefined, admin);
  const document = { kbId: "kb4", title: "合同附录样例", content: "光子工单用于单独登记验收例外。" };
  assert.equal((await kb.POST(request("POST", document))).status, 403);
  const created = await kb.POST(call("POST", document));
  assert.equal(created.status, 201);
  const docId = (await created.json()).document.id;
  const search = async (q: string) => {
    const response = await kb.GET(request("GET", undefined, "http://localhost/api?q=" + encodeURIComponent(q)));
    return (await response.json()).chunks;
  };
  assert.ok((await search("光子工单")).some((chunk: { id: string }) => chunk.id.startsWith(docId)));
  assert.equal((await kbItem.PATCH(request("PATCH", { content: "银湾标识" }), context(docId))).status, 403);
  assert.equal((await kbItem.PATCH(call("PATCH", { content: "银湾标识" }), context(docId))).status, 200);
  assert.ok((await search("银湾")).some((chunk: { id: string }) => chunk.id.startsWith(docId)));
  assert.equal((await kbItem.DELETE(call("DELETE"), context(docId))).status, 204);
  assert.ok(!(await search("银湾")).some((chunk: { id: string }) => chunk.id.startsWith(docId)));

  const rule = {
    kbId: "kb4", category: "saas", stance: "甲方", dimension: "验收例外", riskLevel: "high",
    standardPosition: "书面批准", fallbackPosition: "附件批准", hardStop: "缺少记录",
    triggerKeywords: ["银湾标识"], recommendedClause: "例外应书面批准。",
  };
  assert.equal((await playbook.POST(request("POST", rule))).status, 403);
  const added = await playbook.POST(call("POST", rule));
  assert.equal(added.status, 201);
  const ruleId = (await added.json()).rule.id;
  assert.equal((await playbookItem.PATCH(call("PATCH", { dimension: "审计例外" }), context(ruleId))).status, 200);
  assert.equal((await playbookItem.DELETE(request("DELETE"), context(ruleId))).status, 403);
  assert.equal((await playbookItem.DELETE(call("DELETE"), context(ruleId))).status, 204);

});

test("five exports only add audit events and use the updated preference name", async () => {
  const prefs = await import("../src/app/api/preferences/route");
  const { GET: detail } = await import("../src/app/api/contracts/[id]/route");
  const { GET: download } = await import("../src/app/api/contracts/[id]/export/route");
  const ctx = context("cr1");
  const before = await (await detail(request("GET"), ctx)).json();
  const baseline = (await (await prefs.GET(request("GET"))).json()).preferences;
  const result = await prefs.PATCH(request("PATCH", { name: "王宁", dept: "业务部", role: "管理员" }));
  assert.equal(result.status, 200);
  const { preferences } = await result.json();
  assert.equal(preferences.name, "王宁");
  assert.equal(preferences.dept, baseline.dept);
  assert.equal(preferences.role, baseline.role);
  for (const format of ["pdf-report", "docx-redline", "docx-clean", "docx-redline", "pdf-report"]) {
    const response = await download(request("GET", undefined, "http://localhost/api?format=" + format), ctx);
    assert.equal(response.status, 200);
    if (format === "pdf-report") {
      assert.match(response.headers.get("Content-Type") ?? "", /^text\/html/);
      assert.match(await response.text(), /表 4-1[\s\S]+540,000.00[\s\S]+审计记录/);
    }
  }
  const after = await (await detail(request("GET"), ctx)).json();
  assert.equal(after.versions.length, before.versions.length);
  assert.equal(after.auditEvents.length, before.auditEvents.length + 5);
  for (const event of after.auditEvents.slice(0, 5)) {
    assert.equal(event.actor, "王宁");
    assert.equal(event.kind, "audit");
    assert.equal(event.versionLabel, "");

  }
});

test("review and chat use contract context, preserve grounded evidence and apply targeted revisions", async () => {
  const { POST: review } = await import("../src/app/api/contracts/[id]/review/route");
  const { POST: send } = await import("../src/app/api/conversations/[id]/messages/route");
  const { GET: conversation } = await import("../src/app/api/conversations/[id]/route");
  const { GET: detail } = await import("../src/app/api/contracts/[id]/route");
  const reviewed = await review(request("POST", {}), context("cr2"));
  assert.equal(reviewed.status, 200);
  const data = await reviewed.json();
  assert.equal(data.engineMode, "offline_demo");
  assert.deepEqual(data.findings.filter((f: { riskLevel: string }) => f.riskLevel === "high")
    .map((f: { ruleId: string }) => f.ruleId), ["DPA-CROSS", "DPA-NOTICE"]);
  assert.ok(data.findings.every((f: { excerptGrounded: boolean }) => f.excerptGrounded));
  const { version } = await (await detail(request("GET"), context("cr1"))).json();
  const qa = await send(request("POST", { content: "SLA 是什么？" }), context("conv1"));
  assert.equal(qa.status, 200);
  assert.equal((await qa.json()).message.routeIntent, "legal_qa");
  const revision = await send(request("POST", {
    content: "请修改第十三条：将「特快专递」改为「挂号信」",
    baseVersionId: version.id,
  }), context("conv1"));
  assert.equal(revision.status, 200);
  const revised = await revision.json();
  assert.equal(revised.message.routeIntent, "clause_revision");
  assert.equal(revised.message.citations[0].grounded, true);
  assert.match(revised.version.clauses.find((c: { clauseUid: string }) => c.clauseUid === "c13").body, /挂号信/);
  assert.equal((await (await conversation(request("GET"), context("conv1"))).json()).messages.length, 6);

});

test("model retry feeds back schema errors and unsafe AI suggestions stay uncommitted", async t => {
  process.env.DEEPSEEK_API_KEY = "test-model-key";
  t.after(() => { delete process.env.DEEPSEEK_API_KEY; });
  const { POST: create } = await import("../src/app/api/contracts/route");
  const { POST: revise } = await import("../src/app/api/contracts/[id]/revise/route");
  const { GET: detail } = await import("../src/app/api/contracts/[id]/route");
  const original = "甲方支付 10,000 元，乙方负责交付。";
  const created = await create(request("POST", { title: "模拟合同", text: "第一条 服务\n" + original }));
  const { contract, version } = await created.json();
  const payloads: Array<{ messages: Array<{ content: string }> }> = [];
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    payloads.push(JSON.parse(String(init.body)));
    return Response.json({ choices: [{ message: { content: payloads.length === 1 ? '{"changes":42}' :
      JSON.stringify({ changes: [{ clauseUid: version.clauses[0].clauseUid,
        originalExcerpt: original.replace(" 10,000 ", "\n10,000"), body: "甲方支付 90,000 元，乙方负责按周交付。" }] }) } }] });
  });
  const response = await revise(request("POST", {
    mode: "ai", baseVersionId: version.id, instruction: "明确按周交付",
    clauseUids: [version.clauses[0].clauseUid],
  }), context(contract.id));
  assert.equal(response.status, 422);
  assert.equal(payloads.length, 2);
  assert.match(payloads[1].messages[0].content, /上一轮结构错误/);
  const rejected = await response.json();
  assert.equal(rejected.engineMode, "live_llm");
  assert.equal(rejected.changes[0].excerptGrounded, true);
  assert.match(rejected.warnings.join(" "), /金额/);
  const current = await (await detail(request("GET"), context(contract.id))).json();
  assert.equal(current.version.id, version.id);
});

test("accepting a grounded suggestion commits one revision and discarding restores checkpoint", async () => {
  const { GET: detail } = await import("../src/app/api/contracts/[id]/route");
  const { POST: finalize } = await import("../src/app/api/contracts/[id]/finalize/route");
  const { PATCH: decide } = await import("../src/app/api/contracts/[id]/findings/[findingId]/route");
  const ctx = context("cr1");
  const initial = await (await detail(request("GET"), ctx)).json();
  const finding = initial.findings.find((item: { clauseUid: string }) => item.clauseUid === "c14");
  const findingCtx = { params: Promise.resolve({ id: "cr1", findingId: finding.id }) };
  const accepted = await decide(request("PATCH", { status: "accepted", applySuggestion: true, baseVersionId: initial.version.id }), findingCtx);
  assert.equal(accepted.status, 200);
  const data = await accepted.json();
  assert.equal(data.version.versionLabel, "v1.3");
  assert.match(data.version.clauses[13].body, /甲方住所地/);
  const discarded = await finalize(request("POST", { action: "discard", baseVersionId: data.version.id }), ctx);
  assert.equal(discarded.status, 200);
  const current = await (await detail(request("GET"), ctx)).json();
  assert.equal(current.version.id, initial.version.id);
  assert.equal(current.versions.length, 4);
  assert.equal(current.findings.find((item: { clauseUid: string }) => item.clauseUid === "c14").status, "pending");

});

test("text-layer PDF and Markdown import through multipart with stable clause IDs", async () => {
  const { POST } = await import("../src/app/api/contracts/route");
  const stream = "BT /F1 12 Tf 50 700 Td (1. Delivery) Tj 0 -20 Td (Supplier delivers the service.) Tj ET";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Length " + stream.length + " >>\nstream\n" + stream + "\nendstream",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const offset = pdf.length;
    pdf += (index + 1) + " 0 obj\n" + object + "\nendobj\n";
    return offset;
  });
  pdf += "xref\n0 6\n0000000000 65535 f \n" +
    offsets.map(offset => String(offset).padStart(10, "0") + " 00000 n \n").join("") +
    "trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n" + pdf.length + "\n%%EOF\n";
  async function upload(name: string, contents: string) {
    const form = new FormData();
    form.set("file", new File([contents], name));
    const response = await POST(new Request("http://localhost/api/contracts", { method: "POST", headers: { cookie }, body: form }));
    assert.equal(response.status, 201, response.status === 201 ? "" : await response.text());
    return (await response.json()).version.clauses as Array<{ title: string; body: string; clauseUid: string }>;
  }
  const document = await upload("agreement.pdf", pdf);
  assert.equal(document[0].body, "Supplier delivers the service.");
  const original = await upload("agreement.md", "# 第一条 交付\n交付验收材料。\n# 第二条 付款\n期满付款。");
  const inserted = await upload("agreement.md", "# 第一条 交付\n交付验收材料。\n# 第二条 质保\n提供一年质保。\n# 第三条 付款\n期满付款。");
  assert.equal(inserted[0].clauseUid, original[0].clauseUid);
  assert.equal(inserted[2].clauseUid, original[1].clauseUid);
});

test("hit-test is admin-guarded and QA feedback indexes only after admin approval", async () => {
  const { POST: hitTest } = await import("../src/app/api/kb/hit-test/route");
  const { POST: submitQa } = await import("../src/app/api/kb/qa/route");
  const { PATCH: reviewQa, DELETE: removeQa } = await import("../src/app/api/kb/qa/[id]/route");

  const deniedHit = await hitTest(request("POST", { query: "竞业限制补偿金" }));
  assert.equal(deniedHit.status, 403);

  const uniquePhrase = "星辰量子保密补偿口径998";
  const submitted = await submitQa(request("POST", {
    kbId: "kb2",
    category: "labor",
    question: `如何处理${uniquePhrase}？`,
    answer: `经法务部确认，${uniquePhrase}必须按月支付且不低于离职前十二个月平均工资的30%。`,
    sourceType: "saved_turn",
    status: "approved", // non-admin must still be forced to pending
  }));
  assert.equal(submitted.status, 201);
  const { qaEntry } = await submitted.json();
  assert.equal(qaEntry.status, "pending");

  const adminHeaders = { "x-echoai-admin-mode": "true" };
  const beforeApprove = await (await hitTest(request("POST", { query: uniquePhrase }, undefined, adminHeaders))).json();
  assert.equal(beforeApprove.chunks.some((c: { id: string }) => c.id === qaEntry.id), false);

  const deniedApprove = await reviewQa(request("PATCH", { status: "approved" }), context(qaEntry.id));
  assert.equal(deniedApprove.status, 403);

  const approved = await reviewQa(request("PATCH", { status: "approved" }, undefined, adminHeaders), context(qaEntry.id));
  assert.equal(approved.status, 200);
  assert.equal((await approved.json()).qaEntry.status, "approved");

  const afterApprove = await (await hitTest(request("POST", { query: uniquePhrase }, undefined, adminHeaders))).json();
  assert.equal(afterApprove.chunks.some((c: { id: string; sourceType: string }) => c.id === qaEntry.id && c.sourceType === "qa"), true);
  assert.ok(afterApprove.chunks[0].score >= 15);

  const deleted = await removeQa(request("DELETE", undefined, undefined, adminHeaders), context(qaEntry.id));
  assert.equal(deleted.status, 200);
  const afterDelete = await (await hitTest(request("POST", { query: uniquePhrase }, undefined, adminHeaders))).json();
  assert.equal(afterDelete.chunks.some((c: { id: string }) => c.id === qaEntry.id), false);
});

test("structure-aware chunking preserves legal heading paths and sentence boundaries", async () => {
  const { chunkLegalDocument } = await import("../src/lib/ai/indexing");
  const { POST: addDoc } = await import("../src/app/api/kb/route");
  const { POST: hitTest } = await import("../src/app/api/kb/hit-test/route");
  const adminHeaders = { "x-echoai-admin-mode": "true" };

  const structuredPolicy = [
    "第一章 数据安全与合规",
    "第一条 跨境传输评估：向境外提供个人信息前，应当完成传输影响评估并签署标准合同。",
    "第二条 安全事件通告",
    "发生个人信息泄露事件后，处理者须在二十四小时内向控制方提交书面初报，说明受影响数据类别与隔离措施。" +
      "随后每十二小时同步一次排查进展，并在七十二小时内配合完成监管通报材料归档。",
    "第二章 违约与退出机制",
    "第三条 持续违约解约：若连续两个结算周期未达到 SLA 承诺，甲方有权书面解除协议并要求退还剩余费用。",
  ].join("\n");

  const chunks = chunkLegalDocument(structuredPolicy, { maxChars: 120, overlap: 20 });
  assert.ok(chunks.length >= 3);
  assert.equal(chunks[0].headingPath, "第一章 数据安全与合规 > 第一条 跨境传输评估");
  assert.match(chunks[0].content, /^【第一章 数据安全与合规 > 第一条 跨境传输评估】\n/);
  assert.equal(chunks[1].headingPath, "第一章 数据安全与合规 > 第二条 安全事件通告");
  assert.equal(chunks[chunks.length - 1].headingPath, "第二章 违约与退出机制 > 第三条 持续违约解约");

  const created = await addDoc(request("POST", {
    kbId: "kb3",
    title: "企业数据合规审查指引",
    category: "dpa",
    content: structuredPolicy,
  }, undefined, adminHeaders));
  assert.equal(created.status, 201);

  const hitRes = await (await hitTest(request("POST", {
    query: "安全事件通告二十四小时初报",
    category: "dpa",
  }, undefined, adminHeaders))).json();
  assert.equal(hitRes.retrievalMode, "fts_plus_rerank");
  assert.ok(hitRes.coarseCandidateCount >= 1);
  assert.equal(hitRes.chunks[0].headingPath, "第一章 数据安全与合规 > 第二条 安全事件通告");
});

test("dual-layer retrieval reranks exact phrase and QA matches above noisy BM25 distractors", async () => {
  const { POST: addDoc } = await import("../src/app/api/kb/route");
  const { POST: submitQa } = await import("../src/app/api/kb/qa/route");
  const { POST: hitTest } = await import("../src/app/api/kb/hit-test/route");
  const adminHeaders = { "x-echoai-admin-mode": "true" };

  // Distractor repeats individual terms many times without answering the exact topic.
  const distractorContent = Array.from({ length: 12 }, (_, i) =>
    `第${i + 1}条 常规服务说明：云端部署、算力审计与日常运维安排均按双方会议纪要执行，涉及云端资源调配与审计台账登记。`
  ).join("\n");
  const targetContent = [
    "第一章 专属云合规",
    "第一条 跨境算力审计底线：涉及跨境算力审计时，必须在部署前完成数据出境安全评估并留存独立第三方审计报告。",
  ].join("\n");

  assert.equal((await addDoc(request("POST", {
    kbId: "kb3",
    title: "通用运维手册",
    category: "dpa",
    content: distractorContent,
  }, undefined, adminHeaders))).status, 201);

  assert.equal((await addDoc(request("POST", {
    kbId: "kb3",
    title: "跨境算力审计规范",
    category: "dpa",
    content: targetContent,
  }, undefined, adminHeaders))).status, 201);

  assert.equal((await submitQa(request("POST", {
    kbId: "kb3",
    category: "dpa",
    question: "跨境算力审计有哪些前置要求？",
    answer: "部署前须完成数据出境安全评估并留存独立第三方审计报告。",
    status: "approved",
  }, undefined, adminHeaders))).status, 201);

  const ftsOnly = await (await hitTest(request("POST", {
    query: "跨境算力审计",
    category: "dpa",
    rerank: false,
    limit: 5,
  }, undefined, adminHeaders))).json();
  assert.equal(ftsOnly.retrievalMode, "fts_only");

  const reranked = await (await hitTest(request("POST", {
    query: "跨境算力审计",
    category: "dpa",
    rerank: true,
    limit: 5,
  }, undefined, adminHeaders))).json();
  assert.equal(reranked.retrievalMode, "fts_plus_rerank");
  assert.ok(reranked.chunks.slice(0, 2).every((c: { title: string }) => c.title.includes("跨境算力审计")));
  assert.ok(typeof reranked.chunks[0].coarseRank === "number");
  assert.ok(typeof reranked.chunks[0].rerankScore === "number");
});

test("streaming chat invokes Playbook review skill on demand and emits NDJSON skill events", async () => {
  const { POST: send } = await import("../src/app/api/conversations/[id]/messages/route");
  const response = await send(
    request("POST", { content: "请帮我按 Playbook 红线审查这份合同", stream: true }, undefined, {
      Accept: "application/x-ndjson",
    }),
    context("conv1")
  );
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") || "", /application\/x-ndjson/);
  const lines = (await response.text())
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.ok(lines.some((ev) => ev.type === "skill_start" && ev.skill === "run_playbook_review"));
  assert.ok(lines.some((ev) => ev.type === "skill_done" && ev.skill === "run_playbook_review"));
  assert.ok(lines.some((ev) => ev.type === "delta" && typeof ev.text === "string" && ev.text.length > 0));
  const done = lines.find((ev) => ev.type === "done");
  assert.ok(done);
  assert.deepEqual(done.payload.invokedSkills, ["run_playbook_review"]);
  assert.equal(done.payload.message.routeIntent, "playbook_review");
});

test("bootstrap returns thumbnail previews and DELETE removes contract cleanly", async () => {
  const { GET: bootstrap } = await import("../src/app/api/bootstrap/route");
  const { GET: detail, DELETE: remove } = await import("../src/app/api/contracts/[id]/route");
  const initial = await (await bootstrap(request("GET"))).json();
  const cr1 = initial.contracts.find((item: { id: string }) => item.id === "cr1");
  assert.ok(cr1.previewClauses.length > 0);
  assert.equal(typeof cr1.reviewStats.completionPct, "number");
  assert.equal(typeof cr1.reviewStats.pendingHigh, "number");

  const deleted = await remove(request("DELETE"), context("cr1"));
  assert.equal(deleted.status, 200);
  assert.deepEqual(await deleted.json(), { deletedId: "cr1" });
  assert.equal((await detail(request("GET"), context("cr1"))).status, 404);

  const after = await (await bootstrap(request("GET"))).json();
  assert.ok(!after.contracts.some((item: { id: string }) => item.id === "cr1"));
  assert.ok(after.conversations.every((conv: { contractId: string | null }) => conv.contractId !== "cr1"));
});

test("GET /api/contracts returns batch-computed summaries with status/riskLevel filtering and empty-list safety", async () => {
  const { GET: bootstrap } = await import("../src/app/api/bootstrap/route");
  const { GET: listContracts } = await import("../src/app/api/contracts/route");
  const { GET: detail, DELETE: remove } = await import("../src/app/api/contracts/[id]/route");

  const boot = await (await bootstrap(request("GET"))).json();
  const listRes = await listContracts(request("GET", undefined, "http://localhost/api/contracts"));
  assert.equal(listRes.status, 200);
  const { contracts } = await listRes.json();
  assert.deepEqual(contracts, boot.contracts);

  const cr1 = contracts.find((item: { id: string }) => item.id === "cr1");
  const cr1Detail = await (await detail(request("GET"), context("cr1"))).json();
  const expectedTotal = cr1Detail.findings.length;
  const expectedResolved = cr1Detail.findings.filter((f: { status: string }) => f.status !== "pending").length;
  const expectedPendingHigh = cr1Detail.findings.filter((f: { riskLevel: string; status: string }) => f.riskLevel === "high" && f.status === "pending").length;
  assert.equal(cr1.previewClauses.length, 3);
  assert.deepEqual(cr1.reviewStats, {
    total: expectedTotal,
    resolved: expectedResolved,
    pendingHigh: expectedPendingHigh,
    completionPct: expectedTotal > 0 ? Math.round((expectedResolved / expectedTotal) * 100) : 0,
    reviewed: true,
  });

  const locked = (await (await listContracts(request("GET", undefined, "http://localhost/api/contracts?status=locked"))).json()).contracts;
  assert.ok(locked.every((item: { submitted: boolean }) => item.submitted === true));
  const draft = (await (await listContracts(request("GET", undefined, "http://localhost/api/contracts?status=draft"))).json()).contracts;
  assert.ok(draft.length > 0 && draft.every((item: { submitted: boolean }) => item.submitted === false));
  assert.equal(locked.length + draft.length, contracts.length);

  const highRisk = (await (await listContracts(request("GET", undefined, "http://localhost/api/contracts?riskLevel=high"))).json()).contracts;
  assert.ok(highRisk.some((item: { id: string }) => item.id === "cr1"));
  assert.ok(highRisk.every((item: { previewClauses: unknown[]; reviewStats: { total: number } }) =>
    Array.isArray(item.previewClauses) && item.reviewStats.total > 0));

  for (const item of contracts) {
    const res = await remove(request("DELETE"), context(item.id));
    assert.equal(res.status, item.submitted ? 409 : 200);
  }
  const emptyDraftRes = await listContracts(request("GET", undefined, "http://localhost/api/contracts?status=draft"));
  assert.equal(emptyDraftRes.status, 200);
  assert.deepEqual((await emptyDraftRes.json()).contracts, []);
});

test("POST /api/contracts returns immediate previewClauses and reviewStats for JSON and multipart uploads", async () => {
  const { POST } = await import("../src/app/api/contracts/route");
  const longBody = "甲方应按照本协议约定按期验收并支付服务费用，乙方应确保系统稳定运行并提供完整的交付文档与售后支持，若因乙方原因导致延期交付超过十个工作日则需承担相应违约责任，且甲方有权要求乙方在五个工作日内提交书面整改方案并赔偿直接损失。";
  const text = [
    "第一条 服务范围",
    longBody,
    "第二条 费用支付",
    "甲方于验收合格后十五个工作日内付款。",
    "第三条 保密义务",
    "双方对商业秘密承担保密责任。",
    "第四条 争议解决",
    "向甲方住所地人民法院起诉。",
  ].join("\n");

  const jsonRes = await POST(request("POST", { title: "JSON 新建合同", text }));
  assert.equal(jsonRes.status, 201);
  const jsonPayload = await jsonRes.json();
  assert.equal(jsonPayload.contract.previewClauses.length, 3);
  assert.equal(jsonPayload.contract.previewClauses[0].body, `${longBody.slice(0, 90)}…`);
  assert.equal(jsonPayload.contract.previewClauses[1].body, "甲方于验收合格后十五个工作日内付款。");
  assert.deepEqual(jsonPayload.contract.reviewStats, {
    total: 0,
    resolved: 0,
    pendingHigh: 0,
    completionPct: 0,
    reviewed: false,
  });

  const form = new FormData();
  form.set("file", new File([text], "上传合同.txt", { type: "text/plain" }));
  const uploadRes = await POST(new Request("http://localhost/api/contracts", { method: "POST", headers: { cookie }, body: form }));
  assert.equal(uploadRes.status, 201);
  const uploadPayload = await uploadRes.json();
  assert.equal(uploadPayload.contract.previewClauses.length, 3);
  assert.equal(uploadPayload.contract.previewClauses[0].body, `${longBody.slice(0, 90)}…`);
  assert.deepEqual(uploadPayload.contract.reviewStats, {
    total: 0,
    resolved: 0,
    pendingHigh: 0,
    completionPct: 0,
    reviewed: false,
  });
});

test("DELETE /api/contracts/[id] rejects locked (submitted) contracts with 409 while allowing draft deletion", async () => {
  const { GET: detail, DELETE: remove } = await import("../src/app/api/contracts/[id]/route");
  const { POST: finalize } = await import("../src/app/api/contracts/[id]/finalize/route");
  const { PATCH: decide } = await import("../src/app/api/contracts/[id]/findings/[findingId]/route");

  // 1. Lock cr1 via finalize after clearing pending high-risk findings
  const cr1Ctx = context("cr1");
  const beforeLock = await (await detail(request("GET"), cr1Ctx)).json();
  const pendingHigh = beforeLock.findings.filter(
    (f: { riskLevel: string; status: string }) => f.riskLevel === "high" && f.status === "pending",
  );
  for (const finding of pendingHigh) {
    const findingCtx = { params: Promise.resolve({ id: "cr1", findingId: finding.id }) };
    assert.equal((await decide(request("PATCH", { status: "ignored", ignoreReason: "已取得例外批准" }), findingCtx)).status, 200);
  }
  const finalized = await finalize(request("POST", { action: "confirm_lock" }), cr1Ctx);
  assert.equal(finalized.status, 200);
  const lockedDetail = await (await detail(request("GET"), cr1Ctx)).json();
  assert.equal(lockedDetail.contract.submitted, true);
  assert.ok(lockedDetail.auditEvents.length > 0);

  // 2. Attempting to hard-delete the finalized contract must fail with 409 Conflict
  const deleteLocked = await remove(request("DELETE"), cr1Ctx);
  assert.equal(deleteLocked.status, 409);
  const errPayload = await deleteLocked.json();
  assert.match(errPayload.error, /已出具意见并锁定的合同受合规审计保护，禁止直接删除/);

  // 3. Verify the contract, versions, and audit trail remain completely intact
  const afterAttempt = await detail(request("GET"), cr1Ctx);
  assert.equal(afterAttempt.status, 200);
  const intact = await afterAttempt.json();
  assert.equal(intact.contract.id, "cr1");
  assert.equal(intact.contract.submitted, true);
  assert.equal(intact.versions.length, lockedDetail.versions.length);
  assert.equal(intact.auditEvents.length, lockedDetail.auditEvents.length);

  // 4. Seeded locked contract (cr5) is also protected
  const deleteSeededLocked = await remove(request("DELETE"), context("cr5"));
  assert.equal(deleteSeededLocked.status, 409);
  assert.equal((await detail(request("GET"), context("cr5"))).status, 200);

  // 5. Draft (unlocked) contract can still be deleted cleanly
  const deleteDraft = await remove(request("DELETE"), context("cr2"));
  assert.equal(deleteDraft.status, 200);
  assert.deepEqual(await deleteDraft.json(), { deletedId: "cr2" });
  assert.equal((await detail(request("GET"), context("cr2"))).status, 404);
});

test("newly uploaded contracts start unreviewed and become reviewed after Playbook review without version inflation", async () => {
  const { POST: create, GET: listContracts } = await import("../src/app/api/contracts/route");
  const { GET: bootstrap } = await import("../src/app/api/bootstrap/route");
  const { POST: review } = await import("../src/app/api/contracts/[id]/review/route");
  const { GET: detail } = await import("../src/app/api/contracts/[id]/route");

  const createdRes = await create(request("POST", {
    title: "新上传待初审协议",
    counterparty: "云帆数科",
    category: "saas",
    stance: "甲方",
    text: "第一条 服务内容\n乙方按约定提供标准云端协作服务。\n第二条 通知方式\n双方以书面电子邮件方式互发通知。",
  }));
  assert.equal(createdRes.status, 201);
  const { contract } = await createdRes.json();
  assert.equal(contract.currentVersionLabel, "v1.0");
  assert.equal(contract.reviewStats.reviewed, false);

  const beforeList = (await (await listContracts(request("GET", undefined, "http://localhost/api/contracts"))).json()).contracts;
  const beforeItem = beforeList.find((item: { id: string }) => item.id === contract.id);
  assert.equal(beforeItem.reviewStats.reviewed, false);

  const beforeBoot = (await (await bootstrap(request("GET"))).json()).contracts;
  const beforeBootItem = beforeBoot.find((item: { id: string }) => item.id === contract.id);
  assert.equal(beforeBootItem.reviewStats.reviewed, false);

  const reviewRes = await review(request("POST", { stance: "甲方" }), context(contract.id));
  assert.equal(reviewRes.status, 200);

  const afterList = (await (await listContracts(request("GET", undefined, "http://localhost/api/contracts"))).json()).contracts;
  const afterItem = afterList.find((item: { id: string }) => item.id === contract.id);
  assert.equal(afterItem.reviewStats.reviewed, true);
  assert.equal(afterItem.currentVersionLabel, "v1.0");

  const afterBoot = (await (await bootstrap(request("GET"))).json()).contracts;
  const afterBootItem = afterBoot.find((item: { id: string }) => item.id === contract.id);
  assert.equal(afterBootItem.reviewStats.reviewed, true);
  assert.equal(afterBootItem.currentVersionLabel, "v1.0");

  const afterDetail = await (await detail(request("GET"), context(contract.id))).json();
  assert.equal(afterDetail.versions.length, 1);
  assert.equal(afterDetail.contract.currentVersionLabel, "v1.0");
});

test("routeIntent distinguishes explicit clause revisions from advisory legal Q&A when a contract is linked", async () => {
  const { routeIntent } = await import("../src/lib/ai/retrieval");
  const linkedContext = { category: "saas" as const, stance: "甲方" as const };

  assert.equal(routeIntent("怎么帮我把第 5 条违约金改成 20%", linkedContext).intent, "clause_revision");
  assert.equal(routeIntent("请问能否把管辖法院替换为甲方住所地", linkedContext).intent, "clause_revision");
  assert.equal(routeIntent("违约金一般怎么修改比较合理？", linkedContext).intent, "legal_qa");
  assert.equal(routeIntent("什么是不可抗力？", linkedContext).intent, "legal_qa");
});

test("rich paragraphs escape text and preserve blank lines", async () => {
  const { plainTextToRichHtml } = await import("../src/lib/documents/rich-text");
  assert.equal(plainTextToRichHtml("甲&<\"'>\r\n\n 乙 "), "<p>甲&amp;&lt;&quot;&#39;&gt;</p><p></p><p> 乙 </p>");
});

test("rich sanitizer rebuilds only allowed formatting and drops active content", async () => {
  const { sanitizeRichHtml } = await import("../src/lib/documents/rich-text");
  const html = '<p onclick="run()" style="color:red;text-align: center;"><b>甲</b><br/><i>乙</i></p>'
    + '<ul><li style="text-align:right"><u>条款</u></li></ul><ol><li>付款</li></ol>'
    + '<script>alert(1)</script><IFRAME>bad</IFRAME><style>bad</style><svg>bad</svg><object>bad</object>'
    + '<img onerror="run()"><a href="javascript:run()">链接</a><span> &amp; </span>'
    + '<p style="text-align:left url(javascript:x)">末尾</p>';
  const clean = '<p style="text-align: center"><strong>甲</strong><br><em>乙</em></p>'
    + '<ul><li style="text-align: right"><u>条款</u></li></ul><ol><li>付款</li></ol>链接 &amp; <p>末尾</p>';
  assert.equal(sanitizeRichHtml(html), clean);
  assert.equal(sanitizeRichHtml(clean), clean);
  assert.equal(sanitizeRichHtml("<p> &nbsp;<br></p><script>bad</script>"), "");
  assert.equal(sanitizeRichHtml("甲<<img>script>alert(1)"), "甲&lt;script>alert(1)");
});

test("rich selection prompts quote and truncate by code point and route with a linked contract", async () => {
  const { buildSelectionAiPrompt } = await import("../src/lib/documents/rich-text");
  const { routeIntent } = await import("../src/lib/ai/retrieval");
  const ctx = { category: "saas" as const, stance: "甲方" as const };
  const params = { clauseUid: "c5", clauseNumber: "第五条", clauseTitle: "付款", selectedText: "  " };
  assert.equal(buildSelectionAiPrompt("check", params), null);
  params.selectedText = ' "付款" ' + "甲".repeat(294) + "😀末尾";
  const revise = buildSelectionAiPrompt("revise", params)!;
  assert.ok(revise.includes(JSON.stringify('"付款" ').slice(1, -1)));
  assert.match(revise, /😀/);
  assert.doesNotMatch(revise, /末尾/);
  assert.equal(routeIntent(revise, ctx).intent, "clause_revision");
  params.selectedText = "合同变更须书面确认。";
  const check = buildSelectionAiPrompt("check", params)!;
  for (const value of ["c5", "第五条", "付款", "书面确认"]) assert.ok(check.includes(value));
  assert.equal(routeIntent(check, ctx).intent, "playbook_review");
});

test("rich formatting alone persists sanitized HTML, conflicts on overlap and merges disjoint edits", async () => {
  const { POST: revise } = await import("../src/app/api/contracts/[id]/revise/route");
  const { GET } = await import("../src/app/api/contracts/[id]/route");
  const ctx = context("cr1");
  const detail = async () => (await (await GET(request("GET"), ctx)).json()).version;
  const initial = await detail();
  const { clauseUid, body } = initial.clauses[0];
  const edit = (baseVersionId: string, ...changes: object[]) =>
    revise(request("POST", { baseVersionId, changes }), ctx);
  const clean = "<p><strong>" + body + "</strong></p>";
  const change = { clauseUid, body, richHtml: '<p onclick="evil()"><strong>' + body + "</strong><script>bad</script></p>" };
  assert.equal((await edit(initial.id, change)).status, 200);
  const saved = await detail();
  assert.equal(saved.clauses[0].richHtml, clean);
  assert.equal(saved.clauses[0].body, body);
  assert.equal(saved.versionNumber, initial.versionNumber + 1);
  assert.equal((await edit(saved.id, change)).status, 200);
  assert.equal((await edit(saved.id, { clauseUid, body })).status, 200);
  assert.equal((await detail()).id, saved.id);
  assert.equal((await edit(initial.id, { clauseUid, body, richHtml: "" })).status, 409);
  assert.equal((await edit(initial.id, { clauseUid: "c2", body: "交付。", richHtml: "<u>交付。</u>" })).status, 200);
  const merged = await detail();
  assert.equal(merged.clauses[0].richHtml, clean);
  assert.equal(merged.clauses[1].richHtml, "<u>交付。</u>");
  assert.equal(merged.clauses[1].body, "交付。");
  assert.equal((await edit(merged.id, { clauseUid, body, richHtml: "<br>" })).status, 200);
  assert.equal((await detail()).clauses[0].richHtml, undefined);
});

test("rich formatting preserves human decisions on unchanged text", async () => {
  const { GET } = await import("../src/app/api/contracts/[id]/route");
  const { POST } = await import("../src/app/api/contracts/[id]/revise/route");
  const { PATCH } = await import("../src/app/api/contracts/[id]/findings/[findingId]/route");
  const ctx = context("cr1");
  const detail = async () => (await GET(request("GET"), ctx)).json();
  const { version, findings } = await detail();
  const onClause = (item: { clauseUid: string }) => item.clauseUid === "c14";
  const findingId = findings.find(onClause).id;
  const decision = await PATCH(request("PATCH", { status: "ignored", ignoreReason: "已取得例外批准", baseVersionId: version.id }),
    { params: Promise.resolve({ id: "cr1", findingId }) });
  assert.equal(decision.status, 200);
  const { clauseUid, body } = version.clauses.find(onClause);
  const edit = await POST(request("POST", {
    baseVersionId: version.id, changes: [{ clauseUid, body, richHtml: "<p>" + body + "</p>" }],
  }), ctx);
  assert.equal(edit.status, 200);
  const stored = await detail();
  assert.equal(stored.findings.find(onClause).status, "ignored");
  assert.equal(stored.findings.find(onClause).ignoreReason, "已取得例外批准");
  assert.equal(stored.contract.reviewedVersionId, stored.version.id);
  assert.equal((await POST(request("POST", {
    baseVersionId: stored.version.id, changes: [{ clauseUid, body, richHtml: "<p>另一份正文</p>" }],
  }), ctx)).status, 422);
});

test("rich manual edit exports clean DOCX and AI replacement drops prior formatting", async () => {
  const { GET } = await import("../src/app/api/contracts/[id]/route");
  const { POST } = await import("../src/app/api/contracts/[id]/revise/route");
  const { GET: download } = await import("../src/app/api/contracts/[id]/export/route");
  const { extractRawText } = await import("mammoth");
  const ctx = context("cr1");
  const { version } = await (await GET(request("GET"), ctx)).json();
  const body = "双方通过特快专递发送书面通知。";
  const richHtml = "<p><strong>" + body + "</strong></p>";
  const manual = await POST(request("POST", {
    baseVersionId: version.id, changes: [{ clauseUid: "c13", body, richHtml }],
  }), ctx);
  assert.equal(manual.status, 200);
  const saved = (await manual.json()).version;
  assert.equal(saved.clauses[12].richHtml, richHtml);
  const file = await download(request("GET", undefined, "http://localhost/api?format=docx-clean"), ctx);
  assert.equal(file.status, 200);
  const buffer = Buffer.from(await file.arrayBuffer());
  const { value } = await extractRawText({ buffer });
  assert.ok((await (await import("mammoth")).convertToHtml({ buffer })).value.includes("<strong>" + body + "</strong>"));
  assert.ok(value.includes(body));
  assert.doesNotMatch(value, /<strong>/);
  const redline = await download(request("GET", undefined, "http://localhost/api?format=docx-redline"), ctx);
  const marked = (await (await import("mammoth")).convertToHtml({ buffer: Buffer.from(await redline.arrayBuffer()) },
    { styleMap: ["strike => s", "u => u"] })).value;
  assert.match(marked, /<strong>/);
  assert.match(marked, /<s>/);
  assert.match(marked, /<u>/);
  const ai = await POST(request("POST", {
    mode: "ai", baseVersionId: saved.id, clauseUids: ["c13"],
    instruction: "请修改第十三条：将「特快专递」改为「挂号信」",
  }), ctx);
  assert.equal(ai.status, 200);
  const updated = (await (await GET(request("GET"), ctx)).json()).version;
  assert.equal(updated.source, "ai_revision");
  assert.match(updated.clauses[12].body, /挂号信/);
  assert.equal(updated.clauses[12].richHtml, undefined);
});

test("domain-scoped caches stay coherent across writes and engineMode switches", async t => {
  const { GET: getBootstrap } = await import("../src/app/api/bootstrap/route");
  const kb = await import("../src/app/api/kb/route");
  const prefs = await import("../src/app/api/preferences/route");
  const { searchKnowledge } = await import("../src/lib/ai/retrieval");

  // Warm bootstrap and retrieval caches
  const b1 = await (await getBootstrap(request("GET"))).json();
  assert.equal(b1.engineMode, "offline_demo");
  assert.equal(b1.preferences.name, "Olivia");
  assert.equal(searchKnowledge("星云锚点词", 3).some(c => c.excerpt.includes("星云锚点词")), false);

  // Toggle DEEPSEEK_API_KEY without touching SQLite
  process.env.DEEPSEEK_API_KEY = "sk-cache-check";
  t.after(() => { delete process.env.DEEPSEEK_API_KEY; });
  const b2 = await (await getBootstrap(request("GET"))).json();
  assert.equal(b2.engineMode, "live_llm");

  // Mutate KB document -> retrieval & bootstrap must reflect immediately
  const admin = { "x-echoai-admin-mode": "true" };
  const added = await kb.POST(request("POST", {
    kbId: "kb4", title: "缓存一致性测试", content: "第一条 星云锚点词用于验证检索缓存即时失效。",
  }, undefined, admin));
  assert.equal(added.status, 201);
  assert.equal(searchKnowledge("星云锚点词", 3).some(c => c.excerpt.includes("星云锚点词")), true);

  // Mutate preferences -> bootstrap must reflect immediately
  const patched = await prefs.PATCH(request("PATCH", { name: "林清" }));
  assert.equal(patched.status, 200);
  const b3 = await (await getBootstrap(request("GET"))).json();
  assert.equal(b3.preferences.name, "林清");
});

test("diffText and locateExcerpt fast paths preserve exact boundaries and edge cases", async () => {
  const { diffText, diffClauses } = await import("../src/lib/documents/diff");
  const { locateExcerpt } = await import("../src/lib/ai/llm");

  assert.deepEqual(diffText("", ""), []);
  assert.deepEqual(diffText("相同文本", "相同文本"), [{ type: "equal", value: "相同文本" }]);
  assert.deepEqual(diffText("首行不变\n乙方提供基础服务。\n尾行不变", "首行不变\n乙方提供高级服务。\n尾行不变"), [
    { type: "equal", value: "首行不变\n乙方提供" },
    { type: "removed", value: "基础" },
    { type: "added", value: "高级" },
    { type: "equal", value: "服务。\n尾行不变" },
  ]);
  const clauses = [{ clauseUid: "c1", clauseNumber: "1", title: "第一条", body: "原文内容", orderIndex: 0 }];
  const noPrev = diffClauses(undefined, clauses);
  assert.equal(noPrev[0].hasChanges, false);
  assert.deepEqual(noPrev[0].tokens, [{ type: "equal", value: "原文内容" }]);

  // Full body with surrounding whitespace
  assert.deepEqual(locateExcerpt("  合同正文  ", "  合同正文  "), { start: 2, end: 6 });
  // Ambiguous prefix where spaced match occurs BEFORE exact match
  assert.deepEqual(locateExcerpt("a  b ... ab", "ab"), { start: 0, end: 4 });
  // Exact match with zero preceding whitespace
  assert.deepEqual(locateExcerpt("甲方支付人民币十万元整", "人民币十万元"), { start: 4, end: 10 });

  // Property check: every diff must losslessly reconstruct both before and after
  const pairs: Array<[string, string]> = [
    ["a\nb", "a\n\nb"],
    ["a\nb", "a\nx\nb"],
    ["a\n\nb", "a\nb"],
    ["a", "b a a"],
    ["\n第一条\n", "第一条\n\n第二条"],
  ];
  for (const [before, after] of pairs) {
    const tokens = diffText(before, after);
    assert.equal(tokens.filter(t => t.type !== "added").map(t => t.value).join(""), before);
    assert.equal(tokens.filter(t => t.type !== "removed").map(t => t.value).join(""), after);
    if (before !== after) assert.ok(tokens.some(t => t.type !== "equal"));
  }
});

test("cached domain objects are immutable, rollback-safe, FTS-coherent, and exact on BM25 parity", async () => {
  const { getDb, transaction } = await import("../src/lib/db/client");
  const { preferences } = await import("../src/lib/db/store");
  const { applyChanges, contractDetail, listContractSummaries, versionsFor } = await import("../src/lib/domain/contracts");
  const { hitTestKnowledge, matchPlaybookRules } = await import("../src/lib/ai/retrieval");
  const { GET: getContractRoute } = await import("../src/app/api/contracts/[id]/route");
  const db = getDb();

  // 1. P1-01: Cached objects are frozen so callers cannot corrupt optimistic lock state
  const targetId = listContractSummaries().find(c => !c.submitted)!.id;
  const initialVersion = contractDetail(targetId).version;
  const firstClause = initialVersion.clauses[0];
  transaction(db, () => applyChanges(targetId, initialVersion.id, [{ clauseUid: firstClause.clauseUid, body: "首次修改" }], "manual_edit", "first"));
  assert.throws(() => { (versionsFor(targetId)[0].clauses[0] as { body: string }).body = firstClause.body; }, TypeError);
  assert.throws(() => { (listContractSummaries()[0] as { title: string }).title = "polluted"; }, TypeError);
  const rules = matchPlaybookRules("SLA", { category: "saas", stance: "甲方" }, "playbook_review");
  assert.throws(() => { rules[0].triggerKeywords.push("polluted"); }, TypeError);
  assert.throws(() => transaction(db, () => applyChanges(targetId, initialVersion.id, [{ clauseUid: firstClause.clauseUid, body: "二次冲突" }], "manual_edit", "second")));

  // 2. P2-01: Uncommitted reads inside a rolled-back transaction must not poison cache
  db.exec("BEGIN; UPDATE user_preferences SET data = json_set(data, '$.name', 'UNCOMMITTED')");
  assert.equal(preferences().name, "UNCOMMITTED");
  db.exec("ROLLBACK");
  assert.equal(preferences().name, "Olivia");

  // 3. P2-02: Same-ID UPDATE and INSERT OR REPLACE on contract_versions invalidate parsed version cache
  const latest = contractDetail(targetId).version;
  const updatedJson = JSON.stringify({ ...latest, summary: "SQL_DIRECT_UPDATE" });
  db.prepare("UPDATE contract_versions SET data = ? WHERE id = ?").run(updatedJson, latest.id);
  assert.equal(contractDetail(targetId).version.summary, "SQL_DIRECT_UPDATE");
  const verRow = db.prepare("SELECT * FROM contract_versions WHERE id = ?").get(latest.id) as Record<string, unknown>;
  verRow.data = JSON.stringify({ ...latest, summary: "SQL_INSERT_OR_REPLACE" });
  db.exec("BEGIN; PRAGMA defer_foreign_keys = ON;");
  db.prepare("INSERT OR REPLACE INTO contract_versions VALUES (?, ?, ?, ?, ?, ?)").run(
    verRow.id as string, verRow.contract_id as string, verRow.parent_version_id as string | null,
    verRow.version_number as number, verRow.clauses_json as string, verRow.data as string
  );
  db.exec("COMMIT;");
  assert.equal(contractDetail(targetId).version.summary, "SQL_INSERT_OR_REPLACE");

  // 4. P3-01: Empty versionId query param does not collide with omitted versionId in cache key
  const status1 = (await getContractRoute(new Request("http://localhost/api/contracts/cr1?versionId=", { headers: { cookie } }), context("cr1"))).status;
  const status2 = (await getContractRoute(new Request("http://localhost/api/contracts/cr1", { headers: { cookie } }), context("cr1"))).status;
  const status3 = (await getContractRoute(new Request("http://localhost/api/contracts/cr1?versionId=", { headers: { cookie } }), context("cr1"))).status;
  assert.deepEqual([status1, status2, status3], [404, 200, 404]);

  // 5. P2-03: In-memory BM25 matches SQLite FTS5 ranking and invalidates on raw/mixed FTS deletes
  const docId = String((db.prepare("SELECT id FROM kb_documents LIMIT 1").get() as { id: string }).id);
  db.exec("DELETE FROM kb_chunks_fts; DELETE FROM kb_qa_fts; DELETE FROM kb_chunks");
  for (const [k, s] of Object.entries({ a: "one one one one", b: "two other other", c: "one", d: "other", e: "other" })) {
    db.prepare("INSERT INTO kb_chunks VALUES (?, ?, ?)").run(k, docId, s);
    db.prepare("INSERT INTO kb_chunks_fts VALUES (?, ?, ?)").run(k, "", s);
  }
  const memRank = hitTestKnowledge("one two", { rerank: false }).chunks.map(c => c.id);
  const ftsRank = (db.prepare("SELECT chunk_id FROM kb_chunks_fts WHERE kb_chunks_fts MATCH 'one OR two' ORDER BY bm25(kb_chunks_fts, 0, 4, 1), chunk_id").all() as Array<{ chunk_id: string }>).map(r => r.chunk_id);
  assert.deepEqual(memRank, ftsRank);
  // Mixed write: raw FTS delete + unrelated preferences update in same step
  db.exec("DELETE FROM kb_chunks_fts; UPDATE user_preferences SET data = json_set(data, '$.name', 'MixedWrite')");
  assert.deepEqual(hitTestKnowledge("one two", { rerank: false }).chunks, []);
});

test("analysis binds amounts, deadlines, renewal and missing topics to a read-only snapshot", async () => {
  const { POST: create } = await import("../src/app/api/contracts/route");
  const { POST: analyze } = await import("../src/app/api/contracts/[id]/analysis/route");
  const { contractDetail } = await import("../src/lib/domain/contracts");
  const text = [
    "第一条 金额", "合同总金额为 100 万元。付款期限为30日。合同自动续约。",
    "第二条 首付", "首付款60万元。付款期限为60天。",
    "第三条 尾款", "尾款为500,000元。合同不自动续约。服务可用率99.9%。",
  ].join("\n");
  const { contract, version } = await (await create(request("POST", { title: "核对样本", category: "saas", text }))).json();
  const ctx = context(contract.id);
  const before = contractDetail(contract.id);
  const result = await analyze(request("POST", { versionId: version.id }), ctx);
  assert.equal(result.status, 200);
  const data = await result.json();
  assert.equal(data.enhanced, false);
  assert.equal(data.conflicts.length, 3);
  assert.match(data.conflicts[0].value, /100,000 元/);
  assert.equal(data.conflicts[0].sources.length, 3);
  for (const item of [...data.fields, ...data.conflicts]) {
    for (const q of item.sources) assert.ok(before.version.clauses.find(c => c.clauseUid === q.clauseUid)?.body.includes(q.originalExcerpt));
  }
  assert.ok(data.checklist.find((v: { label: string }) => v.label === "服务可用性").source);
  assert.equal(data.checklist.find((v: { label: string }) => v.label === "数据退出").source, undefined);
  assert.deepEqual(contractDetail(contract.id), before);
  assert.equal((await analyze(request("POST", { versionId: "cr1-v1.2" }), ctx)).status, 404);
  assert.equal((await analyze(request("POST", {}), ctx)).status, 400);
});

test("analysis distinguishes business days, exact decimal installments, empty evidence and category scopes", async () => {
  const { analyzeContract } = await import("../src/lib/domain/analysis");
  const { contractDetail } = await import("../src/lib/domain/contracts");
  const { contract, version } = contractDetail("cr2");
  const body = "合同总价为0.30元。首付款0.10元。尾款0.20元。付款期限3个工作日。付款期限5天。";
  const result = analyzeContract(contract, { ...version, clauses: [{ ...version.clauses[0], body }] });
  assert.deepEqual(result.conflicts, []);
  assert.equal(result.fields.find(f => f.label === "续约")?.value, "未识别");
  assert.ok(result.checklist.some(c => c.label === "转委托"));
  assert.ok(!result.checklist.some(c => c.label === "质保"));
});

test("semantic analysis requires explicit opt-in, validates quotations twice and never mutates a contract", async t => {
  const { POST } = await import("../src/app/api/contracts/[id]/analysis/route");
  const { contractDetail } = await import("../src/lib/domain/contracts");
  const before = contractDetail("cr2");
  const [a, b] = before.version.clauses;
  process.env.DEEPSEEK_API_KEY = "stub";
  t.after(() => { delete process.env.DEEPSEEK_API_KEY; });
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    calls++;
    const sources = [a, b].map(c => ({ clauseUid: c.clauseUid, originalExcerpt: calls === 2 ? c.body : "伪造引文" }));
    const content = JSON.stringify({ fields: [], topics: [], conflicts: [{ label: "处理范围", value: "核对两处处理约定", sources }] });
    return Response.json({ choices: [{ message: { content } }] });
  });
  const call = (semantic: boolean) => POST(request("POST", { versionId: before.version.id, semantic }), context("cr2"));
  assert.equal((await call(false)).status, 200);
  assert.equal(calls, 0);
  const data = await (await call(true)).json();
  assert.equal(calls, 2);
  assert.equal(data.enhanced, true);
  assert.ok(data.conflicts.at(-1).label.includes("AI 提示"));
  assert.equal((await call(true)).status, 502);
  assert.equal(calls, 4);
  assert.deepEqual(contractDetail("cr2"), before);
});

test("rich Word blocks retain paragraph alignment, entities, marks and nested list order", async () => {
  const { richBlocks, richBody } = await import("../src/lib/documents/rich-blocks");
  const input = '<p style="text-align: center"><strong>A &amp; B</strong><br><em><u>C</u></em></p><ol><li><p>一</p><ul><li><p>子项</p></li></ul></li><li><p>二</p></li></ol>';
  const blocks = richBlocks(input);
  assert.equal(richBody(input), "A & B\nC\n一\n子项\n二");
  assert.equal(blocks[0].alignment, "center");
  assert.equal(blocks[0].spans[2].italics, true);
  assert.equal(blocks[0].spans[2].underline, true);
  assert.deepEqual(blocks.map(b => b.prefix), ["", "1. ", "• ", "2. "]);
});

test("party names, percentage schedules and reversed dates are checked independently", async () => {
  const { analyzeContract } = await import("../src/lib/domain/analysis");
  const { contractDetail } = await import("../src/lib/domain/contracts");
  const { contract, version } = contractDetail("cr3");
  const samples = ["甲方（采购方）：甲公司。首付款为合同总价的45.50%。", "甲方：乙公司。尾款60%。自2027年3月1日至2027年2月1日。"];
  const result = analyzeContract(contract, { ...version, clauses: samples.map((body, i) => ({ ...version.clauses[i], body })) });
  assert.equal(result.conflicts.length, 3);
  assert.ok(result.conflicts.some(c => c.value.includes("105.5%")));
  assert.ok(result.conflicts.some(c => c.label.includes("日期倒置")));
  assert.deepEqual(result.fields[0].sources.map(s => s.clauseUid), version.clauses.slice(0, 2).map(c => c.clauseUid));
});

test("zero findings never substitute for current-version review under the contract stance", async () => {
  const { POST: create } = await import("../src/app/api/contracts/route");
  const { POST: review } = await import("../src/app/api/contracts/[id]/review/route");
  const { POST: finalize } = await import("../src/app/api/contracts/[id]/finalize/route");
  const { POST: revise } = await import("../src/app/api/contracts/[id]/revise/route");
  const { contractDetail } = await import("../src/lib/domain/contracts");
  const { contract, version } = await (await create(request("POST", {
    title: "空风险样本", text: "第一条 通知\n双方书面确认。", category: "saas", stance: "甲方",
  }))).json();
  const ctx = context(contract.id);
  const lock = (baseVersionId: string) => finalize(request("POST", { action: "confirm_lock", baseVersionId }), ctx);
  assert.equal((await lock(version.id)).status, 422);
  assert.equal((await review(request("POST", { stance: "乙方" }), ctx)).status, 200);
  assert.equal((await lock(version.id)).status, 422);
  assert.equal((await review(request("POST", {}), ctx)).status, 200);
  const changes = [{ clauseUid: version.clauses[0].clauseUid, body: "双方通过邮件确认。" }];
  assert.equal((await revise(request("POST", { baseVersionId: version.id, changes }), ctx)).status, 200);
  const current = contractDetail(contract.id);
  assert.equal(current.findings.length, 0);
  assert.equal((await lock(version.id)).status, 409);
  assert.equal((await lock(current.version.id)).status, 422);
  assert.equal((await review(request("POST", {}), ctx)).status, 200);
  assert.equal((await lock(current.version.id)).status, 200);
});

test("private records, grants, invitation replay, roles and session revocation", async () => {
  const auth = await import("../src/app/api/auth/route");
  const account = await import("../src/app/api/account/route");
  const bootstrap = await import("../src/app/api/bootstrap/route");
  const contracts = await import("../src/app/api/contracts/[id]/route");
  const finalize = await import("../src/app/api/contracts/[id]/finalize/route");
  const chat = await import("../src/app/api/conversations/route");
  const kb = await import("../src/app/api/kb/route");
  const admin = cookie;
  cookie = "";
  assert.equal((await bootstrap.GET(request("GET"))).status, 401);
  cookie = admin;
  const original = await (await bootstrap.GET(request("GET"))).json();
  const command = (payload: object) => account.POST(request("POST", payload));
  const { code } = await (await command({ action: "invite", role: "staff" })).json();
  const register = (login: string) => auth.POST(request("POST", {
    action: "join", login, name: "成员", password: "temporary-test", code
  }, undefined, { cookie: "" }));
  const joined = await register("employee");
  assert.equal(joined.status, 200);
  assert.equal((await register("replay")).status, 403);
  const staff = joined.headers.get("set-cookie")!.split(";")[0];
  cookie = staff;
  const member = await (await bootstrap.GET(request("GET"))).json();
  assert.deepEqual([member.contracts, member.conversations, member.savedTurns], [[], [], []]);
  assert.deepEqual(member.kbs.map((k: { id: string }) => k.id), ["kb2", "kb4"]);
  assert.equal((await command({ action: "invite", role: "admin" })).status, 403);
  assert.equal((await kb.POST(request("POST", {}, undefined, { "x-echoai-admin-mode": "true" }))).status, 403);
  const detail = () => contracts.GET(request("GET"), context("cr1"));
  assert.equal((await detail()).status, 404);
  assert.equal((await chat.POST(request("POST", { contractId: "cr1" }))).status, 404);
  const { uid } = await (await auth.GET(request("GET"))).json();
  cookie = admin;
  const grant = (allow: boolean) => command({ action: "grant", id: uid, contract: "cr1", allow });
  assert.equal((await grant(true)).status, 200);
  cookie = staff;
  assert.equal((await detail()).status, 200);
  assert.equal((await finalize.POST(request("POST", { action: "confirm_lock" }), context("cr1"))).status, 403);
  assert.equal((await chat.POST(request("POST", { contractId: "cr1" }))).status, 201);
  cookie = admin;
  assert.equal((await (await bootstrap.GET(request("GET"))).json()).conversations.length, original.conversations.length);
  assert.equal((await grant(false)).status, 200);
  cookie = staff;
  assert.equal((await detail()).status, 404);
  cookie = admin;
  assert.equal((await command({ action: "reset", id: uid, password: "changed-test" })).status, 200);
  cookie = staff;
  assert.equal((await bootstrap.GET(request("GET"))).status, 401);
  const login = await auth.POST(request("POST", { action: "login", login: "employee", password: "changed-test", remember: true }));
  assert.match(login.headers.get("set-cookie")!, /Max-Age=604800/);
  cookie = login.headers.get("set-cookie")!.split(";")[0];
  await auth.POST(request("POST", { action: "logout" }));
  assert.equal((await bootstrap.GET(request("GET"))).status, 401);
});

test("demo workspaces are independent and offline even when a model is configured", async t => {
  const auth = await import("../src/app/api/auth/route");
  const bootstrap = await import("../src/app/api/bootstrap/route");
  const prefs = await import("../src/app/api/preferences/route");
  const demo = async () => (await auth.POST(request("POST", { action: "demo" }, undefined, { cookie: "" })))
    .headers.get("set-cookie")!.split(";")[0];
  process.env.DEEPSEEK_API_KEY = "test-only";
  t.after(() => { delete process.env.DEEPSEEK_API_KEY; });
  const first = await demo();
  cookie = first;
  await prefs.PATCH(request("PATCH", { name: "临时访客" }));
  cookie = await demo();
  const data = await (await bootstrap.GET(request("GET"))).json();
  assert.equal(data.engineMode, "offline_demo");
  assert.notEqual(data.preferences.name, "临时访客");
  cookie = first;
  assert.equal((await (await bootstrap.GET(request("GET"))).json()).preferences.name, "临时访客");
});

test("P0 governance: legal maintains KB/Playbook, staff RAG is filtered by visibleRoles, viewer is read-only, and high-risk ignoreReason is audited", async () => {
  const auth = await import("../src/app/api/auth/route");
  const account = await import("../src/app/api/account/route");
  const bootstrap = await import("../src/app/api/bootstrap/route");
  const kb = await import("../src/app/api/kb/route");
  const kbItem = await import("../src/app/api/kb/[id]/route");
  const kbQa = await import("../src/app/api/kb/qa/route");
  const kbQaItem = await import("../src/app/api/kb/qa/[id]/route");
  const hitTest = await import("../src/app/api/kb/hit-test/route");
  const playbook = await import("../src/app/api/playbook/route");
  const playbookItem = await import("../src/app/api/playbook/[id]/route");
  const contractRoute = await import("../src/app/api/contracts/[id]/route");
  const reviseRoute = await import("../src/app/api/contracts/[id]/revise/route");
  const reviewRoute = await import("../src/app/api/contracts/[id]/review/route");
  const findingRoute = await import("../src/app/api/contracts/[id]/findings/[findingId]/route");
  const finalizeRoute = await import("../src/app/api/contracts/[id]/finalize/route");
  const exportRoute = await import("../src/app/api/contracts/[id]/export/route");
  const analysisRoute = await import("../src/app/api/contracts/[id]/analysis/route");
  const convRoute = await import("../src/app/api/conversations/route");
  const msgRoute = await import("../src/app/api/conversations/[id]/messages/route");
  const { getDb } = await import("../src/lib/db/client");

  const adminCookie = cookie;
  const maintainHeaders = { "x-echoai-admin-mode": "true" };

  // Create a legal user and a staff user
  const inviteAndJoin = async (role: "legal" | "staff", login: string, name: string) => {
    cookie = adminCookie;
    const { code } = await (await account.POST(request("POST", { action: "invite", role }))).json();
    const joined = await auth.POST(request("POST", { action: "join", login, name, password: "p0-test-password", code }, undefined, { cookie: "" }));
    assert.equal(joined.status, 200);
    const userCookie = joined.headers.get("set-cookie")!.split(";")[0];
    cookie = userCookie;
    const { uid } = await (await auth.GET(request("GET"))).json();
    return { cookie: userCookie, uid: String(uid) };
  };

  const legal = await inviteAndJoin("legal", "legal_user", "法务甲");
  const staff = await inviteAndJoin("staff", "staff_user", "员工乙");

  // 1. Legal maintains KB & Playbook in maintenance view, but cannot manage enterprise accounts
  cookie = legal.cookie;
  assert.equal((await account.POST(request("POST", { action: "invite", role: "staff" }))).status, 403);
  const secretDoc = { kbId: "kb3", title: "内部数据跨境加密红线", content: "星云密匙仅限内部法务在数据出境评估中使用。" };
  const publicDoc = { kbId: "kb2", title: "通用采购模板说明", content: "晴空验收单适用于标准采购合同交付验收。" };
  assert.equal((await kb.POST(request("POST", secretDoc))).status, 403);
  const createdSecret = await kb.POST(request("POST", secretDoc, undefined, maintainHeaders));
  assert.equal(createdSecret.status, 201);
  const secretDocId = (await createdSecret.json()).document.id;
  const createdPublic = await kb.POST(request("POST", publicDoc, undefined, maintainHeaders));
  assert.equal(createdPublic.status, 201);
  const publicDocId = (await createdPublic.json()).document.id;

  const createdQa = await kbQa.POST(request("POST", {
    kbId: "kb3", category: "dpa", question: "星云密匙如何审批？", answer: "星云密匙需法务总监书面批准。", status: "approved",
  }, undefined, maintainHeaders));
  assert.equal(createdQa.status, 201);
  const qaId = (await createdQa.json()).qaEntry.id;
  assert.equal((await kbQaItem.PATCH(request("PATCH", { status: "approved" }, undefined, maintainHeaders), context(qaId))).status, 200);
  assert.equal((await hitTest.POST(request("POST", { query: "星云密匙" }, undefined, maintainHeaders))).status, 200);

  const createdRule = await playbook.POST(request("POST", {
    kbId: "kb3", category: "dpa", stance: "甲方", dimension: "星云密匙条款", riskLevel: "high",
    standardPosition: "必须加密", fallbackPosition: "书面例外", hardStop: "禁止明文",
    triggerKeywords: ["星云密匙"], recommendedClause: "应采用加密传输。",
  }, undefined, maintainHeaders));
  assert.equal(createdRule.status, 201);
  const ruleId = (await createdRule.json()).rule.id;
  assert.equal((await playbookItem.DELETE(request("DELETE", undefined, undefined, maintainHeaders), context(ruleId))).status, 204);

  // Warm retrieval queryCache as admin/legal first
  const legalSearch = await (await kb.GET(request("GET", undefined, "http://localhost/api/kb?q=" + encodeURIComponent("星云密匙")))).json();
  assert.ok(legalSearch.chunks.some((c: { id: string }) => c.id.startsWith(secretDocId) || c.id === qaId));

  // 2. Staff sees only staff-visible KBs, and RAG search / chat tool / QA submit are filtered
  cookie = staff.cookie;
  const staffBoot = await (await bootstrap.GET(request("GET"))).json();
  assert.deepEqual(staffBoot.kbs.map((k: { id: string }) => k.id), ["kb2", "kb4"]);
  assert.ok(staffBoot.playbookRules.every((r: { kbId: string }) => r.kbId === "kb2" || r.kbId === "kb4"));
  const staffPlaybook = await (await playbook.GET(request("GET"))).json();
  assert.ok(staffPlaybook.playbookRules.every((r: { kbId: string }) => r.kbId === "kb2" || r.kbId === "kb4"));
  assert.equal(staffPlaybook.playbookRules.length, staffBoot.playbookRules.length);
  assert.ok(!staffBoot.qaEntries.some((q: { id: string }) => q.id === qaId));
  const staffKbSearchSecret = await (await kb.GET(request("GET", undefined, "http://localhost/api/kb?q=" + encodeURIComponent("星云密匙")))).json();
  assert.equal(staffKbSearchSecret.chunks.length, 0);
  const staffKbSearchPublic = await (await kb.GET(request("GET", undefined, "http://localhost/api/kb?q=" + encodeURIComponent("晴空验收单")))).json();
  assert.ok(staffKbSearchPublic.chunks.some((c: { id: string }) => c.id.startsWith(publicDocId)));
  assert.equal((await kbQa.POST(request("POST", { kbId: "kb3", question: "越权提问", answer: "越权回答" }))).status, 403);

  const staffConv = await (await convRoute.POST(request("POST", { title: "员工咨询", contractId: null }))).json();
  const staffChatSecret = await (await msgRoute.POST(request("POST", { content: "请问星云密匙如何审批？" }), context(staffConv.conversation.id))).json();
  assert.ok(!staffChatSecret.message.citations.some((c: { id: string }) => c.id.startsWith(secretDocId) || c.id === qaId));
  const staffChatUnique = await (await msgRoute.POST(request("POST", { content: "星云密匙" }), context(staffConv.conversation.id))).json();
  assert.equal(staffChatUnique.message.citations.length, 0);

  // Legal opens kb3 to staff -> staff immediately sees kb3 in bootstrap and search
  cookie = legal.cookie;
  assert.equal((await kb.PATCH(request("PATCH", { kbId: "kb3", visibleRoles: ["admin", "legal", "staff"] }, undefined, maintainHeaders))).status, 200);
  cookie = staff.cookie;
  const staffSearchAfterOpen = await (await kb.GET(request("GET", undefined, "http://localhost/api/kb?q=" + encodeURIComponent("星云密匙")))).json();
  assert.ok(staffSearchAfterOpen.chunks.length > 0);

  // Restore kb3 visibility and clean up doc/qa
  cookie = legal.cookie;
  assert.equal((await kb.PATCH(request("PATCH", { kbId: "kb3", visibleRoles: ["admin", "legal"] }, undefined, maintainHeaders))).status, 200);
  assert.equal((await kbItem.DELETE(request("DELETE", undefined, undefined, maintainHeaders), context(secretDocId))).status, 204);
  assert.equal((await kbQaItem.DELETE(request("DELETE", undefined, undefined, maintainHeaders), context(qaId))).status, 200);

  // 3. Three-tier contract collaborator permissions: viewer -> editor -> none
  cookie = adminCookie;
  assert.equal((await account.POST(request("POST", { action: "grant", id: legal.uid, contract: "cr1", level: "viewer" }))).status, 200);
  const acctData = await (await account.GET(request("GET"))).json();
  assert.ok(acctData.grants.some((g: { uid: string; contract: string; level: string }) => g.uid === legal.uid && g.contract === "cr1" && g.level === "viewer"));

  cookie = legal.cookie;
  const viewerDetail = await contractRoute.GET(request("GET"), context("cr1"));
  assert.equal(viewerDetail.status, 200);
  const cr1Data = await viewerDetail.json();
  const highFinding = cr1Data.findings.find((f: { riskLevel: string; status: string }) => f.riskLevel === "high" && f.status === "pending");
  assert.ok(highFinding);
  assert.equal((await exportRoute.GET(request("GET", undefined, "http://localhost/api?format=docx-clean"), context("cr1"))).status, 200);
  assert.equal((await analysisRoute.POST(request("POST", { versionId: cr1Data.version.id }), context("cr1"))).status, 200);

  // Viewer is blocked on all mutating / review / finalize / delete / AI-mutate chat operations
  assert.equal((await reviseRoute.POST(request("POST", { baseVersionId: cr1Data.version.id, changes: [{ clauseUid: "c1", body: "越权修改" }] }), context("cr1"))).status, 403);
  assert.equal((await reviseRoute.POST(request("POST", { baseVersionId: cr1Data.version.id, instruction: "修改第一条" }), context("cr1"))).status, 403);
  assert.equal((await findingRoute.PATCH(request("PATCH", { status: "ignored", ignoreReason: "只读尝试" }), { params: Promise.resolve({ id: "cr1", findingId: highFinding.id }) })).status, 403);
  assert.equal((await reviewRoute.POST(request("POST", {}), context("cr1"))).status, 403);
  assert.equal((await finalizeRoute.POST(request("POST", { action: "save_draft" }), context("cr1"))).status, 403);
  assert.equal((await finalizeRoute.POST(request("POST", { action: "confirm_lock" }), context("cr1"))).status, 403);
  assert.equal((await contractRoute.DELETE(request("DELETE"), context("cr1"))).status, 403);

  const viewerConv = await (await convRoute.POST(request("POST", { title: "只读会话", contractId: "cr1" }))).json();
  assert.equal((await msgRoute.POST(request("POST", { content: "SLA 是什么？" }), context(viewerConv.conversation.id))).status, 200);
  assert.equal((await msgRoute.POST(request("POST", { content: "请帮我按 Playbook 红线审查这份合同" }), context(viewerConv.conversation.id))).status, 403);
  assert.equal((await msgRoute.POST(request("POST", { content: "请修改第十三条：将「特快专递」改为「挂号信」", baseVersionId: cr1Data.version.id }), context(viewerConv.conversation.id))).status, 403);

  // Upgrade legal to editor: can edit, review, ignore high risk (with mandatory reason), and finalize, but still cannot delete or grant
  cookie = adminCookie;
  assert.equal((await account.POST(request("POST", { action: "grant", id: legal.uid, contract: "cr1", level: "editor" }))).status, 200);

  cookie = legal.cookie;
  assert.equal((await contractRoute.DELETE(request("DELETE"), context("cr1"))).status, 403);
  assert.equal((await account.POST(request("POST", { action: "grant", id: staff.uid, contract: "cr1", level: "viewer" }))).status, 403);

  // 4. High-risk ignore reason enforcement + audit trail
  const findingCtx = { params: Promise.resolve({ id: "cr1", findingId: highFinding.id }) };
  assert.equal((await findingRoute.PATCH(request("PATCH", { status: "ignored" }), findingCtx)).status, 422);
  assert.equal((await findingRoute.PATCH(request("PATCH", { status: "ignored", ignoreReason: "   " }), findingCtx)).status, 422);
  const ignoredRes = await findingRoute.PATCH(request("PATCH", { status: "ignored", ignoreReason: "经商务与法务联合审批特批" }), findingCtx);
  assert.equal(ignoredRes.status, 200);
  const ignoredPayload = await ignoredRes.json();
  assert.equal(ignoredPayload.finding.ignoreReason, "经商务与法务联合审批特批");

  const auditRow = getDb().prepare("SELECT action, data FROM audit_events WHERE contract_id = ? AND action = 'finding_ignored' ORDER BY rowid DESC LIMIT 1").get("cr1") as { action: string; data: string };
  assert.ok(auditRow);
  const auditEvent = JSON.parse(auditRow.data);
  assert.match(auditEvent.detail, /经商务与法务联合审批特批/);
  assert.equal(JSON.parse(auditEvent.payloadJson).ignoreReason, "经商务与法务联合审批特批");

  // Editor (legal) can now lock the contract
  assert.equal((await finalizeRoute.POST(request("POST", { action: "confirm_lock" }), context("cr1"))).status, 200);

  // Revoke access -> 404
  cookie = adminCookie;
  assert.equal((await account.POST(request("POST", { action: "grant", id: legal.uid, contract: "cr1", level: "none" }))).status, 200);
  cookie = legal.cookie;
  assert.equal((await contractRoute.GET(request("GET"), context("cr1"))).status, 404);
});

test("legacy SQLite workspaces auto-migrate access_rights.access_level and kb_libraries.visible_roles", async () => {
  const { DatabaseSync } = await import("node:sqlite");
  const { mkdtempSync, rmSync } = await import("node:fs");
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  const { openWorkspace } = await import("../src/lib/db/client");

  const dir = mkdtempSync(join(tmpdir(), "echoai-p0-migrate-"));
  const dbPath = join(dir, "legacy.db");
  try {
    const legacy = new DatabaseSync(dbPath);
    legacy.exec(`
      CREATE TABLE kb_libraries(id TEXT PRIMARY KEY, name TEXT NOT NULL);
      INSERT INTO kb_libraries VALUES ('kb1', '劳动合同与竞业限制'), ('kb2', '合同审查模板库');
      CREATE TABLE contracts(id TEXT PRIMARY KEY, current_version_id TEXT NOT NULL, confirmed_version_id TEXT NOT NULL, data TEXT NOT NULL);
      CREATE TABLE accounts(uid TEXT PRIMARY KEY, login TEXT UNIQUE NOT NULL, password TEXT NOT NULL, role TEXT NOT NULL, profile TEXT NOT NULL, disabled INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE access_rights(contract TEXT, uid TEXT, owner INTEGER NOT NULL, PRIMARY KEY(contract, uid));
      INSERT INTO accounts VALUES ('u1', 'a', 'h', 'admin', '{}', 0), ('u2', 'b', 'h', 'staff', '{}', 0);
      INSERT INTO contracts VALUES ('c1', 'v1', 'v1', '{}');
      INSERT INTO access_rights VALUES ('c1', 'u1', 1), ('c1', 'u2', 0);
      CREATE TABLE user_preferences(id INTEGER PRIMARY KEY CHECK(id = 1), data TEXT NOT NULL);
      INSERT INTO user_preferences VALUES (1, '{"name":"Legacy"}');
    `);
    legacy.close();

    const migrated = openWorkspace(dbPath);
    try {
      const levels = (migrated.prepare("SELECT uid, access_level FROM access_rights ORDER BY uid").all() as Array<{ uid: string; access_level: string }>)
        .map(row => ({ uid: row.uid, access_level: row.access_level }));
      assert.deepEqual(levels, [
        { uid: "u1", access_level: "owner" },
        { uid: "u2", access_level: "editor" },
      ]);
      const libs = migrated.prepare("SELECT id, visible_roles FROM kb_libraries ORDER BY id").all() as Array<{ id: string; visible_roles: string }>;
      assert.deepEqual(JSON.parse(libs[0].visible_roles), ["admin", "legal"]);
      assert.deepEqual(JSON.parse(libs[1].visible_roles), ["admin", "legal", "staff"]);
      const { parseVisibleRoles } = await import("../src/lib/knowledge/libraries");
      assert.deepEqual(parseVisibleRoles("bad-json", "kb2"), ["admin", "legal"]);
      assert.deepEqual(parseVisibleRoles("{}", "kb2"), ["admin", "legal"]);
      assert.deepEqual(parseVisibleRoles(JSON.stringify([["staff"]]), "kb2"), ["admin", "legal"]);
    } finally {
      migrated.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("Word review groups replacements, preserves runs and applies only selected edits", async () => {
  const { Document, Packer, Paragraph, TextRun } = await import("docx");
  const { default: JSZip } = await import("jszip");
  const { extractRawText } = await import("mammoth");
  const { POST: upload } = await import("../src/app/api/contracts/route");
  const { POST: review } = await import("../src/app/api/contracts/[id]/review/route");
  const { GET, PATCH } = await import("../src/app/api/contracts/[id]/findings/[findingId]/route");
  const { GET: download } = await import("../src/app/api/contracts/[id]/document/route");
  const bytes = await Packer.toBuffer(new Document({ sections: [{ children: [
    new Paragraph("第一条 争议解决"),
    new Paragraph({ children: [new TextRun({ text: "向乙方住所地法院起诉。", bold: true })] }),
    new Paragraph("由乙方所在地法院管辖。"),
  ] }] }));
  const form = new FormData();
  form.set("category", "saas");
  form.set("stance", "甲方");
  form.set("file", new File([new Uint8Array(bytes)], "服务协议.docx"));
  const uploaded = await upload(new Request("http://localhost/api/contracts", { method: "POST", headers: { cookie }, body: form }));
  assert.equal(uploaded.status, 201);
  const { contract, version } = await uploaded.json();
  const id = contract.id;
  const data = await (await review(request("POST", {}), context(id))).json();
  const finding = data.findings.find((f: { ruleId: string }) => f.ruleId === "SAAS-JUR-A");
  assert.ok(finding);
  const ctx = { params: Promise.resolve({ id, findingId: finding.id }) };
  const get = (v: string) => request("GET", undefined, "http://localhost/api?versionId=" + v);
  const markup = await GET(get(version.id), ctx);
  assert.equal(markup.status, 200);
  const xml = async (buffer: ArrayBuffer) => (await JSZip.loadAsync(buffer)).file("word/document.xml")!.async("string");
  const preview = await xml(await markup.arrayBuffer());
  assert.equal(preview.match(/<w:ins /g)?.length, 2);
  assert.equal(preview.match(/<w:del /g)?.length, 2);
  const decide = (choices: string) => PATCH(request("PATCH", { choices, expectedSuggestion: finding.suggestion,
    status: "accepted", applySuggestion: true, baseVersionId: version.id }), ctx);
  assert.equal((await decide("a")).status, 422);
  const response = await decide("ar");
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.findings.find((f: { ruleId: string }) => f.ruleId === finding.ruleId).status, "pending");
  assert.equal((await decide("aa")).status, 409);
  const saved = await (await download(get(result.version.id), context(id))).arrayBuffer();
  const text = (await extractRawText({ buffer: Buffer.from(saved) })).value;
  assert.match(text, /向甲方住所地法院起诉。/);
  assert.match(text, /由乙方所在地法院管辖。/);
  assert.match(await xml(saved), /<w:b\s*\/>/);
  assert.doesNotMatch(await xml(saved), /<w:(ins|del) /);
});

test("Word review resolves repeated identical headings and joins only the selected paragraphs", async () => {
  const { Document, Packer, Paragraph, TextRun } = await import("docx");
  const { extractRawText } = await import("mammoth");
  const { reviewDocx } = await import("../src/lib/documents/review-docx");
  const { parseClauses } = await import("../src/lib/documents/parser");
  const lines = ["第一条 服务", "原有", "中间", "尾部", "第一条 服务", "原有", "中间", "尾部"];
  const bytes = await Packer.toBuffer(new Document({ sections: [{ children: lines.map(text =>
    new Paragraph({ children: [new TextRun({ text, bold: text === "尾部" })] })) }] }));
  const read = async (buffer: Buffer) => (await extractRawText({ buffer })).value.trim();
  const clauses = parseClauses(await read(bytes));
  const anchor = { clauses, clauseUid: clauses[1].clauseUid };
  const render = (after: string, choices: string) => reviewDocx(bytes, clauses[1].body, after, choices, true, anchor);
  assert.equal(await read(await render("改后尾部", "r")), lines.join("\n\n"));
  assert.equal(await read(await render("改后尾部", "a")), [...lines.slice(0, 5), "改后尾部"].join("\n\n"));
  assert.equal(await read(await render("原有中间尾部", "ar")), [...lines.slice(0, 5), "原有中间", "尾部"].join("\n\n"));
  const split = await render("原有\n\n中间\n\n尾部\n\n新增一段\n\n再加一段", "a");
  assert.equal(await read(split), [...lines, "新增一段", "再加一段"].join("\n\n"));
  await assert.rejects(reviewDocx(bytes, clauses[1].body, "改后尾部", "a", true,
    { clauses: [clauses[1]], clauseUid: clauses[1].clauseUid }), /位置不一致/);
});

test("Word review removes soft breaks across runs without leaving paragraph markers", async () => {
  const { Document, Packer, Paragraph, TextRun } = await import("docx");
  const { default: JSZip } = await import("jszip");
  const { reviewDocx } = await import("../src/lib/documents/review-docx");
  const bytes = await Packer.toBuffer(new Document({ sections: [{ children: [
    new Paragraph({ children: [new TextRun("前文"), new TextRun({ text: "后文", break: 1, bold: true })] }),
  ] }] }));
  const render = async (choice: string) => {
    const zip = await JSZip.loadAsync(await reviewDocx(bytes, "前文\n后文", "前文后文", choice));
    return zip.file("word/document.xml")!.async("string");
  };
  assert.match(await render("p"), /<w:delText[^>]*>¶/);
  assert.match(await render("r"), /<w:br/);
  const accepted = await render("a");
  assert.doesNotMatch(accepted, /<w:br|¶/);
  assert.match(accepted, /<w:b\s*\/>.*后文/);
});

test("Word review keeps merged cells, table sizing, section geometry and header/footer parts intact", async () => {
  const { Document, Packer, Paragraph, Table, TableCell, TableRow, PageOrientation, Header, Footer, WidthType } = await import("docx");
  const { default: JSZip } = await import("jszip");
  const { extractRawText } = await import("mammoth");
  const { renderWordReview } = await import("../src/lib/documents/review-docx");
  const p = (text: string) => new Paragraph(text);
  const table = new Table({ columnWidths: [1900, 2500, 2100], width: { size: 6500, type: WidthType.DXA }, rows: [
    new TableRow({ children: [
      new TableCell({ columnSpan: 2, shading: { fill: "EEF5FF" }, children: [p("旧值")] }),
      new TableCell({ children: [p("原价")] }),
    ] }),
    new TableRow({ children: ["备注", "说明", "另计"].map(value => new TableCell({ children: [p(value)] })) }),
  ] });
  const source = await Packer.toBuffer(new Document({ sections: [
    { headers: { default: new Header({ children: [p("合同页眉")] }) },
      properties: { page: { margin: { left: 1220, top: 900 } } }, children: [p("前言"), table, p("条文")] },
    { footers: { default: new Footer({ children: [p("合同页脚")] }) },
      properties: { page: { size: { orientation: PageOrientation.LANDSCAPE }, margin: { right: 1510 } } },
      children: [p("末尾")] },
  ] }));
  const read = async (buffer: Buffer) => (await extractRawText({ buffer })).value.trim();
  const body = await read(source);
  const xml = async (buffer: Buffer) => (await JSZip.loadAsync(buffer)).file("word/document.xml")!.async("string");
  const layout = (value: string) => value.match(/<w:(tblPr|tblGrid|tcPr|trPr|sectPr)\b[^>]*>[\s\S]*?<\/w:\1>|<w:(?:tr|tc|tbl)\b[^>]*>/g);
  const original = layout(await xml(source));
  assert.ok(original?.some(tag => tag.includes("gridSpan")));
  assert.equal(original?.filter(tag => tag.startsWith("<w:sectPr")).length, 2);
  const run = (choices: string) => renderWordReview(source, body, "全新内容", choices, true);
  const preview = await run("");
  assert.deepEqual(preview.edits.map(e => e.removed), body.split("\n\n"));
  assert.equal(preview.edits.length, 8);
  assert.equal((await xml(preview.file)).match(/<w:del /g)?.length, 8);
  const rejected = await run("rrrrrrrr");
  assert.equal(await read(rejected.file), body);
  const mixed = await run("arararar");
  assert.equal(await read(mixed.file), ["全新内容", "旧值", "", "备注", "", "另计", "", "末尾"].join("\n\n"));
  assert.equal(mixed.replacement, await read(mixed.file));
  const accepted = await run("all");
  assert.equal(await read(accepted.file), "全新内容");
  const split = await renderWordReview(source, body, body.replace("条文", "条文\n\n新增"), "all", true);
  assert.equal(await read(split.file), body.replace("条文", "条文\n\n新增"));
  const archive = await JSZip.loadAsync(source);
  for (const { file } of [preview, rejected, mixed, accepted, split]) {
    assert.deepEqual(layout(await xml(file)), original);
    const saved = await JSZip.loadAsync(file);
    for (const key of Object.keys(archive.files).filter(k => /word\/(header|footer|_rels\/document)/.test(k))) {
      assert.deepEqual(await saved.file(key)!.async("nodebuffer"), await archive.file(key)!.async("nodebuffer"));
    }
  }
});

test("redline export retains native revisions, paragraph marks and decisions across multiple findings", async () => {
  const { Document, Packer, Paragraph } = await import("docx");
  const { default: JSZip } = await import("jszip");
  const { exportWordReview } = await import("../src/lib/documents/review-docx");
  const { parseClauses } = await import("../src/lib/documents/parser");
  const lines = ["第一条 付款", "合同原文", "继续履行", "第二条 服务", "原始服务。另有约定。"];
  const source = await Packer.toBuffer(new Document({ sections: [{ children: lines.map(t => new Paragraph(t)) }] }));
  const clauses = parseClauses(lines.join("\n\n"));
  const { GET } = await import("../src/app/api/contracts/[id]/route");
  const fixture = (await (await GET(request("GET"), context("cr1"))).json()).findings[0];
  const proposal = (i: number, id: string, suggestion: string) => ({
    ...fixture, id, clauseUid: clauses[i].clauseUid, suggestion, status: "pending", excerptGrounded: true,
  });
  const proposals = [proposal(0, "join", "合同原文继续履行"), proposal(1, "first", "新增服务。另有约定。"),
    proposal(1, "second", "原始服务。另有要求。")];
  const file = await exportWordReview(source, true, clauses, proposals);
  const xml = (await JSZip.loadAsync(file)).file("word/document.xml")!;
  const text = await xml.async("string");
  assert.match(text, /<w:pPr><w:rPr><w:del /);
  assert.doesNotMatch(text, /¶|→/);
  const ids = [...text.matchAll(/<w:(?:ins|del) w:id="(\d+)"/g)].map(m => m[1]);
  assert.equal(ids.length, 5);
  assert.equal(new Set(ids).size, ids.length);
  const decided = proposals.map(f => ({ ...f, status: "ignored" }));
  assert.deepEqual(await exportWordReview(file, true, clauses, decided), file);
  await assert.rejects(exportWordReview(source, true, clauses, proposals, {
    findingId: "join", expectedSuggestion: "已过期", choices: "a",
  }), /审查建议已变化/);
  await assert.rejects(exportWordReview(source, true, clauses, [...proposals,
    proposal(1, "conflict", "删除服务。另有约定。")]), /相互冲突/);
});
