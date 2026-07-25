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
  await page.locator('[data-action="new-task"]').click();
  await page.locator('[name="successCriteria"]').waitFor();
  assert.match(await page.locator("#new-task-dialog").innerText(), /怎么算完成/);
  await page.locator("#new-task-dialog [data-close-dialog]").first().click();
  const openTasks = page.locator('[data-action="open-tasks"]');
  if (await openTasks.count()) await openTasks.click();
  const chooseMembers = page.locator('[data-action="choose-members"]');
  if (!(await page.locator('[data-action="add-agent"]').count()) && await chooseMembers.count()) await chooseMembers.click();
  await page.locator('[data-action="add-agent"]').first().click();
  await page.getByRole("heading", { name: "添加你的员工配置" }).waitFor();
  assert.match(await page.locator("#agent-dialog").innerText(), /分别报告员工配置与本机 Agent 线索/);
  await page.locator("#scan-codex-button").click();
  const codexEmployee = page.locator('.scan-result', { hasText: "我的 Codex" }).first();
  await codexEmployee.waitFor();
  assert.doesNotMatch(await codexEmployee.innerText(), /真实执行器已接通|可用于会议/);
  assert.ok(await codexEmployee.locator('[data-import-scan-index]').isVisible());
  assert.match(await page.locator("#scan-results").innerText(), /Claude Code/);
  assert.deepEqual(errors, []);
  await page.screenshot({ path: path.resolve("tests", "tmp", "formal-ui.png"), fullPage: true });
  console.log("PASS formal UI smoke");
} finally {
  await browser.close();
}
