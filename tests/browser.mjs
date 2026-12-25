// Run after npm run build. Starts a disposable production instance, never the user's database.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { chromium } from "playwright-core";

const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", "0", "-H", "127.0.0.1"], {
  env: { ...process.env, ECHOAI_DB_PATH: ":memory:", ECHOAI_SETUP_CODE: "browser-only", DEEPSEEK_API_KEY: " " },
  stdio: ["ignore", "pipe", "inherit"], windowsHide: true,
});
let browser;
try {
  let url;
  for await (const chunk of server.stdout.iterator({ destroyOnReturn: false })) {
    url ??= String(chunk).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
    if (String(chunk).includes("Ready")) break;
  }
  assert.ok(url, "生产服务未启动");
  browser = await chromium.launch(process.env.BROWSER_PATH
    ? { executablePath: process.env.BROWSER_PATH }
    : { channel: "msedge" });
  const page = await browser.newPage({ viewport: { width: 1512, height: 960 } });
  page.setDefaultTimeout(15000);
  page.on("pageerror", e => console.error(e.message));
  page.on("response", res => { if (res.status() >= 400 && !res.url().endsWith("/revise")) console.error(res.url(), res.status()); });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  const button = name => page.getByRole("button", { name, exact: true });
  const text = s => page.getByText(s, { exact: true });
  await page.goto(url);
  assert.ok(new URL(page.url()).pathname === "/about", "未登录访问首页应先进入 /about");
  await page.getByRole("link", { name: "进入登录", exact: true }).click();
  await page.getByLabel("企业名称").fill("测试企业");
  await page.getByLabel("初始化码").fill("browser-only");
  await page.getByLabel("姓名", { exact: true }).fill("Olivia");
  await page.getByLabel("邮箱或账号").fill("admin");
  await page.getByLabel("密码", { exact: true }).fill("browser-test-only");
  await button("创建并进入工作台").click();
  await page.getByRole("button", { name: /打开账户与设置/ }).click();
  await button("账号与权限").click();
  await button("生成邀请码").click();
  const invitation = await page.getByText(/一次性邀请码/).innerText();
  const member = await browser.newPage();
  member.setDefaultTimeout(15000);
  await member.goto(url + "/login");
  await member.getByRole("button", { name: "使用邀请码加入" }).click();
  await member.getByLabel("企业邀请码").fill(invitation.trim().split(" ").at(-1));
  await member.getByLabel("姓名", { exact: true }).fill("测试成员");
  await member.getByLabel("邮箱或账号").fill("staff");
  await member.getByLabel("密码", { exact: true }).fill("staff-browser-test");
  await member.getByRole("button", { name: "注册并加入" }).click();
  const profile = member.getByRole("button", { name: /测试成员.*打开账户与设置/ });
  await profile.click();
  member.on("dialog", dialog => dialog.accept());
  await member.getByRole("button", { name: "退出登录" }).click();
  await member.getByLabel("邮箱或账号").fill("staff");
  await member.getByLabel("密码", { exact: true }).fill("staff-browser-test");
  await member.getByRole("button", { name: "登录工作台" }).click();
  await profile.waitFor();
  const privateData = await (await member.request.get(url + "/api/bootstrap")).json();
  assert.deepEqual(privateData.contracts, []);
  assert.deepEqual(privateData.conversations, []);
  await member.close();
  console.log("PASS 首次初始化、邀请码注册、退出、重新登录及成员数据隔离");
  await button("取消").click();
  const guest = await browser.newPage();
  guest.setDefaultTimeout(12000);
  await guest.goto(url + "/login");
  const tabTitle = await guest.title();
  const tabIcon = await guest.locator('link[rel="icon"]').getAttribute("href");
  assert.ok(tabIcon?.startsWith("/icon.svg"));
  assert.ok((await guest.request.get(new URL(tabIcon, url).href)).ok());
  assert.equal(await guest.locator('link[href*="fonts.googleapis.com"]').count(), 0);
  await guest.getByRole("button", { name: "体验 EchoAI" }).click();
  await guest.getByRole("button", { name: "SaaS 协议审查", exact: true }).click();
  const word = guest.getByTestId("word-surface");
  await guest.getByText("整篇编辑 · Ctrl+S 保存", { exact: true }).waitFor();
  const reviewChat = guest.getByPlaceholder(/向 EchoAI 下达修订指令/);
  await reviewChat.fill("请帮我按 Playbook 红线审查这份合同");
  await reviewChat.press("Enter");
  const reviewPanel = guest.getByRole("region", { name: "Word 文档" });
  const reviewButton = name => reviewPanel.getByRole("button", { name, exact: true });
  await guest.getByLabel("选择审查条款").waitFor();
  const jurisdiction = await guest.getByLabel("选择审查条款").locator("option").filter({ hasText: "争议解决" }).first().getAttribute("value");
  await guest.getByLabel("选择审查条款").selectOption(jurisdiction);
  await word.locator(".track-delete-dec").first().waitFor();
  await word.locator(".track-insert-dec").first().waitFor();
  const pendingDownload = guest.waitForEvent("download");
  await reviewButton("导出修订稿").click();
  const { readFile: readDocx } = await import("node:fs/promises");
  const { default: JSZip } = await import("jszip");
  const reviewXml = async event => {
    const bytes = await readDocx(await (await event).path());
    return (await JSZip.loadAsync(bytes)).file("word/document.xml").async("string");
  };
  const pendingXml = await reviewXml(pendingDownload);
  assert.match(pendingXml, /<w:del [^>]*w:author="EchoAI"[^>]*>.*?<w:delText[^>]*>乙</s);
  assert.match(pendingXml, /<w:ins [^>]*w:author="EchoAI"[^>]*>.*?<w:t[^>]*>甲</s);
  await reviewButton("拒绝").click();
  await guest.getByLabel("拒绝高风险修订的理由").waitFor();
  const rejectedDownload = guest.waitForEvent("download");
  await guest.getByRole("button", { name: "导出", exact: true }).click();
  await guest.getByRole("menuitem", { name: /导出修订稿/ }).click();
  const rejectedXml = await reviewXml(rejectedDownload);
  assert.doesNotMatch(rejectedXml, /<w:(ins|del) /);
  assert.match(rejectedXml, /向乙方住所地/);
  assert.ok(await reviewButton("确认拒绝").isDisabled());
  await reviewButton("撤销上一步").click();
  await reviewButton("接受").click();
  await reviewButton("保存修订").click();
  await guest.getByText("已接受修订并保存新版本", { exact: true }).waitFor();
  await guest.reload();
  await guest.getByText("整篇编辑 · Ctrl+S 保存", { exact: true }).waitFor();
  // SuperDoc virtualizes later pages until the viewport approaches them.
  await word.evaluate(el => { el.scrollTop = el.scrollHeight; });
  await guest.waitForFunction(() => document.querySelector('[data-testid="word-surface"]')?.innerText
    .replace(/\s/g, "").includes("向甲方住所地有管辖权"));
  await word.evaluate(el => { el.scrollTop = 0; });
  console.log("PASS 审查自动打开 Word、原文增删标记、高风险理由、撤销及采纳后重开");
  await word.getByText("星辰智联科技有限公司", { exact: true }).first().click();
  await guest.keyboard.press("End");
  await guest.keyboard.type("WordCheck");
  const download = guest.waitForEvent("download");
  await guest.getByRole("button", { name: "下载当前文档" }).click();
  const { default: mammoth } = await import("mammoth");
  assert.match((await mammoth.extractRawText({ path: await (await download).path() })).value, /WordCheck/);
  const wordSaved = guest.waitForResponse(r => r.request().method() === "POST" && r.url().includes("/document?"));
  await guest.keyboard.press("Control+s");
  assert.equal((await wordSaved).status(), 200);
  await guest.getByText("Word 文档已保存", { exact: true }).waitFor();
  await guest.reload();
  await word.getByText(/WordCheck/).first().waitFor();
  console.log("PASS SuperDoc 整篇编辑、表格输入、DOCX 下载、保存及重开");
  await guest.getByRole("tab", { name: "条款编辑" }).click();
  const party = guest.getByRole("textbox", { name: "甲方名称" }).first();
  const heading = guest.locator("h4 [contenteditable]").first();
  const title = guest.getByRole("textbox", { name: "合同标题", exact: true });
  await title.waitFor();
  const before = await (await guest.request.get(url + "/api/contracts/cr1")).json();
  await party.fill("示例甲方");
  await guest.reload();
  await guest.getByText("已恢复本标签页草稿", { exact: true }).waitFor();
  assert.equal(await party.innerText(), "示例甲方");
  await party.press("Control+s");
  await guest.getByText("待复审 · 重新审查", { exact: true }).waitFor();
  await guest.getByRole("tab", { name: "条款编辑" }).click();
  await title.fill("示例合同标题");
  await heading.fill("修改条款标题");
  const saved = guest.waitForResponse("**/revise");
  await guest.getByRole("button", { name: "保存新版本" }).click();
  assert.equal((await saved).status(), 200);
  await guest.reload();
  await guest.getByRole("tab", { name: "条款编辑" }).click();
  assert.equal(await title.innerText(), "示例合同标题");
  assert.equal(await party.innerText(), "示例甲方");
  assert.equal(await heading.innerText(), "修改条款标题");
  const old = await (await guest.request.get(url + "/api/contracts/cr1?versionId=" + before.version.id)).json();
  assert.equal(old.contract.title, before.contract.title);
  assert.deepEqual(old.contract.meta, before.contract.meta);
  console.log("PASS 合同标题、甲方表格、条款标题、草稿与历史快照");
  const { Document, Packer, Paragraph } = await import("docx");
  const lines = ["第一条 可用性", "尽力而为", "不另行承担", "第一条 可用性", "尽力而为", "不另行承担"];
  const buffer = await Packer.toBuffer(new Document({ sections: [{ children: lines.map(line => new Paragraph(line)) }] }));
  const upload = await guest.request.post(url + "/api/contracts", { multipart: {
    file: { name: "重复条款.docx", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", buffer },
    category: "saas", stance: "甲方",
  } });
  assert.equal(upload.status(), 201);
  const { contract: repeated } = await upload.json();
  const endpoint = url + "/api/contracts/" + repeated.id;
  const reviewed = await guest.request.post(endpoint + "/review", { data: {} });
  assert.equal(reviewed.status(), 200);
  const findings = (await reviewed.json()).findings.filter(f => f.ruleId === "SAAS-SLA");
  assert.equal(findings.length, 2);
  await guest.goto(url + "/?view=home&contract=" + repeated.id);
  await reviewPanel.getByRole("button", { name: /AI 修订/ }).click();
  await guest.getByLabel("选择审查条款").selectOption(findings[1].id);
  assert.match(await guest.getByLabel("选择审查条款").locator("option:checked").innerText(), /第 2 处/);
  await word.locator(".track-delete-dec").filter({ hasText: "¶" }).first().waitFor();
  await reviewButton("拒绝").click();
  await reviewButton("确认拒绝").waitFor();
  await reviewButton("撤销上一步").click();
  await reviewButton("接受").click();
  await reviewButton("保存修订").click();
  await guest.getByText("已接受修订并保存新版本", { exact: true }).waitFor();
  await guest.reload();
  await guest.getByText("整篇编辑 · Ctrl+S 保存", { exact: true }).waitFor();
  const updated = (await word.innerText()).replace(/\s/g, "");
  assert.match(updated, /第一条可用性尽力而为不另行承担第一条可用性乙方承诺月度可用性/);
  assert.doesNotMatch(updated, /¶/);
  await reviewPanel.getByRole("button", { name: /AI 修订/ }).click();
  await reviewButton("拒绝").click();
  await reviewButton("确认拒绝").click();
  await guest.getByText("已拒绝修订，保留原文", { exact: true }).waitFor();
  const finalDoc = await guest.request.get(endpoint + "/document");
  assert.equal((await mammoth.extractRawText({ buffer: await finalDoc.body() })).value.trim(),
    [...lines.slice(0, 4), findings[1].suggestion].join("\n\n"));
  console.log("PASS 重复条款按位置审阅、跨段落接受与拒绝、重开并核对 DOCX");
  const { Table, TableRow, TableCell, PageOrientation } = await import("docx");
  const structured = await Packer.toBuffer(new Document({ sections: [
    { children: [new Paragraph("第一条 可用性"), new Table({ rows: [
      new TableRow({ children: ["尽力而为", "不另行承担"].map(t => new TableCell({ children: [new Paragraph(t)] })) }),
    ] }), new Paragraph("免责")] },
    { properties: { page: { size: { orientation: PageOrientation.LANDSCAPE } } }, children: [new Paragraph("无保障")] },
  ] }));
  const structuredUpload = await guest.request.post(url + "/api/contracts", { multipart: {
    file: { name: "跨表跨节.docx", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", buffer: structured },
    category: "saas", stance: "甲方",
  } });
  assert.equal(structuredUpload.status(), 201);
  const layoutId = (await structuredUpload.json()).contract.id;
  const layoutUrl = url + "/api/contracts/" + layoutId;
  const layoutReview = await guest.request.post(layoutUrl + "/review", { data: {} });
  const sla = (await layoutReview.json()).findings.find(f => f.ruleId === "SAAS-SLA");
  assert.ok(sla);
  await guest.goto(url + "/?view=home&contract=" + layoutId);
  await reviewPanel.getByRole("button", { name: /AI 修订/ }).click();
  await guest.getByLabel("选择审查条款").selectOption(sla.id);
  await reviewPanel.getByText(/保留表格和分节布局/).waitFor();
  for (const [index, decision] of ["接受", "拒绝", "接受", "拒绝"].entries()) {
    await reviewPanel.getByText((index + 1) + " / 4", { exact: true }).waitFor();
    await word.locator(".track-delete-dec").first().waitFor();
    if (index === 2) {
      const mixedDownload = guest.waitForEvent("download");
      await reviewButton("导出修订稿").click();
      const xml = await reviewXml(mixedDownload);
      assert.equal(xml.match(/<w:del /g)?.length, 2);
      assert.doesNotMatch(xml, /<w:ins |尽力而为|¶/);
      assert.match(xml, /不另行承担/);
      assert.match(xml, /<w:delText[^>]*>免责</);
      assert.match(xml, /<w:delText[^>]*>无保障</);
      assert.equal(xml.match(/<w:sectPr>/g)?.length, 2);
      assert.ok((await (await guest.request.get(layoutUrl + "/document")).body()).equals(structured));
    }
    await reviewButton(decision).click();
  }
  await reviewButton("保存修订").click();
  await guest.getByText("已保存部分修改，请重新审查", { exact: true }).waitFor();
  await guest.reload();
  await guest.getByText("整篇编辑 · Ctrl+S 保存", { exact: true }).waitFor();
  const layoutText = (await word.innerText()).replace(/\s/g, "");
  assert.match(layoutText, /乙方承诺月度可用性/);
  assert.match(layoutText, /不另行承担/);
  assert.doesNotMatch(layoutText, /免责|尽力而为/);
  const layoutFile = await (await guest.request.get(layoutUrl + "/document")).body();
  const layoutDownload = guest.waitForEvent("download");
  await reviewButton("下载当前文档").click();
  const { readFile } = await import("node:fs/promises");
  assert.ok((await readFile(await (await layoutDownload).path())).equals(layoutFile));
  const raw = (await mammoth.extractRawText({ buffer: layoutFile })).value.trim();
  assert.equal(raw, ["第一条 可用性", sla.suggestion, "不另行承担", "", "无保障"].join("\n\n"));
  assert.equal((await (await guest.request.get(layoutUrl)).json()).version.clauses[0].body,
    raw.slice("第一条 可用性\n\n".length));
  console.log("PASS 跨单元格、表格和分节符逐处接受与拒绝，重开和下载正文一致");
  await guest.getByRole("button", { name: /体验用户.*打开账户与设置/ }).click();
  assert.equal(await guest.title(), tabTitle);
  assert.equal(await guest.locator('link[rel="icon"]').getAttribute("href"), tabIcon);
  guest.on("dialog", dialog => dialog.accept());
  await guest.getByRole("button", { name: "退出登录" }).click();
  await guest.getByRole("button", { name: "登录工作台" }).waitFor();
  await guest.close();
  console.log("PASS 体验登录及退出");
  await button("跨境数据合规").click();
  await page.getByRole("tab", { name: "条款编辑" }).click();
  const editor = page.locator(".tiptap").first();
  await editor.click();
  await page.keyboard.press("Control+End");
  await page.keyboard.insertText("测试");
  await page.keyboard.press("Shift+ArrowLeft");
  await page.keyboard.press("Shift+ArrowLeft");
  const bold = page.getByRole("toolbar", { name: "合同文本格式" }).getByTitle("加粗 (Ctrl+B)");
  await bold.click();
  assert.equal(await bold.getAttribute("aria-pressed"), "true");
  await page.keyboard.press("Control+Home");
  await page.locator('button[title="加粗 (Ctrl+B)"][aria-pressed=false]').first().waitFor();
  await page.reload();
  await text("已恢复本标签页草稿").waitFor();
  assert.equal(await editor.locator("strong").last().innerText(), "测试");
  await page.route("**/revise", route => route.fulfill({ status: 503, json: { error: "模拟保存失败" } }), { times: 1 });
  await text("保存新版本").click();
  await text("模拟保存失败").waitFor();
  assert.match(await editor.innerText(), /测试$/);
  await text("保存新版本").click();
  await text("待复审 · 重新审查").waitFor();
  await page.reload();
  await text("待复审 · 重新审查").waitFor();
  await page.getByRole("tab", { name: "条款编辑" }).click();
  await editor.waitFor();
  assert.ok(await editor.isEditable());
  assert.match(await editor.innerText(), /测试$/);
  await text("结束修订并确认").click();
  assert.ok(await button("确认应用并锁定定稿").isDisabled());
  await button("先执行审查").click();
  await text("下一风险").waitFor();
  await text("待复审 · 重新审查").waitFor({ state: "hidden" });
  await text("下一风险").click();
  await page.locator("aside [role=status]").first().waitFor();
  console.log("PASS 编辑、工具栏、草稿恢复、失败重试、复审门禁、风险导航");
  const split = page.locator(".cv-resizer");
  const rect = await split.boundingBox();
  assert.equal(await page.getByTestId("canvas-zoom-value").innerText(), "100%");
  assert.equal((await page.locator(".echo-canvas-shell").boundingBox()).width, page.viewportSize().width / 2);
  await page.mouse.move(rect.x + 4, 400);
  await page.mouse.down();
  await page.mouse.move(rect.x + 110, 400, { steps: 8 });
  await page.mouse.up();
  assert.ok((await split.boundingBox()).x > rect.x + 60);
  await split.dblclick();
  await button("竞业限制补偿").click();
  await text("竞业补偿怎么约定？").waitFor();
  await page.goBack();
  await text("下一风险").waitFor();
  await button("合同分析").click();
  const drawer = page.getByRole("dialog", { name: "合同分析" });
  await drawer.getByText("合同总额", { exact: true }).waitFor();
  await drawer.getByRole("button", { name: /缺失条款/ }).click();
  await drawer.getByText("转委托 · 未找到").waitFor();
  await drawer.getByRole("button", { name: /条款矛盾/ }).click();
  await drawer.getByText(/未检出明显矛盾/).waitFor();
  await drawer.getByRole("button", { name: /缺失条款/ }).click();
  await drawer.getByRole("button", { name: /数据处理范围与指示/ }).first().click();
  await drawer.waitFor({ state: "hidden" });
  await page.locator(".cr-clause.ai-editing").first().waitFor();
  console.log("PASS 分析摘要、矛盾、缺失清单、证据定位");
  const high = page.getByText("高风险", { exact: true }).first().locator("../../..");
  await high.getByRole("button", { name: "忽略风险" }).click();
  assert.ok(await button("确认忽略").isDisabled());
  await page.getByLabel("忽略高风险的理由").fill("浏览器回归例外审批");
  await button("确认忽略").click();
  await page.getByText(/已忽略.*浏览器回归例外审批/).first().waitFor();
  console.log("PASS 忽略理由必填与处置留痕");
  // Hold the real NDJSON response while navigating to another conversation.
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  await page.route("**/messages", async route => {
    const response = await route.fetch();
    await pending;
    await route.fulfill({ response });
  }, { times: 1 });
  const q = "测试切换会话时如何确认验收期限？";
  const input = page.locator("textarea:visible").last();
  await input.fill(q);
  const sent = page.waitForRequest("**/messages");
  await input.press("Enter");
  await sent;
  await button("竞业限制补偿").click();
  await text("竞业补偿怎么约定？").waitFor();
  assert.equal(await page.locator(".echo-caret").count(), 0);
  const received = page.waitForResponse("**/messages");
  release();
  const response = await received;
  assert.match(response.headers()["content-type"], /ndjson/);
  await response.finished();
  assert.equal(await text(q).count(), 0);
  await button("跨境数据合规").click();
  await text(q).first().waitFor();
  console.log("PASS 流式请求期间切换会话与消息隔离");
  const created = await page.request.post(url + "/api/contracts", { data: {
    title: "分期核对", category: "procurement",
    text: "第一条 总价\n合同总金额100万元。\n第二条 支付\n首付款60万元。\n第三条 结算\n尾款50万元。",
  } });
  assert.equal(created.status(), 201);
  const { contract } = await created.json();
  // A1-A4: multi-viewport layout, narrow fit-to-width zoom (<70%), real geometric edge reachability,
  // Esc focus return, zero version inflation, real backend 409 conflict + latest draft force_overwrite,
  // close-gate cancel draft preservation, browser back guard, and viewer readonly permissions.
  for (const vp of [{ width: 1366, height: 768 }, { width: 1512, height: 960 }, { width: 1920, height: 1080 }]) {
    await page.setViewportSize(vp);
    await page.waitForTimeout(80);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 1, `视口 ${vp.width}x${vp.height} 出现整页横向溢出: ${overflow}px`);
  }
  await page.getByRole("tab", { name: "修订对比" }).click();
  const zoomReadout = page.getByTestId("canvas-zoom-value");
  const fitBtn = page.getByRole("button", { name: "适应宽度", exact: true });
  const minusBtn = page.getByRole("button", { name: "缩小", exact: true });
  const plusBtn = page.getByRole("button", { name: "放大", exact: true });
  // Narrow split (<70% fit zoom): first minus moves downward, first plus moves upward
  await page.setViewportSize({ width: 860, height: 768 });
  await page.waitForFunction(() => document.querySelector(".echo-canvas-shell").getBoundingClientRect().width === innerWidth / 2);
  await page.waitForFunction(() => {
    const width = document.querySelector('[data-testid="canvas-paper-scroll"]').clientWidth;
    return document.querySelector('[data-testid="canvas-zoom-value"]').textContent === Math.min(100, Math.floor(width / 650 * 100)) + "%";
  });
  assert.equal(await fitBtn.getAttribute("aria-pressed"), "true");
  const narrowFit = parseInt((await zoomReadout.innerText()).replace("%", ""), 10);
  assert.ok(narrowFit > 0 && narrowFit < 70, `窄栏适应宽度应 < 70%，实际 ${narrowFit}%`);
  await minusBtn.click();
  const narrowOut = parseInt((await zoomReadout.innerText()).replace("%", ""), 10);
  assert.ok(narrowOut < narrowFit, `窄栏首次缩小不应反向放大: ${narrowFit}% -> ${narrowOut}%`);
  await fitBtn.click();
  await plusBtn.click();
  const narrowIn = parseInt((await zoomReadout.innerText()).replace("%", ""), 10);
  assert.ok(narrowIn > narrowFit, `窄栏首次放大应大于自动比例: ${narrowFit}% -> ${narrowIn}%`);
  // Standard desktop viewport: manual 70% floor disables minus cleanly (no dead clicks), 150% reaches both edges
  await page.setViewportSize({ width: 1366, height: 768 });
  await fitBtn.click();
  await page.waitForTimeout(80);
  const desktopFit = parseInt((await zoomReadout.innerText()).replace("%", ""), 10);
  assert.ok(desktopFit >= 70 && desktopFit <= 100, `桌面适应宽度应在 70-100%，实际 ${desktopFit}%`);
  for (let i = 0; i < 6 && !(await minusBtn.isDisabled()); i++) {
    const before = parseInt((await zoomReadout.innerText()).replace("%", ""), 10);
    await minusBtn.click();
    const after = parseInt((await zoomReadout.innerText()).replace("%", ""), 10);
    assert.ok(after < before, `缩小按钮未禁用时必须实际减小: ${before}% -> ${after}%`);
  }
  assert.equal(await zoomReadout.innerText(), "70%");
  assert.ok(await minusBtn.isDisabled(), "手动 70% 下限时缩小按钮必须禁用");
  for (let i = 0; i < 10 && !(await plusBtn.isDisabled()); i++) {
    await plusBtn.click();
  }
  assert.equal(await zoomReadout.innerText(), "150%");
  const paperScroll = page.getByTestId("canvas-paper-scroll");
  const edgeGeom = await paperScroll.evaluate(el => {
    const pageEl = el.querySelector(".docx-page");
    if (!pageEl) return { ok: false, reason: "no-page" };
    const sr = el.getBoundingClientRect();
    const maxScroll = el.scrollWidth - el.clientWidth;
    el.scrollLeft = 0;
    const leftRect = pageEl.getBoundingClientRect();
    el.scrollLeft = maxScroll;
    const rightRect = pageEl.getBoundingClientRect();
    el.scrollLeft = 0;
    return {
      ok: leftRect.width > sr.width && maxScroll > 20 && leftRect.left >= sr.left - 2 && rightRect.right <= sr.right + 2,
      pageWidth: Math.round(leftRect.width),
      scrollWidth: Math.round(sr.width),
      maxScroll: Math.round(maxScroll),
      leftDelta: Math.round(leftRect.left - sr.left),
      rightDelta: Math.round(rightRect.right - sr.right),
    };
  });
  assert.ok(edgeGeom.ok, `150% 手动放大后纸张左右边缘几何不可达: ${JSON.stringify(edgeGeom)}`);
  await fitBtn.click();
  assert.equal(await fitBtn.getAttribute("aria-pressed"), "true");
  // Preview page label & scroll sync
  const pageSelect = page.getByLabel("切换预览页码");
  assert.match(await pageSelect.locator("option").first().innerText(), /^预览第 1 \/ \d+ 页$/);
  // Display settings Esc focus return & zero version inflation
  const versionSelect = page.getByLabel("切换合同版本");
  const versionCountBefore = await versionSelect.locator("option").count();
  assert.ok(versionCountBefore >= 2, "当前合同应至少有 2 个版本以验证历史只读与切版防丢稿");
  const displayBtn = page.getByRole("button", { name: "显示设置", exact: true });
  await displayBtn.click();
  await page.getByText(/仅影响当前纸张预览/).waitFor();
  await page.getByLabel("预览字号").selectOption("15px");
  await page.keyboard.press("Escape");
  assert.equal(await page.getByRole("dialog", { name: "显示设置" }).count(), 0);
  assert.ok(await displayBtn.evaluate(el => document.activeElement === el), "Esc 关闭显示设置后焦点应返回触发按钮");
  assert.equal(await versionSelect.locator("option").count(), versionCountBefore, "切换显示设置不得新增合同版本");
  // Readonly history snapshot check (unconditional)
  const olderVal = await versionSelect.locator("option").nth(1).getAttribute("value");
  await versionSelect.selectOption(olderVal);
  await page.getByText(/正在查看历史快照/).waitFor();
  assert.ok(await page.getByRole("tab", { name: "条款编辑" }).isDisabled(), "历史版本应禁止进入编辑");
  assert.ok(await page.getByRole("button", { name: "结束修订并确认" }).isDisabled(), "历史版本应禁止定稿");
  await page.getByRole("button", { name: "返回当前修订稿" }).click();
  await page.getByRole("tab", { name: "条款编辑" }).waitFor();
  // Real backend 409 conflict + close-gate cancel preservation + browser back guard + force_overwrite latest draft
  const activeContractId = new URL(page.url()).searchParams.get("contract");
  assert.ok(activeContractId, "URL 应包含当前活动合同 ID");
  const preConflictDetail = await (await page.request.get(url + "/api/contracts/" + activeContractId)).json();
  const targetClause = preConflictDetail.version.clauses[0];
  await page.getByRole("tab", { name: "条款编辑" }).click();
  const editBox = page.locator(".tiptap").first();
  await editBox.click();
  await page.keyboard.press("Control+End");
  await page.keyboard.insertText("冲突初稿");
  await page.getByText("未保存 · 本地草稿已暂存").waitFor();
  // Guard 1: cancel version switch preserves draft
  page.once("dialog", dialog => dialog.dismiss());
  await versionSelect.selectOption(olderVal);
  assert.match(await editBox.innerText(), /冲突初稿$/, "取消切换版本后草稿应完整保留");
  // Guard 2: cancel close-gate modal preserves draft & sessionStorage (H-01)
  await page.getByRole("button", { name: "结束并关闭合同" }).click();
  await page.getByText("确认本地合同修订结果").waitFor();
  await page.getByRole("button", { name: "取消关闭确认" }).click();
  assert.match(await editBox.innerText(), /冲突初稿$/, "取消关闭确认弹窗后草稿应完整保留");
  const draftStillStored = await page.evaluate(
    ([cid, vid]) => Boolean(sessionStorage.getItem("echoai:draft:" + sessionStorage.getItem("echoai.uid") + ":" + cid + ":" + vid)),
    [activeContractId, preConflictDetail.version.id]
  );
  assert.ok(draftStillStored, "取消关闭确认弹窗后 sessionStorage 草稿不得被提前删除");
  // Guard 3: browser back cancel preserves draft (H-02)
  page.once("dialog", dialog => dialog.dismiss());
  await page.goBack();
  assert.match(await editBox.innerText(), /冲突初稿$/, "取消浏览器后退后画布与草稿应完整保留");
  // Real concurrent edit via backend API to trigger genuine 409 (C-01)
  const concurrentRes = await page.request.post(url + "/api/contracts/" + activeContractId + "/revise", {
    data: {
      baseVersionId: preConflictDetail.version.id,
      changes: [{ clauseUid: targetClause.clauseUid, body: targetClause.body + "【他人并发修订】" }],
    },
  });
  assert.equal(concurrentRes.status(), 200);
  const { version: serverNewVersion } = await concurrentRes.json();
  await page.getByRole("button", { name: "保存新版本", exact: true }).click();
  await page.getByText(/条款版本冲突（409）/).waitFor();
  const reloadLatestBtn = page.getByRole("button", { name: new RegExp(`采用服务端最新 \\(${serverNewVersion.versionLabel}\\)`) });
  await reloadLatestBtn.waitFor();
  assert.match(await editBox.innerText(), /冲突初稿$/, "真实 409 冲突后草稿应保留");
  // R2-H-02: conflict reload failure must preserve draft & conflict banner without false success
  await page.route(`**/api/contracts/${activeContractId}*`, route => {
    if (route.request().method() === "GET") {
      return route.fulfill({ status: 503, json: { error: "模拟详情加载失败" } });
    }
    return route.continue();
  }, { times: 1 });
  page.once("dialog", dialog => dialog.accept());
  await reloadLatestBtn.click();
  await page.getByText("合同详情加载失败，请重试").waitFor();
  assert.ok(await reloadLatestBtn.isVisible(), "冲突刷新失败后冲突横幅必须保留以便重试");
  assert.match(await editBox.innerText(), /冲突初稿$/, "冲突刷新失败后本地草稿不得被清空");
  // Edit again after 409 and force_overwrite -> must commit latest draft, not stale snapshot (H-03)
  await editBox.click();
  await page.keyboard.press("Control+End");
  await page.keyboard.insertText("二次修改");
  await page.getByRole("button", { name: "强制应用我的修改", exact: true }).click();
  await page.getByText(/已保存版本|待复审 · 重新审查/).first().waitFor();
  const postConflictDetail = await (await page.request.get(url + "/api/contracts/" + activeContractId)).json();
  assert.match(postConflictDetail.version.clauses[0].body, /冲突初稿二次修改$/, "强制应用必须提交冲突后的最新草稿");
  // R2-H-01 & R3-H-01: save_draft fails closed when storage quota fails, and preserves draft on normal save_draft
  await page.getByRole("tab", { name: "条款编辑" }).click();
  const editAfterSave = page.locator(".tiptap").first();
  await page.evaluate(() => {
    window.__origSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k) {
      if (String(k).startsWith("echoai:draft:")) throw new DOMException("quota", "QuotaExceededError");
      return window.__origSetItem.apply(this, arguments);
    };
  });
  await editAfterSave.click();
  await page.keyboard.press("Control+End");
  await page.keyboard.insertText("存储满测试");
  await page.getByText("未保存 · 本地暂存失败，请勿刷新并尽快保存").waitFor();
  await page.getByRole("button", { name: "结束并关闭合同" }).click();
  await page.getByText("确认本地合同修订结果").waitFor();
  await page.getByRole("button", { name: "暂存草稿", exact: true }).click();
  await page.getByText(/本地暂存失败（浏览器存储不可用或已满）/).waitFor();
  assert.match(await editAfterSave.innerText(), /存储满测试$/, "存储满时点击暂存草稿不得关闭画布或丢失内存正文");
  await page.evaluate(() => {
    if (window.__origSetItem) {
      Storage.prototype.setItem = window.__origSetItem;
      delete window.__origSetItem;
    }
  });
  await editAfterSave.click();
  await page.keyboard.press("Control+End");
  await page.keyboard.insertText("暂存留痕");
  await page.getByText("未保存 · 本地草稿已暂存").waitFor();
  await page.getByRole("button", { name: "结束并关闭合同" }).click();
  await page.getByText("确认本地合同修订结果").waitFor();
  await page.getByRole("button", { name: "暂存草稿", exact: true }).click();
  await page.getByText("已暂存本地草稿").waitFor();
  await page.goto(url + "/?view=home&contract=" + activeContractId);
  await text("已恢复本标签页草稿").waitFor();
  assert.match(await page.locator(".tiptap").first().innerText(), /存储满测试暂存留痕$/, "暂存草稿关闭后重开必须恢复最新未保存正文");
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "放弃", exact: true }).click();
  await page.getByRole("tab", { name: "修订对比" }).waitFor();
  // Viewer readonly browser verification
  const accounts = await (await page.request.get(url + "/api/account")).json();
  const staffUser = accounts.members.find(u => u.login === "staff");
  assert.ok(staffUser, "应存在 staff 测试成员");
  const grantRes = await page.request.post(url + "/api/account", {
    data: { action: "grant", contract: activeContractId, id: staffUser.uid, level: "viewer" },
  });
  assert.equal(grantRes.status(), 200);
  const viewerPage = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  viewerPage.setDefaultTimeout(15000);
  await viewerPage.goto(url + "/login");
  await viewerPage.getByLabel("邮箱或账号").fill("staff");
  await viewerPage.getByLabel("密码", { exact: true }).fill("staff-browser-test");
  await viewerPage.getByRole("button", { name: "登录工作台" }).click();
  await viewerPage.getByRole("button", { name: /测试成员.*打开账户与设置/ }).waitFor();
  await viewerPage.goto(url + "/?view=home&contract=" + activeContractId);
  await viewerPage.getByText("只读权限 · 仅浏览与导出").waitFor();
  assert.ok(await viewerPage.getByRole("tab", { name: "条款编辑" }).isDisabled(), "viewer 协作者应禁止编辑");
  assert.ok(await viewerPage.getByRole("button", { name: "结束修订并确认" }).isDisabled(), "viewer 协作者应禁止定稿");
  assert.ok(await viewerPage.getByRole("button", { name: "导出" }).isEnabled(), "viewer 协作者应允许导出");
  assert.equal(await viewerPage.locator(".docx-page [contenteditable]").count(), 0);
  await viewerPage.close();
  console.log("PASS 工作区 A1–A4 窄栏缩放、真实几何边缘、真实409与最新草稿强写、防丢稿保护及 viewer 只读");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url + "/?view=home&contract=" + contract.id);
  await button("合同分析").click();
  await drawer.getByRole("button", { name: /条款矛盾 1/ }).click();
  await drawer.getByText(/与总额相差 100,000 元/).waitFor();
  assert.equal(await drawer.getByRole("button", { name: /「/ }).count(), 3);
  await drawer.evaluate(async el => { await Promise.all(el.getAnimations().map(a => a.finished)); });
  const bounds = await drawer.boundingBox();
  assert.ok(bounds.width >= 300);
  assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= 391);
  await button("收起分析").click();
  await button("返回会话").click();
  await button("查看合同").click();
  await button("合同分析").waitFor();
  console.log("PASS 窄屏分析抽屉、差额核算、三处来源及会话切换");
  assert.deepEqual(errors, []);
  console.log("PASS 分栏、切换会话、浏览器历史，无运行时异常");
} finally {
  await browser?.close();
  if (server.exitCode === null) {
    const done = once(server, "exit");
    server.kill();
    await done;
  }
}
