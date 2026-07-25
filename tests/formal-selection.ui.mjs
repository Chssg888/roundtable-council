import assert from "node:assert/strict";
import path from "node:path";
import { launchBrowser } from "./playwright-env.mjs";

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1365, height: 900 } });
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
page.on("console", (entry) => { if (entry.type() === "error") errors.push(entry.text()); });

try {
  await page.goto("http://127.0.0.1:4173/", { waitUntil: "networkidle" });
  const openTasks = page.locator('[data-action="open-tasks"]');
  if (await openTasks.count()) await openTasks.click();
  const chooseMembers = page.locator('[data-action="choose-members"]');
  if (await chooseMembers.count()) await chooseMembers.click();
  await page.getByRole("heading", { name: "邀请谁参加这次会议？" }).waitFor();

  const claudeCard = page.locator("[data-select-agent]", { hasText: "我的 Claude Code" });
  await claudeCard.click();
  await page.getByRole("heading", { name: "发现、登记并验证本地 Agent" }).waitFor();
  const evidenceGrid = page.locator(".executor-connection-grid");
  assert.match(await evidenceGrid.innerText(), /Claude Code/);
  assert.match(await evidenceGrid.innerText(), /OpenAI Codex/);
  assert.equal(await evidenceGrid.locator(".executor-connection-card").count(), 2, "正式设备清单应只显示实际发现的两类 Agent");
  assert.doesNotMatch(await evidenceGrid.innerText(), /OpenClaw|Hermes Agent/, "未发现的支持类型不应伪装成本机结果卡");
  assert.match(await page.locator(".tools-view").innerText(), /OpenClaw[\s\S]*Hermes Agent/);
  assert.match(await page.locator(".manual-path-section").innerText(), /程序、快捷方式或命令名/);
  assert.equal(await page.locator("#manual-executor-path").isVisible(), true);
  assert.deepEqual(errors, []);
  await page.screenshot({ path: path.resolve("tests", "tmp", "formal-executor-entry.png"), fullPage: true });
  console.log("PASS formal selection and executor entry UI");
} finally {
  await browser.close();
}
