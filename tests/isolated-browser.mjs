import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { once } from "node:events";
import path from "node:path";
import { launchBrowser } from "./playwright-env.mjs";

// A private ephemeral port and data directory. Never select the user's real CLI.
export async function withCouncil(test, { registered = false } = {}) {
  const run = path.join(import.meta.dirname, "tmp", randomUUID());
  await mkdir(run, { recursive: true });
  console.log("Screenshots", run);
  const browser = await launchBrowser();
  const fixture = name => path.join(import.meta.dirname, "fake-" + name + ".mjs");
  const server = spawn(process.execPath, [path.resolve(import.meta.dirname, "../server.mjs")], {
    env: {
      ...process.env, STATE_PATH: path.join(run, "state.json"), PORT: "0",
      USERPROFILE: run, HOME: run, CODEX_HOME: run, CLAUDE_CONFIG_DIR: run,
      CODEX_EXECUTABLE: registered ? fixture("codex") : "",
      CLAUDE_EXECUTABLE: registered ? fixture("claude") : "",
      OPENCLAW_EXECUTABLE: "", HERMES_EXECUTABLE: "", FAKE_LOG_PATH: path.join(run, "prompts.log")
    },
    stdio: ["ignore", "pipe", "inherit"], windowsHide: true
  });
  try {
    const [msg] = await once(server.stdout,"data",{signal:AbortSignal.timeout(15000)});
    const url = String(msg).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
    assert.ok(url, String(msg));
    const page = await browser.newPage({ viewport:{width:1440,height:900} });
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    const action = name => page.locator('[data-action="' + name + '"]');
    const open = async () => {
      await page.goto(url);
      await page.locator(".hall").waitFor();
      await page.evaluate(async () => {
        await document.fonts.ready;
        const art = new Image();
        art.src = "/roundtable-hall.png";
        await art.decode();
      });
    };
    const screenshot = async (name, fullPage = true) => {
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),name);
      await page.evaluate(() => Promise.all(Array.from(document.images, i => i.decode())));
      await page.screenshot({path:path.join(run, name + ".png"), fullPage, animations:"disabled"});
    };
    const post = async (api, data) => {
      const res = await page.request.post(url + "/api/" + api,{data});
      assert.ok(res.ok(), api + " " + res.status());
      return await res.json();
    };
    const stateNow = async () => (await page.request.get(url + "/api/state")).json();
    await test({ page, url, run, action, open, screenshot, post, stateNow });
    assert.deepEqual(errors, []);
  } finally {
    server.kill();
    await browser.close();
  }
}
