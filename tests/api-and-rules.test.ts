import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

process.env.ECHOAI_DB_PATH = ":memory:";
delete process.env.DEEPSEEK_API_KEY;

beforeEach(async () => {
  (await import("../src/lib/db")).resetDbForTesting();
});

test("bootstrap exposes the complete offline workbench fixture", async () => {
  const { GET } = await import("../src/app/api/bootstrap/route");
  const response = await GET();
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
  new Request(url, { method, headers: { "Content-Type": "application/json", ...headers }, body: body && JSON.stringify(body) });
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
  const imported = await POST(new Request("http://localhost/api/contracts", { method: "POST", body: form }));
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
  assert.equal((await decide(request("PATCH", { status: "ignored" }), findingCtx)).status, 200);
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
  const baseline = (await (await prefs.GET()).json()).preferences;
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
    const response = await POST(new Request("http://localhost/api/contracts", { method: "POST", body: form }));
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
