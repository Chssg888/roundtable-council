import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import path from "node:path";
import { launchBrowser } from "./playwright-env.mjs";

const root = path.resolve(import.meta.dirname, "..");
const port = 4213;
const runRoot = path.join(root, "tests", "tmp", crypto.randomUUID());
const statePath = path.join(runRoot, "state.json");
await mkdir(runRoot, { recursive: true });
await writeFile(statePath, `${JSON.stringify({ version: 3, activeProjectId: null, agents: [], projects: [] }, null, 2)}\n`, "utf8");

const server = spawn(process.execPath, [path.join(root, "server.mjs")], {
  cwd: root,
  env: { ...process.env, PORT: String(port), STATE_PATH: statePath },
  windowsHide: true,
  stdio: ["ignore", "pipe", "pipe"]
});
let logs = "";
server.stdout.on("data", (chunk) => { logs += chunk; });
server.stderr.on("data", (chunk) => { logs += chunk; });

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1365, height: 768 } });
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
page.on("console", (entry) => { if (entry.type() === "error") errors.push(entry.text()); });

async function waitForServer() {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/state`);
      if (response.ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 80));
  }
  throw new Error(`Employee onboarding test server did not start.\n${logs}`);
}

try {
  await waitForServer();
  await page.route("**/api/agents/scan", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        agents: [{
          sourceType: "codex",
          sourceLabel: "Codex",
          name: "Scanned Worker",
          fileName: "scanned-worker.toml",
          description: "A discovered employee configuration.",
          localPath: "C:\\Users\\Example\\.codex\\agents\\scanned-worker.toml",
          discoveryKind: "agent-definition",
          alreadyImported: false,
          scanToken: "scan-token-test"
        }],
        summary: { directoriesVisited: 42, durationMs: 120, truncated: false },
        roots: [{ path: "C:\\Users\\Example\\.codex", label: "Codex", status: "scanned", found: 1 }]
      })
    });
  });
  await page.route("**/api/executors/scan", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        results: [{ suggestedAdapter: "codex", label: "OpenAI Codex", supported: true, connectable: true }],
        supportedTypes: [{ value: "codex", label: "OpenAI Codex" }],
        report: { mode: "deep" }
      })
    });
  });

  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "networkidle" });
  await page.locator('[data-action="open-employees"]').click();
  await page.locator('[data-action="add-agent"]').click();
  await page.locator("button[data-method=scan]").click();

  const modalTheme = await page.locator("#agent-dialog").evaluate((dialog) => ({
    background: getComputedStyle(dialog).backgroundImage,
    borderColor: getComputedStyle(dialog).borderColor,
    viewportWidth: innerWidth,
    documentScrollWidth: document.documentElement.scrollWidth
  }));
  assert.match(modalTheme.background, /gradient/i);
  assert.notEqual(modalTheme.borderColor, "rgba(0, 0, 0, 0)");
  assert.ok(modalTheme.documentScrollWidth <= modalTheme.viewportWidth + 1, JSON.stringify(modalTheme));

  const submit = page.locator("#agent-import-submit");
  assert.equal(await submit.isDisabled(), true);
  assert.equal(await page.locator("#agent-source-type").isVisible(), false);
  assert.equal(await page.locator(".recommended-badge").isVisible(), true);

  await page.locator("#scan-codex-button").click();
  await page.locator(".scan-result-summary").waitFor();
  assert.equal(await page.locator(".scan-technical-details").getAttribute("open"), null);
  assert.equal(await page.locator(".scan-result-details").getAttribute("open"), null);
  assert.equal(await page.locator(".scan-result code").isVisible(), false);
  assert.match(await page.locator(".scan-result-state").innerText(), /程序|加入/);

  await page.locator("button[data-method=file]").click();
  const fileInput = page.locator("#agent-config-file");
  await fileInput.setInputFiles({
    name: "custom-worker.md",
    mimeType: "text/markdown",
    buffer: Buffer.from("---\nname: Custom Worker\ndescription: Handles research\n---\nFollow the chair's task.")
  });
  assert.equal(await page.locator("#agent-source-type").inputValue(), "generic");
  assert.ok((await page.locator("#agent-file-status").getAttribute("class")).includes("needs-review"));
  assert.equal(await submit.isDisabled(), false);

  await fileInput.setInputFiles({
    name: "codex-worker.toml",
    mimeType: "text/plain",
    buffer: Buffer.from('name = "Codex Worker"\ndescription = "Handles implementation"\ndeveloper_instructions = "Follow approved tasks only"\n')
  });
  assert.equal(await page.locator("#agent-source-type").inputValue(), "codex");
  assert.ok((await page.locator("#agent-file-status").getAttribute("class")).includes("ready"));

  await submit.click();
  await page.locator("#agent-dialog").waitFor({ state: "hidden" });
  const state = await (await page.request.get(`http://127.0.0.1:${port}/api/state`)).json();
  assert.equal(state.agents.length, 1);
  assert.equal(state.agents[0].sourceType, "codex");
  assert.equal(state.agents[0].availability, "已导入");

  await page.locator('[data-action="add-agent"]').click();
  await page.locator("button[data-method=file]").click();
  assert.equal(await submit.isDisabled(), true);
  assert.equal(await page.locator("#agent-source-type").inputValue(), "generic");
  assert.deepEqual(errors, []);
  console.log("PASS simplified employee onboarding UI");
} finally {
  await browser.close();
  server.kill();
  if (logs.includes("EADDRINUSE")) throw new Error(logs);
}
